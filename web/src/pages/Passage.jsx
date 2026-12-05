import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getPassage, generateQuestions, getAiStatus } from '../lib/supabase.js'
import { recordRead, addWord, useProgress } from '../lib/progress.js'
import { sentences } from '../lib/drills.js'
import { Badges, fmtDate } from '../components/PassageCard.jsx'
import WordPopup from '../components/WordPopup.jsx'
import Quiz from '../components/Quiz.jsx'
import { Cloze, Jumble } from '../components/Drills.jsx'

const TABS = [
  ['read', '📖 Read'],
  ['rc', '❓ RC Questions'],
  ['vocab', '🔤 Vocabulary'],
  ['cloze', '✏️ Cloze'],
  ['jumble', '🔀 Para-jumble'],
]

export default function Passage() {
  const { id } = useParams()
  const [p, setP] = useState(null)
  const [err, setErr] = useState(null)
  const [tab, setTab] = useState('read')

  const load = () => getPassage(id).then(setP).catch((e) => setErr(e.message))
  useEffect(() => { setP(null); setTab('read'); load() }, [id]) // eslint-disable-line

  if (err) return <div className="card error">{err}</div>
  if (!p) return <div className="muted">Loading passage…</div>

  return (
    <div className="stack">
      <Link to="/library" className="muted">← All passages</Link>
      <div>
        <Badges p={p} />
        <h1 className="ptitle">{p.title}</h1>
        <p className="muted">{p.source} · {fmtDate(p.published_at)} · <a href={p.url} target="_blank" rel="noreferrer">Original article ↗</a></p>
      </div>
      <div className="tabs">
        {TABS.map(([k, label]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {tab === 'read' && <Reader p={p} onDone={() => setTab('rc')} />}
      {tab === 'rc' && (
        <div className="split">
          <aside className="side-passage"><PassageText p={p} /></aside>
          <div>{p.ai_status === 'done' && p.questions?.length ? <Quiz passage={p} /> : <NeedsAI p={p} reload={load} />}</div>
        </div>
      )}
      {tab === 'vocab' && <VocabList p={p} reload={load} />}
      {tab === 'cloze' && <Cloze passage={p} />}
      {tab === 'jumble' && <Jumble passage={p} />}
    </div>
  )
}

/** Passage text where every word is tappable for a dictionary lookup. */
function PassageText({ p, highlight = false }) {
  const [sel, setSel] = useState(null)
  const vocabMap = useMemo(() => {
    const m = {}; (p.vocab || []).forEach((v) => { m[v.word.toLowerCase()] = v }); return m
  }, [p.vocab])
  const findAi = (w) => vocabMap[w] || Object.values(vocabMap).find((v) => v.word.length > 4 && w.startsWith(v.word.toLowerCase().slice(0, -1)))

  const paragraphs = p.body.split(/\n\n+/)
  return (
    <div className="ptext">
      {paragraphs.map((para, pi) => (
        <p key={pi}>
          {para.split(/(\s+)/).map((tok, ti) => {
            const clean = tok.replace(/[’']s\b.*$/i, '').replace(/[^A-Za-z-]/g, '').replace(/^-+|-+$/g, '')
            if (!clean || /^\s+$/.test(tok)) return tok
            const ai = highlight && findAi(clean.toLowerCase())
            return (
              <span key={ti} className={`w ${ai ? 'hl' : ''}`}
                onClick={() => setSel({ word: clean, sentence: sentences(para).find((s) => s.includes(clean)), ai: findAi(clean.toLowerCase()) })}>
                {tok}
              </span>
            )
          })}
        </p>
      ))}
      {sel && <WordPopup word={sel.word} sentence={sel.sentence} aiEntry={sel.ai} onClose={() => setSel(null)} />}
    </div>
  )
}

function Reader({ p, onDone }) {
  const progress = useProgress()
  const [start, setStart] = useState(null)
  const [now, setNow] = useState(Date.now())
  const [result, setResult] = useState(progress.reads[p.id]?.wpm || null)
  const [highlight, setHighlight] = useState(false)

  useEffect(() => {
    if (!start) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [start])

  const secs = start ? Math.floor((now - start) / 1000) : 0
  const finish = () => {
    const wpm = Math.round(p.word_count / Math.max((Date.now() - start) / 60000, 0.25))
    setResult(wpm); setStart(null); recordRead(p, wpm)
  }

  return (
    <div className="stack">
      <div className="readbar card">
        {!start && <button className="btn primary" onClick={() => { setStart(Date.now()); setNow(Date.now()) }}>⏱ Start timed reading</button>}
        {start && <><span className="timer">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span><button className="btn primary" onClick={finish}>I've finished reading</button></>}
        {result && !start && <span className="wpm">Your speed: <b>{result} wpm</b> {result < 180 ? '· aim for 200–250' : result > 400 ? '· slow down for accuracy' : '· great pace'}</span>}
        <label className="toggle"><input type="checkbox" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} disabled={!p.vocab?.length} /> Highlight key vocabulary</label>
      </div>
      <p className="tip">💡 Tap any word to see its meaning and save it to your word bank. While reading, ask: <i>What is the author's main claim? What evidence is given? What is the tone?</i></p>
      <article className="card reading"><PassageText p={p} highlight={highlight} /></article>
      <button className="btn primary wide" onClick={onDone}>Answer the questions →</button>
    </div>
  )
}

function NeedsAI({ p, reload }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(p.ai_status === 'failed' ? `AI generation failed earlier: ${p.ai_error || ''}` : null)
  const [ai, setAi] = useState(null)
  useEffect(() => { getAiStatus().then(setAi) }, [])
  const none = ai && !ai.groq && !ai.gemini
  const run = async () => {
    setBusy(true); setMsg(null)
    try { await generateQuestions(p.id); await reload() } catch (e) { setMsg(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="card stack">
      <h3>Questions aren't ready for this passage yet</h3>
      <p className="muted">New passages get AI-generated questions automatically every 6 hours. You can also generate them now (takes ~15 seconds).</p>
      {ai && (
        <div className="providers">
          <span className={`prov ${ai.groq ? 'on' : ''}`}>{ai.groq ? '●' : '○'} Groq</span>
          <span className={`prov ${ai.gemini ? 'on' : ''}`}>{ai.gemini ? '●' : '○'} Gemini</span>
          {ai.order?.length > 1 && <span className="muted small">{ai.order[0]} first, {ai.order[1]} as backup</span>}
        </div>
      )}
      {none && <p className="tip">No AI key yet. Add <code>GROQ_API_KEY</code> and/or <code>GEMINI_API_KEY</code> in Supabase → Edge Functions → Secrets.</p>}
      <button className="btn primary" onClick={run} disabled={busy || none}>{busy ? 'Generating questions…' : '✨ Generate questions now'}</button>
      {msg && <p className="error">{msg}</p>}
      <p className="muted">Meanwhile, try the <b>Cloze</b> and <b>Para-jumble</b> tabs — they work on every passage.</p>
    </div>
  )
}

function VocabList({ p, reload }) {
  const progress = useProgress()
  if (!p.vocab?.length) return <NeedsAI p={p} reload={reload} />
  const addAll = () => p.vocab.forEach((v) => addWord(v))
  return (
    <div className="stack">
      <div className="section-head"><p className="muted">Exam-worthy words picked from this passage.</p><button className="btn" onClick={addAll}>+ Save all to word bank</button></div>
      <div className="grid">
        {p.vocab.map((v) => {
          const saved = !!progress.words[v.word.toLowerCase()]
          return (
            <div key={v.word} className="card vcard">
              <div className="section-head"><h3>{v.word} <i className="muted small">{v.pos}</i></h3>
                <button className="icon" disabled={saved} onClick={() => addWord(v)} title="Save">{saved ? '✓' : '+'}</button></div>
              <p>{v.meaning}</p>
              {v.usage && <p className="usage">“{v.usage}”</p>}
              {v.synonyms?.length > 0 && <p className="small"><b>Syn:</b> {v.synonyms.join(', ')}</p>}
              {v.antonyms?.length > 0 && <p className="small"><b>Ant:</b> {v.antonyms.join(', ')}</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
