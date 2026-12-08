import { Link } from 'react-router-dom'
import { readingMinutes } from '../lib/drills.js'
import { isEssay, sourceId, sourceLabel } from '../lib/supabase.js'
import { useProgress } from '../lib/progress.js'

export const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''
export const fmtNum = (n) => (n || 0).toLocaleString('en-IN')

/** Category badges. On cards (whole=true) essays show whole-essay length; on a part page, the part's length. */
export function Badges({ p, whole = false }) {
  const essay = isEssay(p)
  const words = essay && whole ? p.essay_words : p.word_count
  return (
    <div className="badges">
      <span className={`badge src src-${sourceId(p)}`}>{sourceLabel(p)}</span>
      {!essay && p.category && <span className={`badge cat-${p.category}`}>{p.category}</span>}
      {essay && <span className="badge essay-badge">{whole ? `Long read · ${p.part_count} parts` : `Part ${p.part} of ${p.part_count}`}</span>}
      {p.difficulty && !(essay && whole) && <span className={`badge diff-${p.difficulty}`}>{p.difficulty}</span>}
      <span className="muted">{fmtNum(words)} words · {readingMinutes(words)} min</span>
    </div>
  )
}

export default function PassageCard({ p, done }) {
  const progress = useProgress()
  const essay = isEssay(p)
  const pos = essay ? progress.essays?.[p.essay_url] : null
  return (
    <Link to={`/passage/${p.id}`} className={`pcard ${essay ? 'pcard-essay' : ''}`}>
      <Badges p={p} whole />
      <h3>{p.title}</h3>
      {p.author && <p className="byline">By {p.author}</p>}
      {p.description && <p className="muted clamp">{p.description}</p>}
      <div className="pcard-foot">
        <span className="muted">{fmtDate(p.published_at)}</span>
        {essay
          ? (pos ? <span className="accent">▶ Continue · Part {pos.part}/{p.part_count}</span> : <span className="accent">Start Part 1 →</span>)
          : done ? <span className="ok">✓ Practised</span> : p.ai_status === 'done' ? <span className="accent">6 questions ready</span> : <span className="muted">Drills ready</span>}
      </div>
    </Link>
  )
}
