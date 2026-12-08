// Active reading: exercise definitions + browser-side helpers (no AI needed for these).

export const EXERCISES = [
  { id: 'gist', icon: '🎯', label: 'One-line gist', hint: 'In 1–2 sentences (about 50 words at most): what is the passage really saying?', target: () => [12, 60] },
  { id: 'precis', icon: '📝', label: 'Précis', hint: 'About one-third of the passage, in your own words, keeping the argument in order.', target: (wc) => [Math.round(wc / 5), Math.round(wc / 2.5)] },
  { id: 'map', icon: '🗺️', label: 'Paragraph map', hint: 'One short line per paragraph — e.g. "P1: introduces the problem of…", "P2: gives evidence…".' },
  { id: 'tone', icon: '🎭', label: 'Tone & purpose', hint: "The author's attitude (e.g. critical, cautiously optimistic) and why they wrote it — with one piece of evidence." },
  { id: 'explain', icon: '🔍', label: 'Explain a sentence', hint: 'Pick a hard sentence below, then explain in plain words what it means here.' },
  { id: 'predict', icon: '🔮', label: 'Predict next part', hint: 'What will the NEXT part of this essay argue? The AI compares your prediction with the real next part.', essayOnly: true },
]
export const exerciseLabel = (id) => EXERCISES.find((e) => e.id === id)?.label ?? id

const words = (t) => (t.toLowerCase().match(/[a-z0-9']+/g) || [])

/** Share (0-100) of the answer's 5-word phrases that appear word-for-word in the passage. */
export function copiedShare(answer, passage, n = 5) {
  const a = words(answer), p = words(passage)
  if (a.length < n) return 0
  const grams = new Set()
  for (let i = 0; i + n <= p.length; i++) grams.add(p.slice(i, i + n).join(' '))
  let hit = 0, total = 0
  for (let i = 0; i + n <= a.length; i++) { total++; if (grams.has(a.slice(i, i + n).join(' '))) hit++ }
  return total ? Math.round((hit / total) * 100) : 0
}

export const countWords = (t) => (t.trim().match(/\S+/g) || []).length

/**
 * Shrink a photo in the browser before upload (keeps handwriting readable, ~150-500 KB).
 * Returns { dataUrl, kb, width, height }.
 */
export async function compressImage(file, maxSide = 1600, quality = 0.8) {
  if (!file.type.startsWith('image/')) throw new Error('Please choose a photo (JPEG, PNG, WEBP or HEIC).')
  let src
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    src = await new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error("This photo format can't be opened here. Use the 📷 Take photo button, or save the picture as JPEG."))
      img.src = URL.createObjectURL(file)
    })
  }
  const encode = (side, q) => {
    const scale = Math.min(1, side / Math.max(src.width, src.height))
    const w = Math.round(src.width * scale), h = Math.round(src.height * scale)
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h)
    ctx.drawImage(src, 0, 0, w, h)
    return { dataUrl: c.toDataURL('image/jpeg', q), width: w, height: h }
  }
  let out = encode(maxSide, quality)
  if (out.dataUrl.length > 1_100_000) out = encode(1280, 0.7)
  if (out.dataUrl.length > 1_500_000) throw new Error('Photo is too large even after shrinking. Please retake it.')
  return { ...out, kb: Math.round((out.dataUrl.length * 3) / 4 / 1024) }
}

/** Web Speech API (Chrome on Android/desktop, Safari on iOS 14.5+). */
export const SpeechRecognitionImpl = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null
