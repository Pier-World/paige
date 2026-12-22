# Network Atlas data

Atlas ranks the team's contacts for a fund. The page is `public/atlas/index.html` (served at
`/atlas/index.html`, framed by `/admin/atlas`). It holds no contact data. Inside pier.vip it reads
everything from `rpc/atlas_export` and writes through the other `atlas_*` functions, all of which
check `fund_radar_is_admin()`. The same file also runs as the Claude artifact, where the data is
inlined at build time.

Tables (migration `supabase/migrations/20261222000000_network_atlas.sql`):

| Table | What it holds |
| --- | --- |
| `atlas_people` | One row per person, keyed by LinkedIn path (or `first\|last\|firm`). Name, firm, title, place, LI Profiler fields in `profile`. |
| `atlas_connections` | Who on the team is connected to whom, and since when. |
| `atlas_facts` | Everything learned about a person over time: CRM relationship and tags, deal-tab status, Granola notes (interest, LP positions, check size, passes), team feedback from Atlas. Each fact keeps its source. |
| `atlas_funds` | Copy of the Notion fund pipeline (not Passed). |
| `atlas_shortlist` | Shared shortlist per fund. |

Searches are logged to `model_predictions` (feature `network_atlas`) and feedback to
`model_outcomes`, so the Scorecard can grade the ranking.

## Loading

```
python3 -I scripts/atlas/convert_network.py export.csv network-ben.json "Ben Pucci" "Ben" "Ben's LinkedIn export"
python3 -I scripts/atlas/crm_to_atlas.py contacts-values.json crm.json
python3 scripts/atlas/atlas_load.py network network-ben.json
python3 scripts/atlas/atlas_load.py crm crm.json
```

`atlas_load.py` needs `VITE_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; `--dry-run` prints
counts only. Emails, phone numbers, amounts and notes are dropped before anything is stored.
Teammates can also upload their own LinkedIn export from the Atlas page.

## Nightly sync

A scheduled task keeps the facts current: CRM Contacts and deal tabs (rewritten as `crm` and
`deal_tab` facts), new Granola notes (as `granola` facts with a link to the meeting), the Notion
pipeline (into `atlas_funds`), and deal status changes (into `model_outcomes`).

## Scoring

Rank = fit (thesis, role, place, stage) x Propensity (observed LP behaviour: deal tabs, CRM LP tags,
LP positions said in meetings, team feedback) x Reach (how well the team knows them). A missing
record is neutral. The LinkedIn LP-likelihood rating is shown but never scored. A fund's own deal
tab is left out of its own ranking.
