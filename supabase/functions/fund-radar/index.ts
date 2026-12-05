// Fund Radar ingestion job. Invoked hourly by pg_cron (see migration 20261205000100_fund_radar_cron.sql),
// or manually with { "mode": "backfill", "start": "2026-09-01", "end": "2026-12-04" }.
// { "mode": "import_venture", "table": "venture_firms", "rows": [...] } bulk-loads Venture Terminal tables.
//
// Settings (Vault secret name, or the same name upper-cased as a function env var):
//   fund_radar_sec_user_agent    required, e.g. "Pier Fund Radar ops@yourdomain.com" (SEC fair-access policy)
//   fund_radar_cron_secret       required, shared secret sent by the cron job in x-fund-radar-secret
//   fund_radar_slack_webhook_url optional, Slack incoming webhook for the hourly digest
//   fund_radar_ui_url            optional, link to the internal page shown in alerts
import { createClient } from 'npm:@supabase/supabase-js@2';
import { SecClient } from './lib/sec.ts';
import { run, type RunOptions } from './lib/pipeline.ts';
import { importVentureRows, isVentureTable } from './lib/ventureImport.ts';

type RuntimeConfig = Partial<
  Record<'fund_radar_cron_secret' | 'fund_radar_sec_user_agent' | 'fund_radar_slack_webhook_url' | 'fund_radar_ui_url', string>
>;

/** Env vars win; otherwise settings come from Vault via fund_radar_runtime_config() (service role only). */
const setting = (cfg: RuntimeConfig, key: keyof RuntimeConfig) => Deno.env.get(key.toUpperCase()) || cfg[key] || null;

const RUN_BUDGET_MS = 95_000;

Deno.serve(async (req) => {
  const startedAt = Date.now();
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data: cfg, error: cfgError } = await db.rpc('fund_radar_runtime_config');
  if (cfgError) console.error('fund_radar_runtime_config failed', cfgError.message);
  const config = (cfg ?? {}) as RuntimeConfig;

  const secret = setting(config, 'fund_radar_cron_secret');
  if (!secret || req.headers.get('x-fund-radar-secret') !== secret) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  if (body.mode === 'import_venture') {
    if (!isVentureTable(body.table)) return new Response(JSON.stringify({ error: 'unknown table' }), { status: 400 });
    const result = await importVentureRows(db, body.table, body.rows);
    return new Response(JSON.stringify(result), { status: result.status === 'error' ? 500 : 200, headers: { 'Content-Type': 'application/json' } });
  }
  const opts: RunOptions = {
    mode: ['backfill', 'enrich', 'reclassify'].includes(body.mode) ? body.mode : 'hourly',
    after: typeof body.after === 'string' ? body.after : undefined,
    start: typeof body.start === 'string' ? body.start : undefined,
    end: typeof body.end === 'string' ? body.end : undefined,
    query: typeof body.query === 'string' ? body.query : undefined,
    maxFilings: Math.min(Number(body.maxFilings) || ({ backfill: 400, enrich: 40, reclassify: 200 }[body.mode as string] ?? 150), 600),
    skipNews: body.skipNews === true,
    skipAlerts: body.skipAlerts === true,
    // Edge functions are stopped at 150s wall clock; stop starting filings well before that so news,
    // alerts and the run record still complete. Unprocessed filings are picked up next run.
    deadline: startedAt + RUN_BUDGET_MS,
  };

  const sec = new SecClient(setting(config, 'fund_radar_sec_user_agent') ?? '');
  const result = await run(db, sec, opts, {
    slackWebhookUrl: setting(config, 'fund_radar_slack_webhook_url'),
    uiUrl: setting(config, 'fund_radar_ui_url'),
  });
  return new Response(JSON.stringify(result), {
    status: result.status === 'error' ? 500 : 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
