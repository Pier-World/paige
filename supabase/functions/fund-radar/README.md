# Fund Radar

Internal tracker of new private funds (venture, private equity, credit, hedge, quant) raising capital.
UI: `/admin/fund-radar` (Pier admins only).

## Sources
- **SEC Form D / D/A** via EDGAR full-text search (3-day overlap window each run) plus the real-time
  "latest filings" feed. Every filing is parsed from `primary_doc.xml`; non-fund issuers are recorded only
  so they are not fetched twice.
- **Announcements**: PR Newswire (VC, PE), TechCrunch Venture, Hedgeweek, Private Equity Wire RSS, and the
  GDELT news index. Only headlines, links and extracted sizes are stored. Headlines are matched to Form D
  fund families when the family name appears in the title.

## Classification (`lib/classify.ts`)
- Only Form D industry group "Pooled Investment Fund" is tracked.
- Set aside (visible under "Set aside"): registered 40 Act funds, real estate vehicles, SPV platform series
  (Sydecar, AngelList, CGF20xx, …) and single-deal / co-invest / series-LLC names.
- Strategy comes from the Form D fund type, refined by name keywords (quant, credit, fund of funds, venture).
- Parallel, feeder and annex vehicles are grouped into one *program* (`program_key` = family + fund number),
  so "Fund III", "Fund III-A" and "Fund III Plus" alert once.
- New programs get an EDGAR lookup for earlier funds from the same family (`prior_fund_count`); none found
  tags the program "possible first fund".

## Alerts
Hourly digest of new tracked programs (original Form D filed in the last 7 days, not yet alerted) and new
announcements. Delivered to Slack when `FUND_RADAR_SLACK_WEBHOOK_URL` is set; otherwise items are only
marked and shown in the UI. Failed deliveries are retried next run.

## Settings
Stored as Vault secrets (read by the function through `fund_radar_runtime_config()`, service role only).
A function env var with the upper-cased name overrides each one.

| Vault name | Purpose |
|---|---|
| `fund_radar_sec_user_agent` | Required by SEC fair-access policy, e.g. `Pier Fund Radar ops@yourdomain.com` |
| `fund_radar_cron_secret` | Shared secret the cron job sends in `x-fund-radar-secret` |
| `fund_radar_function_url` | Used by the cron job to call the function |
| `fund_radar_slack_webhook_url` | Optional Slack incoming webhook; alerts wait until it is set |
| `fund_radar_ui_url` | Optional link in alerts, e.g. `https://pier.vip/admin/fund-radar` |

Deploy with `verify_jwt = false` (the function checks its own secret).

## Running
```bash
# hourly run (what cron sends)
curl -X POST "$URL/functions/v1/fund-radar" -H "x-fund-radar-secret: $SECRET" -d '{"mode":"hourly"}'
# backfill history without alerting (repeat until "backlog" is 0)
curl -X POST "$URL/functions/v1/fund-radar" -H "x-fund-radar-secret: $SECRET" \
  -d '{"mode":"backfill","start":"2026-09-01","end":"2026-12-04","maxFilings":400}'
```

## Tests
```bash
cd supabase/functions/fund-radar
DENO_NO_PACKAGE_JSON=1 deno test --no-config -A test/
```
The pipeline integration test runs when `FUND_RADAR_TEST_REST_URL` (a PostgREST root with the migration
applied) and `FUND_RADAR_TEST_JWT_SECRET` are set; otherwise it is skipped.
