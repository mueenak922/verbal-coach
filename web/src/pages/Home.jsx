import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listPassages } from '../lib/supabase.js'
import { useProgress, stats } from '../lib/progress.js'
import PassageCard, { Badges } from '../components/PassageCard.jsx'

export default function Home() {
  const progress = useProgress()
  const s = stats(progress)
  const [items, setItems] = useState(null)
  const [essays, setEssays] = useState(null)
  const [err, setErr] = useState(null)

  useEffect(() => {
    listPassages({ source: 'hindu', limit: 12 }).then(setItems).catch((e) => setErr(e.message))
    Promise.all([listPassages({ source: 'the-guardian', limit: 3 }), listPassages({ source: 'aeon', limit: 3 })])
      .then(([g, a]) => setEssays([...g, ...a].sort((x, y) => new Date(y.published_at) - new Date(x.published_at)).slice(0, 3)))
      .catch(() => setEssays([]))
  }, [])

  const practised = new Set(progress.attempts.map((a) => a.passageId))
  const today = items?.find((p) => p.category === 'editorial' && !practised.has(p.id)) || items?.[0]

  return (
    <div className="stack">
      <section className="hero">
        <div>
          <p className="eyebrow">Daily verbal ability practice</p>
          <h1>Read one editorial a day.<br />Think like an examiner.</h1>
          <p className="muted">Fresh Hindu editorials plus long reads from The Guardian and Aeon, updated every 6 hours, with CAT/bank-exam style questions, vocabulary, cloze tests and para-jumbles.</p>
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
        <Link to="/library" className="card tile"><h3>📚 All passages</h3><p className="muted">Hindu · The Guardian · Aeon</p></Link>
        <Link to="/progress" className="card tile"><h3>📈 Weak areas</h3><p className="muted">See accuracy by question type</p></Link>
      </section>

      {essays?.length > 0 && (
        <section>
          <div className="section-head">
            <h2>📜 Long reads</h2>
            <span className="srclinks"><Link to="/library?source=the-guardian">The Guardian →</Link><Link to="/library?source=aeon">Aeon →</Link></span>
          </div>
          <p className="muted small">Full essays split into ~750-word parts. Each part has its own questions, so you can practise one a day.</p>
          <div className="grid">{essays.map((p) => <PassageCard key={p.id} p={p} />)}</div>
        </section>
      )}

      <section>
        <div className="section-head"><h2>Latest from Hindu</h2><Link to="/library?source=hindu">View all →</Link></div>
        {!items && !err && <div className="muted">Loading…</div>}
        <div className="grid">{items?.slice(0, 6).map((p) => <PassageCard key={p.id} p={p} done={practised.has(p.id)} />)}</div>
      </section>
    </div>
  )
}

function Stat({ label, value }) {
  return <div className="stat"><div className="stat-v">{value}</div><div className="stat-l">{label}</div></div>
}
