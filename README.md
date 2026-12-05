# VerbalCoach: Reading Comprehension & Verbal Ability Trainer

A free web app for practising **reading comprehension (RC)** and **vocabulary** for exams like CAT, bank PO, UPSC CSAT and GMAT. It uses fresh editorials from *The Hindu*.

**Stack:** React (Vite) on **Vercel**, with a **Supabase** backend (Postgres, Edge Functions, pg_cron). Questions come from **Groq + Google Gemini together**: Groq goes first and Gemini is the automatic backup. The code lives on **GitHub**.

![Home](docs/screenshot-home.png)

---

## What the app does

> 📲 **Installable app (PWA):** open the Vercel site and tap **📲 Install** (Android/desktop), or use Safari → Share → **Add to Home Screen** (iPhone). It opens full-screen with its own icon. It needs internet, since nothing is cached offline. See *Part E* in [SETUP-GUIDE.md](SETUP-GUIDE.md).

| Feature | How it works |
|---|---|
| 📰 **Fresh passages every 6 hours** | A Supabase cron job runs the `ingest-news` Edge Function. It reads The Hindu RSS feeds (Editorial, Lead, Op-Ed, Science, Environment) and saves the full article text. |
| ❓ **Exam-style RC questions** | Groq (or Gemini as backup) writes 6 MCQs per passage: main idea, inference, tone, vocabulary-in-context, detail, and assumption/strengthen/title. Each answer has an explanation of why the wrong options are traps. |
| ⏱ **Timed reading** | Measures your reading speed in words per minute. |
| 🔤 **Tap-to-define** | Tap any word in a passage to see its meaning (free dictionaryapi.dev), then save it to your word bank. |
| 🧠 **Word bank + flashcards** | Spaced repetition: words come back after 1, 3, 7, 14 and 30 days. |
| ✏️ **Cloze test** | Fill-in-the-blank exercises built from any passage, right in the browser. No AI needed. |
| 🔀 **Para-jumbles** | Five sentences from the passage, shuffled. Put them back in order. |
| 📈 **Progress** | Streak, accuracy by question type (shows your weak areas), and history. Saved in the browser, so no login is needed. |

---

## Where this came from

This app is based on **[Gearupstudios/news-api-system](https://github.com/Gearupstudios/news-api-system)**, rebuilt on a different stack:

| Original repo | This project |
|---|---|
| Python scrapers on **AWS Lambda** | TypeScript **Supabase Edge Function** |
| **DynamoDB** | **Supabase Postgres** with Row Level Security |
| **EventBridge** schedule (every 3 hours) | **pg_cron + pg_net** (every 6 hours) |
| **API Gateway** REST endpoints | Supabase auto-generated REST API (`supabase-js`) |
| News headlines only | Full editorials + AI questions + vocabulary for learning |

The original repo's live API (`nlko2jkif0.execute-api…`) returns `Internal server error`, so this project reads The Hindu RSS feeds directly.

---

## Project structure

```
verbal-coach/
├── supabase/
│   ├── migrations/
│   │   ├── 001_create_passages.sql      # table + RLS (public read-only)
│   │   ├── 002_schedule_ingest_cron.sql # pg_cron job every 6 hours
│   │   └── 003_add_ai_model.sql         # which provider/model wrote the questions
│   └── functions/ingest-news/index.ts   # RSS → full text → Groq/Gemini → DB
└── web/                                  # React app (deploy this folder to Vercel)
    ├── src/lib/supabase.js               # Supabase client + queries
    ├── src/lib/progress.js               # localStorage progress + spaced repetition
    ├── src/lib/drills.js                 # cloze + para-jumble generators
    ├── src/pages/                        # Home, Library, Passage, Vocab, Progress
    ├── src/components/                   # Quiz, Drills, WordPopup, PassageCard
    ├── public/manifest.webmanifest       # PWA: app name, colours, icons (installable)
    ├── public/sw.js                      # PWA: minimal service worker (no offline caching)
    ├── public/icons/                     # app icons 192/512/maskable + Apple touch icon
    ├── src/lib/pwa.js                    # SW registration + install prompt handling
    ├── src/components/InstallButton.jsx  # "📲 Install" button (iOS: shows Add-to-Home-Screen steps)
    ├── vercel.json                       # SPA routing + no-cache header for sw.js
    └── .env.example
```

### Database: `public.passages`
`id, url, title, description, body, category, published_at, word_count, difficulty, gist, tone, questions (jsonb), vocab (jsonb), ai_model, ai_status (pending|done|failed)`

**Security:** anyone can read passages, but only the Edge Function (service role) can write them. Running the ingest job requires the secret `x-cron-secret` header.

---

## ✅ Already set up for you

- Supabase project **`verbal-ability-coach`** (Mumbai region, ref `untecmyoynlqmbyxsgow`)
- `passages` table and RLS policies
- `ingest-news` Edge Function, deployed
- Cron job running every 6 hours
- First passages already imported

---

## 🚀 Your steps

> 📘 **Detailed beginner walkthrough: see [SETUP-GUIDE.md](SETUP-GUIDE.md).**

### Step 1: Add your free AI keys (one or both)

| Provider | Get a key | Supabase secret name |
|---|---|---|
| **Groq** (used first: fast, strict answer format) | https://console.groq.com/keys (starts with `gsk_`) | `GROQ_API_KEY` |
| **Gemini** (automatic backup) | https://aistudio.google.com/apikey | `GEMINI_API_KEY` |

Add them in **Supabase Dashboard → Edge Functions → Secrets**. One key is enough, but both together give the most free capacity.

**How the two work together** (`ingest-news` v3):
```
for each passage:
  Groq: gpt-oss-120b → qwen3.8-27b → gpt-oss-20b
        ├─ short rate limit (≤20 s)  → wait, retry same model
        ├─ long rate limit / bad key → switch to Gemini for the rest of this run
        └─ model missing / bad output → try the next Groq model
  Gemini: gemini-3.8-flash → gemini-flash-latest → gemini-3.5-flash-lite
  ✓ saved with ai_model = "groq/openai/gpt-oss-120b" (shown in the quiz)
  ✗ both rate-limited → stays "pending" (no attempt used up) and retries next run
```

Optional settings (also Supabase secrets):

| Secret | Default | Purpose |
|---|---|---|
| `AI_PROVIDERS` | `groq,gemini` | Order. Set `gemini,groq` to flip it, or `groq` for Groq only |
| `GROQ_MODELS` | `openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b` | Groq models to try, in order |
| `GEMINI_MODEL` | `gemini-3.8-flash` | First Gemini model to try |

Check what's configured (shows only true/false, never the keys):
```bash
curl -X POST https://untecmyoynlqmbyxsgow.supabase.co/functions/v1/ingest-news \
  -H "Content-Type: application/json" -d '{"mode":"status"}'
```

> Groq free tier (official page, Dec 2026): 30 requests/min, 1,000/day, **8K tokens/min**, 200K tokens/day per model. One passage uses about 4K tokens, so Groq handles about 2 per minute. When it hits the limit, Gemini takes over automatically.

### Step 2: Push the code to GitHub
```bash
# Create an empty repo on github.com first (e.g. "verbal-coach"), then:
cd verbal-coach
git init
git add .
git commit -m "VerbalCoach: RC & vocabulary trainer (Supabase + Vercel)"
git branch -M main
git remote add origin https://github.com/<your-username>/verbal-coach.git
git push -u origin main
```
`.env.local` and private files are already in `.gitignore`.

### Step 3: Deploy to Vercel
1. Go to **vercel.com → Add New → Project** and import your `verbal-coach` repo.
2. Set **Root Directory** to `web` (important).
3. **Framework Preset:** Vite. The build command (`npm run build`) and output folder (`dist`) are detected automatically.
4. Under **Environment Variables**, add:
   ```
   VITE_SUPABASE_URL=https://untecmyoynlqmbyxsgow.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_ZDsHl39wiWoTEnXkyPNsaw_ugzcE2rH
   ```
   The publishable key is designed to be public. RLS keeps the data read-only.
5. Click **Deploy**. From now on, every `git push` to `main` redeploys the site automatically.

### Run locally
```bash
cd web
cp .env.example .env.local   # fill in the two values above
npm install
npm run dev                  # http://localhost:5173
```

---

## Useful commands

**Run the ingest job manually** (replace `YOUR_CRON_SECRET`):
```bash
curl -X POST https://untecmyoynlqmbyxsgow.supabase.co/functions/v1/ingest-news \
  -H "Content-Type: application/json" -H "x-cron-secret: YOUR_CRON_SECRET" \
  -d '{"mode":"ingest"}'
```

**Check cron runs** (Supabase SQL editor):
```sql
select * from cron.job_run_details order by start_time desc limit 10;
select id, title, ai_status, ai_error from passages order by id desc limit 20;
```

**Retry failed AI generations:**
```sql
update passages set ai_status = 'pending', ai_attempts = 0 where ai_status = 'failed';
```

---

## Ideas to extend (good learning exercises)
- Add **Supabase Auth** (magic link) and move progress from localStorage into a `user_progress` table with RLS (`auth.uid() = user_id`).
- Add new question types: *odd sentence out*, *paragraph summary*, *critical reasoning*.
- Add a daily email digest with a Supabase scheduled function.
- Add a **leaderboard** using a Postgres view.

---

*Passages belong to The Hindu (THG Publishing) and are used here for personal, non-commercial learning. Every passage links to the original article.*
