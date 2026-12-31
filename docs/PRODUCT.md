# What Pier is

Reference for anyone, person or Claude, changing the product. If this file and a request from
Spencer disagree, the request wins; update this file in the same PR.

## In one line

Pier is the global allocator network. Allocators (LPs) come first; the emerging managers (GPs) they
back are the second audience.

## Who it is for

| Audience | What they come for |
| --- | --- |
| Allocators: family offices, high-net-worth LPs, small funds of funds | Vetted emerging managers they would not have found alone |
| Emerging managers, usually on Fund I to III | A first meeting with LPs who back managers early |
| Pier's team (admins) | Running applications, deals and matching |

Four things have to be true together: **access** members can't easily get alone, **intelligence**
they trust, a **network** where each member improves the room, and **curation** of who and what
gets in. Gatherings, content and benefits support these. They are not the product.

## Who sees what

| | Signed out | Standard (free) | Premium (Pier+) | Admin |
| --- | --- | --- | --- | --- |
| Dashboard, gatherings, member benefits | No | Yes | Yes | Yes |
| Deals: name, manager, description | No | Yes | Yes | Yes |
| Deals: amounts, returns, terms, documents, contacts | No | No, shown as locked | Yes | Follows their own tier in member pages |
| `/admin` tools | No | No | No | Yes |

- Tier is `members.membership_level`. `Premium`, `Executive` and `Founding Member` all count as
  Pier+. Ignore `subscription_tier` and `subscription_status`; they are billing leftovers.
- Admin is `members.role = 'admin'` and is separate from tier. An admin on Standard sees the free
  experience in member pages, on purpose.
- Locked terms are never sent to a Standard member's browser. The interface shows that a term
  exists, not its value.

## Product rules

- **Joining is by application.** People apply at joinpier.com. A pier.vip account is created only
  when an admin presses "Send pier.vip invite". Changing an application's status sends nothing.
- **Deals** list closing first, then open, then closed. A missing or zero amount is hidden, never
  shown as "$0". Projected returns are labeled as projected.
- **Private names.** Standard members see an open or closing deal's private name (`public_name`) when
  one is set. Every member sees the real name of a closed deal. Never put a real fund name in code,
  fixtures, tests or a PR.
- **Navigation names** are Dashboard, Deal Flow, Gatherings and Member Benefits. Old URLs redirect;
  keep the redirects.
- Every page needs a loading, empty and error state. An outage must never leave a blank page.

## Copy

- Plain, institutional and human. No em dashes, hype or slogans that could describe any company.
- Choose the reader first, LP or GP, and lead with what they get.
- Claims need a number or a name. The approved public figure is "$1.4 Trillion AUM in the community
  across 15 chapters globally". Never publish newsletter subscriber counts or open rates.
- Don't call Pier a club, marketplace or placement agent.
- Chapters come from `src/lib/chapters.ts`.

Look and motion: `docs/PIER_DESIGN_SYSTEM.md`. Data and access rules: `docs/SECURITY.md`.
