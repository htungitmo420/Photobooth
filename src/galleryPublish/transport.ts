import type { LayoutId } from '../types'
import { delay } from './concurrency'
import { isSafeRemoteUrl } from './encoding'
import type { GalleryShare, InitUploadDescriptor, PreparedUploadFile } from './types'

const DEFAULT_MAX_PUT_ATTEMPTS = 3
const DEFAULT_ABORT_TIMEOUT_MS = 6_000
const DEFAULT_MULTIPART_TIMEOUT_MS = 45_000

export function isTransientHttpStatus(status: number) {
  return status >= 500 || status === 408 || status === 429
}

export async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || typeof AbortController === 'undefined') {
    return fetchFn(url, init)
  }
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => {
    controller.abort(new DOMException('Request timed out.', 'TimeoutError'))
  }, timeoutMs)
  try {
    return await fetchFn(url, { ...init, signal: controller.signal })
  } finally {
    globalThis.clearTimeout(timer)
  }
}

export async function postJsonWithRetry(params: {
  url: string
  headers: Record<string, string>
  body: string
  fetchFn: typeof fetch
  timeoutMs: number
  retryDelayMs: number
  maxAttempts?: number
}): Promise<Response> {
  const maxAttempts = Math.max(1, params.maxAttempts ?? 2)
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        params.fetchFn,
        params.url,
        { method: 'POST', headers: params.headers, body: params.body },
        params.timeoutMs,
      )
      if (response.ok || !isTransientHttpStatus(response.status) || response.status === 429 || attempt >= maxAttempts) {
        return response
      }
    } catch (error) {
      if (attempt >= maxAttempts) throw error
    }
    if (params.retryDelayMs > 0) {
      await delay(params.retryDelayMs * attempt)
    }
  }
  throw new Error('Không thể kết nối máy chủ album.')
}

export async function putFileWithRetry(
  descriptor: InitUploadDescriptor,
  file: File,
  fetchFn: typeof fetch,
  retryDelayMs: number,
  options?: { maxAttempts?: number; timeoutMs?: number },
): Promise<void> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? DEFAULT_MAX_PUT_ATTEMPTS)
  const timeoutMs = options?.timeoutMs ?? 30_000
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        fetchFn,
        descriptor.putUrl,
        {
          method: 'PUT',
          headers: { 'Content-Type': descriptor.mimeType },
          body: file,
        },
        timeoutMs,
      )
      if (response.ok) return
      if (!isTransientHttpStatus(response.status) || attempt >= maxAttempts) {
        throw new Error(`Upload failed with status ${response.status}`)
      }
    } catch (error) {
      if (attempt >= maxAttempts) throw error
      if (error instanceof Error && error.message.startsWith('Upload failed with status ')) {
        throw error
      }
    }
    if (retryDelayMs > 0) {
      await delay(retryDelayMs * 2 ** (attempt - 1))
    }
  }
}

export function validateUploadDescriptors(
  rawUploads: unknown,
  preparedFiles: readonly PreparedUploadFile[],
): InitUploadDescriptor[] | null {
  if (!Array.isArray(rawUploads) || rawUploads.length !== preparedFiles.length) return null
  const seenIndices = new Set<number>()
  const validated: InitUploadDescriptor[] = []

  for (const item of rawUploads) {
    if (!item || typeof item !== 'object') return null
    const candidate = item as Record<string, unknown>
    const index = candidate.index
    const role = candidate.role
    const name = candidate.name
    const mimeType = candidate.mimeType
    const putUrl = candidate.putUrl
    const storagePath = candidate.storagePath

    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= preparedFiles.length) {
      return null
    }
    if (seenIndices.has(index)) return null
    seenIndices.add(index)

    const expectedRole = preparedFiles[index].role
    if (role !== expectedRole) return null
    if (typeof name !== 'string' || !name.trim()) return null
    if (typeof mimeType !== 'string' || !mimeType.trim()) return null
    if (typeof storagePath !== 'string' || !storagePath.trim()) return null
    if (!isSafeRemoteUrl(putUrl)) return null

    validated.push({
      index,
      role: expectedRole,
      name: name.trim(),
      mimeType: mimeType.trim(),
      putUrl: putUrl.trim(),
      storagePath: storagePath.trim(),
    })
  }

  return seenIndices.size === preparedFiles.length ? validated : null
}

export function extractValidatedShare(payload: Partial<GalleryShare> & { error?: string }): GalleryShare {
  const shareCode = typeof payload.shareCode === 'string' ? payload.shareCode.trim() : ''
  const rawUrl = typeof payload.url === 'string' ? payload.url.trim() : ''
  if (!shareCode || !rawUrl) {
    throw new Error(payload.error || 'Không thể tạo album ITMOment Gallery.')
  }
  if (!isSafeRemoteUrl(rawUrl)) {
    throw new Error('Liên kết album ITMOment Gallery không hợp lệ.')
  }
  return { shareCode, url: rawUrl }
}

export async function sendBestEffortAbort(params: {
  endpoint: string
  jsonHeaders: Record<string, string>
  albumId: string
  uploadToken: string
  storagePaths: string[]
  fetchFn: typeof fetch
  timeoutMs?: number
}) {
  try {
    await fetchWithTimeout(
      params.fetchFn,
      params.endpoint,
      {
        method: 'POST',
        headers: params.jsonHeaders,
        body: JSON.stringify({
          action: 'abort',
          albumId: params.albumId,
          uploadToken: params.uploadToken,
          storagePaths: params.storagePaths,
        }),
      },
      params.timeoutMs ?? DEFAULT_ABORT_TIMEOUT_MS,
    )
  } catch {
    // Abort cleanup is best-effort; never mask the primary upload error.
  }
}

export async function publishMultipart(params: {
  endpoint: string
  baseHeaders: Record<string, string>
  title: string
  message: string
  layoutId: LayoutId
  selectedPhotoIds: string[]
  preparedFiles: readonly PreparedUploadFile[]
  fetchFn: typeof fetch
  timeoutMs?: number
}): Promise<GalleryShare> {
  const stripEntry = params.preparedFiles.find((entry) => entry.role === 'strip')
  const videoEntry = params.preparedFiles.find((entry) => entry.role === 'video')
  const photoEntries = params.preparedFiles.filter((entry) => entry.role === 'photo')
  const body = new FormData()
  body.set('title', params.title)
  body.set('message', params.message)
  body.set('layoutId', params.layoutId)
  body.set('selectedPhotoIds', JSON.stringify(params.selectedPhotoIds))
  if (stripEntry) body.set('strip', stripEntry.file)
  if (videoEntry) body.set('movingVideo', videoEntry.file)
  photoEntries.forEach((entry) => body.append('photos', entry.file))

  const response = await fetchWithTimeout(
    params.fetchFn,
    params.endpoint,
    {
      method: 'POST',
      headers: params.baseHeaders,
      body,
    },
    params.timeoutMs ?? DEFAULT_MULTIPART_TIMEOUT_MS,
  )
  const payload = await response.json().catch(() => ({})) as Partial<GalleryShare> & { error?: string }
  if (!response.ok) {
    throw new Error(payload.error || 'Không thể tạo album ITMOment Gallery.')
  }
  return extractValidatedShare(payload)
}
