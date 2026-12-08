import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { listPassages, SOURCES, HINDU_SECTIONS } from '../lib/supabase.js'
import { useProgress } from '../lib/progress.js'
import PassageCard from '../components/PassageCard.jsx'

const DIFFS = ['any', 'easy', 'medium', 'hard']
const ABOUT = {
  all: 'Everything: short Hindu editorials plus long-form essays split into exam-sized parts.',
  hindu: 'Hindu editorials & opinion pieces – 400-1,200 words, ideal for daily timed RC practice.',
  'the-guardian': 'The Guardian Long Read – 4,000-6,000-word reported essays, split into ~750-word parts.',
  aeon: 'Aeon essays – ideas, philosophy, science & society. Dense CAT-style prose in ~750-word parts.',
}

export default function Library() {
  const progress = useProgress()
  const practised = new Set(progress.attempts.map((a) => a.passageId))
  const [params, setParams] = useSearchParams()
  const source = SOURCES.some((s) => s.id === params.get('source')) ? params.get('source') : 'all'
  const cat = params.get('cat') || 'all'
  const [diff, setDiff] = useState('any')
  const [q, setQ] = useState('')
  const [items, setItems] = useState(null)
  const [err, setErr] = useState(null)

  const pick = (next) => setParams(Object.fromEntries(Object.entries({ source, cat, ...next }).filter(([, v]) => v && v !== 'all')), { replace: true })

  useEffect(() => {
    const t = setTimeout(() => {
      setItems(null); setErr(null)
      listPassages({ source, category: source === 'hindu' ? cat : 'all', search: q.trim(), limit: 100 }).then(setItems).catch((e) => setErr(e.message))
    }, 250)
    return () => clearTimeout(t)
  }, [source, cat, q])

  const shown = items?.filter((p) => diff === 'any' || p.difficulty === diff || (p.part_count && !p.difficulty))

  return (
    <div className="stack">
      <h1>Passage library</h1>
      <div className="srctabs" role="tablist">
        {SOURCES.map((s) => (
          <button key={s.id} role="tab" aria-selected={source === s.id} className={`srctab src-${s.id} ${source === s.id ? 'on' : ''}`}
            onClick={() => pick({ source: s.id, cat: 'all' })}>{s.label}</button>
        ))}
      </div>
      <p className="muted small">{ABOUT[source]}</p>
      <div className="filters">
        {source === 'hindu'
          ? <div className="chips">{HINDU_SECTIONS.map((c) => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => pick({ cat: c })}>{c === 'all' ? 'All sections' : c}</button>)}</div>
          : <div />}
        <div className="filter-right">
          <select value={diff} onChange={(e) => setDiff(e.target.value)}>{DIFFS.map((d) => <option key={d} value={d}>{d === 'any' ? 'Any difficulty' : d}</option>)}</select>
          <input placeholder="Search titles…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {err && <div className="card error">{err}</div>}
      {!items && !err && <div className="muted">Loading…</div>}
      {shown?.length === 0 && <div className="card muted">No passages here yet. New essays arrive with the 6-hourly update.</div>}
      <div className="grid">{shown?.map((p) => <PassageCard key={p.id} p={p} done={practised.has(p.id)} />)}</div>
    </div>
  )
}
