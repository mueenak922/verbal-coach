import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local')
}

export const supabase = createClient(url, key, { auth: { persistSession: false } })

const LIST_COLUMNS = 'id,title,description,category,published_at,word_count,difficulty,ai_status,image,url'

export async function listPassages({ category, search, limit = 60 } = {}) {
  let q = supabase.from('passages').select(LIST_COLUMNS).order('published_at', { ascending: false }).limit(limit)
  if (category && category !== 'all') q = q.eq('category', category)
  if (search) q = q.ilike('title', `%${search}%`)
  const { data, error } = await q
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
