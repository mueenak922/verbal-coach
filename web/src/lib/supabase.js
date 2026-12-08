import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local')
}

export const supabase = createClient(url, key, { auth: { persistSession: false } })

const LIST_COLUMNS = 'id,title,description,category,source,author,published_at,word_count,difficulty,ai_status,image,url,essay_url,part,part_count,essay_words'

// Main categories shown in the app. Hindu has sub-sections; essays are one category each.
export const SOURCES = [
  { id: 'all', label: 'All' },
  { id: 'hindu', label: 'Hindu' },
  { id: 'the-guardian', label: 'The Guardian' },
  { id: 'aeon', label: 'Aeon' },
]
export const HINDU_SECTIONS = ['all', 'editorial', 'opinion', 'op-ed', 'science', 'environment']

/** 'The Hindu' -> 'Hindu', 'The Guardian' -> 'The Guardian', 'Aeon' -> 'Aeon' */
export const sourceLabel = (p) => (p.source === 'The Hindu' || !p.source ? 'Hindu' : p.source)
/** css-friendly id: hindu | the-guardian | aeon */
export const sourceId = (p) => (p.source === 'The Guardian' ? 'the-guardian' : p.source === 'Aeon' ? 'aeon' : 'hindu')
export const isEssay = (p) => !!p.essay_url && (p.part_count || 0) > 0

/**
 * source:   'all' | 'hindu' | 'the-guardian' | 'aeon'
 * category: Hindu sub-section ('editorial', 'opinion', ...) when source is 'hindu'
 * Essays appear once in lists (their Part 1 card links to the whole essay).
 */
export async function listPassages({ source = 'all', category, search, limit = 60 } = {}) {
  let q = supabase.from('passages').select(LIST_COLUMNS)
    .or('part.is.null,part.eq.1')
    .order('published_at', { ascending: false }).limit(limit)
  if (source === 'hindu') {
    q = q.eq('source', 'The Hindu')
    if (category && category !== 'all') q = q.eq('category', category)
  } else if (source === 'the-guardian' || source === 'aeon') {
    q = q.eq('category', source)
  } else if (category && category !== 'all') {
    q = q.eq('category', category)
  }
  if (search) q = q.ilike('title', `%${search}%`)
  const { data, error } = await q
  if (error) throw error
  return data
}

/** All parts of one essay, in order (used for part navigation + the full-essay view). */
export async function getEssayParts(essayUrl) {
  const { data, error } = await supabase.from('passages')
    .select('id,part,part_count,word_count,body,ai_status,vocab')
    .eq('essay_url', essayUrl).order('part', { ascending: true })
  if (error) throw error
  return data
}

export async function getPassage(id) {
  const { data, error } = await supabase.from('passages').select('*').eq('id', id).single()
  if (error) throw error
  return data
}

/** Ask the edge function to generate AI questions for one passage. */
export async function generateQuestions(id) {
  const { data, error } = await supabase.functions.invoke('ingest-news', { body: { mode: 'generate', id } })
  if (error) {
    let msg = error.message
    try { const body = await error.context?.json(); if (body?.error) msg = body.error } catch { /* ignore */ }
    throw new Error(msg)
  }
  if (data && data.ok === false) throw new Error(data.error || 'Generation failed')
  return data
}

/** Which AI providers are configured on the server (booleans only, no keys). */
export async function getAiStatus() {
  const { data, error } = await supabase.functions.invoke('ingest-news', { body: { mode: 'status' } })
  if (error) return { groq: false, gemini: false, order: [] }
  return data
}

/** "groq/openai/gpt-oss-120b" -> { provider: "Groq", model: "gpt-oss-120b" } */
export function describeModel(aiModel) {
  if (!aiModel) return null
  const [provider, ...rest] = aiModel.split('/')
  const model = rest.join('/').split('/').pop()
  return { provider: provider === 'groq' ? 'Groq' : provider === 'gemini' ? 'Gemini' : provider, model }
}

// ---------- active reading + limits (edge function modes "check" and "usage")
async function invokeFn(body) {
  const { data, error } = await supabase.functions.invoke('ingest-news', { body })
  if (error) {
    let msg = error.message, extra = {}
    try { const b = await error.context?.json(); if (b?.error) { msg = b.error; extra = b } } catch { /* ignore */ }
    throw Object.assign(new Error(msg), extra)
  }
  return data
}

/** AI marks a typed or photographed answer. The passage text is read on the server from the id. */
export async function checkAnswer({ id, exercise, answer, image, sentence }) {
  const data = await invokeFn({ mode: 'check', id, exercise, answer: answer || undefined, image: image || undefined, sentence: sentence || undefined })
  if (data && data.ok === false) throw new Error(data.error || 'Check failed')
  return data
}

/** Counts for the Limits bar (no keys, no private text). Cached for 60 s. */
let usageCache = null
export async function getUsage(force = false) {
  if (!force && usageCache && Date.now() - usageCache.t < 60000) return usageCache.data
  const data = await invokeFn({ mode: 'usage' })
  usageCache = { t: Date.now(), data }
  return data
}

