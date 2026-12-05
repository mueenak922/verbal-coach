import { Link } from 'react-router-dom'
import { useProgress, stats, resetAll } from '../lib/progress.js'
import { typeLabel } from '../components/Quiz.jsx'

const KIND = { rc: 'RC questions', cloze: 'Cloze', jumble: 'Para-jumble' }

export default function Progress() {
  const progress = useProgress()
  const s = stats(progress)
  const types = Object.entries(s.byType).map(([t, [c, n]]) => ({ t, pct: Math.round((c / n) * 100), c, n })).sort((a, b) => a.pct - b.pct)

  return (
    <div className="stack">
      <h1>Your progress</h1>
      <div className="statgrid wide">
        <div className="stat"><div className="stat-v">🔥 {s.streak}</div><div className="stat-l">Day streak</div></div>
        <div className="stat"><div className="stat-v">{s.passagesRead}</div><div className="stat-l">Passages read</div></div>
        <div className="stat"><div className="stat-v">{s.rcAccuracy != null ? `${s.rcAccuracy}%` : '—'}</div><div className="stat-l">RC accuracy ({s.rcQuestions} Qs)</div></div>
        <div className="stat"><div className="stat-v">{s.avgWpm ? s.avgWpm : '—'}</div><div className="stat-l">Avg words / min</div></div>
        <div className="stat"><div className="stat-v">{s.words}</div><div className="stat-l">Words saved</div></div>
      </div>

      <section className="card">
        <h2>Accuracy by question type</h2>
        {types.length === 0 ? <p className="muted">Answer some RC questions to see your strong and weak areas.</p> : (
          <div className="bars">
            {types.map(({ t, pct, c, n }) => (
              <div key={t} className="bar-row">
                <span className="bar-l">{typeLabel(t)}</span>
                <div className="bar"><div className={`bar-fill ${pct < 50 ? 'low' : pct < 75 ? 'mid' : 'high'}`} style={{ width: `${pct}%` }} /></div>
                <span className="bar-v">{pct}% <span className="muted">({c}/{n})</span></span>
              </div>
            ))}
            {types[0]?.pct < 75 && <p className="tip">🎯 Focus area: <b>{typeLabel(types[0].t)}</b> questions. Before answering, go back to the passage and find the exact sentence that supports your choice.</p>}
          </div>
        )}
      </section>

      <section className="card">
        <h2>Recent activity</h2>
        {progress.attempts.length === 0 ? <p className="muted">No attempts yet. <Link to="/library">Pick a passage →</Link></p> : (
          <table>
            <thead><tr><th>Date</th><th>Passage</th><th>Drill</th><th>Score</th></tr></thead>
            <tbody>
              {progress.attempts.slice(0, 30).map((a) => (
                <tr key={a.id}>
                  <td>{new Date(a.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td>
                  <td><Link to={`/passage/${a.passageId}`}>{a.title}</Link></td>
                  <td>{KIND[a.kind]}</td>
                  <td>{a.score}/{a.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <button className="btn subtle" onClick={() => confirm('Erase all progress and saved words on this device?') && resetAll()}>Reset all progress</button>
    </div>
  )
}
