export type MobilePlatform = 'ios' | 'android' | 'desktop'

export interface SaveMediaOutcome {
  status: 'shared' | 'downloaded' | 'manual' | 'cancelled'
  file: File
  previewUrl?: string
  canRetryShare?: boolean
}

export function detectMobilePlatform(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
): MobilePlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios'
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  if (/Mobile/i.test(userAgent)) return 'android'
  return 'desktop'
}

export function isMobileDevice(
  userAgent?: string,
  maxTouchPoints?: number,
): boolean {
  return detectMobilePlatform(userAgent, maxTouchPoints) !== 'desktop'
}

export function canShareMediaFile(file: File): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false
  }
  if (typeof navigator.canShare === 'function') {
    try {
      return navigator.canShare({ files: [file] })
    } catch {
      return false
    }
  }
  return true
}

export async function fileToPreviewUrl(file: File): Promise<string> {
  if (file.type.startsWith('video/')) {
    return URL.createObjectURL(file)
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result)
        else reject(new Error('Không thể tạo bản xem trước ảnh.'))
      }
      reader.onerror = () => reject(new Error('Không thể tạo bản xem trước ảnh.'))
      reader.readAsDataURL(file)
    })
  }
  return URL.createObjectURL(file)
}

export function triggerBrowserDownload(file: File): void {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.style.display = 'none'
  anchor.href = url
  anchor.download = file.name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export async function shareMediaFileImmediately(
  file: File,
): Promise<'shared' | 'cancelled' | 'failed'> {
  if (!canShareMediaFile(file)) return 'failed'
  try {
    // Keep the payload strictly to { files } so iOS Safari exposes "Save Image" / "Save Video" to Photos.
    await navigator.share({ files: [file] })
    return 'shared'
  } catch (error) {
    const errorName = (error as { name?: string } | null)?.name
    if (errorName === 'AbortError') return 'cancelled'
    return 'failed'
  }
}

export async function saveMediaFileToDevice(file: File): Promise<SaveMediaOutcome> {
  if (isMobileDevice()) {
    const shareSupported = canShareMediaFile(file)
    if (shareSupported) {
      const result = await shareMediaFileImmediately(file)
      if (result === 'shared') {
        return { status: 'shared', file }
      }
      if (result === 'cancelled') {
        return { status: 'cancelled', file }
      }
      const previewUrl = await fileToPreviewUrl(file)
      return { status: 'manual', file, previewUrl, canRetryShare: true }
    }

    const previewUrl = await fileToPreviewUrl(file)
    return { status: 'manual', file, previewUrl, canRetryShare: false }
  }

  triggerBrowserDownload(file)
  return { status: 'downloaded', file }
}
