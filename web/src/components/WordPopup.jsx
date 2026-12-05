import { useEffect, useState } from 'react'
import { addWord, useProgress } from '../lib/progress.js'

/** Shows a dictionary definition (free dictionaryapi.dev) + AI meaning if available. */
export default function WordPopup({ word, sentence, aiEntry, onClose }) {
  const progress = useProgress()
  const [dict, setDict] = useState(null)
  const [status, setStatus] = useState('loading')
  const saved = !!progress.words[word.toLowerCase()]

  useEffect(() => {
    let alive = true
    setStatus('loading')
    fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (alive) { setDict(d[0]); setStatus('ok') } })
      .catch(() => alive && setStatus('none'))
    return () => { alive = false }
  }, [word])

  const meanings = dict?.meanings?.slice(0, 2) || []
  const firstDef = meanings[0]?.definitions?.[0]?.definition
  const synonyms = [...new Set([...(aiEntry?.synonyms || []), ...meanings.flatMap((m) => m.synonyms || [])])].slice(0, 6)

  const save = () => addWord({
    word,
    pos: aiEntry?.pos || meanings[0]?.partOfSpeech || '',
    meaning: aiEntry?.meaning || firstDef || '',
    usage: aiEntry?.usage || sentence || '',
    synonyms,
    antonyms: aiEntry?.antonyms || [],
  })

  return (
    <div className="popup-backdrop" onClick={onClose}>
      <div className="popup" onClick={(e) => e.stopPropagation()}>
        <div className="popup-head">
          <div>
            <h3>{word}</h3>
            {dict?.phonetic && <span className="muted">{dict.phonetic}</span>}
          </div>
          <button className="icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {aiEntry && (
          <div className="ai-meaning">
            <span className="badge">in this passage</span> <i>{aiEntry.pos}</i> — {aiEntry.meaning}
          </div>
        )}
        {status === 'loading' && <p className="muted">Looking up…</p>}
        {status === 'none' && !aiEntry && <p className="muted">No dictionary entry found.</p>}
        {meanings.map((m, i) => (
          <div key={i} className="def">
            <i>{m.partOfSpeech}</i>
            <ol>{m.definitions.slice(0, 2).map((d, j) => <li key={j}>{d.definition}{d.example && <div className="muted ex">“{d.example}”</div>}</li>)}</ol>
          </div>
        ))}
        {synonyms.length > 0 && <p className="syn"><b>Synonyms:</b> {synonyms.join(', ')}</p>}
        {sentence && <p className="usage">“{sentence}”</p>}
        <button className={`btn ${saved ? '' : 'primary'}`} disabled={saved} onClick={save}>{saved ? '✓ In word bank' : '+ Save to word bank'}</button>
      </div>
    </div>
  )
}
