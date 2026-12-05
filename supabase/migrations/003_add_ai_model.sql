-- Which provider/model generated the questions (e.g. "groq/openai/gpt-oss-120b" or "gemini/gemini-3.8-flash")
alter table public.passages add column if not exists ai_model text;
