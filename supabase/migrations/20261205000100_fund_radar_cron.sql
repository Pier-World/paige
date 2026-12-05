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

-- Runtime settings for the edge function live in Vault, readable only by the service role:
--   fund_radar_cron_secret, fund_radar_sec_user_agent, and optionally fund_radar_slack_webhook_url, fund_radar_ui_url.
-- Function env vars of the same names (upper-case) take precedence when set.
create or replace function public.fund_radar_runtime_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
  from vault.decrypted_secrets
  where name in ('fund_radar_cron_secret', 'fund_radar_sec_user_agent', 'fund_radar_slack_webhook_url', 'fund_radar_ui_url');
$$;

revoke all on function public.fund_radar_runtime_config() from public, anon, authenticated;
grant execute on function public.fund_radar_runtime_config() to service_role;
