import { useState } from 'react'
import { recordAttempt } from '../lib/progress.js'
import { describeModel } from '../lib/supabase.js'

const TYPE_LABEL = {
  'main-idea': 'Main idea', inference: 'Inference', tone: 'Tone', 'vocabulary-in-context': 'Vocabulary',
  detail: 'Detail', assumption: 'Assumption', 'strengthen-weaken': 'Strengthen / weaken', title: 'Best title',
}
export const typeLabel = (t) => TYPE_LABEL[t] || t

export default function Quiz({ passage }) {
  const qs = passage.questions || []
  const [answers, setAnswers] = useState({})
  const [submitted, setSubmitted] = useState(false)

  const score = qs.reduce((n, q, i) => n + (answers[i] === q.answer ? 1 : 0), 0)

  const submit = () => {
    const byType = {}
    qs.forEach((q, i) => {
      byType[q.type] = byType[q.type] || [0, 0]
      byType[q.type][1] += 1
      if (answers[i] === q.answer) byType[q.type][0] += 1
    })
    recordAttempt({ passage, kind: 'rc', score, total: qs.length, byType })
    setSubmitted(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const retry = () => { setAnswers({}); setSubmitted(false) }

  const gen = describeModel(passage.ai_model)
  return (
    <div className="quiz">
      {gen && <div className="genby">✨ Questions by <b>{gen.provider}</b> · {gen.model}</div>}
      {submitted && (
        <div className={`scorebox ${score / qs.length >= 0.7 ? 'good' : 'meh'}`}>
          <div className="big">{score}/{qs.length}</div>
          <div>{score === qs.length ? 'Perfect! 🎯' : score / qs.length >= 0.7 ? 'Good work — review the explanations below.' : 'Read the explanations carefully; they show the trap in each wrong option.'}</div>
          <button className="btn" onClick={retry}>Try again</button>
        </div>
      )}
      {passage.gist && submitted && <div className="card gist"><b>Gist:</b> {passage.gist} {passage.tone && <><br /><b>Tone:</b> {passage.tone}</>}</div>}
      {qs.map((q, i) => (
        <div key={i} className="q card">
          <div className="q-head"><span className="qn">Q{i + 1}</span><span className="badge">{typeLabel(q.type)}</span></div>
          <p className="q-text">{q.question}</p>
          <div className="opts">
            {q.options.map((o, j) => {
              const chosen = answers[i] === j
              const cls = submitted ? (j === q.answer ? 'correct' : chosen ? 'wrong' : '') : chosen ? 'chosen' : ''
              return (
                <button key={j} className={`opt ${cls}`} disabled={submitted} onClick={() => setAnswers({ ...answers, [i]: j })}>
                  <span className="letter">{String.fromCharCode(65 + j)}</span>{o}
                </button>
              )
            })}
          </div>
          {submitted && <div className="explain"><b>{answers[i] === q.answer ? '✓ Correct.' : `✗ Answer: ${String.fromCharCode(65 + q.answer)}.`}</b> {q.explanation}</div>}
        </div>
      ))}
      {!submitted && (
        <button className="btn primary wide" disabled={Object.keys(answers).length < qs.length} onClick={submit}>
          {Object.keys(answers).length < qs.length ? `Answer all ${qs.length} questions` : 'Submit answers'}
        </button>
      )}
    </div>
  )
}
