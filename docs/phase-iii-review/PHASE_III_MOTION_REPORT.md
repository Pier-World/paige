# Pier Phase III — Motion & perceived performance

Interaction craftsmanship pass on the capital markets shell. Continuity over spectacle; no visual redesign.

## View Transitions API

**Rejected.** React Router 6.22 lacks first-class View Transition support; pairing `document.startViewTransition` with Framer Motion on the same nodes risks double-driving opacity/transform; enter-only page fades + `layoutId` hairlines already meet the continuity goal with clearer reduced-motion and scroll-restoration behavior.

## Scroll restoration & loading

- `ScrollToTop` saves main scroll when leaving a collection index for its detail; restores on POP or detail→index; otherwise resets.
- Deal Flow / Gatherings / Partners persist filter (and Partners search) in `sessionStorage` via `routeMemory`.
- `useCapitalLoad` cache + collection memory clear on logout / auth wipe (`clearCapitalCache`, `clearRouteMemory`).
- Sidebar route prefetch on hover/focus; idle warm of capital chunks unchanged.
- Cached navigations skip skeletons (`loading` false when cache hit); cold loads use layout-matched `LoadingState` with `.content-reveal` handoff (~200ms opacity).

## Inventory of modified / added files

**Added:** `src/lib/motion.ts`, `src/lib/routeMemory.ts`, `src/lib/routeMemory.test.ts`, `src/components/motion/{PageTransition,ContentReveal,Disclosure,FadeImage}.tsx`

**Updated (core):** `src/index.css`, `src/components/layout/{CapitalMarketsLayout,CapitalMarketsSidebar,ScrollToTop,AccountMenu}.tsx`, `src/components/ui/Chip.tsx`, `src/context/AuthContext.tsx`, `src/lib/useCapitalLoad.ts`

**Updated (surfaces):** Deals / Events / Partners / Dashboard / Deal detail / Onboarding; `GetOrientedCard`, `MembershipReveal`, `SubmitOpportunityDialog`, `PartnerCards`, `EventCard`, `UpgradePrompt`, `AccreditationField`

**Docs:** `docs/PIER_DESIGN_SYSTEM.md` (Motion section), this report

## Interaction table

| Interaction | Duration | Easing | Owner |
|---|---|---|---|
| Page enter (editorial) | 220ms | enter | FM `PageTransition` |
| Page enter (financial) | 160ms | enter | FM `PageTransition` |
| Nav gilt hairline | ~260ms | layout spring | FM `layoutId` |
| Chip underline | ~200ms | layout spring | FM `layoutId` |
| Overlay enter / exit | 200 / 140ms | enter / house | FM `AnimatePresence` |
| Account menu | 120ms | enter | FM |
| Disclosure | 210ms | house | CSS grid |
| Content reveal | 200ms | enter | CSS |
| Image reveal | 280ms | house | CSS |
| Onboarding step | 230ms | enter | FM |
| Membership veil | existing 800/700ms | CSS | `.pier-reveal*` |
| Greeting handoff | 700ms | enter | CSS `.membership-handoff` |
| Progress bars | 500ms | house | existing CSS |
| Color / press | 150ms / scale 0.99 | house | existing |

## Rejected / removed during review

- Count-up statistics (explicitly out of scope; financial values stay immediate).
- Horizontal page slides; staggered deal rows; Ken Burns / parallax / hover image zoom.
- View Transitions API (see above).
- Migrating `framer-motion` → `motion` package (rebrand only; no functional need).
- Extra animation libraries (Anime, Lottie, Three, etc.).
- `OverlayPresence` helper (unused after direct dialog wiring).
- Exit-delayed route transitions (`mode="wait"` on shell) — enter-only to avoid navigation lag.

## Remaining limitations

- Collection filter memory is session-scoped, not URL-encoded (deep links do not carry filters).
- Mailto actions acknowledge “request started,” not server confirmation (no backend receipt).
- Mobile nav drawer still mounts/unmounts without exit animation when closed via route change.
- Lab INP/CLS field metrics were not captured in this pass; see build/test results in the implementation notes.
