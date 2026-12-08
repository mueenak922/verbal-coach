-- 005: usage counters for the Limits bar + daily limits for AI answer checking (active reading).
-- None of these tables are readable by the public: RLS is on with NO policies, and the browser
-- only ever sees the summary returned by the edge function's {"mode":"usage"}.

-- Calls / errors / tokens per day, per provider (groq | gemini | supabase) and kind of work.
create table if not exists public.api_usage (
  day       date not null default ((now() at time zone 'utc')::date),
  provider  text not null,
  kind      text not null,          -- questions | check | check-image | invoke:<mode>
  calls     int  not null default 0,
  errors    int  not null default 0,
  tokens    int  not null default 0,
  primary key (day, provider, kind)
);

-- Latest rate-limit snapshot per provider/model (Groq sends x-ratelimit-* headers on every reply).
create table if not exists public.api_limits (
  key           text primary key,   -- e.g. 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.8-flash'
  provider      text not null,
  model         text,
  info          jsonb not null default '{}'::jsonb,
  last_ok_at    timestamptz,
  last_error    text,
  last_error_at timestamptz,
  updated_at    timestamptz not null default now()
);

-- Answer checks per visitor (hashed IP) per day, plus a '__all__' row as a global safety cap.
create table if not exists public.answer_checks (
  visitor text not null,
  day     date not null default ((now() at time zone 'utc')::date),
  count   int  not null default 0,
  primary key (visitor, day)
);

alter table public.api_usage     enable row level security;
alter table public.api_limits    enable row level security;
alter table public.answer_checks enable row level security;
revoke all on public.api_usage, public.api_limits, public.answer_checks from anon, authenticated;

-- Atomic counter bump.
create or replace function public.bump_usage(p_provider text, p_kind text, p_calls int, p_errors int, p_tokens int)
returns void language sql security definer set search_path = public as $$
  insert into public.api_usage (day, provider, kind, calls, errors, tokens)
  values ((now() at time zone 'utc')::date, p_provider, p_kind, p_calls, p_errors, p_tokens)
  on conflict (day, provider, kind) do update
    set calls  = api_usage.calls  + excluded.calls,
        errors = api_usage.errors + excluded.errors,
        tokens = api_usage.tokens + excluded.tokens;
$$;

-- Take one answer check for a visitor. Returns the new count, or -1 if the daily limit is reached.
create or replace function public.take_check(p_visitor text, p_limit int)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.answer_checks (visitor, day, count)
  values (p_visitor, (now() at time zone 'utc')::date, 1)
  on conflict (visitor, day) do update set count = answer_checks.count + 1
    where answer_checks.count < p_limit
  returning count into n;
  return coalesce(n, -1);
end $$;

-- Give a check back (used when every AI provider failed, so failures don't eat your limit).
create or replace function public.refund_check(p_visitor text)
returns void language sql security definer set search_path = public as $$
  update public.answer_checks set count = greatest(count - 1, 0)
  where visitor = p_visitor and day = (now() at time zone 'utc')::date;
$$;

-- One JSON summary for the Limits bar.
create or replace function public.usage_stats(p_visitor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'utc')::date;
  month_start date := date_trunc('month', now() at time zone 'utc')::date;
  last_run jsonb := null;
begin
  begin
    select jsonb_build_object('status', d.status, 'start', d.start_time, 'end', d.end_time)
      into last_run
      from cron.job_run_details d join cron.job j on j.jobid = d.jobid
     where j.jobname = 'ingest-news-every-6h'
     order by d.start_time desc limit 1;
  exception when others then last_run := null;
  end;

  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'passages', (select count(*) from public.passages where part is null or part = 1),
    'rows',     (select count(*) from public.passages),
    'essays',   (select count(*) from public.passages where part = 1),
    'ai', (select jsonb_build_object(
              'done',    count(*) filter (where ai_status = 'done'),
              'pending', count(*) filter (where ai_status = 'pending'),
              'failed',  count(*) filter (where ai_status = 'failed'))
           from public.passages),
    'latest_passage', (select max(created_at) from public.passages),
    'last_cron', last_run,
    'today', coalesce((select jsonb_agg(jsonb_build_object('provider', provider, 'kind', kind, 'calls', calls, 'errors', errors, 'tokens', tokens))
                         from public.api_usage where day = today), '[]'::jsonb),
    'month_invocations', coalesce((select sum(calls) from public.api_usage
                                    where day >= month_start and provider = 'supabase'), 0),
    'limits', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'provider', provider, 'model', model, 'info', info,
                                    'last_ok_at', last_ok_at, 'last_error', last_error, 'last_error_at', last_error_at, 'updated_at', updated_at))
                         from public.api_limits), '[]'::jsonb),
    'checks_you', coalesce((select count from public.answer_checks where visitor = p_visitor and day = today), 0),
    'checks_all', coalesce((select count from public.answer_checks where visitor = '__all__' and day = today), 0)
  );
end $$;

revoke execute on function public.bump_usage(text, text, int, int, int) from public, anon, authenticated;
revoke execute on function public.take_check(text, int)                from public, anon, authenticated;
revoke execute on function public.refund_check(text)                   from public, anon, authenticated;
revoke execute on function public.usage_stats(text)                    from public, anon, authenticated;
grant  execute on function public.bump_usage(text, text, int, int, int) to service_role;
grant  execute on function public.take_check(text, int)                to service_role;
grant  execute on function public.refund_check(text)                   to service_role;
grant  execute on function public.usage_stats(text)                    to service_role;
