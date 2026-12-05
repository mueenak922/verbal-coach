import { useEffect, useState } from 'react'
import { canPrompt, isIOS, isStandalone, promptInstall, subscribe } from '../lib/pwa.js'

// Shows "📲 Install" when the browser allows installing the app.
// iPhone/iPad Safari has no install prompt, so we show short instructions instead.
export default function InstallButton() {
  const [, force] = useState(0)
  const [showIosHelp, setShowIosHelp] = useState(false)
  useEffect(() => subscribe(() => force((n) => n + 1)), [])

  if (isStandalone()) return null // already running as an installed app
  const ios = isIOS()
  if (!canPrompt() && !ios) return null

  return (
    <div className="install-wrap">
      <button
        className="install-btn"
        onClick={() => (ios ? setShowIosHelp((v) => !v) : promptInstall())}
        title="Install VerbalCoach as an app"
      >
        📲 <span>Install</span>
      </button>
      {showIosHelp && (
        <div className="install-help" role="dialog">
          <b>Install on iPhone / iPad</b>
          <ol>
            <li>Open this site in <b>Safari</b></li>
            <li>Tap the <b>Share</b> button <span aria-hidden>⬆️</span></li>
            <li>Choose <b>Add to Home Screen</b></li>
          </ol>
          <button className="btn small" onClick={() => setShowIosHelp(false)}>Got it</button>
        </div>
      )}
    </div>
  )
}
