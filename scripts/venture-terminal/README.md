# Venture Terminal data build

Builds the venture manager universe behind `/admin/venture` (Managers tab): every venture fund on SEC Form D
since 2008, merged with outside VC lists. Fund Radar keeps the live hourly feed; this fills history and firms
that never file Form D.

1. **SEC Form D history.** Download every quarterly data set listed at
   https://www.sec.gov/data-research/sec-markets-data/form-d-data-sets (send a User-Agent with a contact email,
   stay under 10 requests a second), then:
   `python3 formd_extract.py <zip dir> filings.jsonl` and
   `deno run --no-config -A classify_history.ts filings.jsonl venture_hist.json`.
   The classifier is Fund Radar's own (`supabase/functions/fund-radar/lib/classify.ts`), so SPVs, wrappers and
   non-venture funds are treated the same way in both places.
2. **Outside lists** (only what each site allows):
   - Emerging Manager Map: the public directory JSON the directory page loads (`/rest/v1/vc_firms?visibility=eq.public`).
   - Shai Goldman's "New VCs under $200M" sheet: tab `$200M fund data` exported as CSV.
   - FundMomentum: the public closings feed `https://fundmomentum.vc/_api/closings/feed?limit=100` (their terms
     forbid pulling the whole fund database; a Pro plan or export agreement is the route to more).
   - EverythingStartups: the free preview rows on /new-vc-funds only (the full table is a paid membership).
   - Not pulled: VC Sheet and Shipshape (terms forbid scraping), Venture Terminal and OpenVC (bot protection),
     Investor Hunt (robots.txt blocks AI crawlers), Dealroom and PitchBook (paid licences), AIraiz (login only).
3. `python3 fetch_radar.py radar.json` pulls Fund Radar's live venture funds (everything newer than the last
   quarterly data set), then
   `python3 build.py venture_hist.json emm.json shai.csv fm.json es.json out/ radar.json` merges everything on a normalized
   firm name (exact, then without generic words, then website domain; a same-name firm in another country is
   kept separate) and writes `firms.json`, `sources.json`, `funds.json` and `coverage.json`.
4. `python3 evidence.py out/ [web_finds.json ...]` collects proof per manager into `out/evidence.json`: articles
   cited by Shai's sheet and FundMomentum, LinkedIn and X pages from the Emerging Manager Map, Fund Radar's matched
   news, and any web-finds files (news and LinkedIn posts found by searching a fund's name; see the docstring for
   the format). Proof is what the page shows instead of filings.
5. `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... python3 load.py out/` upserts into `venture_firms`,
   `venture_firm_sources`, `venture_funds` and `venture_evidence` over the REST API (service role), then deletes
   funds and firms the build no longer produces.

Tests: `python3 -m unittest test_build.py test_evidence.py test_timing.py test_families.py`.

## One manager, several names (families.py)

Large managers file each program under its own name and GP entity, so the name key alone splits them
("Sequoia Capital China Growth", "Kleiner Perkins Select"). `build.py` joins keys that are one manager: a base
name plus two shared people (or the same city when one side names only GP entities), or the same people under a
shared name word in the same state. A join is refused when the same numbered program starts years apart on the
two sides. The build writes `firm_aliases.json` (old key -> firm key; `evidence.py` uses it for web finds) and
`firm_joins.json` (every join and the rule that made it) for review.

## Raise timing (timing.py)

`build.py` calls `timing.model()` for every manager. A raise is the start of a
main fund (earliest of first sale and first filing); raises under 180 days
apart are one raise. The expected gap to the next raise blends the manager's
own median gap with the typical gap for that fund transition (I→II, II→III,
III→IV, IV+), weighted by how many gaps the manager has. The window around it
comes from backtest error quartiles by history depth (about −40% to +35%), so
about half of past raises landed inside it. A curated list's newer vintage is
used as the last raise when it is newer than anything tracked
(`next_raise_basis` = list_reported / list_only). A manager counts as active
when its last raise is within 4 years, or a curated list marks it active
(`listed_active`). Columns are in migration 20261206000100.
