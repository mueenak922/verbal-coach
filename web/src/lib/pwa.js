// PWA helpers: register the (no-cache) service worker and capture the
// browser's "install" prompt so we can show our own "Install app" button.
let deferredPrompt = null
const listeners = new Set()
const notify = () => listeners.forEach((fn) => fn())

export function initPwa() {
  if (typeof window === 'undefined') return
  // Chrome/Edge/Samsung fire this when the app is installable.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // keep it so our button can trigger it later
    deferredPrompt = e
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notify()
  })
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('SW registration failed', err))
    })
  }
}

export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn))
export const canPrompt = () => !!deferredPrompt

export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable'
  deferredPrompt.prompt()
  const { outcome } = await deferredPrompt.userChoice
  deferredPrompt = null
  notify()
  return outcome // 'accepted' | 'dismissed'
}

export function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
}

export function isIOS() {
  const ua = navigator.userAgent
  return /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}
