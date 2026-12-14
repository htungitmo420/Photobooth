import { describe, expect, it } from 'vitest'
import { buildGalleryAppUrl, DEFAULT_GALLERY_APP_URL } from '../src/lib/suiteLinks'

describe('buildGalleryAppUrl', () => {
  it('returns a clean base URL for default locale (vi) and theme (winter)', () => {
    expect(
      buildGalleryAppUrl({ locale: 'vi', theme: 'winter', baseUrl: DEFAULT_GALLERY_APP_URL }),
    ).toBe('https://livegallery-itmo.vercel.app/')
  })

  it('carries non-default locale, theme, and transition source seamlessly', () => {
    expect(
      buildGalleryAppUrl({ locale: 'en', theme: 'dark', from: 'booth', baseUrl: DEFAULT_GALLERY_APP_URL }),
    ).toBe('https://livegallery-itmo.vercel.app/?lang=en&theme=dark&from=booth')

    expect(
      buildGalleryAppUrl({ locale: 'ru', theme: 'winter', baseUrl: DEFAULT_GALLERY_APP_URL }),
    ).toBe('https://livegallery-itmo.vercel.app/?lang=ru')

    expect(
      buildGalleryAppUrl({ locale: 'vi', theme: 'light', from: 'booth', baseUrl: DEFAULT_GALLERY_APP_URL }),
    ).toBe('https://livegallery-itmo.vercel.app/?theme=light&from=booth')
  })

  it('falls back safely when given an invalid base URL', () => {
    expect(
      buildGalleryAppUrl({ locale: 'en', theme: 'light', baseUrl: 'not a valid url' }),
    ).toBe(DEFAULT_GALLERY_APP_URL)
  })
})
