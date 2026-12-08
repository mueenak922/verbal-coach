import { useEffect, useMemo, useRef, useState } from 'react'
import { checkAnswer, describeModel } from '../lib/supabase.js'
import { recordWriting } from '../lib/progress.js'
import { sentences } from '../lib/drills.js'
import { EXERCISES, copiedShare, countWords, compressImage, SpeechRecognitionImpl } from '../lib/activeReading.js'

/**
 * ✍️ Active reading: write (type / photo / speak) what the passage means, then the AI marks it.
 * props: p = passage row, pt = passage with part in the title (for progress), hasNext = essay has a next part,
 *        renderPassage = () => passage text element (with tap-to-define)
 */
export default function ActiveReading({ p, pt, hasNext, renderPassage }) {
  const [ex, setEx] = useState('gist')
  const [mode, setMode] = useState('type')        // type | photo | speak
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState(null)        // { dataUrl, kb }
  const [sentence, setSentence] = useState('')
  const [hidePassage, setHidePassage] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [res, setRes] = useState(null)
  const resultRef = useRef(null)

  const exDef = EXERCISES.find((e) => e.id === ex)
  const hardSentences = useMemo(
    () => sentences(p.body).filter((s) => countWords(s) >= 18 && countWords(s) <= 80).slice(0, 40),
    [p.body],
  )
  useEffect(() => { setRes(null); setErr(null) }, [ex])
  useEffect(() => { if (ex === 'explain' && !sentence && hardSentences.length) setSentence(hardSentences[0]) }, [ex, sentence, hardSentences])

  const wc = countWords(text)
  const target = exDef.target?.(p.word_count || 700)
  const copied = useMemo(() => (text.length > 40 ? copiedShare(text, p.body) : 0), [text, p.body])
  const canSubmit = !busy && (mode === 'photo' ? !!photo : wc >= 3) && (ex !== 'explain' || !!sentence)

  async function submit() {
    setBusy(true); setErr(null); setRes(null)
    try {
      const r = await checkAnswer({
        id: p.id, exercise: ex, sentence: ex === 'explain' ? sentence : undefined,
        answer: mode === 'photo' ? undefined : text, image: mode === 'photo' ? photo?.dataUrl : undefined,
      })
      const answerText = mode === 'photo' ? r.transcript || '' : text
      setRes({ ...r, mode, copied: answerText.length > 40 ? copiedShare(answerText, p.body) : 0 })
      if (r.legible !== false) recordWriting({ passage: pt, exercise: ex, score: r.score, mode })
      window.dispatchEvent(new Event('vc-usage-refresh'))
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    } catch (e) {
      setErr(e.message || 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  function fixTranscript() {
    setText(res.transcript || ''); setPhoto(null); setMode('type'); setRes(null)
  }

  return (
    <div className="split">
      <aside className="side-passage">
        {hidePassage ? (
          <div className="hidden-passage">
            <p className="big">🙈 Passage hidden</p>
            <p className="muted">Writing from memory is harder — and makes the ideas stick much better.</p>
            <button className="btn" onClick={() => setHidePassage(false)}>Show passage</button>
          </div>
        ) : renderPassage()}
      </aside>

      <div className="stack ar">
        <div className="card">
          <div className="ar-head">
            <h3>✍️ Active reading</h3>
            <label className="toggle"><input type="checkbox" checked={hidePassage} onChange={(e) => setHidePassage(e.target.checked)} /> Write from memory</label>
          </div>
          <div className="exchips">
            {EXERCISES.map((e) => {
              const off = e.essayOnly && !hasNext
              return (
                <button key={e.id} className={`exchip ${ex === e.id ? 'on' : ''}`} disabled={off}
                  title={off ? 'Only for long-read essays that have a next part' : e.hint} onClick={() => setEx(e.id)}>
                  {e.icon} {e.label}
                </button>
              )
            })}
          </div>
          <p className="exhint">{exDef.hint}{target && <> <b>Target: {target[0]}–{target[1]} words.</b></>}</p>

          {ex === 'explain' && (
            <div className="sentpick">
              <select value={sentence} onChange={(e) => setSentence(e.target.value)}>
                {hardSentences.map((s, i) => <option key={i} value={s}>{i + 1}. {s.slice(0, 90)}{s.length > 90 ? '…' : ''}</option>)}
              </select>
              {sentence && <blockquote>{sentence}</blockquote>}
            </div>
          )}

          <div className="modetabs" role="tablist">
            <button className={mode === 'type' ? 'on' : ''} onClick={() => setMode('type')}>⌨️ Type</button>
            <button className={mode === 'photo' ? 'on' : ''} onClick={() => setMode('photo')}>📷 Photo of handwriting</button>
            {SpeechRecognitionImpl && <button className={mode === 'speak' ? 'on' : ''} onClick={() => setMode('speak')}>🎙️ Speak</button>}
          </div>

          {mode === 'type' && (
            <TypeBox text={text} setText={setText} wc={wc} target={target} copied={copied} />
          )}
          {mode === 'speak' && (
            <>
              <SpeechBox onText={(t) => setText((cur) => (cur ? cur.trimEnd() + ' ' : '') + t)} />
              <TypeBox text={text} setText={setText} wc={wc} target={target} copied={copied} placeholder="Your spoken words appear here — you can edit them before checking." />
            </>
          )}
          {mode === 'photo' && <PhotoBox photo={photo} setPhoto={setPhoto} setErr={setErr} />}

          {err && <div className="error small-err">⚠️ {err}</div>}
          <div className="ar-actions">
            <button className="btn primary" disabled={!canSubmit} onClick={submit}>
              {busy ? (mode === 'photo' ? '⏳ Reading your handwriting…' : '⏳ Checking…') : '✨ Check with AI'}
            </button>
            {busy && <span className="muted small">{mode === 'photo' ? 'Photos take about 10–20 s' : 'Usually 5–10 s'}</span>}
          </div>
        </div>

        {res && <Result res={res} onRetry={() => setRes(null)} onFix={fixTranscript} refEl={resultRef} />}
      </div>
    </div>
  )
}

function TypeBox({ text, setText, wc, target, copied, placeholder }) {
  const over = target && wc > target[1] * 1.25
  return (
    <div className="typebox">
      <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 3000))} rows={7}
        placeholder={placeholder || 'Write in your own words…'} />
      <div className="typemeta">
        <span className={over ? 'warn' : ''}>{wc} words{target ? ` · target ${target[0]}–${target[1]}` : ''}</span>
        {copied >= 25 && <span className="warn">⚠️ {copied}% copied word-for-word from the passage — rephrase in your own words</span>}
      </div>
    </div>
  )
}

function PhotoBox({ photo, setPhoto, setErr }) {
  const [working, setWorking] = useState(false)
  async function onFile(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setErr(null); setWorking(true)
    try { setPhoto(await compressImage(f)) } catch (x) { setErr(x.message) } finally { setWorking(false) }
  }
  return (
    <div className="photobox">
      {!photo ? (
        <>
          <div className="photobtns">
            <label className="btn primary">
              <input type="file" accept="image/*" capture="environment" onChange={onFile} hidden />📷 Take photo
            </label>
            <label className="btn">
              <input type="file" accept="image/*" onChange={onFile} hidden />🖼️ Choose from gallery
            </label>
          </div>
          {working && <p className="muted small">Preparing photo…</p>}
          <p className="muted small">Tips: write on plain or ruled paper with a dark pen · fill the frame with the page · good light, no shadow over the words. The photo is shrunk on your phone first, checked once, and <b>never stored</b>.</p>
        </>
      ) : (
        <div className="photoprev">
          <img src={photo.dataUrl} alt="Your handwritten answer" />
          <div>
            <p className="small muted">{photo.width}×{photo.height} · {photo.kb} KB</p>
            <button className="btn small" onClick={() => setPhoto(null)}>🔄 Retake / change</button>
          </div>
        </div>
      )}
    </div>
  )
}

function SpeechBox({ onText }) {
  const [on, setOn] = useState(false)
  const recRef = useRef(null)
  useEffect(() => () => recRef.current?.stop(), [])
  function toggle() {
    if (on) { recRef.current?.stop(); return }
    const rec = new SpeechRecognitionImpl()
    rec.lang = 'en-IN'; rec.continuous = true; rec.interimResults = false
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onText(e.results[i][0].transcript.trim())
    }
    rec.onend = () => setOn(false)
    rec.onerror = () => setOn(false)
    recRef.current = rec
    rec.start(); setOn(true)
  }
  return (
    <div className="speechbox">
      <button className={`btn ${on ? 'rec' : ''}`} onClick={toggle}>{on ? '⏹ Stop' : '🎙️ Start speaking'}</button>
      <span className="muted small">{on ? 'Listening… speak your answer clearly.' : 'Uses your browser\'s free speech-to-text (Chrome / Safari).'}</span>
    </div>
  )
}

function Result({ res, onRetry, onFix, refEl }) {
  const m = describeModel(res.ai_model)
  const tone = res.score >= 8 ? 'high' : res.score >= 5 ? 'mid' : 'low'
  return (
    <div className="card result" ref={refEl}>
      {res.mode === 'photo' && (
        <div className="transcript">
          <div className="transcript-head">
            <b>📷 What the AI read from your photo</b>
            <button className="btn small" onClick={onFix}>✏️ Fix & re-check as text</button>
          </div>
          <p>{res.transcript || <i className="muted">(nothing readable)</i>}</p>
        </div>
      )}
      {res.legible === false ? (
        <div className="error">The AI couldn't read an answer in this photo. {res.feedback}</div>
      ) : (
        <>
          <div className="scorehead">
            <div className={`scorering ${tone}`}><b>{res.score}</b><span>/10</span></div>
            <div><p className="verdict">{res.verdict}</p>
              {res.copied >= 25 && <p className="warn small">⚠️ {res.copied}% of your phrases are copied word-for-word — exams reward your own words.</p>}
            </div>
          </div>
          {res.criteria?.length > 0 && (
            <div className="bars">
              {res.criteria.map((c) => (
                <div key={c.name} className="bar-row crit">
                  <span className="bar-l">{c.name}</span>
                  <div className="bar"><div className={`bar-fill ${c.score < 5 ? 'low' : c.score < 8 ? 'mid' : 'high'}`} style={{ width: `${c.score * 10}%` }} /></div>
                  <span className="bar-v">{c.score}/10</span>
                  {c.comment && <span className="crit-c muted">{c.comment}</span>}
                </div>
              ))}
            </div>
          )}
          <div className="fbgrid">
            {res.covered?.length > 0 && <FbList cls="good" title="✓ You got" items={res.covered} />}
            {res.missed?.length > 0 && <FbList cls="miss" title="✗ You missed" items={res.missed} />}
            {res.distortions?.length > 0 && <FbList cls="dist" title="⚠ Not in the passage / distorted" items={res.distortions} />}
          </div>
          {res.feedback && <p className="feedback">💡 {res.feedback}</p>}
          {res.improved && <details open><summary>✏️ Your answer, improved</summary><p>{res.improved}</p></details>}
          {res.model_answer && <details><summary>🏆 Model answer</summary><p>{res.model_answer}</p></details>}
        </>
      )}
      <div className="result-foot">
        <span className="muted small">{m ? `Checked by ${m.provider} · ${m.model}` : ''}{res.checks_limit ? ` · ${res.checks_used}/${res.checks_limit} checks used today` : ''}</span>
        <button className="btn small" onClick={onRetry}>↺ Try again</button>
      </div>
    </div>
  )
}

function FbList({ cls, title, items }) {
  return (
    <div className={`fb ${cls}`}>
      <b>{title}</b>
      <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>
  )
}
