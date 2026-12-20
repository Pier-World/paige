# Pier design system — institutional editorial minimalism

Phase III finishing (2026-12) builds on Phase II composition. Preserves IA, routes, membership logic, and Pier brand signatures. Extends Phase I tokens into two complementary expression modes with image presentation rules and quieter shared filters.

## Creative direction

Quiet, considered, international, precise. Discretion of a private investment institution; hospitality of a members club; editorial sophistication of an independent publication; clarity of modern software.

**Thesis:** A contemporary private institution for capital, culture and relationships.

**Reference weighting:** ~60% NeueHouse (editorial composition, type, whitespace) / ~40% Soho House (member utility, modular programming discovery). Secondary: Aman (restraint), Linear (precision), Luma (event hierarchy).

**Reference access note:** Concu Soho House case study content was reviewed (research themes, modular programming, hospitality UX). Terrane NeueHouse case study narrative was reviewed; detailed proprietary UI frames were not fully inspectable via the public page—direction inferred from stated principles and Pier’s own editorial shell. Do not treat this as a visual audit of unavailable screens.

## Two modes of expression

One system. Two compositional modes. Shared tokens, type families, spacing, focus states, and primitives.

### Mode A — Institutional utility

**Surfaces:** Deal Flow, deal detail, accreditation, forms, account settings, dense filters.

**Intent:** Professional decision-making.

**Composition:** Moderately dense, precise, financially credible. Minimal decorative imagery. Quiet stats strips and editorial tabs over KPI card stacks. Open listing rows with restrained separation. Gilt is not used for urgency.

### Mode B — Editorial membership

**Surfaces:** Dashboard (Overview), Events (Gatherings), Partners, membership presentation.

**Intent:** Arrival, belonging, cultural anticipation, curated privileges.

**Composition:** Photography-led features, stronger display type, intentional whitespace, asymmetric or split grids where content warrants. Inverse carbon feature modules allowed when photography and membership narrative justify them. Orientation and admin tasks are compact and secondary to membership value.

Consistency does **not** require identical page compositions.

## Application shell

**Chosen direction: Natural Paper rail (Direction B).**

- Sidebar surface: `paper` (`#EFEDE7`) against ivory canvas (`parchment` / `#F7F6F2`).
- Brand lockup: approved three-rectangle mark (`/pier-logo-mark.png`) + Cormorant “Pier” wordmark; membership via fine gilt rule + tier label—not a promotional gilt pill.
- Active nav: typography weight + gilt hairline indicator (no filled porcelain rectangle).
- Preserve negative space; do not fill the rail with decorative modules.
- Directions A (refined ivory) and C (inverse carbon) remain rejected: A lacked architectural boundary; C risked generic fintech chrome.

## Image presentation

| Category | Ratio / fit | Overlay / metadata | Notes |
|---|---|---|---|
| A. Editorial photography | Compact fixed-height media bands with `object-cover` | Minimal gradient only when text must sit on the image | Prefer moving date/city into adjacent copy panels; never letterbox |
| B. Designed event artwork | Same compact bands (`h-44`–`h-60`); `object-cover` | **No** date/status overlays on the artwork | Do not expand square source art to full content width; give the text block room instead |
| C. Partner photography | Consistent 3:2 grid covers; `object-cover` | Metadata outside the image | Graceful empty paper surface when missing |
| D. Member portraits | Consistent crop; no likeness editing | Respect privacy / unlisted defaults | Do not invent portraits |

Utilities: `.img-editorial`, `.img-event-artwork`, `.img-partner`. Lazy-load non-LCP imagery. Avoid layout shift with reserved aspect boxes.

## Shared filters

Use `.chip` / `.chip-active` for category and type filters across Deal Flow, Events, and Partners.

- Role: `role="group"` (filters), not `tablist`, unless true tabs with panels.
- Active state: medium weight + hairline underline; transparent rest state.
- Visible focus ring required.
- Partners discovery: open toolbar (hairline rule), not a heavy bordered control tray. “All categories” discloses remaining taxonomy; search integrates on the same baseline.

## Color

| Token | Hex | Role |
|---|---|---|
| Carbon / `ink` | `#171816` | Primary text, primary actions, closing urgency |
| Graphite / `midnight` | `#30312E` | Secondary dark (avatars, deep tiles, inverse features) |
| Warm Ivory / `parchment` | `#F7F6F2` | Application canvas |
| Natural Paper / `paper` | `#EFEDE7` | Shell rail, secondary surfaces, insets |
| Porcelain / `card` | `#FDFCFA` | Cards and containers |
| Limestone | `#DAD8D0` | Borders |
| Stone / `slate` | `#5F625C` | Secondary type (AA-adjusted) |
| Muted Olive / `olive` | `#666D5B` | Rare purposeful accent |
| Ledger | `#3E4638` | Success / open states |
| Gilt | `#B8925A` | Membership identity only |
| Danger | `#7A2A2A` | Destructive / errors |

### Gilt discipline

Gilt expresses membership identity and select brand markers. It must **not** signal closing status, contribution CTAs, or generic urgency. Closing opportunities use carbon emphasis (badge + left rule). Operational states use ledger, ink, slate, or danger with explicit labels.

### Background texture

Retain subtle paper grain on the canvas (~1.4% opacity). Do not increase opacity. Do not place decorative noise behind dense financial tables or forms. Prefer clarity over material theatrics.

## Typography

Retain Cormorant + Inter.

| Role | Desktop range | Family |
|---|---|---|
| Editorial feature | 44–52px | Cormorant |
| Main page title (`.page-title`) | 36–44px | Cormorant |
| Section heading | 25–30px | Cormorant |
| Opportunity / partner title | 22–26px | Cormorant |
| Navigation | 14–15px | Inter |
| Body | 14–16px | Inter |
| Metadata | 12–13px | Inter |
| Editorial eyebrow (`.eyebrow`) | 11–12px | Inter |

Use tabular numerals (`.font-mono-data`) where comparison matters. Prefer Inter for filters, forms, buttons, and dense data.

## Composition guidance

Each page should answer: what is the member here to do; what appears first; what is visible without scrolling; what deserves emphasis; what can be simplified.

| Page | First-viewport priority | Avoid |
|---|---|---|
| Overview | Greeting + featured gathering or opportunities | Full orientation checklist dominating the fold |
| Deal Flow | Opportunity list after short assured intro | Large promotional submit module above the list |
| Gatherings | Featured photography + register action | Shallow banner crops and full-width desktop CTAs |
| Partners | Discovery toolbar + image-led privileges | Coupon marketplace framing |

Reusable patterns:

- Eyebrow → display title → short supporting line → hairline rule.
- Compact orientation: progress + next action + expandable steps.
- Stats as a horizontal numeric strip, not three framed KPI cards.
- Featured split: photography + inverse or porcelain narrative panel.
- Partner featured grid (image-led) + open list rows for the remainder.

## Surfaces & materiality

- Canvas: warm ivory + fixed SVG paper grain at ~1.4% opacity (`body::before`), `pointer-events: none`, disabled under `prefers-reduced-motion`.
- Shell: natural paper rail with limestone hairline.
- Modules: porcelain with limestone borders; elevation reserved for true overlays (`shadow-modal`).
- Radius: 4px (`pier`) / 6px (`pier-md`) / 8px (`pier-lg`).

## Spacing

Prefer 4 / 8 / 12 / 16 / 24 / 32 / 40 / 48 / 64. Page frame max-width 1200px unchanged. Prefer shared utilities over one-off padding.

## Product language (authenticated)

Prefer institutional clarity over promotion: Overview, Selected opportunities, Gatherings, Partner network / Member privileges, Your membership, Share an opportunity. Preserve privacy, eligibility, and investment disclosures.

## Accessibility

Target WCAG 2.2 AA. Validate contrast on rendered components (not tokens alone), keyboard focus, disclosure controls, and tap targets. Closing and membership states must remain labeled in text—not color alone.

## Motion (Phase III)

**Principle:** Continuity over spectacle. Motion communicates place, hierarchy, intent, progression, and completion. It must never compete with investment information, photography, or typography. Familiar use should feel less animated over time.

### Tokens (`:root` / `src/lib/motion.ts`)

| Token | Duration | Use |
|---|---|---|
| `--duration-micro` / `MOTION.micro` | 120ms | Popovers, micro-acks |
| `--duration-color` | 150ms | Color / border (existing) |
| `--duration-financial-page` | 160ms | Deal Flow, deal detail, Profile enters |
| `--duration-state` | 200ms | Standard state / content reveal |
| `--duration-page` | 220ms | Editorial page enters |
| `--duration-onboarding` | 230ms | Onboarding step crossfade |
| `--duration-overlay` / exit | 200ms / 140ms | Dialogs (exit faster) |
| `--duration-nav` | 260ms | Traveling sidebar gilt hairline |
| `--duration-chip` | 200ms | Shared filter underline |
| `--duration-image` | 280ms | Photography opacity reveal |
| `--duration-disclosure` | 210ms | Expand / collapse |
| `--duration-progress` | 500ms | Progress bars (existing) |
| Membership ceremony | Preserve CSS reveal timings | `MembershipReveal` only |

Easing by job: enter, exit and press use `--ease-out` / `EASE_OUT` `cubic-bezier(0.16, 1, 0.3, 1)` (`--ease-enter` is an alias); elements that move while staying on screen use `--ease-in-out` / `EASE_IN_OUT` `cubic-bezier(0.77, 0, 0.175, 1)`; color and hover changes use `--ease-house` `cubic-bezier(0.4, 0, 0.2, 1)`. Never ease-in. Never enter from `scale(0)`: start at 0.9 to 0.95 with opacity 0. Shared-layout springs are critically damped (`LAYOUT_SPRING`). Ordinary movement ≤ 6–8px.

### Ownership

| Interaction | Mechanism |
|---|---|
| Main-column route enter | Framer Motion (`PageTransition`) — enter only |
| Sidebar gilt hairline | Framer Motion `layoutId` |
| Filter underlines | Framer Motion `layoutId` via `Chip` |
| Overlays / account menu | Framer Motion `AnimatePresence` |
| Disclosures | CSS grid `0fr`→`1fr` (`Disclosure`) |
| Skeleton → content | CSS `.content-reveal` |
| Image load | CSS opacity (`FadeImage`) |
| Membership reveal | Existing CSS (`.pier-reveal*`) + greeting `.membership-handoff` |
| Color / press | `.pressable` (color + transform, `--duration-micro`, `--ease-out`, scale `--scale-press` 0.98 on `:active`; none under reduced motion). Plain `transition-colors` where there is no press. |

**View Transitions API:** Rejected for Phase III. React Router 6.22 has no first-class View Transition integration; combining it with Framer Motion on the same elements risks double animation; scroll restoration and reduced-motion fallovers are cleaner with a single owner (FM + CSS).

### Must remain still

Deal rows, term sheets, financial figures, accreditation fields, admin tables, long opportunity lists (no stagger), backgrounds/grain, persistent membership chrome. No count-ups, Ken Burns, parallax, hover lifts, or artificial delays.

### Reduced motion

Honor `prefers-reduced-motion` in CSS and Framer Motion (`useReducedMotion`). Under reduced motion: no spatial morphing, no traveling indicators (instant hairline/underline), no decorative loops; navigation and actions remain fully functional.

## Out of scope (intentional)

- IA / route / membership entitlement changes
- Dark-mode capital shell redesign beyond token remaps
- New features, fake data, photography replacement
- Multi-theme marketplace / permanent theme selector
- Changing investment workflows, accreditation logic, or legal copy
