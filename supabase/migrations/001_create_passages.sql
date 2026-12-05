-- Verbal Ability Coach: core schema
-- Passages are pulled from The Hindu RSS feeds (idea taken from Gearupstudios/news-api-system)
-- and enriched with AI-generated reading-comprehension questions + vocabulary.

create table if not exists public.passages (
  id            bigint generated always as identity primary key,
  url           text unique not null,
  title         text not null,
  description   text,
  body          text not null,
  category      text not null default 'editorial',   -- editorial | opinion | op-ed | science | environment
  source        text not null default 'The Hindu',
  image         text,
  published_at  timestamptz,
  word_count    int,
  -- AI enrichment (filled by the ingest-news edge function using Gemini)
  difficulty    text,            -- easy | medium | hard
  gist          text,            -- 2-3 sentence summary
  tone          text,            -- e.g. "critical, cautionary"
  questions     jsonb,           -- [{type, question, options[4], answer, explanation}]
  vocab         jsonb,           -- [{word, pos, meaning, usage, synonyms[], antonyms[]}]
  ai_status     text not null default 'pending',  -- pending | done | failed
  ai_error      text,
  ai_attempts   int not null default 0,
  created_at    timestamptz not null default now()
);

create index if not exists passages_published_idx on public.passages (published_at desc);
create index if not exists passages_category_idx  on public.passages (category);
create index if not exists passages_ai_status_idx on public.passages (ai_status);

-- Row Level Security: anyone can READ passages; only the edge function (service role) can write.
alter table public.passages enable row level security;

drop policy if exists "Public can read passages" on public.passages;
create policy "Public can read passages"
  on public.passages for select
  to anon, authenticated
  using (true);
