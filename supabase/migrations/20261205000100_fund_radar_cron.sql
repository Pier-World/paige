-- Fund Radar hourly schedule: pg_cron calls the `fund-radar` edge function through pg_net.
-- Before applying, store two Vault secrets (values are not kept in git):
--   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/fund-radar', 'fund_radar_function_url');
--   select vault.create_secret('<random secret, same as the FUND_RADAR_CRON_SECRET function secret>', 'fund_radar_cron_secret');

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Runs at minute 5 of every hour. Each run re-scans the last 3 days of filings, so a missed hour self-heals.
select cron.schedule(
  'fund-radar-hourly',
  '5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'fund_radar_function_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-fund-radar-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'fund_radar_cron_secret')
    ),
    body := '{"mode":"hourly"}'::jsonb,
    timeout_milliseconds := 300000
  );
  $$
);

-- Keep run history for 90 days.
select cron.schedule(
  'fund-radar-prune-runs',
  '30 4 * * *',
  $$ delete from public.fund_radar_runs where started_at < now() - interval '90 days'; $$
);
