import { type MouseEvent, useEffect, useState } from 'react'
import { useLocale } from '../i18n/useLocale'
import { isModifiedClick, preconnectSuiteOrigin, type SuiteAppId } from '../lib/suiteLinks'
import { CameraMark, ViewfinderBrackets } from './Topbar'

export function SuiteModeDial({
  galleryUrl,
  switching,
  protectSession = false,
  hideOnMobile = false,
  arrivedFromGallery = false,
  onSwitchToGallery,
}: {
  galleryUrl: string
  switching: boolean
  protectSession?: boolean
  hideOnMobile?: boolean
  arrivedFromGallery?: boolean
  onSwitchToGallery: () => void
}) {
  const { messages } = useLocale()
  const [settled, setSettled] = useState(!arrivedFromGallery)

  useEffect(() => {
    if (!arrivedFromGallery) return
    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => setSettled(true))
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [arrivedFromGallery])

  const visualActive: SuiteAppId = switching || !settled ? 'gallery' : 'booth'
  const galleryLabel = protectSession
    ? messages.topbar.openGalleryNewTabAria
    : messages.topbar.openGalleryAria

  const handleGalleryClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (protectSession || isModifiedClick(event)) return
    event.preventDefault()
    onSwitchToGallery()
  }

  return (
    <nav
      aria-label={messages.topbar.suiteNavAria}
      className={hideOnMobile ? 'suite-dial suite-dial--hide-mobile' : 'suite-dial'}
      data-active={visualActive}
    >
      <span aria-hidden="true" className="suite-dial__thumb" />
      <span
        aria-current="page"
        className={visualActive === 'booth' ? 'suite-dial__item is-active' : 'suite-dial__item'}
      >
        <span>{messages.topbar.boothModeLabel}</span>
      </span>
      <a
        aria-label={galleryLabel}
        className={visualActive === 'gallery' ? 'suite-dial__item is-active' : 'suite-dial__item'}
        href={galleryUrl}
        target={protectSession ? '_blank' : undefined}
        rel={protectSession ? 'noopener noreferrer' : undefined}
        onClick={handleGalleryClick}
        onFocus={() => preconnectSuiteOrigin(galleryUrl)}
        onPointerEnter={() => preconnectSuiteOrigin(galleryUrl)}
        title={galleryLabel}
      >
        <span>{messages.topbar.galleryModeLabel}</span>
      </a>
    </nav>
  )
}

export function SuiteTransitionVeil({
  mode,
}: {
  mode: 'idle' | 'leaving' | 'arriving'
}) {
  const { messages } = useLocale()
  if (mode === 'idle') return null

  return (
    <div
      aria-hidden={mode === 'arriving'}
      aria-live="polite"
      className={`suite-veil suite-veil--${mode}`}
      role={mode === 'leaving' ? 'status' : undefined}
    >
      <div className="suite-veil__frame">
        <ViewfinderBrackets />
        <span className="suite-veil__mark" aria-hidden="true">
          <CameraMark size={26} />
        </span>
        <strong className="suite-veil__title">ITMOment</strong>
        <span className="suite-veil__subtitle">
          {mode === 'leaving' ? messages.topbar.switchingToGallery : 'BOOTH'}
        </span>
        {mode === 'leaving' && (
          <span className="suite-veil__bar" aria-hidden="true">
            <i />
          </span>
        )}
      </div>
    </div>
  )
}
