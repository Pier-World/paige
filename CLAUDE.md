# Pier platform (pier.vip)

React 18 + Vite 5 + Tailwind 3.4 + framer-motion 11, Supabase backend. Active work lives on
`platform-overhaul-capital-markets` (not `main`); merging into it deploys pier.vip within a minute.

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
- `npm run check:pages` opens every member page at three sizes and fails on problems no error log shows:
  scrolling past the end, covered buttons, sideways scroll, broken photos, blank pages. Run it on every
  visible change, and add `--level Standard` or `--worst` when the change depends on either.
- `npm run shots` for before/after screenshots at 1440px and 390px (see `scripts/shots/README.md`).
  Add `--worst` to render worst-case data. Every visible change ships with before and after.

## Skills

`.claude/settings.json` enables Emil Kowalski's `emil` plugin (github.com/emilkowalski/skills).
Useful ones here: `/emil:emil-design-eng` (review), `/emil:mobile-native`, `/emil:break-ui`,
`/emil:fix-layout-shift`, `/emil:interrupt-ui`, `/emil:review-animations`.
