import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  canShareMediaFile,
  detectMobilePlatform,
  isMobileDevice,
  saveMediaFileToDevice,
} from '../src/lib/saveMedia'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Photobooth mobile save to Photos', () => {
  it('detects iOS, iPadOS, Android, and desktop accurately', () => {
    expect(detectMobilePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe('ios')
    expect(detectMobilePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios')
    expect(detectMobilePlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 5)).toBe('android')
    expect(detectMobilePlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe('desktop')
    expect(isMobileDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(true)
    expect(isMobileDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe(false)
  })

  it('shares strictly { files: [file] } on iOS so Safari offers Save Image to Photos', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const canShare = vi.fn().mockReturnValue(true)
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      maxTouchPoints: 5,
      share,
      canShare,
    })

    const file = new File(['png-bytes'], 'photobooth-2026.png', { type: 'image/png' })
    expect(canShareMediaFile(file)).toBe(true)

    const outcome = await saveMediaFileToDevice(file)
    expect(outcome.status).toBe('shared')
    expect(share).toHaveBeenCalledTimes(1)
    expect(share).toHaveBeenCalledWith({ files: [file] })
  })

  it('returns cancelled without triggering file download when user dismisses iOS share sheet', async () => {
    const abortError = new DOMException('Share cancelled', 'AbortError')
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      maxTouchPoints: 5,
      share: vi.fn().mockRejectedValue(abortError),
      canShare: vi.fn().mockReturnValue(true),
    })

    const file = new File(['png-bytes'], 'photobooth-2026.png', { type: 'image/png' })
    const outcome = await saveMediaFileToDevice(file)
    expect(outcome.status).toBe('cancelled')
  })

  it('opens manual save fallback with canRetryShare when iOS share fails (e.g. gesture timeout)', async () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      maxTouchPoints: 5,
      share: vi.fn().mockRejectedValue(new DOMException('NotAllowed', 'NotAllowedError')),
      canShare: vi.fn().mockReturnValue(true),
    })
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:preview-1'),
      revokeObjectURL: vi.fn(),
    })

    const file = new File(['mp4-bytes'], 'moving-strip.mp4', { type: 'video/mp4' })
    const outcome = await saveMediaFileToDevice(file)
    expect(outcome.status).toBe('manual')
    expect(outcome.canRetryShare).toBe(true)
    expect(outcome.previewUrl).toBe('blob:preview-1')
  })

  it('opens manual save fallback with canRetryShare=false in mobile in-app browsers without Web Share', async () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Zalo',
      maxTouchPoints: 5,
    })
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:preview-2'),
      revokeObjectURL: vi.fn(),
    })

    const file = new File(['mp4-bytes'], 'moving-strip.mp4', { type: 'video/mp4' })
    const outcome = await saveMediaFileToDevice(file)
    expect(outcome.status).toBe('manual')
    expect(outcome.canRetryShare).toBe(false)
    expect(outcome.previewUrl).toBe('blob:preview-2')
  })

  it('triggers standard browser download on desktop', async () => {
    const click = vi.fn()
    const remove = vi.fn()
    const anchor = { style: {}, href: '', download: '', click, remove }
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      maxTouchPoints: 0,
    })
    vi.stubGlobal('document', {
      createElement: vi.fn().mockReturnValue(anchor),
      body: { appendChild: vi.fn() },
    })
    vi.stubGlobal('window', {
      setTimeout: vi.fn(),
    })
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:desktop-file'),
      revokeObjectURL: vi.fn(),
    })

    const file = new File(['jpg-bytes'], 'photobooth-2026.jpg', { type: 'image/jpeg' })
    const outcome = await saveMediaFileToDevice(file)
    expect(outcome.status).toBe('downloaded')
    expect(anchor.download).toBe('photobooth-2026.jpg')
    expect(click).toHaveBeenCalledTimes(1)
  })
})
