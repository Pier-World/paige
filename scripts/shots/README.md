# Screenshot harness

`npm run shots` builds the app against mocked Supabase data, signs in a fake Premium member,
and saves full-page screenshots of the main member pages at 1440px and 390px (iPhone 13),
plus `report.md` with each page's layout shift (CLS), extra scroll (how far
it keeps scrolling past its end, which should be 0) and console errors.

| Flag | What it does |
| --- | --- |
| `--worst` | Worst-case data: 80-character fund names, two-letter names, missing logos and terms, $0 and $2.4B, Korean, Japanese and Nordic names, 30 deals, 42 members |
| `--level Standard` | A Standard member, so deal terms are locked |
| `--slow` | Throttled network, to catch content that jumps while loading |
| `--routes /deals,/events` | Only these pages |
| `--clock 2026-12-31T20:00:00Z` | Show pages at that moment. Sample data keeps its own dates |
| `--out shots/before` | Output folder (default `shots/<git sha>`) |

Before and after for a PR: run it on the base branch with `--out shots/before`, then on your
branch with `--out shots/after`, and compare the folders. Reduced motion is on, so pages are
captured in their final state. Data lives in `fixtures.mjs`; the shapes follow
`src/types/supabase.ts`. Nothing here talks to the real Supabase project.

First run only: `npx playwright install chromium`, or set `SHOTS_CHROMIUM=/path/to/chromium`
to use a Chromium you already have.
