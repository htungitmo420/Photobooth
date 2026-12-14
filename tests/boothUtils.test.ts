import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clampCountdown,
  createDefaultCollageSettings,
  formatShareHost,
  getSavedCameraGrid,
  getSavedCountdown,
  getSavedGestureShutter,
  padFrame,
  saveCameraGrid,
  saveCountdown,
  saveGestureShutter,
} from '../src/lib/boothUtils'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() { return store.size },
    clear() { store.clear() },
    getItem(key: string) { return store.get(key) ?? null },
    key(index: number) { return Array.from(store.keys())[index] ?? null },
    removeItem(key: string) { store.delete(key) },
    setItem(key: string, value: string) { store.set(key, value) },
  }
}

describe('boothUtils', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('formats frame numbers and share hosts safely', () => {
    expect(padFrame(1)).toBe('01')
    expect(padFrame(12)).toBe('12')
    expect(formatShareHost('https://photobooth-itmo.vercel.app/i/abc123')).toBe('photobooth-itmo.vercel.app')
    expect(formatShareHost('not-a-url')).toBe('ITMOment Gallery')
  })

  it('clamps and persists countdown preferences safely', () => {
    expect(clampCountdown(-5)).toBe(0)
    expect(clampCountdown(45)).toBe(30)
    expect(clampCountdown(Number.NaN)).toBe(3)

    expect(getSavedCountdown()).toBe(3)
    saveCountdown(5)
    expect(getSavedCountdown()).toBe(5)

    localStorage.setItem('photobooth-countdown', '999')
    expect(getSavedCountdown()).toBe(30)
  })

  it('defaults camera 3x3 grid to enabled and persists toggle preference', () => {
    expect(getSavedCameraGrid()).toBe(true)
    saveCameraGrid(false)
    expect(getSavedCameraGrid()).toBe(false)
    saveCameraGrid(true)
    expect(getSavedCameraGrid()).toBe(true)
  })

  it('defaults hands-free gesture shutter to enabled and persists toggle preference', () => {
    expect(getSavedGestureShutter()).toBe(true)
    saveGestureShutter(false)
    expect(getSavedGestureShutter()).toBe(false)
    saveGestureShutter(true)
    expect(getSavedGestureShutter()).toBe(true)
  })

  it('creates fresh default collage settings', () => {
    const a = createDefaultCollageSettings()
    const b = createDefaultCollageSettings()
    expect(a).toEqual(b)
    expect(a.items).not.toBe(b.items)
    expect(a.format).toBe('story')
    expect(a.items).toHaveLength(1)
  })
})
