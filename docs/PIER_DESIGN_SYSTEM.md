# Pier design system

The member platform looks and reads like joinpier.com: a near-white page, black type, one serif for names and headlines, sage as the only accent, and black and white photographs. It is a working app first. If a screen starts to look like a poster, take something away.

## Principles

1. **The deal, gathering or benefit is the loudest thing on the page.** Its name is set in the serif. Everything around it is quiet.
2. **Photos support the words.** They stay small enough that the name and terms are read first.
3. **Figures line up.** Terms sit in one column so members can compare down the page.
4. **Nothing pretends.** A listing with no minimum or target leaves the line out. It never shows "TBD" or a zero.
5. **One accent.** Sage marks progress, focus and included-with-membership. Actions are ink.

## Color

Defined in `src/index.css`, used through `tailwind.config.js`. No raw hex in classes.

| Token | Hex | Use |
|---|---|---|
| `ink` | `#0F0F10` | Text, primary buttons, the active filter |
| `midnight` | `#2A2A2C` | Hover on ink |
| `body` | `#3A3A3E` | Paragraphs |
| `slate` | `#6B6B70` | Labels and secondary text (5:1 on the canvas) |
| `parchment` | `#FBFAF7` | Page canvas and side menu |
| `paper` | `#F5F5F2` | Quiet fills inside a card |
| `porcelain` / `card` | `#FFFFFF` | Cards |
| `limestone` / `border` | `#E8E7E4` | Hairlines |
| `sage` | `#8FA393` | Small marks on dark, the glow behind page titles |
| `sage-deep` | `#5E7263` | Accent text, progress bars, focus |
| `sage-wash` | `#F1F4F1` | Accent panels and empty photo areas |
| `ledger` | `#3E5444` | Success |
| `danger` | `#7A2A2A` | Errors and destructive actions |

A soft sage glow sits behind the top right of every page (`.app-canvas`). There is no texture.

The Venture Terminal (`/admin/venture`) keeps its own dark look on purpose.

## Type

- **Serif (`font-display`)**: page titles, section titles, and the names of deals, gatherings and benefits. One weight, tight tracking. Never below 22px, never for buttons, labels or figures in a table.
- **Satoshi (`font-body`)**: everything else.
- Both load from their own hosts: the serif from the marketing site, Satoshi from Fontshare. **Do not commit font files.** This repository is public.

| Role | Size | Class |
|---|---|---|
| Page title | 40 to 54px | `.page-title` |
| Section title | 28 to 34px | `.section-title`, via `SectionHeader` |
| Deal, gathering, benefit name | 24 to 30px | `font-display` |
| Body | 15 to 16px | |
| Label | 13 to 14px, sentence case | `.eyebrow` |

Every amount, count, percent and date in a column uses `font-mono-data`. It sets tabular figures, not a monospaced font.

## Shape and space

- Radius: inputs and menu items `rounded-pier` (14px), photos inside a card `rounded-pier-md` (18px), cards `rounded-pier-lg` (24px), large panels `rounded-pier-xl` (28px). Buttons, filters and tags are pills.
- A photo sits 10px inside its card, so the two corners stay parallel.
- Cards have a hairline and no shadow. Shadows are for things that float: the active menu item, the phone tab bar, the deal terms panel, dialogs.
- Page frame: `.page-frame`, 1276px at most.
- Steps: 4, 8, 12, 16, 24, 32, 40, 48, 64.

## Components

Use these before writing a new one.

| Need | Component |
|---|---|
| Page title, intro and one action | `PageHeader` |
| Section title with a count or link | `SectionHeader` |
| Button, or a link that looks like one | `Button`, `buttonClass()` |
| Filters | `Chip` in a `ChipGroup` (`role="group"`, `aria-pressed`) |
| Status or kind tag | `Badge` |
| "Opens this" on a card | `RoundArrow` |
| Two-across deal card | `DealPlate` |
| One deal per row | `DealRow` |
| Past deals | `ClosedDealList` |
| Dashboard lead | `FeaturedDeal` |
| Gathering | `EventCard`, `EventListItem`, `PastEvents` |
| Benefit | `PartnerCard`, `BenefitTile` |

## Deal Flow

- **Closing soon** comes first, two `DealPlate` cards across on desktop. An odd one out takes a full row, so no half is left empty.
- **Open** follows, one `DealRow` each: photo left, story in the middle, terms in a column on the right that lines up from row to row.
- **Closed** is a plain list of names. Every member sees the real name of a past investment.
- **On phones every deal is a photo card.** Side by side layouts are too tight there.
- Standard members see "Terms with Pier+" once per deal, never a stack of blurred values in a list.
- Format terms with `dealFacts()`. Format close dates with `formatCloseDate()`, because a plain `new Date('2026-12-31')` prints the day before in the Americas.

## Photos

- Deals use `capital_deals.cover_image_url`. Without one, `dealPhoto()` picks a stable photo from `public/deal-photos` (sources and rights in its README).
- Library photos are black and white: bridges, dams, towers, halls. No 3D renders, no generated images, no stock people.
- Gatherings and benefits without a photo show the date or the kind of benefit on sage. Never a broken image.
- Always reserve the shape before the photo loads.

## Shell

- Desktop: a side menu on the canvas color with the wordmark, the membership tag, four pages, then Getting started, Share feedback and the account. The active page is a white pill.
- Phones and tablets: a top bar with the wordmark and account, and a floating tab bar. The tab bar hides while a field has focus.
- Pages scroll inside `<main>`, never the document. `<main>` stays `relative` so screen-reader labels and other absolute content scroll with it; `npm run shots` reports any extra scroll.
- The site banner is one centered line, 32px tall, and the whole bar is the link (full width, so it is an exception to the 40px tap target). Pier's three bars count down its last three days, one going out each day, always with the days left in words. The bars rise once when the platform opens; after that the banner is still.

## Words

Plain and short. Deal Flow, Gatherings, Member Benefits, Share an opportunity. Keep privacy, eligibility and investment disclosures.

## Accessibility

WCAG 2.2 AA. Check contrast on the rendered component, keyboard focus, and tap targets (40px at least). States are always written in words, not color alone.

## Motion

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
| `--duration-image` | 280ms | Photography opacity reveal |
| `--duration-disclosure` | 210ms | Expand / collapse |
| `--duration-progress` | 500ms | Progress bars (existing) |
| Membership ceremony | Preserve CSS reveal timings | `MembershipReveal` only |

Easing by job: enter, exit and press use `--ease-out` / `EASE_OUT` `cubic-bezier(0.16, 1, 0.3, 1)` (`--ease-enter` is an alias); elements that move while staying on screen use `--ease-in-out` / `EASE_IN_OUT` `cubic-bezier(0.77, 0, 0.175, 1)`; color and hover changes use `--ease-house` `cubic-bezier(0.4, 0, 0.2, 1)`. Never ease-in. Never enter from `scale(0)`: start at 0.9 to 0.95 with opacity 0. Shared-layout springs are critically damped (`LAYOUT_SPRING`). Ordinary movement ≤ 6–8px.

### Ownership

| Interaction | Mechanism |
|---|---|
| Main-column route enter | Framer Motion (`PageTransition`) — enter only |
| Active profile tab | Framer Motion `layoutId` |
| Sidebar, tab bar and filter pills | Color change only |
| Overlays / account menu | Framer Motion `AnimatePresence` |
| Disclosures | CSS grid `0fr`→`1fr` (`Disclosure`) |
| Skeleton → content | CSS `.content-reveal` |
| Image load | CSS opacity (`FadeImage`) |
| Membership reveal | Existing CSS (`.pier-reveal*`) + greeting `.membership-handoff` |
| Color / press | `.pressable` (color + transform, `--duration-micro`, `--ease-out`, scale `--scale-press` 0.98 on `:active`; none under reduced motion). Plain `transition-colors` where there is no press. |

**View Transitions API:** Not used. React Router 6.22 has no first-class View Transition integration; combining it with Framer Motion on the same elements risks double animation; scroll restoration and reduced-motion fallovers are cleaner with a single owner (FM + CSS).

### Must remain still

Deal rows, term sheets, financial figures, accreditation fields, admin tables, long opportunity lists (no stagger), backgrounds, the site banner once its bars have risen, persistent membership chrome. No count-ups, Ken Burns, parallax, hover lifts, or artificial delays.

### Reduced motion

Honor `prefers-reduced-motion` in CSS and Framer Motion (`useReducedMotion`). Under reduced motion: no spatial morphing, no traveling indicators , no decorative loops; navigation and actions remain fully functional.
