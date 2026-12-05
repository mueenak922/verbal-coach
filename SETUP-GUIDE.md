# 🚀 VerbalCoach: Step-by-Step Setup Guide
### From `verbal-coach.zip` to a live website (GitHub + Vercel + Supabase + AI keys)

Expect about 20–30 minutes. You need a GitHub account, a Vercel account (sign up with GitHub), and the Supabase account you already use.

```
 ┌──────────────┐  push   ┌──────────────┐  auto-deploy  ┌───────────────────────┐
 │ Your computer│ ──────▶ │    GitHub    │ ────────────▶ │ Vercel (website)      │
 │ (zip / code) │         │ (code store) │               │ your-app.vercel.app   │
 └──────────────┘         └──────────────┘               └──────────┬────────────┘
                                                                    │ reads passages
                                                                    ▼
                    ┌──────────────────────────────────────────────────────────┐
                    │ Supabase (already set up ✅)                              │
                    │  • passages table  • ingest-news function  • cron 6h     │
                    │  • AI keys live HERE as secrets → Groq first, Gemini 2nd │
                    └──────────────────────────────────────────────────────────┘
```

> ✅ **Already done for you:** the Supabase project `verbal-ability-coach`, database, function, 6-hourly cron job, and the first 12 passages.
> 🧑 **You do:** Part A (GitHub), Part B (Vercel), Part C (AI keys).

---

## Part 0: Unzip and look inside

1. Download **`verbal-coach.zip`** and extract it. You get one folder:

```
verbal-coach/
├── README.md            ← full documentation
├── SETUP-GUIDE.md       ← this file
├── .gitignore           ← keeps secrets & node_modules out of GitHub
├── docs/                ← screenshots
├── supabase/            ← backend code (already deployed – kept for learning/backup)
│   ├── functions/ingest-news/index.ts
│   └── migrations/*.sql
└── web/                 ← ⭐ THE WEBSITE – Vercel builds this folder
    ├── package.json
    ├── vercel.json
    ├── .env.example
    └── src/...
```

2. ⚠️ Keep `verbal-coach-PRIVATE-CREDENTIALS.txt` (in the same workspace, **not** inside the zip) safe on your computer. **Never upload it to GitHub.**

---

## Part A: Put the code on GitHub

Choose **Option 1** (no software needed) or **Option 2** (Git command line, the professional way).

### Create the empty repository (both options)
1. Go to **https://github.com/new**
2. **Repository name:** `verbal-coach`
3. **Public** or **Private**: either works with Vercel.
4. ❗ Do **not** tick "Add a README", ".gitignore" or "license". The repo must be empty.
5. Click **Create repository**.

### Option 1: Upload in the browser (easiest)
1. On the new empty repo page, click the link **"uploading an existing file"**.
2. Open the extracted `verbal-coach` folder on your computer. Select **everything inside it** (`docs`, `supabase`, `web`, `README.md`, `SETUP-GUIDE.md`, `.gitignore`) and drag it onto the GitHub page.
   - Drag the **contents**, not the `verbal-coach` folder itself. Otherwise everything ends up one level deeper.
   - **Hidden files:** Windows/Mac may hide `.gitignore` and `web/.env.example`.
     - Windows Explorer: **View → Show → Hidden items**
     - macOS Finder: press **Cmd + Shift + .**
     - If they still don't upload, create them later with **Add file → Create new file**.
3. Commit message: `Initial commit – VerbalCoach`, then click **Commit changes**.
4. ✅ Check: the repo's main page should show `docs/`, `supabase/`, `web/` and `README.md` at the **top level**.

### Option 2: Git command line
Install Git from **https://git-scm.com/downloads**, then open a terminal **inside** the extracted `verbal-coach` folder:

```bash
git init
git add .
git commit -m "Initial commit – VerbalCoach"
git branch -M main
git remote add origin https://github.com/<YOUR-USERNAME>/verbal-coach.git
git push -u origin main
```
- When asked to log in, use your GitHub username, and a **Personal Access Token** as the password: GitHub → Settings → Developer settings → Personal access tokens → *Generate new token (classic)* → tick `repo`.
- ✅ Check: `git status` says *"nothing to commit, working tree clean"*, and the files show on GitHub.

> 💡 `.gitignore` automatically keeps `node_modules/`, `dist/`, `.env.local` and any `*PRIVATE*` file out of GitHub.

---

## Part B: Deploy the website on Vercel

1. Go to **https://vercel.com/new** (log in with GitHub).
2. Under **Import Git Repository**, find `verbal-coach` and click **Import**.
   - Not listed? Click **"Adjust GitHub App Permissions"** → allow access to the `verbal-coach` repo → come back.
3. **Configure Project:**

| Setting | Value | Notes |
|---|---|---|
| Project Name | `verbal-coach` (or any) | Becomes `verbal-coach.vercel.app` if free |
| **Root Directory** | **`web`** ← click **Edit** and select `web` | ❗ Most important step. The app lives in `web/` |
| Framework Preset | **Vite** | Auto-detected once Root Directory = `web` |
| Build Command | `npm run build` | default |
| Output Directory | `dist` | default |
| Install Command | `npm install` | default |

4. Open **Environment Variables** and add these **two**. Copy them exactly, one row each:

| Key | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://untecmyoynlqmbyxsgow.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_ZDsHl39wiWoTEnXkyPNsaw_ugzcE2rH` |

   - These two are **safe to be public**. The database only allows *reading* passages.
   - ❌ **Do NOT** put Groq/Gemini keys here. Anything starting with `VITE_` ends up inside the website's JavaScript, where anyone can read it. AI keys go in Supabase (Part C).

5. Click **Deploy**. Wait about 1 minute for 🎉 *Congratulations*.
6. Click the preview image or **Continue to Dashboard → Visit**. Your site is live at `https://<project-name>.vercel.app`.

### ✅ Check the deployment
- [ ] The home page shows **"Today's pick"** and **Latest passages** (data is coming from Supabase).
- [ ] Open a passage → **Read** → tap a word → the meaning popup appears.
- [ ] **Cloze** and **Para-jumble** tabs work.
- [ ] Refresh the browser on a page like `/library` and it still loads (handled by `vercel.json`).

### From now on: automatic deploys
Every change pushed to the `main` branch on GitHub triggers a new Vercel build:
```bash
# after editing files
git add .
git commit -m "Change button colour"
git push
```
→ Vercel → **Deployments** shows the new build, and it goes live in about 1 minute. A different branch or a Pull Request gets its own preview URL.

---

## Part C: How the AI keys work, and how to add them

### C1. Where the keys live and why

```
Browser (Vercel site)                 Supabase Edge Function "ingest-news"              AI providers
──────────────────────               ─────────────────────────────────────              ────────────
"✨ Generate questions"  ──POST──▶   reads GROQ_API_KEY / GEMINI_API_KEY   ──────────▶  Groq  (1st)
 (no key in browser)                  from Supabase Secrets (server only)   ──fallback─▶ Gemini (2nd)
                                      saves questions to passages table
Cron every 6 h  ─────────────────▶   same function, for new passages
```
- 🔐 The keys are stored **only in Supabase Secrets**. They never reach GitHub, Vercel, or the browser.
- One key is enough, but using **both** gives you the most free capacity.

### C2. Get a Groq key (primary, free, no card)
1. Go to **https://console.groq.com** → sign in (Google/GitHub/email).
2. Left menu → **API Keys** → **Create API Key** → name it `verbal-coach` → **Submit**.
3. **Copy the key now.** It starts with `gsk_…` and is shown only once.

### C3. Get a Gemini key (backup, free)
1. Go to **https://aistudio.google.com/apikey** → sign in with Google.
2. **Create API key** → choose or create a project → copy the key (starts with `AIza…`).

### C4. Add the keys to Supabase
1. Go to **https://supabase.com/dashboard/project/untecmyoynlqmbyxsgow**
2. Left sidebar → **Edge Functions** → **Secrets** tab (some dashboard versions show **Manage secrets**).
3. Click **Add new secret** and add:

| Name (exact spelling) | Value |
|---|---|
| `GROQ_API_KEY` | your `gsk_…` key |
| `GEMINI_API_KEY` | your `AIza…` key |

4. **Save.** No redeploy needed: the function reads secrets on the next call.

### C5. Test that the keys work
**In the app:** open any passage → **❓ RC Questions**
- The badges should show **● Groq** and/or **● Gemini** in green.
- Click **✨ Generate questions now** and wait about 10–20 seconds. 6 questions appear, with a label like *"✨ Questions by Groq · gpt-oss-120b"*.

**Or from a terminal:**
```bash
curl -X POST https://untecmyoynlqmbyxsgow.supabase.co/functions/v1/ingest-news \
  -H "Content-Type: application/json" -d '{"mode":"status"}'
# expected → {"groq":true,"gemini":true,"order":["groq","gemini"]}
```

**In the database:** Supabase → **SQL Editor**:
```sql
select id, left(title,50) as title, ai_status, ai_model, ai_error
from passages order by id desc limit 15;
```

### C6. What happens automatically after that
| When | What |
|---|---|
| Every 6 h (05:45, 11:45, 17:45, 23:45 IST) | Cron fetches new The Hindu articles and generates questions for up to 4 pending passages |
| Groq busy (8K tokens/min limit) | Short wait (20 s or less) → retry; longer → **Gemini takes over** automatically |
| Both busy | Passage stays *pending* (no retry attempt used) and is retried next run |
| A key is wrong | That provider is skipped, the other one is used, and the error appears in `ai_error` |

### C7. Optional AI settings (Supabase Secrets)
| Secret | Default | Change it to… |
|---|---|---|
| `AI_PROVIDERS` | `groq,gemini` | `gemini,groq` (Gemini first) or `groq` (Groq only) |
| `GROQ_MODELS` | `openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b` | your preferred order |
| `GEMINI_MODEL` | `gemini-3.8-flash` | another Gemini model name |

### C8. Keep your keys safe
- Never paste keys into code, GitHub, Vercel env vars, chats or screenshots.
- If a key leaks: delete it in the Groq/Google console, create a new one, and update the Supabase secret.
- Free tier limits apply per account (Groq: about 30 requests/min, 1,000/day, 8K tokens/min; check your console). Watch usage at **console.groq.com → Usage** and **aistudio.google.com → Usage**.

---

## Part D: Run on your own computer (optional, for learning)
Install **Node.js 20+** (https://nodejs.org), then:
```bash
cd verbal-coach/web
cp .env.example .env.local        # Windows: copy .env.example .env.local
# open .env.local and paste the two VITE_ values from Part B
npm install
npm run dev                       # open http://localhost:5173
```

---

## Part E: Install it like an app on your phone or computer
VerbalCoach is an **installable web app (PWA)**. Once Vercel is live, open your `https://<name>.vercel.app` link:

| Device | How to install |
|---|---|
| **Android** (Chrome, Edge or Samsung Internet) | Tap the blue **📲 Install** button at the top of the app, or use **⋮ menu → Install app / Add to Home screen** |
| **iPhone / iPad** | Open the link in **Safari** → tap **Share ⬆️** → **Add to Home Screen** (the 📲 Install button shows these steps) |
| **Windows / Mac / Linux** (Chrome or Edge) | Click **📲 Install** in the app, or the install icon at the right end of the address bar |

After installing:
- The **"V" icon** is on your home screen or in your app list, and the app opens full-screen without the browser bar.
- Long-press the icon (Android) or right-click it (desktop) for shortcuts to **Passages, Word Bank and Progress**.
- It **needs internet**, because passages come live from Supabase. Nothing is cached, so you always get the newest passages and the latest version you've pushed to GitHub.
- Your progress is stored in the installed app. It is **not shared** with the browser version or with other devices.
- To uninstall, remove it like any other app (long-press → Uninstall, or Chrome → ⋮ → Uninstall VerbalCoach).

> The 📲 Install button only appears when the browser allows installing. It's hidden once the app is installed, or if you open it inside another app's built-in browser, such as WhatsApp or Instagram. Open the link in Chrome or Safari instead.

---

## 🛠 Troubleshooting

| Problem | Cause → Fix |
|---|---|
| Vercel build: *"No package.json found"* / *"Could not find index.html"* | Root Directory isn't `web` → Vercel → Project → **Settings → Build and Deployment → Root Directory = `web`** → **Deployments → ⋯ → Redeploy** |
| Site loads but says *"Could not load passages"* or is blank | Env vars missing or misspelled → **Settings → Environment Variables** → fix → **Redeploy** (Vite reads them at *build* time, so a redeploy is required) |
| `404` when refreshing `/library` | `web/vercel.json` didn't upload → add it (`{"rewrites":[{"source":"/(.*)","destination":"/index.html"}]}`) and push |
| GitHub shows a single `verbal-coach/` folder at the top | You uploaded the folder instead of its contents → either set Vercel Root Directory to `verbal-coach/web`, or re-upload the contents |
| "AI is not configured yet" | No `GROQ_API_KEY`/`GEMINI_API_KEY` secret, or a misspelled name → Part C4 |
| Questions fail with *"groq auth"* / *"API key not valid"* | Wrong or revoked key → create a new key and update the secret |
| *"rate limit"* in `ai_error` | Free tier limit reached → it retries automatically next run, or add the other provider's key |
| No new passages | Check cron runs: `select * from cron.job_run_details order by start_time desc limit 5;` |
| No **📲 Install** button / no "Install app" in the menu | Open the **https** Vercel link (not a preview inside WhatsApp etc.) in Chrome/Edge/Safari. Check `/manifest.webmanifest` and `/icons/icon-512.png` load on your site. If you installed it before, uninstall the old one first. |
| Installed app shows an old version | Close it completely and reopen it. Nothing is cached, so a reopen loads the latest deploy. |
| Supabase project **paused** (free tier pauses after about 7 days without activity) | Dashboard → **Restore project**. Regular visits and the cron job usually keep it active. |

---

## 📋 Quick checklist
- [ ] Repo `verbal-coach` created on GitHub with `web/`, `supabase/`, `README.md` at top level
- [ ] Vercel project imported with **Root Directory = `web`**
- [ ] 2 Vercel env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
- [ ] Site live at `https://<name>.vercel.app`
- [ ] `GROQ_API_KEY` (and/or `GEMINI_API_KEY`) added in **Supabase → Edge Functions → Secrets**
- [ ] Status check shows `"groq":true`
- [ ] Generated questions on one passage ✨
- [ ] Installed the app on your phone with 📲 Install / Add to Home Screen

Happy learning! 📚
