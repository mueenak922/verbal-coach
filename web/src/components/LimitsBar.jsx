import { useCallback, useEffect, useState } from 'react'
import { getUsage } from '../lib/supabase.js'

// Free-plan limits that are not reported by any API (documented values, Dec 2026).
const SUPABASE_FREE = { dbMB: 500, invocations: 500_000, egressGB: 5, wallS: 150, cpuS: 2 }
const VERCEL_HOBBY = { bandwidthGB: 100 }
const OPEN_KEY = 'verbal-coach:limits-open'

const MB = (b) => (b / 1024 / 1024).toFixed(1)
const fmtTime = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'
function ago(iso) {
  if (!iso) return 'never'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}
function shortErr(e) {
  if (!e) return ''
  if (/high demand|overloaded|UNAVAILABLE|HTTP 503/i.test(e)) return '503 · servers busy (high demand)'
  if (/HTTP 429|rate limit|quota/i.test(e)) return '429 · rate limit reached'
  if (/HTTP 40[13]|auth|API key/i.test(e)) return 'key problem (401/403)'
  return e.replace(/\s+/g, ' ').slice(0, 70)
}
const sumToday = (u, provider, kinds) => (u.today || [])
  .filter((t) => t.provider === provider && (!kinds || kinds.includes(t.kind)))
  .reduce((a, t) => ({ calls: a.calls + t.calls, errors: a.errors + t.errors, tokens: a.tokens + t.tokens }), { calls: 0, errors: 0, tokens: 0 })

function Meter({ value, max, label, sub }) {
  const pct = max ? Math.min(100, (value / max) * 100) : 0
  return (
    <div className="meter">
      <div className="meter-top"><span>{label}</span><b>{sub}</b></div>
      <div className="bar"><div className={`bar-fill ${pct > 85 ? 'low' : pct > 60 ? 'mid' : 'high'}`} style={{ width: `${Math.max(pct, 1.5)}%` }} /></div>
    </div>
  )
}

/** Small status strip with every limit; expands into a details panel. */
export default function LimitsBar() {
  const [u, setU] = useState(null)
  const [err, setErr] = useState(null)
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) === '1')

  const load = useCallback((force) => getUsage(force).then((d) => { setU(d); setErr(null) }).catch((e) => setErr(e.message)), [])
  useEffect(() => {
    load(false)
    const h = () => load(true)
    window.addEventListener('vc-usage-refresh', h)
    return () => window.removeEventListener('vc-usage-refresh', h)
  }, [load])
  const toggle = () => { const v = !open; setOpen(v); localStorage.setItem(OPEN_KEY, v ? '1' : '0'); if (v) load(true) }

  if (err) return <div className="limitsbar"><div className="lb-strip"><span className="lb-chip">📊 Limits unavailable ({err})</span></div></div>
  if (!u) return <div className="limitsbar"><div className="lb-strip"><span className="lb-chip muted">📊 Loading limits…</span></div></div>

  const groqModels = (u.limits || []).filter((l) => l.provider === 'groq').sort((a, b) => a.key.localeCompare(b.key))
  const gemModels = (u.limits || []).filter((l) => l.provider === 'gemini').sort((a, b) => a.key.localeCompare(b.key))
  const groqMain = groqModels.find((l) => l.info?.['remaining-requests']) || null
  const groqLeft = groqMain ? Number(groqMain.info['remaining-requests']) : null
  const groqCap = groqMain ? Number(groqMain.info['limit-requests']) : null
  const gemLatestOk = gemModels.map((l) => l.last_ok_at).filter(Boolean).sort().pop()
  const gemLatestErr = gemModels.filter((l) => l.last_error_at).sort((a, b) => b.last_error_at.localeCompare(a.last_error_at))[0]
  const gemState = !u.gemini ? 'no key' : gemLatestErr && (!gemLatestOk || gemLatestErr.last_error_at > gemLatestOk)
    ? (/503|high demand/i.test(gemLatestErr.last_error) ? 'busy' : 'error') : gemLatestOk ? 'OK' : 'not used yet'
  const pending = u.ai?.pending ?? 0
  const runsLeft = Math.ceil(pending / (u.ai_per_run || 4))
  const dbPct = (u.db_bytes / (SUPABASE_FREE.dbMB * 1024 * 1024)) * 100

  return (
    <div className={`limitsbar ${open ? 'open' : ''}`}>
      <button className="lb-strip" onClick={toggle} aria-expanded={open}>
        <span className="lb-chip" title="Supabase database size (free plan: 500 MB)">🗄️ DB {MB(u.db_bytes)} / {SUPABASE_FREE.dbMB} MB</span>
        <span className="lb-chip" title="Groq requests left today for the main model">⚡ Groq {groqLeft != null ? `${groqLeft}/${groqCap} left` : u.groq ? 'ready' : 'no key'}</span>
        <span className={`lb-chip ${gemState === 'busy' || gemState === 'error' ? 'warn' : ''}`} title="Gemini status from the latest call">✨ Gemini {gemState}</span>
        <span className="lb-chip" title="AI answer checks you used today">✍️ Checks {u.checks_you}/{u.check_limit}</span>
        <span className="lb-chip" title="Passages still waiting for AI questions">🧠 {pending} waiting for questions</span>
        <span className="lb-chip" title="Next automatic update (Hindu + The Guardian + Aeon)">🕒 Next update {u.next_ingest ? new Date(u.next_ingest).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '—'}</span>
        <span className="lb-more">{open ? 'Hide ▴' : 'Limits ▾'}</span>
      </button>

      {open && (
        <div className="lb-panel">
          <section>
            <h4>🗄️ Supabase <span className="muted">· free plan</span></h4>
            <Meter label="Database size" value={u.db_bytes} max={SUPABASE_FREE.dbMB * 1024 * 1024} sub={`${MB(u.db_bytes)} / ${SUPABASE_FREE.dbMB} MB (${dbPct.toFixed(1)}%)`} />
            <Meter label="Function calls this month (counted by the app)" value={u.month_invocations} max={SUPABASE_FREE.invocations} sub={`${(u.month_invocations || 0).toLocaleString('en-IN')} / 5,00,000`} />
            <ul className="lb-list">
              <li>Passages: <b>{u.passages}</b> ({u.essays} long essays · {u.rows} parts/rows in total)</li>
              <li>AI questions: <b>{u.ai?.done}</b> ready · <b>{pending}</b> waiting · {u.ai?.failed} failed
                {pending > 0 && <span className="muted"> — about {runsLeft} update runs (~{Math.ceil(runsLeft / 4)} day{runsLeft > 4 ? 's' : ''}) at {u.ai_per_run} per run</span>}</li>
              <li>Last update run: {fmtTime(u.last_cron?.start)} ({u.last_cron?.status || '—'}) · next: <b>{fmtTime(u.next_ingest)}</b> · every 6 h</li>
              <li className="muted">Fixed limits: function run time {SUPABASE_FREE.wallS} s · {SUPABASE_FREE.cpuS} s CPU · egress {SUPABASE_FREE.egressGB} GB/month · free projects may pause after a week with no activity.</li>
            </ul>
          </section>

          <section>
            <h4>⚡ Groq <span className="muted">· free tier · {u.groq ? 'key set ✓' : 'no key'}</span></h4>
            {groqModels.length === 0 && <p className="muted small">No Groq calls recorded yet.</p>}
            {groqModels.map((l) => {
              const left = Number(l.info?.['remaining-requests'] ?? NaN), cap = Number(l.info?.['limit-requests'] ?? NaN)
              return (
                <div key={l.key} className="lb-model">
                  {Number.isFinite(cap)
                    ? <Meter label={l.model} value={cap - left} max={cap} sub={`${left} / ${cap} requests left today`} />
                    : <div className="meter-top"><span>{l.model}</span></div>}
                  <p className="small muted">
                    {l.info?.['limit-tokens'] && <>Tokens/min: {Number(l.info['limit-tokens']).toLocaleString()} · </>}
                    Last OK {ago(l.last_ok_at)}{l.last_error && <> · <span className="warn">last error {ago(l.last_error_at)}: {shortErr(l.last_error)}</span></>}
                  </p>
                </div>
              )
            })}
            <TodayLine u={u} provider="groq" />
          </section>

          <section>
            <h4>✨ Google Gemini <span className="muted">· free tier · {u.gemini ? 'key set ✓' : 'no key'}</span></h4>
            {gemModels.length === 0 && <p className="muted small">No Gemini calls recorded yet (it's the backup for questions and the first choice for photos).</p>}
            {gemModels.map((l) => (
              <p key={l.key} className="small">
                <b>{l.model}</b> — last OK {ago(l.last_ok_at)}
                {l.last_error && <> · <span className="warn">last error {ago(l.last_error_at)}: {shortErr(l.last_error)}</span></>}
              </p>
            ))}
            <TodayLine u={u} provider="gemini" />
            <p className="small muted">Google doesn't publish free-tier numbers; your exact per-minute and per-day limits are shown in Google AI Studio → Usage.</p>
          </section>

          <section>
            <h4>✍️ Answer checks <span className="muted">· protects your free AI quota</span></h4>
            <Meter label="You today" value={u.checks_you} max={u.check_limit} sub={`${u.checks_you} / ${u.check_limit}`} />
            <Meter label="Everyone today" value={u.checks_all} max={u.check_global_limit} sub={`${u.checks_all} / ${u.check_global_limit}`} />
            <p className="small muted">Resets daily at 5:30 am IST. Failed checks are not counted.</p>
          </section>

          <section>
            <h4>▲ Vercel <span className="muted">· Hobby plan</span></h4>
            <p className="small">Bandwidth {VERCEL_HOBBY.bandwidthGB} GB / month — this app uses a tiny fraction. Exact usage: Vercel → your project → <b>Usage</b>.</p>
          </section>

          <div className="lb-foot">
            <span className="muted small">Updated {ago(u.generated_at)} · counts only, no keys are ever sent to the browser</span>
            <button className="btn small" onClick={() => load(true)}>↻ Refresh</button>
          </div>
        </div>
      )}
    </div>
  )
}

function TodayLine({ u, provider }) {
  const q = sumToday(u, provider, ['questions']), c = sumToday(u, provider, ['check']), i = sumToday(u, provider, ['check-image'])
  const all = sumToday(u, provider)
  if (!all.calls) return <p className="small muted">Today: no calls yet.</p>
  return (
    <p className="small">Today: <b>{all.calls}</b> calls ({q.calls} questions · {c.calls} text checks · {i.calls} photo checks)
      {all.errors > 0 && <> · <span className="warn">{all.errors} failed</span></>} · {all.tokens.toLocaleString()} tokens</p>
  )
}
