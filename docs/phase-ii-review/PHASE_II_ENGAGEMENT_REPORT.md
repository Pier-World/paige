# Pier Phase II — Creative Direction & Product Design Engagement Report

Independent multidisciplinary design engagement. Subjective creative judgment is labeled as such. Measured results are from like-for-like desktop inspection at approximately **1216×814** CSS pixels unless noted.

Screenshots: `docs/phase-ii-review/01–05-*.png`.

---

## 1. Independent critique of the initial platform

Phase I established credible institutional tokens (Cormorant/Inter, warm monochrome, porcelain modules, restrained radius). The four primary member pages still read as **administrative software with a sophisticated theme**:

- **Dashboard:** Orientation consumed ~500px and pushed membership value (deals/events) near or below the fold.
- **Deal Flow:** Promotional headline + large contribution module + three KPI cards delayed the first opportunity (~600px).
- **Events:** Oversized CMS-style cards; shallow ~5:1 image banners; transactional full-width CTAs.
- **Partners:** Strongest page photographically, but filter sprawl and boxed directory energy undercut curation.
- **Shell:** Functional ivory rail; insufficient architectural distinction from the canvas.

Central issue: coherent visual theme, insufficient distinctive product identity through composition and membership experience.

---

## 2. Creative alternatives considered

| Area | Alternatives | Selected |
|---|---|---|
| Shell | A refined ivory · B natural paper · C inverse carbon | **B** |
| Dashboard | Restrained utility stack · Editorial membership homepage | **Editorial** (feature + deals/gatherings, orientation demoted) |
| Deal Flow | Editorial list · Compact institutional | **Compact institutional** with quieter intro/stats/submit |
| Events | Featured editorial · Dense programming collection | **Hybrid** (featured first + denser 2-col collection) |
| Partners | Open editorial grid · Structured cards | **Hybrid** (image-led featured grid + open list rows) |

---

## 3. Application shell — chosen direction

**Natural Paper rail (Direction B).**

Rationale: Creates a clear architectural boundary without fintech-dark chrome (C) or insufficient contrast (A). Cormorant wordmark preserved; membership expressed via fine gilt rule + tier label rather than a gilt pill. Active nav is porcelain inset, not inverse saturation.

---

## 4. Dashboard — chosen composition

**Editorial membership homepage.**

1. Personalized Overview greeting + date  
2. Featured gathering (inverse split when photography exists)  
3. Deal flow + gatherings two-column composition  
4. Compact “Your membership” orientation below primary value  

Rationale: Arrival before administration. Orientation actions and progress math preserved; completed steps no longer dominate by default.

**Product note (not changed):** “Share an opportunity” remains in orientation completion logic. It is engagement, not profile completion—flagged as a potential product mismatch. Completion logic was not silently altered.

---

## 5. Deal Flow — chosen composition

**Compact institutional utility.**

- Title: “Selected opportunities.” with Vestera relationship retained in supporting copy  
- Share action + disclosure as secondary header controls  
- Horizontal stats strip replacing three KPI cards  
- Chip filters retained  
- Closing status uses carbon emphasis (not gilt)

---

## 6. Events — chosen composition

**Featured editorial + denser collection.**

- First upcoming Pier (then partner) event as featured split layout  
- Remaining events in 2-column grid with **16:9** photography  
- Compact register actions on desktop; past events as denser rows  
- Language: Gatherings / Programming

No invented “featured” CMS flag—presentation follows existing chronological/host ordering.

---

## 7. Partners — chosen composition

**Curated privileges with coherent discovery.**

- Unified toolbar: primary categories + More + search  
- Featured image-led cards (3:2) with textual CTAs  
- Remaining partners as open divider rows  
- Pier+ retained as understated eligibility mark

---

## 8–9. Screenshots

| File | Viewport |
|---|---|
| `01-dashboard-desktop.png` | ~1216×814 |
| `02-deals-desktop.png` | ~1216×814 |
| `03-events-desktop.png` | ~1216×814 |
| `04-partners-desktop.png` | ~1216×814 |
| `05-dashboard-mobile-390.png` | 390×844 |

Baseline Phase I screenshots were inspected from the engagement brief; exact baseline PNG files were not re-exported into this folder after a stale Vite process blocked early capture.

---

## 10. Measurable hierarchy improvements

| Metric | Baseline (brief / prior CDP) | After (verified) | Delta |
|---|---:|---:|---:|
| Dashboard orientation module height | ~502px @ ~y211 | Compact module ~125px, placed ~y1470 (below fold) | Orientation no longer dominates fold |
| Dashboard first opportunity (approx.) | ~y788 / 814vh | Deal title ~y619 with featured gathering + deals visible in fold | Earlier membership value |
| Deal Flow first opportunity | ~y600 | **y350** | **~250px earlier** |
| Events card / image | ~525px tall; ~5:1 banner | Featured ~377px; grid images **16:9** (~1.78) | Stronger photography presence |
| Redundant containers | 3 Deal Flow KPI cards; expanded orientation list | Stats strip; compact orientation | Removed framed KPI triad |

Figures are CSS layout measurements for the authenticated member session used in review, not lab-averaged usability metrics.

---

## 11. Design system changes

Updated `docs/PIER_DESIGN_SYSTEM.md`:

- Documented Mode A (utility) vs Mode B (editorial membership)  
- Shell Direction B  
- Gilt discipline (membership only)  
- Composition guidance per page  
- Typography role ranges retained; Cormorant/Inter unchanged  
- No new theme system

---

## 12. Files modified (Phase II product surfaces)

Primary:

- `src/components/layout/CapitalMarketsSidebar.tsx`
- `src/components/capital-markets/GetOrientedCard.tsx`
- `src/components/capital-markets/EventCard.tsx`
- `src/components/capital-markets/PartnerCards.tsx`
- `src/components/capital-markets/OpportunityRow.tsx`
- `src/components/ui/Badge.tsx`
- `src/pages/capital-markets/DashboardPage.tsx`
- `src/pages/capital-markets/DealsPage.tsx`
- `src/pages/capital-markets/CapitalMarketsEventsPage.tsx`
- `src/pages/capital-markets/PartnersPage.tsx`
- `src/lib/capitalDeals.test.ts` (copy assertion aligned to new headline while retaining Vestera check)
- `docs/PIER_DESIGN_SYSTEM.md`
- `docs/phase-ii-review/*`

Unrelated dirty capital-deals import/migration work was left untouched.

---

## 13. Accessibility findings

- Chip/filter controls remain button-based with active states.  
- Orientation expand/collapse uses `aria-expanded`.  
- Closing vs open remain text-labeled; closing no longer depends on gilt alone.  
- Partners search has an accessible name.  
- Full automated axe suite was not run in this engagement. Manual keyboard pass was limited to visual/DOM inspection in the browser tooling available.  
- Contrast of slate-on-ivory and parchment-on-carbon feature panels should remain monitored when photography overlays vary.

---

## 14. Build and regression results

- `npm run build` — **pass**  
- Node tests: membership, orientation, onboarding, profile sections, partner access, capital deals — **43/43 pass**  
- Pre-existing unrelated failure remains in `scripts/lib/accepted-members-import.test.mjs` (conversation route / PierPlusGate expectation)—**not modified**  
- Browser console: no Phase II-specific runtime errors observed during page navigation of the four primary routes  
- Live investment submissions, RSVPs, and partner redemptions were **not** executed against production systems

---

## 15. Known limitations

- NeueHouse proprietary interface frames were not fully reviewable; visual direction is principle-led.  
- Featured dashboard/event treatment depends on available cover imagery and upcoming inventory.  
- Search field on Partners can wrap under categories on mid widths; acceptable, not perfect.  
- Event cards can still show overlapping Pier host markers (gathering mark + members badge)—minor polish remaining.  
- Early screenshot pass required restarting a stale Vite process that was not hot-reloading transforms.

---

## 16. Decisions intentionally preserved

- Routes, APIs, schema, authz, Pier+ gating, accreditation and registration workflows  
- Real deal/event/partner data and ordering/filter semantics  
- Cormorant + Inter; warm monochrome token set  
- Orientation step set and progress calculation  
- Privacy copy that members remain unlisted by default  
- Unrelated repository changes outside this engagement

---

## 17. Larger recommendations not implemented

- Reclassify “Share an opportunity” as optional engagement rather than orientation completion (product decision).  
- True editorial CMS “featured gathering” flag if programming curation requires non-chronological spotlighting.  
- Deeper deal comparison tools (still utility Mode A, future).  
- Dedicated photography art direction pass (crops, color temperature) on source assets.  
- Broader mobile QA matrix at 768 / 1024 beyond the 390 capture performed.

---

## 18. Remaining shortcomings

- Membership sense is improved but still software-led; physical-world continuity (check-in, house notes) does not exist in product scope.  
- Deal rows remain somewhat card-like; further open-row densification is possible.  
- Partners list CTAs are quieter but long benefit copy still varies in visual rhythm.  
- Shell identity is stronger; iconography remains generic Lucide—acceptable, not distinctive.  
- Independent creative score (subjective, not a KPI): clearer membership arrival and earlier deal access; brand distinction improved but not yet at the level of a purpose-built members’ club product. Further craft should focus on photography systems and Mode A density—not more tokens.

---

*End of Phase II engagement report.*
