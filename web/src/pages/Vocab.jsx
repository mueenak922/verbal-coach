import { useMemo, useState } from 'react'
import { useProgress, dueWords, reviewWord, removeWord } from '../lib/progress.js'

export default function Vocab() {
  const progress = useProgress()
  const all = Object.values(progress.words).sort((a, b) => b.added - a.added)
  const due = dueWords(progress)
  const [mode, setMode] = useState(due.length ? 'review' : 'list')
  const [q, setQ] = useState('')

  return (
    <div className="stack">
      <div className="section-head">
        <h1>Word bank</h1>
        <div className="tabs small">
          <button className={mode === 'review' ? 'on' : ''} onClick={() => setMode('review')}>Flashcards ({due.length} due)</button>
          <button className={mode === 'list' ? 'on' : ''} onClick={() => setMode('list')}>All words ({all.length})</button>
        </div>
      </div>
      {all.length === 0 && <div className="card muted">Your word bank is empty. Open any passage and tap a word (or use the Vocabulary tab) to save words here.</div>}
      {mode === 'review' && all.length > 0 && <Flashcards due={due} />}
      {mode === 'list' && all.length > 0 && (
        <>
          <input placeholder="Search words…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="grid">
            {all.filter((w) => w.word.includes(q.toLowerCase())).map((w) => (
              <div key={w.word} className="card vcard">
                <div className="section-head"><h3>{w.word} <i className="muted small">{w.pos}</i></h3>
                  <button className="icon" onClick={() => removeWord(w.word)} title="Remove">🗑</button></div>
                <p>{w.meaning}</p>
                {w.usage && <p className="usage">“{w.usage}”</p>}
                {w.synonyms?.length > 0 && <p className="small"><b>Syn:</b> {w.synonyms.join(', ')}</p>}
                <p className="small muted">Box {w.box}/5 · next review {w.due <= Date.now() ? 'now' : new Date(w.due).toLocaleDateString('en-IN')}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function Flashcards({ due }) {
  // Snapshot the queue so cards don't jump while reviewing
  const queue = useMemo(() => due.map((w) => w.word), []) // eslint-disable-line
  const progress = useProgress()
  const [i, setI] = useState(0)
  const [flip, setFlip] = useState(false)

  if (queue.length === 0 || i >= queue.length) {
    return <div className="card center"><h2>🎉 All caught up!</h2><p className="muted">Come back tomorrow — words reappear at increasing intervals (1, 3, 7, 14, 30 days) as you learn them.</p></div>
  }
  const w = progress.words[queue[i]]
  if (!w) return <button className="btn" onClick={() => setI(i + 1)}>Skip removed word →</button>
  const answer = (knew) => { reviewWord(w.word, knew); setFlip(false); setI(i + 1) }
  const blanked = w.usage ? w.usage.replace(new RegExp(w.word.slice(0, Math.max(4, w.word.length - 2)) + '\\w*', 'ig'), '_____') : null

  return (
    <div className="flash-wrap">
      <div className="muted center">Card {i + 1} of {queue.length}</div>
      <div className={`flash card ${flip ? 'flipped' : ''}`} onClick={() => setFlip(true)}>
        {!flip ? (
          <>
            <h2>{w.word}</h2>
            {blanked && <p className="usage">“{blanked}”</p>}
            <p className="muted">Recall the meaning, then tap to reveal</p>
          </>
        ) : (
          <>
            <h2>{w.word} <i className="muted small">{w.pos}</i></h2>
            <p className="big-meaning">{w.meaning}</p>
            {w.synonyms?.length > 0 && <p><b>Synonyms:</b> {w.synonyms.join(', ')}</p>}
            {w.usage && <p className="usage">“{w.usage}”</p>}
          </>
        )}
      </div>
      {flip && (
        <div className="btnrow center">
          <button className="btn bad" onClick={() => answer(false)}>✗ Didn't know</button>
          <button className="btn good" onClick={() => answer(true)}>✓ Knew it</button>
        </div>
      )}
    </div>
  )
}
