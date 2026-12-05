import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listPassages } from '../lib/supabase.js'
import { useProgress, stats } from '../lib/progress.js'
import PassageCard, { Badges } from '../components/PassageCard.jsx'

export default function Home() {
  const progress = useProgress()
  const s = stats(progress)
  const [items, setItems] = useState(null)
  const [err, setErr] = useState(null)

  useEffect(() => { listPassages({ limit: 12 }).then(setItems).catch((e) => setErr(e.message)) }, [])

  const practised = new Set(progress.attempts.map((a) => a.passageId))
  const today = items?.find((p) => p.category === 'editorial' && !practised.has(p.id)) || items?.[0]

  return (
    <div className="stack">
      <section className="hero">
        <div>
          <p className="eyebrow">Daily verbal ability practice</p>
          <h1>Read one editorial a day.<br />Think like an examiner.</h1>
          <p className="muted">Fresh passages from The Hindu every 6 hours, with CAT/bank-exam style questions, vocabulary, cloze tests and para-jumbles.</p>
        </div>
        <div className="statgrid">
          <Stat label="Day streak" value={`🔥 ${s.streak}`} />
          <Stat label="Passages read" value={s.passagesRead} />
          <Stat label="RC accuracy" value={s.rcAccuracy != null ? `${s.rcAccuracy}%` : '—'} />
          <Stat label="Avg reading speed" value={s.avgWpm ? `${s.avgWpm} wpm` : '—'} />
        </div>
      </section>

      {err && <div className="card error">Could not load passages: {err}</div>}

      {today && (
        <section className="today card">
          <p className="eyebrow">Today's pick</p>
          <Badges p={today} />
          <h2>{today.title}</h2>
          <p className="muted">{today.description}</p>
          <Link className="btn primary" to={`/passage/${today.id}`}>Start reading →</Link>
        </section>
      )}

      <section className="row3">
        <Link to="/vocab" className="card tile"><h3>🧠 Word Bank</h3><p className="muted">{s.words} words saved · {s.due} due for review</p></Link>
        <Link to="/library" className="card tile"><h3>📚 All passages</h3><p className="muted">Editorials, opinion, science & environment</p></Link>
        <Link to="/progress" className="card tile"><h3>📈 Weak areas</h3><p className="muted">See accuracy by question type</p></Link>
      </section>

      <section>
        <div className="section-head"><h2>Latest passages</h2><Link to="/library">View all →</Link></div>
        {!items && !err && <div className="muted">Loading…</div>}
        <div className="grid">{items?.slice(0, 6).map((p) => <PassageCard key={p.id} p={p} done={practised.has(p.id)} />)}</div>
      </section>
    </div>
  )
}

function Stat({ label, value }) {
  return <div className="stat"><div className="stat-v">{value}</div><div className="stat-l">{label}</div></div>
}
