import { Link } from 'react-router-dom'
import { readingMinutes } from '../lib/drills.js'

export const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''

export function Badges({ p }) {
  return (
    <div className="badges">
      <span className={`badge cat-${p.category}`}>{p.category}</span>
      {p.difficulty && <span className={`badge diff-${p.difficulty}`}>{p.difficulty}</span>}
      <span className="muted">{p.word_count} words · {readingMinutes(p.word_count)} min</span>
    </div>
  )
}

export default function PassageCard({ p, done }) {
  return (
    <Link to={`/passage/${p.id}`} className="pcard">
      <Badges p={p} />
      <h3>{p.title}</h3>
      {p.description && <p className="muted clamp">{p.description}</p>}
      <div className="pcard-foot">
        <span className="muted">{fmtDate(p.published_at)}</span>
        {done ? <span className="ok">✓ Practised</span> : p.ai_status === 'done' ? <span className="accent">6 questions ready</span> : <span className="muted">Drills ready</span>}
      </div>
    </Link>
  )
}
