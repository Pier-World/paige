# Network Atlas data

Atlas ranks the team's contacts for a fund. The source is `scripts/atlas/atlas.html`.
`python3 scripts/atlas/build_platform.py` writes `public/atlas/index.html` (served at `/atlas/index.html`,
framed by `/admin/atlas`), pointing its libraries at the copies in `public/atlas/vendor/` so no
third-party script runs on pier.vip. It holds no contact data. Inside pier.vip it reads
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

A scheduled task runs after the CRM daily sync and keeps the data current:

- `atlas_load.py crm`: new CRM people are added; for people already here, the CRM's firm, title, place
  and LinkedIn link win over an older LinkedIn export; CRM and deal-tab facts are rewritten; deal
  status changes since the last run go to `model_outcomes`.
- `atlas_load.py facts`: LP positions, check sizes, interests and passes said in Granola meetings,
  each with the meeting id and a short quote.
- `atlas_load.py funds`: the Notion fund pipeline into `atlas_funds`.

The runbook the task follows is kept with the project files (network-atlas/sync/SYNC.md).

## Scoring

Rank = fit (thesis, role, place, stage) x Propensity (observed LP behaviour: deal tabs, CRM LP tags,
LP positions said in meetings, team feedback) x Reach (how well the team knows them). A missing
record is neutral. The LinkedIn LP-likelihood rating is shown but never scored. A fund's own deal
tab is left out of its own ranking.

Phase 2 additions:
- Meaning-based matching. Each person's own words (title, firm, industries, expertise, investing strategy,
  CRM mandate and interests, never anything about LP likelihood) are embedded with Supabase's built-in
  gte-small model in the `atlas-embed` edge function and stored in `atlas_embeddings`. A search embeds the
  fund text and gets back the network's closest tenth (`atlas_semantic`, admins only). Someone at the 90th
  percentile gets no lift and someone at the 99th or above gets the full lift (`SEM_W`, 0.2 of the room left
  in the thesis score). It only ever lifts a person: a keyword match is never lowered. Platform only; the
  artifact keeps keyword matching. `python3 scripts/atlas/atlas_embed.py` embeds whoever is new or changed.
- Facts lose weight with age (half-life 1.5 years for LP behaviour, 1 year for meetings).
- Best per firm (default), Everyone, and Cold but perfect (strong fit, nobody on the team knows them well).
- Team members and their colleagues are recognised from the network owners' names and left out of results.

## Weekly grade

`node scripts/atlas/atlas_grade.mjs --out <dir> [--deals deals.json]` runs the built platform page against the
live data and, for every CRM deal tab, reports where the people who said yes land under Atlas, Atlas without
meaning-based matching, LP likelihood alone, and the team's own picks. It reads only. The scheduled task
"Network Atlas weekly grade" runs it on Mondays (runbook: /mnt/project-files/network-atlas/grade/GRADE.md).

## Phase 3: learning from outcomes

- A thesis floor (`THESIS_FLOOR`, 0.2): a profile that never mentions a fund's theme is weak evidence against
  someone, so they stay in the order by role, propensity and reach instead of tying at zero. This is what lets
  relationship-driven LPs (LingJun's yeses) surface.
- Team members are recognised with short first names too ("Ben" for "Benjamin").
- `atlas_learn.mjs` fits a logistic regression on the logs of the six factors Atlas multiplies, with weights pulled
  toward the hand-set 1. The weekly grade runs it in shadow: leave one deal out, rank the whole network with the
  learned weights, and compare with the hand-set ranking. It only says "propose" once there are 200 outcomes
  (people on a tab who were at least pitched) and the learned weights win on every held-out deal. A fund type
  (venture, hedge, fund of funds...) gets its own weights at 80 outcomes of its own. Nothing switches automatically.
- Atlas-sourced picks: people starred in Atlas's shared shortlist for a fund that maps to a deal. The grade compares
  their yes rate with the team's own picks on the same tab, so the head-to-head needs no new CRM column.
