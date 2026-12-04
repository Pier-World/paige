// Fund Radar ingestion job. Invoked hourly by pg_cron (see migration 20261205000100_fund_radar_cron.sql),
// or manually with { "mode": "backfill", "start": "2026-09-01", "end": "2026-12-04" }.
//
// Env:
//   SEC_USER_AGENT               required, e.g. "Pier Fund Radar ops@yourdomain.com" (SEC fair-access policy)
//   FUND_RADAR_CRON_SECRET       required, shared secret sent by the cron job in x-fund-radar-secret
//   FUND_RADAR_SLACK_WEBHOOK_URL optional, Slack incoming webhook for the hourly digest
//   FUND_RADAR_UI_URL            optional, link to the internal page shown in alerts
import { createClient } from 'npm:@supabase/supabase-js@2';
import { SecClient } from './lib/sec.ts';
import { run, type RunOptions } from './lib/pipeline.ts';

Deno.serve(async (req) => {
  const secret = Deno.env.get('FUND_RADAR_CRON_SECRET');
  if (!secret || req.headers.get('x-fund-radar-secret') !== secret) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const opts: RunOptions = {
    mode: body.mode === 'backfill' ? 'backfill' : 'hourly',
    start: typeof body.start === 'string' ? body.start : undefined,
    end: typeof body.end === 'string' ? body.end : undefined,
    query: typeof body.query === 'string' ? body.query : undefined,
    maxFilings: Math.min(Number(body.maxFilings) || (body.mode === 'backfill' ? 400 : 150), 600),
    skipNews: body.skipNews === true,
    skipAlerts: body.skipAlerts === true,
  };

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const sec = new SecClient(Deno.env.get('SEC_USER_AGENT') ?? '');
  const result = await run(db, sec, opts, {
    slackWebhookUrl: Deno.env.get('FUND_RADAR_SLACK_WEBHOOK_URL'),
    uiUrl: Deno.env.get('FUND_RADAR_UI_URL'),
  });
  return new Response(JSON.stringify(result), {
    status: result.status === 'error' ? 500 : 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
