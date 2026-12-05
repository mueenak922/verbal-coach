import { useMemo, useState } from 'react'
import { makeCloze, makeJumble } from '../lib/drills.js'
import { recordAttempt } from '../lib/progress.js'

export function Cloze({ passage }) {
  const [seed, setSeed] = useState(() => (passage.id * 0.137) % 1)
  const cz = useMemo(() => makeCloze(passage.body, 6, seed), [passage.body, seed])
  const [picks, setPicks] = useState({})
  const [checked, setChecked] = useState(false)
  const score = cz.answers.reduce((n, a, i) => n + (picks[i] === a ? 1 : 0), 0)

  const check = () => { setChecked(true); recordAttempt({ passage, kind: 'cloze', score, total: cz.answers.length }) }
  const next = () => { setSeed(Math.random()); setPicks({}); setChecked(false) }

  return (
    <div className="stack">
      <p className="muted">Fill each blank with the most suitable word from the word bank. Two extra words are distractors.</p>
      <div className="wordbank">{cz.bank.map((w, i) => <span key={i} className={`chip ${Object.values(picks).includes(w) ? 'used' : ''}`}>{w}</span>)}</div>
      <div className="card cloze-text">
        {cz.parts.map((p, i) => typeof p === 'string' ? <span key={i}>{p}</span> : (
          <select key={i} value={picks[p.blank] || ''} disabled={checked}
            className={checked ? (picks[p.blank] === cz.answers[p.blank] ? 'right' : 'bad') : ''}
            onChange={(e) => setPicks({ ...picks, [p.blank]: e.target.value })}>
            <option value="">({p.blank + 1}) ______</option>
            {cz.bank.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        ))}
      </div>
      {checked && (
        <div className="card">
          <b>Score: {score}/{cz.answers.length}</b>
          <ol className="answers">{cz.answers.map((a, i) => <li key={i} className={picks[i] === a ? 'ok' : 'bad'}>{a}{picks[i] !== a && picks[i] && <span className="muted"> (you chose “{picks[i]}”)</span>}</li>)}</ol>
        </div>
      )}
      <div className="btnrow">
        {!checked ? <button className="btn primary" onClick={check} disabled={Object.keys(picks).length < cz.answers.length}>Check answers</button>
          : <button className="btn primary" onClick={next}>New cloze from this passage ↻</button>}
      </div>
    </div>
  )
}

export function Jumble({ passage }) {
  const [seed, setSeed] = useState(() => (passage.id * 0.311) % 1)
  const items = useMemo(() => makeJumble(passage.body, seed), [passage.body, seed])
  const [order, setOrder] = useState([])
  const [checked, setChecked] = useState(false)
  const correctSeq = [...items].sort((a, b) => a.order - b.order).map((s) => s.label).join('')
  const userSeq = order.join('')
  const ok = userSeq === correctSeq

  const tap = (label) => { if (!checked && !order.includes(label)) setOrder([...order, label]) }
  const check = () => { setChecked(true); recordAttempt({ passage, kind: 'jumble', score: ok ? 1 : 0, total: 1 }) }
  const next = () => { setSeed(Math.random()); setOrder([]); setChecked(false) }

  return (
    <div className="stack">
      <p className="muted">These sentences are from the passage but jumbled. Tap them in the order that forms a coherent paragraph. Look for pronouns, connectors (“however”, “thus”) and the opening statement.</p>
      <div className="jumble">
        {items.map((s) => (
          <button key={s.label} className={`jitem ${order.includes(s.label) ? 'picked' : ''}`} onClick={() => tap(s.label)}>
            <span className="letter">{s.label}</span>
            <span>{s.text}</span>
            {order.includes(s.label) && <span className="pos">{order.indexOf(s.label) + 1}</span>}
          </button>
        ))}
      </div>
      <div className="seq">Your order: <b>{userSeq || '—'}</b></div>
      {checked && (
        <div className={`card ${ok ? 'goodbox' : 'badbox'}`}>
          {ok ? '✓ Correct! ' : '✗ Not quite. '} Correct order: <b>{correctSeq}</b>
          <p className="muted">{[...items].sort((a, b) => a.order - b.order).map((s) => s.text).join(' ')}</p>
        </div>
      )}
      <div className="btnrow">
        {!checked && <button className="btn" onClick={() => setOrder([])} disabled={!order.length}>Reset</button>}
        {!checked ? <button className="btn primary" onClick={check} disabled={order.length < items.length}>Check order</button>
          : <button className="btn primary" onClick={next}>Another jumble ↻</button>}
      </div>
    </div>
  )
}
