-- 004: long-form essays from The Guardian (Long Read) and Aeon
-- -----------------------------------------------------------------
-- A full essay (4,000-7,000 words) is split into exam-sized PARTS (~750 words each).
-- Every part is its own row in public.passages, so each part gets its own
-- AI questions, vocabulary, cloze and para-jumble - exactly like a Hindu passage.
-- Rows of the same essay share essay_url; the app can stitch them back together
-- into a "full essay" reading view.
--
-- Additive only: existing Hindu rows keep NULLs in these columns.

alter table public.passages
  add column if not exists author      text,   -- byline, e.g. "Sven Beckert"
  add column if not exists essay_url   text,   -- original essay URL (same for every part)
  add column if not exists part        int,    -- 1..part_count  (NULL for Hindu passages)
  add column if not exists part_count  int,    -- total parts in this essay
  add column if not exists essay_words int;    -- word count of the whole essay

create index if not exists passages_essay_idx  on public.passages (essay_url, part);
create index if not exists passages_source_idx on public.passages (source);

comment on column public.passages.category is
  'hindu sub-sections: editorial | opinion | op-ed | science | environment;  essays: the-guardian | aeon';
comment on column public.passages.source is 'The Hindu | The Guardian | Aeon';
