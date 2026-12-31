# Pier platform (pier.vip)

React 18 + Vite 5 + Tailwind 3.4 + framer-motion 11, Supabase backend. Active work lives on
`platform-overhaul-capital-markets` (not `main`); merging into it deploys pier.vip within a minute.

## Read first

- `docs/PRODUCT.md`: who Pier serves, member tiers and who sees what. Read before changing what a
  member can see or do, or any copy.
- `docs/SECURITY.md`: what we protect and the rules for data, admin tools and email. Read before
  touching Supabase, sign-in, access checks, edge functions or anything under `/admin`.

## Before any PR is ready

1. Run the `verify` skill (`npm run verify`). All checks must pass.
2. Run `/code-review` on the branch and fix what it confirms.
3. After any fix from step 2, run `npm run verify` again. Report the last run, not an earlier one.

Merging deploys to members. Merge only when Spencer has asked for that PR to be merged.

## Before any UI change

- Read `docs/PIER_DESIGN_SYSTEM.md`. It is the source of truth for tokens, components, how Deal Flow
  is laid out, motion ownership and what must stay still. Where a generic skill disagrees, the design
  system wins.
- Use tokens from `src/index.css`, `tailwind.config.js` and `src/lib/motion.ts`. No raw hex or
  arbitrary color classes; `npm run lint` fails on them.
- Sage is the only accent: progress, focus and included-with-membership. Actions are `ink`.
- Never commit font files. The serif is licensed and this repository is public.

## UI rules (the why is in the design system and in the `emil` plugin skills)

- Financial information stays still: deal rows, figures, term sheets, admin tables, long lists.
  Every amount, count, percent and date column uses `font-mono-data` (tabular figures), as
  deal rows, deal detail and admin tables already do.
- Motion: under 300ms, ease-out to enter and exit (`EASE_OUT` / `--ease-out`), exits faster, never
  ease-in, never from `scale(0)`. Name the transitioned properties; never `transition-all`.
- Pressables use the `pressable` utility so taps feel answered (scale 0.98 on press).
- Phones: inputs stay at 16px on touch (global rule in `index.css`), hover is gated by
  `hoverOnlyWhenSupported`, full-height areas use `dvh`/`svh`, fixed bars pad with
  `env(safe-area-inset-*)`. Never disable zoom.
- Reduced motion: keep opacity, drop movement (`useReducedMotion`, `prefersReducedMotion()`).

## Checks

- `npm run lint` (includes the Pier design rules in `eslint/pier-design.js`)
- `npm test`
- `npm run build`
- `npm run verify`: opens every page as each kind of visitor, uses the main flows and simulates an
  outage. A new route must be added to `scripts/verify/verify.mjs` or it fails.
- `npm run check:pages`: a quicker look at the member pages for problems no error log shows (scrolling
  past the end, covered buttons, broken photos). `verify` includes these checks. Use this one while
  working on a visible change, with `--level Standard`, `--worst`, or `--url` for a deployed build.
- `npm run shots` for before/after screenshots at 1440px and 390px (see `scripts/shots/README.md`).
  Add `--worst` to render worst-case data. Every visible change ships with before and after.

## Skills

`.claude/skills/verify` is the pre-release check above.

`.claude/settings.json` enables Emil Kowalski's `emil` plugin (github.com/emilkowalski/skills).
Useful ones here: `/emil:emil-design-eng` (review), `/emil:mobile-native`, `/emil:break-ui`,
`/emil:fix-layout-shift`, `/emil:interrupt-ui`, `/emil:review-animations`.
