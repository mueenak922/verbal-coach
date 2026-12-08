// All learner progress lives in the browser (localStorage) – no login needed.
import { useSyncExternalStore } from 'react'

const KEY = 'verbal-coach:v1'
const DAY = 86400000
const BOX_INTERVALS = [0, 1, 3, 7, 14, 30] // days, Leitner boxes 0..5

const empty = () => ({ attempts: [], reads: {}, words: {}, essays: {}, writing: [] })

let state = load()
const listeners = new Set()

function load() {
  try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return empty() }
}
function save(next) {
  state = next
  localStorage.setItem(KEY, JSON.stringify(state))
  listeners.forEach((l) => l())
}
function subscribe(l) { listeners.add(l); return () => listeners.delete(l) }

export function useProgress() {
  return useSyncExternalStore(subscribe, () => state)
}

// ---------- reading & attempts
export function recordRead(passage, wpm) {
  save({ ...state, reads: { ...state.reads, [passage.id]: { title: passage.title, wpm, date: Date.now() } } })
}

/** kind: 'rc' | 'cloze' | 'jumble'; byType: { 'inference': [correct, total], ... } */
export function recordAttempt({ passage, kind, score, total, byType = {} }) {
  const attempt = { id: crypto.randomUUID(), passageId: passage.id, title: passage.title, kind, score, total, byType, date: Date.now() }
  save({ ...state, attempts: [attempt, ...state.attempts].slice(0, 500) })
}

// ---------- long essays: remember the last part you opened (for "Continue part N")
export function setEssayPart(essayUrl, part, partCount) {
  if (!essayUrl || !part) return
  const cur = state.essays?.[essayUrl]
  if (cur && cur.part === part) return
  const maxPart = Math.max(part, cur?.maxPart || 0)
  save({ ...state, essays: { ...(state.essays || {}), [essayUrl]: { part, maxPart, partCount, date: Date.now() } } })
}

// ---------- active reading (AI-checked writing)
/** exercise: gist | precis | map | tone | explain | predict;  mode: type | photo | speak */
export function recordWriting({ passage, exercise, score, mode }) {
  const entry = { id: crypto.randomUUID(), passageId: passage.id, title: passage.title, exercise, score, mode, date: Date.now() }
  save({ ...state, writing: [entry, ...(state.writing || [])].slice(0, 300) })
}

// ---------- word bank (spaced repetition)
export function addWord(entry) {
  const w = entry.word.toLowerCase().trim()
  if (!w || state.words[w]) return
  save({ ...state, words: { ...state.words, [w]: { ...entry, word: w, box: 0, due: Date.now(), added: Date.now() } } })
}
export function removeWord(word) {
  const words = { ...state.words }; delete words[word]
  save({ ...state, words })
}
export function reviewWord(word, knewIt) {
  const cur = state.words[word]; if (!cur) return
  const box = knewIt ? Math.min(cur.box + 1, BOX_INTERVALS.length - 1) : 0
  save({ ...state, words: { ...state.words, [word]: { ...cur, box, due: Date.now() + BOX_INTERVALS[box] * DAY } } })
}
export const dueWords = (s) => Object.values(s.words).filter((w) => w.due <= Date.now())

export function resetAll() { save(empty()) }

// ---------- derived stats
const dayKey = (ts) => new Date(ts).toLocaleDateString('en-CA')

export function stats(s) {
  const writing = s.writing || []
  const days = new Set([...s.attempts.map((a) => dayKey(a.date)), ...Object.values(s.reads).map((r) => dayKey(r.date)), ...writing.map((w) => dayKey(w.date))])
  let streak = 0
  for (let d = new Date(); ; d = new Date(d.getTime() - DAY)) {
    if (days.has(dayKey(d))) streak++
    else if (streak === 0 && dayKey(d) === dayKey(Date.now())) continue // today not done yet – keep yesterday's streak
    else break
  }
  const rc = s.attempts.filter((a) => a.kind === 'rc')
  const rcCorrect = rc.reduce((n, a) => n + a.score, 0)
  const rcTotal = rc.reduce((n, a) => n + a.total, 0)
  const wpms = Object.values(s.reads).map((r) => r.wpm).filter(Boolean)
  const byType = {}
  rc.forEach((a) => Object.entries(a.byType || {}).forEach(([t, [c, n]]) => {
    byType[t] = byType[t] || [0, 0]; byType[t][0] += c; byType[t][1] += n
  }))
  return {
    streak,
    passagesRead: Object.keys(s.reads).length,
    rcAccuracy: rcTotal ? Math.round((rcCorrect / rcTotal) * 100) : null,
    rcQuestions: rcTotal,
    avgWpm: wpms.length ? Math.round(wpms.reduce((a, b) => a + b, 0) / wpms.length) : null,
    words: Object.keys(s.words).length,
    due: dueWords(s).length,
    byType,
    writingCount: writing.length,
    writingAvg: writing.length ? Math.round((writing.reduce((n, w) => n + w.score, 0) / writing.length) * 10) / 10 : null,
  }
}
