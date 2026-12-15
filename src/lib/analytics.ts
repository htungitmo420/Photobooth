import type { Locale } from '../i18n/types'

export type BoothAnalyticsEventType = 'album_publish' | 'booth_download'

export interface TrackBoothEventPayload {
  eventType: BoothAnalyticsEventType
  shareCode?: string
  frameId?: string
  frameName?: string
  layoutId?: string
  filterId?: string
  locale?: Locale
}

export function getBoothAnalyticsEndpoint(): string {
  const explicit = import.meta.env.VITE_ANALYTICS_API_URL?.trim()
  if (explicit) return explicit.replace(/\/$/, '')

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
  if (supabaseUrl) {
    return `${supabaseUrl.replace(/\/$/, '')}/functions/v1/event-analytics`
  }

  const publishUrl = import.meta.env.VITE_GALLERY_PUBLISH_URL?.trim()
  if (publishUrl) {
    try {
      const origin = new URL(publishUrl).origin
      return `${origin}/functions/v1/event-analytics`
    } catch {
      return ''
    }
  }

  return ''
}

export function trackBoothEvent(payload: TrackBoothEventPayload): void {
  const endpoint = getBoothAnalyticsEndpoint()
  if (!endpoint || typeof fetch !== 'function') return

  const body = JSON.stringify({
    sourceApp: 'booth',
    ...payload,
  })

  void fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined)
}
