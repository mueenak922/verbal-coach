// Supabase Edge Function: ingest-news  (v4 – Hindu + The Guardian + Aeon, Groq + Gemini)
// ------------------------------------------------------------------
// 1. Reads RSS feeds:
//      Hindu        – editorials, opinion, science... (JSON-LD articleBody)
//      The Guardian – The Long Read essays            (full text via Mozilla Readability)
//      Aeon         – long-form essays                (full text via Mozilla Readability)
// 2. Long essays (4-7k words) are split into exam-sized PARTS (~750 words), one row each,
//    linked by essay_url so the app can also show the full essay.
// 3. Stores everything in public.passages
// 4. Generates RC questions + vocabulary with AI:
//      Groq first (fast, strict JSON schema)  ->  Gemini as automatic fallback
//    If one provider is rate-limited / failing, the other takes over.
//
// Modes (POST JSON body):
//   { "mode": "ingest" }             -> fetch feeds + AI for pending rows  (needs x-cron-secret header)
//   { "mode": "generate", "id": 12 } -> AI questions for ONE passage        (public, only if not done yet)
//   { "mode": "status" }             -> which AI providers are configured   (public, booleans only)
//
// Secrets (Supabase Dashboard -> Edge Functions -> Secrets):
//   GROQ_API_KEY     - free key from https://console.groq.com/keys      (gsk_...)
//   GEMINI_API_KEY   - free key from https://aistudio.google.com/apikey
//   AI_PROVIDERS     - optional order, default "groq,gemini"
//   GROQ_MODELS      - optional, default "openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b"
//   GEMINI_MODEL     - optional, default "gemini-3.8-flash"
//   CRON_SECRET      - pg_cron sends it in the x-cron-secret header
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected automatically.

import { createClient } from "npm:@supabase/supabase-js@2";
import { Readability } from "npm:@mozilla/readability@0.6.0";
import { parseHTML } from "npm:linkedom@0.18.15";

const FEEDS: Record<string, string> = {
  editorial: "https://www.thehindu.com/opinion/editorial/feeder/default.rss",
  opinion: "https://www.thehindu.com/opinion/lead/feeder/default.rss",
  "op-ed": "https://www.thehindu.com/opinion/op-ed/feeder/default.rss",
  science: "https://www.thehindu.com/sci-tech/science/feeder/default.rss",
  environment: "https://www.thehindu.com/sci-tech/energy-and-environment/feeder/default.rss",
};

// Long-form essay feeds. Full text is NOT in these feeds, so each essay page is fetched
// and cleaned with Mozilla Readability (the engine behind Firefox Reader View).
type EssayFeed = { source: string; category: string; url: string; accept: (link: string, title: string) => boolean };
const ESSAY_FEEDS: EssayFeed[] = [
  {
    source: "The Guardian", category: "the-guardian",
    url: "https://www.theguardian.com/news/series/the-long-read/rss",
    // the feed also carries podcasts and interactive pages – keep real essays only
    accept: (l, t) => l.startsWith("https://www.theguardian.com/") && !/\/(audio|video|gallery|ng-interactive|live)\//.test(l) && !/podcast/i.test(t),
  },
  {
    source: "Aeon", category: "aeon",
    url: "https://aeon.co/essays/feed.rss",
    accept: (l) => l.startsWith("https://aeon.co/essays/"),
  },
];
const MAX_NEW_ESSAYS_PER_FEED = 2; // keeps CPU time per run low (each essay ~30-90 ms to parse)
const PART_TARGET_WORDS = 750;     // ~ CAT/GMAT RC passage length; also fits Groq's 8K tokens/min
const MIN_ESSAY_WORDS = 800;
const MAX_PARTS = 12;
// The Guardian blocks browser-like "Mozilla/..." user agents on feeds; a plain RSS-reader UA is allowed.
const UA_ESSAY = "VerbalCoach/1.0 (+personal learning project; RSS reader)";

const MAX_NEW_PER_FEED = 4;      // new articles stored per feed per run
const MAX_AI_PER_RUN = 4;        // passages enriched per cron run
const AI_TIME_BUDGET_MS = 100_000; // stay well under the edge function wall-clock limit
const MIN_WORDS = 250;
const MAX_WORDS = 1400;
const UA = "Mozilla/5.0 (compatible; VerbalAbilityCoach/1.0; personal learning project)";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

// ---------------------------------------------------------------- RSS + article helpers
function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1]) : null;
}

type FeedItem = { title: string; link: string; description: string; pubDate: string | null; image: string | null; category: string };

async function fetchFeedItems(category: string, url: string, ua: string): Promise<FeedItem[]> {
  const res = await fetch(url, { headers: { "User-Agent": ua } });
  if (!res.ok) throw new Error(`${category} feed HTTP ${res.status}`);
  const xml = await res.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  return items.map((it) => ({
    title: tag(it, "title") ?? "",
    link: (tag(it, "link") ?? "").split("?")[0],
    description: tag(it, "description") ?? "",
    pubDate: tag(it, "pubDate"),
    image: it.match(/<media:content[^>]*url="([^"]+)"/i)?.[1] ?? null,
    category,
  })).filter((i) => i.title && i.link);
}

async function readFeed(category: string, url: string): Promise<FeedItem[]> {
  return (await fetchFeedItems(category, url, UA)).filter((i) => i.link.startsWith("https://www.thehindu.com/"));
}

// ---------------------------------------------------------------- long-form essays
const PROMO = [
  /^listen to our podcasts/i, /sign up to the long read/i, /long read magazine/i, /^follow the long read/i,
  /^view image in fullscreen/i, /^(illustration|photograph|composite):/i, /^syndicate this essay/i,
  /newsletter/i, /^published in association with/i, /^get aeon straight/i, /^aeon is published by/i, /^© aeon/i,
];
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** Full essay text as clean plain-text paragraphs (no HTML is ever stored). */
async function fetchEssay(url: string): Promise<{ paras: string[]; author: string | null; excerpt: string | null } | null> {
  const res = await fetch(url, { headers: { "User-Agent": UA_ESSAY } });
  if (!res.ok) return null;
  const html = await res.text();
  // deno-lint-ignore no-explicit-any
  const page = parseHTML(html) as any;
  const art = new Readability(page.document, { charThreshold: 500 }).parse();
  if (!art?.content) return null;
  // deno-lint-ignore no-explicit-any
  const clean = parseHTML(`<div id="r">${art.content}</div>`) as any;
  const paras: string[] = [];
  // deno-lint-ignore no-explicit-any
  for (const el of clean.document.querySelectorAll("p, blockquote, li") as any[]) {
    if (el.tagName !== "P" && el.querySelector("p")) continue; // container – its <p> children are handled
    if (el.closest("figure, figcaption, aside")) continue;      // captions / pull-outs
    const txt = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!txt || PROMO.some((r) => r.test(txt))) continue;
    const n = wordCount(txt);
    if (n < 4) continue;
    if (n < 15 && !/[.!?”"’)]$/.test(txt)) continue;     // headings / pull-quotes without punctuation
    paras.push(txt);
  }
  return { paras, author: art.byline?.replace(/^by\s+/i, "").trim() || null, excerpt: art.excerpt?.trim() || null };
}

/** Split paragraphs into balanced parts of ~PART_TARGET_WORDS, never breaking a paragraph. */
function splitIntoParts(paras: string[]): string[][] {
  const total = paras.reduce((n, p) => n + wordCount(p), 0);
  const count = Math.min(MAX_PARTS, Math.max(1, Math.round(total / PART_TARGET_WORDS)));
  const target = total / count;
  const parts: string[][] = [];
  let cur: string[] = [], done = 0;
  for (const p of paras) {
    cur.push(p); done += wordCount(p);
    if (parts.length < count - 1 && done >= target * (parts.length + 1)) { parts.push(cur); cur = []; }
  }
  if (cur.length) parts.push(cur);
  return parts;
}

async function ingestEssays(report: { inserted: string[]; errors: string[] }) {
  for (const feed of ESSAY_FEEDS) {
    try {
      const items = (await fetchFeedItems(feed.category, feed.url, UA_ESSAY)).filter((i) => feed.accept(i.link, i.title));
      const { data: existing } = await supabase.from("passages").select("essay_url").in("essay_url", items.map((i) => i.link));
      const known = new Set((existing ?? []).map((r) => r.essay_url));
      const fresh = items.filter((i) => !known.has(i.link)).slice(0, MAX_NEW_ESSAYS_PER_FEED);
      for (const it of fresh) {
        const essay = await fetchEssay(it.link);
        if (!essay) { report.errors.push(`${feed.source}: could not read ${it.link}`); continue; }
        const essayWords = essay.paras.reduce((n, p) => n + wordCount(p), 0);
        if (essayWords < MIN_ESSAY_WORDS) continue;
        const parts = splitIntoParts(essay.paras);
        const published = it.pubDate ? new Date(it.pubDate).toISOString() : new Date().toISOString();
        const description = (essay.excerpt || decode(it.description).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 400);
        const rows = parts.map((paras, i) => ({
          url: `${it.link}#part-${i + 1}`,
          essay_url: it.link,
          part: i + 1,
          part_count: parts.length,
          essay_words: essayWords,
          title: it.title,
          description,
          body: paras.join("\n\n"),
          category: feed.category,
          source: feed.source,
          author: essay.author,
          image: it.image,
          published_at: published,
          word_count: wordCount(paras.join(" ")),
        }));
        const { error } = await supabase.from("passages").insert(rows);
        if (error && !error.message.includes("duplicate")) report.errors.push(`${feed.source}: ${error.message}`);
        else if (!error) report.inserted.push(`${feed.source}: ${it.title} (${parts.length} parts, ${essayWords} words)`);
      }
    } catch (e) {
      report.errors.push(`${feed.source}: ${String((e as Error).message ?? e)}`);
    }
  }
}

// Split on . ! ? followed by whitespace + a capital/digit (so "3.4" or "1.7°C" never split).
const ABBR = /\b(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|No|Gen|Lt|Col|Capt|U\.S|U\.K|e\.g|i\.e)\.$/;
function splitSentences(t: string): string[] {
  const parts = t.split(/(?<=[.!?]["”’)]*)\s+(?=["“‘(]?[A-Z0-9])/);
  const out: string[] = [];
  for (const part of parts) {
    if (out.length && ABBR.test(out[out.length - 1])) out[out.length - 1] += " " + part;
    else out.push(part.trim());
  }
  return out.filter(Boolean);
}

function cleanBody(raw: string): string {
  let t = decode(raw).replace(/\s+/g, " ");
  for (let i = 0; i < 6; i++) t = t.replace(/\s[^.!?”]*?storyline\s+\d+\s+https?:\/\/\S+/i, "");
  t = t.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  const sentences = splitSentences(t);
  const paras: string[] = [];
  for (let i = 0; i < sentences.length; i += 4) paras.push(sentences.slice(i, i + 4).join(" ").trim());
  return paras.join("\n\n");
}

async function fetchArticleBody(url: string): Promise<string | null> {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) return null;
  const html = await res.text();
  const scripts = html.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  for (const s of scripts) {
    const inner = s.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
    if (!inner.includes("articleBody")) continue;
    try {
      let d = JSON.parse(inner);
      if (Array.isArray(d)) d = d.find((x) => x?.articleBody);
      if (d?.articleBody) return cleanBody(d.articleBody);
    } catch { /* regex fallback below */ }
    const m = inner.match(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (m) return cleanBody(JSON.parse(`"${m[1]}"`));
  }
  return null;
}

// ---------------------------------------------------------------- AI prompt + schema (shared)
const SYSTEM = `You are an expert trainer for verbal ability & reading comprehension (CAT, GMAT, bank PO, UPSC CSAT level). You always reply with JSON only.`;

const PROMPT = (title: string, body: string) => `Read the passage and return JSON with this exact shape:
{
  "difficulty": "easy" | "medium" | "hard",
  "gist": "2-3 sentence plain-English summary of the author's central argument",
  "tone": "1-3 words describing the author's tone, e.g. 'critical, cautionary'",
  "questions": [
    { "type": "main-idea" | "inference" | "tone" | "vocabulary-in-context" | "detail" | "assumption" | "strengthen-weaken" | "title",
      "question": "...",
      "options": ["...", "...", "...", "..."],
      "answer": 0,
      "explanation": "Why the correct option is right AND why the most tempting wrong option is wrong, quoting the passage briefly." }
  ],
  "vocab": [
    { "word": "...", "pos": "noun|verb|adjective|adverb|phrase", "meaning": "simple meaning as used in the passage",
      "usage": "the exact sentence (or clause) from the passage containing the word",
      "synonyms": ["...", "..."], "antonyms": ["..."] }
  ]
}
Rules:
- Exactly 6 questions covering: main-idea, inference, tone, vocabulary-in-context, detail, and one of assumption/strengthen-weaken/title.
- Each question has exactly 4 options. "answer" is the 0-based index of the correct option. Vary the position of the correct answer.
- Distractors must be plausible (partially true, too extreme, out of scope, or distorting the passage).
- Exactly 8 vocabulary items that are genuinely useful for competitive exams (advanced words or idioms actually used in the passage).

TITLE: ${title}

PASSAGE:
${body}`;

const Q_TYPES = ["main-idea", "inference", "tone", "vocabulary-in-context", "detail", "assumption", "strengthen-weaken", "title"];
const str = { type: "string" };
const strArr = { type: "array", items: str };
// Strict JSON schema (all fields required, no extra props) – used by Groq strict mode
const RC_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["difficulty", "gist", "tone", "questions", "vocab"],
  properties: {
    difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
    gist: str,
    tone: str,
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "question", "options", "answer", "explanation"],
        properties: { type: { type: "string", enum: Q_TYPES }, question: str, options: strArr, answer: { type: "integer" }, explanation: str },
      },
    },
    vocab: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["word", "pos", "meaning", "usage", "synonyms", "antonyms"],
        properties: { word: str, pos: str, meaning: str, usage: str, synonyms: strArr, antonyms: strArr },
      },
    },
  },
};

type AiResult = { difficulty?: string; gist?: string; tone?: string; questions: any[]; vocab: any[] };

/** Validate & normalise model output. Throws if unusable so the next provider is tried. */
function normalise(raw: string): AiResult {
  const cleaned = raw.replace(/^\s*```(json)?/i, "").replace(/```\s*$/, "").trim();
  const out = JSON.parse(cleaned);
  const questions = (Array.isArray(out.questions) ? out.questions : [])
    .filter((q: any) => q && typeof q.question === "string" && Array.isArray(q.options) && q.options.length >= 3)
    .map((q: any) => ({ ...q, options: q.options.slice(0, 5).map(String), answer: Number(q.answer) }))
    .filter((q: any) => Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
  if (questions.length < 4) throw new Error(`only ${questions.length} valid questions in AI output`);
  const vocab = (Array.isArray(out.vocab) ? out.vocab : []).filter((v: any) => v && typeof v.word === "string" && v.word.trim());
  return { difficulty: out.difficulty, gist: out.gist, tone: out.tone, questions, vocab };
}

class ProviderError extends Error {
  constructor(msg: string, public kind: "auth" | "rate" | "model" | "other", public retryAfter = 0) { super(msg); }
}

// ---------------------------------------------------------------- Groq (OpenAI-compatible)
async function callGroqModel(key: string, model: string, title: string, body: string): Promise<string> {
  const payload: Record<string, unknown> = {
    model,
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: PROMPT(title, body) }],
    temperature: 0.5,
    max_completion_tokens: 4000,
    response_format: { type: "json_schema", json_schema: { name: "rc_practice_set", strict: true, schema: RC_SCHEMA } },
  };
  if (model.startsWith("openai/gpt-oss")) payload.reasoning_effort = "medium";
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 300);
    if (res.status === 401 || res.status === 403) throw new ProviderError(`groq auth: ${text}`, "auth");
    if (res.status === 429) throw new ProviderError(`groq rate limit: ${text}`, "rate", Number(res.headers.get("retry-after") ?? 0));
    if (res.status === 404 || /model_not_found|decommissioned|does not exist/i.test(text)) throw new ProviderError(`groq ${model}: ${text}`, "model");
    throw new ProviderError(`groq ${model} HTTP ${res.status}: ${text}`, "other");
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new ProviderError(`groq ${model}: empty response`, "other");
  return content;
}

// ---------------------------------------------------------------- Gemini
async function callGeminiModel(key: string, model: string, title: string, body: string): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: PROMPT(title, body) }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.5 },
    }),
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 300);
    if (res.status === 401 || res.status === 403 || /API key not valid/i.test(text)) throw new ProviderError(`gemini auth: ${text}`, "auth");
    if (res.status === 429) throw new ProviderError(`gemini rate limit: ${text}`, "rate");
    if (res.status === 404 || res.status === 400) throw new ProviderError(`gemini ${model}: ${text}`, "model");
    throw new ProviderError(`gemini ${model} HTTP ${res.status}: ${text}`, "other");
  }
  const data = await res.json();
  const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  if (!text) throw new ProviderError(`gemini ${model}: empty response`, "other");
  return text;
}

// ---------------------------------------------------------------- provider orchestration
type Provider = { name: "groq" | "gemini"; key: string; models: string[]; call: typeof callGroqModel };

function configuredProviders(): Provider[] {
  const order = (Deno.env.get("AI_PROVIDERS") ?? "groq,gemini").split(",").map((s) => s.trim().toLowerCase());
  const all: Record<string, Provider | null> = {
    groq: Deno.env.get("GROQ_API_KEY")
      ? { name: "groq", key: Deno.env.get("GROQ_API_KEY")!, call: callGroqModel,
          models: (Deno.env.get("GROQ_MODELS") ?? "openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b").split(",").map((s) => s.trim()).filter(Boolean) }
      : null,
    gemini: Deno.env.get("GEMINI_API_KEY")
      ? { name: "gemini", key: Deno.env.get("GEMINI_API_KEY")!, call: callGeminiModel,
          models: [...new Set([Deno.env.get("GEMINI_MODEL") ?? "gemini-3.8-flash", "gemini-flash-latest", "gemini-3.5-flash-lite"])] }
      : null,
  };
  return order.map((n) => all[n]).filter((p): p is Provider => !!p);
}

// Providers that failed auth or are rate-limited are skipped for the rest of this invocation.
const benched = new Map<string, string>();

async function generateWithFallback(title: string, body: string, deadline: number) {
  const providers = configuredProviders();
  if (!providers.length) throw new Error("No AI key configured (add GROQ_API_KEY and/or GEMINI_API_KEY)");
  const errors: string[] = [];
  for (const p of providers) {
    if (benched.has(p.name)) { errors.push(`${p.name}: skipped (${benched.get(p.name)})`); continue; }
    for (const model of p.models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (Date.now() > deadline) throw new Error(`time budget exhausted; ${errors.join(" | ")}`);
        try {
          const raw = await p.call(p.key, model, title, body);
          return { ...normalise(raw), ai_model: `${p.name}/${model}` };
        } catch (e) {
          const err = e as ProviderError;
          errors.push(err.message?.slice(0, 200) ?? String(e));
          if (err.kind === "auth") { benched.set(p.name, "invalid key"); break; }
          if (err.kind === "rate") {
            // short wait (e.g. Groq tokens-per-minute) -> retry same model once; otherwise move on
            if (attempt === 0 && err.retryAfter > 0 && err.retryAfter <= 20 && Date.now() + err.retryAfter * 1000 < deadline) {
              await sleep(err.retryAfter * 1000 + 250);
              continue;
            }
            benched.set(p.name, "rate limited");
            break;
          }
          break; // model / parse / other error -> try next model
        }
      }
      if (benched.has(p.name)) break;
    }
  }
  throw new Error(errors.join(" | ").slice(0, 900));
}

type EnrichRow = { id: number; title: string; body: string; ai_attempts: number; part?: number | null; part_count?: number | null };
async function enrich(row: EnrichRow, deadline: number) {
  try {
    const title = row.part_count && row.part_count > 1 ? `${row.title} (part ${row.part} of ${row.part_count} of a longer essay)` : row.title;
    const ai = await generateWithFallback(title, row.body, deadline);
    await supabase.from("passages").update({
      difficulty: ai.difficulty ?? null,
      gist: ai.gist ?? null,
      tone: ai.tone ?? null,
      questions: ai.questions,
      vocab: ai.vocab ?? [],
      ai_model: ai.ai_model,
      ai_status: "done",
      ai_error: null,
      ai_attempts: row.ai_attempts + 1,
    }).eq("id", row.id);
    return { id: row.id, ok: true, model: ai.ai_model };
  } catch (e) {
    const msg = String((e as Error).message ?? e).slice(0, 900);
    // Rate limits, provider overload (HTTP 5xx / "high demand") and time budget are temporary:
    // don't burn an attempt for them, the passage is simply retried on the next run.
    const temporary = /rate limit|time budget|skipped \(rate limited\)|HTTP 5\d\d|high demand|overloaded|unavailable/i.test(msg) && !/auth/i.test(msg);
    const attempts = temporary ? row.ai_attempts : row.ai_attempts + 1;
    await supabase.from("passages").update({
      ai_status: attempts >= 3 ? "failed" : "pending",
      ai_error: msg,
      ai_attempts: attempts,
    }).eq("id", row.id);
    return { id: row.id, ok: false, error: msg };
  }
}

// ---------------------------------------------------------------- ingest
async function ingest() {
  const started = Date.now();
  const report: Record<string, unknown> = { inserted: [], errors: [] as string[] };
  for (const [category, url] of Object.entries(FEEDS)) {
    try {
      const items = await readFeed(category, url);
      const { data: existing } = await supabase.from("passages").select("url").in("url", items.map((i) => i.link));
      const known = new Set((existing ?? []).map((r) => r.url));
      const fresh = items.filter((i) => !known.has(i.link)).slice(0, MAX_NEW_PER_FEED);
      for (const it of fresh) {
        const body = await fetchArticleBody(it.link);
        if (!body) continue;
        const wc = body.split(/\s+/).length;
        if (wc < MIN_WORDS || wc > MAX_WORDS) continue;
        const { error } = await supabase.from("passages").insert({
          url: it.link, title: it.title, description: it.description, body, category, image: it.image,
          published_at: it.pubDate ? new Date(it.pubDate).toISOString() : new Date().toISOString(),
          word_count: wc,
        });
        if (error && !error.message.includes("duplicate")) (report.errors as string[]).push(error.message);
        else if (!error) (report.inserted as string[]).push(it.title);
      }
    } catch (e) {
      (report.errors as string[]).push(String((e as Error).message ?? e));
    }
  }
  await ingestEssays(report as { inserted: string[]; errors: string[] });
  if (!configuredProviders().length) {
    report.ai = "skipped: no AI key (add GROQ_API_KEY and/or GEMINI_API_KEY)";
    return report;
  }
  const deadline = started + AI_TIME_BUDGET_MS;
  const { data: pending } = await supabase
    .from("passages").select("id,title,body,ai_attempts,part,part_count")
    .eq("ai_status", "pending").order("published_at", { ascending: false }).order("part", { ascending: true, nullsFirst: true })
    .limit(MAX_AI_PER_RUN);
  const ai = [];
  for (const row of pending ?? []) {
    if (Date.now() > deadline || benched.size >= configuredProviders().length) break;
    ai.push(await enrich(row, deadline));
  }
  report.ai = ai;
  return report;
}

// ---------------------------------------------------------------- handler
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  benched.clear();
  let payload: { mode?: string; id?: number } = {};
  try { payload = await req.json(); } catch { /* empty body */ }
  const mode = payload.mode ?? "ingest";

  if (mode === "status") {
    return json({
      groq: !!Deno.env.get("GROQ_API_KEY"),
      gemini: !!Deno.env.get("GEMINI_API_KEY"),
      order: configuredProviders().map((p) => p.name),
    });
  }

  if (mode === "generate") {
    if (!payload.id) return json({ error: "id required" }, 400);
    if (!configuredProviders().length) return json({ ok: false, error: "AI is not configured yet (add GROQ_API_KEY and/or GEMINI_API_KEY)" }, 503);
    const { data: row } = await supabase.from("passages")
      .select("id,title,body,ai_attempts,ai_status,part,part_count").eq("id", payload.id).single();
    if (!row) return json({ error: "not found" }, 404);
    if (row.ai_status === "done") return json({ id: row.id, ok: true, already: true });
    if (row.ai_attempts >= 5) return json({ error: "too many attempts" }, 429);
    return json(await enrich(row, Date.now() + 120_000));
  }

  if (mode === "ingest") {
    const secret = Deno.env.get("CRON_SECRET");
    if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ error: "unauthorized" }, 401);
    return json(await ingest());
  }
  return json({ error: "unknown mode" }, 400);
});
