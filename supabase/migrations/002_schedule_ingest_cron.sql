-- Run the ingest-news edge function every 6 hours (at minute 15).
-- Replace YOUR_PROJECT_REF and YOUR_CRON_SECRET if you recreate this in another project.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('YOUR_CRON_SECRET', 'ingest_cron_secret', 'Secret sent to ingest-news edge function');

select cron.schedule(
  'ingest-news-every-6h',
  '15 */6 * * *',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/ingest-news',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ingest_cron_secret')
    ),
    body := '{"mode":"ingest"}'::jsonb,
    timeout_milliseconds := 150000
  );
  $$
);
