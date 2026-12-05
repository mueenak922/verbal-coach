// Drills generated in the browser from any passage – they work even without AI.

const STOP = new Set(('about above after again against because before being below between could during further having ' +
  'itself myself other ourselves should their themselves there these those through under until where which while would ' +
  'another however although whether without within across already always become becomes became since still among ' +
  'government minister country people percent million billion second third number including several').split(' '))

const ABBR = /\b(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|No|Gen|Lt|Col|Capt|U\.S|U\.K|e\.g|i\.e)\.$/

/** Split into sentences without breaking decimals like "3.4" or abbreviations like "Dr." */
export function sentences(text) {
  const parts = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?]["”’)]*)\s+(?=["“‘(]?[A-Z0-9])/)
  const out = []
  for (const p of parts) {
    if (out.length && ABBR.test(out[out.length - 1])) out[out.length - 1] += ' ' + p
    else out.push(p.trim())
  }
  return out.filter(Boolean)
}

function shuffle(arr, seed = Math.random()) {
  const a = [...arr]
  let s = Math.floor(seed * 2 ** 31) || 1
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

/**
 * Cloze test: blank out N meaningful words in a ~6 sentence window.
 * Returns { parts: [string | {blank: index}], answers: [word], bank: [word] }
 */
export function makeCloze(body, n = 6, seed = Math.random()) {
  const sents = sentences(body)
  const start = Math.floor(seed * Math.max(1, sents.length - 7))
  const windowText = sents.slice(start, start + 7).join(' ')
  const tokens = windowText.split(/(\s+)/)
  const candidates = []
  tokens.forEach((tok, i) => {
    const w = tok.replace(/[^A-Za-z-]/g, '')
    if (w.length >= 6 && /^[a-z]/.test(tok.replace(/^[“"‘(]/, '')) && !STOP.has(w.toLowerCase()) && !w.includes('-')) candidates.push(i)
  })
  // spread picks evenly across the window
  const picks = []
  const step = candidates.length / n
  for (let k = 0; k < n && k * step < candidates.length; k++) picks.push(candidates[Math.floor(k * step + step / 2)] ?? candidates[k])
  const pickSet = new Set(picks)
  const parts = []; const answers = []
  tokens.forEach((tok, i) => {
    if (pickSet.has(i)) {
      const m = tok.match(/^([“"‘(]*)([A-Za-z]+)(.*)$/)
      if (m) { parts.push(m[1]); parts.push({ blank: answers.length }); answers.push(m[2]); parts.push(m[3]); return }
    }
    parts.push(tok)
  })
  const distractors = shuffle(candidates.filter((i) => !pickSet.has(i)).map((i) => tokens[i].replace(/[^A-Za-z]/g, '')), seed).slice(0, 3)
  return { parts, answers, bank: shuffle([...answers, ...distractors], seed + 0.1) }
}

/** Para-jumble: take 5 consecutive sentences and shuffle them. */
export function makeJumble(body, seed = Math.random()) {
  const sents = sentences(body).filter((s) => s.split(' ').length >= 6)
  const size = Math.min(5, sents.length)
  const start = Math.floor(seed * Math.max(1, sents.length - size))
  const correct = sents.slice(start, start + size)
  let shuffled = shuffle(correct.map((text, order) => ({ text, order })), seed)
  if (shuffled.every((s, i) => s.order === i)) shuffled = [...shuffled.slice(1), shuffled[0]]
  return shuffled.map((s, i) => ({ ...s, label: String.fromCharCode(65 + i) }))
}

export const readingMinutes = (wc) => Math.max(1, Math.round((wc || 0) / 200))
