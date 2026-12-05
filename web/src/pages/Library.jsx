import { useEffect, useState } from 'react'
import { listPassages } from '../lib/supabase.js'
import { useProgress } from '../lib/progress.js'
import PassageCard from '../components/PassageCard.jsx'

const CATS = ['all', 'editorial', 'opinion', 'op-ed', 'science', 'environment']
const DIFFS = ['any', 'easy', 'medium', 'hard']

export default function Library() {
  const progress = useProgress()
  const practised = new Set(progress.attempts.map((a) => a.passageId))
  const [cat, setCat] = useState('all')
  const [diff, setDiff] = useState('any')
  const [q, setQ] = useState('')
  const [items, setItems] = useState(null)
  const [err, setErr] = useState(null)

  useEffect(() => {
    const t = setTimeout(() => {
      setItems(null)
      listPassages({ category: cat, search: q.trim(), limit: 100 }).then(setItems).catch((e) => setErr(e.message))
    }, 250)
    return () => clearTimeout(t)
  }, [cat, q])

  const shown = items?.filter((p) => diff === 'any' || p.difficulty === diff)

  return (
    <div className="stack">
      <h1>Passage library</h1>
      <div className="filters">
        <div className="chips">{CATS.map((c) => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
        <div className="filter-right">
          <select value={diff} onChange={(e) => setDiff(e.target.value)}>{DIFFS.map((d) => <option key={d} value={d}>{d === 'any' ? 'Any difficulty' : d}</option>)}</select>
          <input placeholder="Search titles…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {err && <div className="card error">{err}</div>}
      {!items && !err && <div className="muted">Loading…</div>}
      {shown?.length === 0 && <div className="card muted">No passages match.</div>}
      <div className="grid">{shown?.map((p) => <PassageCard key={p.id} p={p} done={practised.has(p.id)} />)}</div>
    </div>
  )
}
