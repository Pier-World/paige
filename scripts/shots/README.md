# Screenshot harness

`npm run shots` builds the app against mocked Supabase data, signs in a fake Premium member,
and saves full-page screenshots of the main member pages and the login pages at 1440px, 1280px
(a short laptop window) and 390px (iPhone 13), plus `report.md` with each page's problems.

`npm run check:pages` does the same and exits with code 1 if any page has a problem (2 if the run
itself failed). The daily health check runs it against the live build with `--url https://pier.vip`:
the live app, still with sample data. No real data is read, and any request that could change
something is blocked.

`pageChecks.mjs` looks for what a member would notice but no error log records:

- scrolling past the end of the page, or a long empty stretch at the end
- a page wider than the screen
- a button, link or field hidden under something else
- broken photos, fonts that didn't load, a blank page, a page that opens a different one
- content that jumps while loading, failed requests and JavaScript errors

When a bug of a new kind gets through, add a check for it there.

| Flag | What it does |
| --- | --- |
| `--worst` | Worst-case data: 80-character fund names, two-letter names, missing logos and terms, $0 and $2.4B, Korean, Japanese and Nordic names, 30 deals, 42 members |
| `--level Standard` | A Standard member, so deal terms are locked |
| `--slow` | Throttled network, to catch content that jumps while loading |
| `--routes /deals,/events` | Only these pages |
| `--clock 2026-12-31T20:00:00Z` | Show pages at that moment. Sample data keeps its own dates |
| `--url https://pier.vip` | Check a deployed build instead of building this branch |
| `--out shots/before` | Output folder (default `shots/<git sha>`) |

Before and after for a PR: run it on the base branch with `--out shots/before`, then on your
branch with `--out shots/after`, and compare the folders. Reduced motion is on, so pages are
captured in their final state. Data lives in `fixtures.mjs`; the shapes follow
`src/types/supabase.ts`. Nothing here talks to the real Supabase project.

First run only: `npx playwright install chromium`, or set `SHOTS_CHROMIUM=/path/to/chromium`
to use a Chromium you already have.
