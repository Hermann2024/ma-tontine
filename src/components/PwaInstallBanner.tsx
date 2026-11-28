import { useEffect, useState } from 'react'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'ma-tontine-pwa-dismiss'

function detectPlatform(): 'android' | 'ios' | 'desktop' {
  const ua = navigator.userAgent || ''
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios'
  return 'desktop'
}

export function PwaInstallBanner() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  )
  const [visible, setVisible] = useState(false)
  const [isStandalone, setIsStandalone] = useState(false)
  const [platform, setPlatform] = useState<'android' | 'ios' | 'desktop'>(
    'desktop',
  )

  useEffect(() => {
    const p = detectPlatform()
    setPlatform(p)
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
    setIsStandalone(standalone)
    if (standalone || localStorage.getItem(DISMISS_KEY) === '1') return

    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
      setVisible(true)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)

    // Android / iOS : afficher les consignes même avant l'event
    if (p === 'android' || p === 'ios') {
      setVisible(true)
    }
    // Desktop Chrome : attendre l'event (ou montrer après 2s si rien)
    if (p === 'desktop') {
      const t = window.setTimeout(() => {
        if (!window.matchMedia('(display-mode: standalone)').matches) {
          setVisible(true)
        }
      }, 2500)
      return () => {
        window.removeEventListener('beforeinstallprompt', onPrompt)
        window.clearTimeout(t)
      }
    }

    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  if (isStandalone || !visible) return null

  const hint =
    deferred
      ? 'Installe l’appli sur ton téléphone (Android ou autre) pour les rappels de début de mois.'
      : platform === 'android'
        ? 'Android (Chrome) : menu ⋮ → « Installer l’application » ou « Ajouter à l’écran d’accueil ».'
        : platform === 'ios'
          ? 'iPhone : Partager → Sur l’écran d’accueil.'
          : 'Chrome / Edge : icône install dans la barre d’adresse, ou menu → Installer Ma Tontine.'

  return (
    <div className="pwa-banner" role="status">
      <div className="pwa-banner-text">
        <strong>
          {platform === 'android'
            ? 'Installer sur Android'
            : 'Installer Ma Tontine'}
        </strong>
        <span>{hint}</span>
      </div>
      <div className="pwa-banner-actions">
        {deferred && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={async () => {
              await deferred.prompt()
              await deferred.userChoice
              setDeferred(null)
              setVisible(false)
            }}
          >
            Installer
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, '1')
            setVisible(false)
          }}
        >
          Plus tard
        </button>
      </div>
    </div>
  )
}
