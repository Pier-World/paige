/**
 * Mock Supabase rows for screenshots. `normal` looks like a typical week on Pier;
 * `worst` is the data most likely to break layouts (break-ui): very long and very short
 * names, missing fields, extreme numbers, non-Latin names, empty states and long lists.
 * Shapes follow src/types/supabase.ts Row types.
 */

export const USER_ID = '00000000-0000-4000-8000-000000000001';
/** The sample data's "today". The harness sets the page clock to it, so nothing drifts into the past. */
export const now = Date.UTC(2026, 11, 14, 17);
const day = 86_400_000;
const iso = (offsetDays) => new Date(now + offsetDays * day).toISOString();
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function member(level) {
  return {
    id: USER_ID,
    email: 'member@example.com',
    first_name: 'Alex',
    last_name: 'Morgan',
    role: 'member',
    member_id: 'PIER-0001',
    phone: null,
    preferences: {},
    membership_level: level,
    created_at: iso(-90),
    onboarding_completed: true,
  };
}

function profile() {
  return {
    id: USER_ID,
    full_name: 'Alex Morgan',
    onboarding_completed: true,
    personal_context: { capital_role: 'lp', firm: 'Morgan Family Office', title: 'Principal', city: 'New York City' },
    event_preferences: null,
    concierge_preferences: null,
    front_user_hash: null,
  };
}

function deal(n, overrides = {}) {
  return {
    id: uuid(100 + n),
    slug: `deal-${n}`,
    name: `Harbor Growth Fund ${['I', 'II', 'III', 'IV'][n % 4]}`,
    manager_name: 'Harbor Capital',
    deal_type: 'fund',
    asset_class: 'Venture capital',
    status: 'open',
    target_size: 150_000_000,
    raised_size: 62_000_000,
    allocation_subscribed_percent: 41,
    min_commitment: 250_000,
    currency_code: 'USD',
    close_date: iso(45).slice(0, 10),
    published_at: iso(-n - 1),
    target_irr: 22,
    moic_target: 3,
    return_metric_type: 'irr',
    return_display: null,
    holding_period_years: 8,
    liquidity_note: null,
    vintage: 2026,
    geography: 'North America',
    sectors: ['Enterprise software', 'Fintech'],
    description: 'Early-stage fund backing enterprise software founders in North America.',
    thesis: 'Seed and Series A in vertical software.',
    why_pier_selected: 'A second-time manager with a top-quartile first fund and strong LP references.',
    contacts: [],
    review_status: 'approved',
    generated_summary: null,
    disclaimer: null,
    offering_type: '506(c)',
    jurisdiction: 'Delaware',
    eligible_investor_requirements: 'Accredited investors',
    visibility_tier: 'members',
    internal_notes: null,
    cover_image_url: null,
    sort_order: n,
    created_at: iso(-30),
    updated_at: iso(-1),
    ...overrides,
  };
}

function event(n, overrides = {}) {
  return {
    id: uuid(200 + n),
    slug: `event-${n}`,
    title: 'Allocator dinner',
    event_type: 'dinner',
    status: 'upcoming',
    host_type: 'pier',
    host_name: null,
    audience: 'members',
    starts_at: iso(7 + n * 6),
    ends_at: null,
    location: 'Private dining room',
    location_is_public: false,
    city: 'New York City',
    capacity: 24,
    registered_count: 11,
    description: 'An evening with LPs and emerging managers.',
    featured: n === 0,
    external_registration_url: null,
    external_registration_label: null,
    recap_url: null,
    social_post_url: null,
    cover_image_url: null,
    published_at: iso(-10),
    sort_order: n,
    luma_event_id: null,
    created_at: iso(-20),
    updated_at: iso(-2),
    ...overrides,
  };
}

function perk(n, overrides = {}) {
  return {
    id: uuid(300 + n),
    title: 'The Fifth Avenue Hotel',
    short_description: 'Member rate and upgrade on arrival.',
    partner_description: 'A boutique hotel in NoMad.',
    benefits: ['Complimentary upgrade', 'Late checkout'],
    image_url: '',
    category: 'hotels',
    city: 'New York City',
    tags: [],
    featured: n === 0,
    minimum_level: null,
    redemption_instructions: null,
    external_link: null,
    reservation_integration: null,
    created_at: iso(-40),
    updated_at: iso(-3),
    ...overrides,
  };
}

function memberProfile(n, overrides = {}) {
  return {
    id: uuid(400 + n),
    slug: `member-${n}`,
    display_name: 'Jordan Lee',
    role: n % 2 ? 'gp' : 'lp',
    firm: 'Lee Family Office',
    title: 'Managing Director',
    location: 'San Francisco',
    aum_display: '$1.2B',
    aum_numeric: null,
    currency_code: 'USD',
    focus_sectors: ['Venture', 'Growth'],
    verified: true,
    avatar_url: null,
    bio: null,
    check_size_display: null,
    check_size_min: null,
    check_size_max: null,
    investment_thesis: null,
    member_id: null,
    published_at: iso(-5),
    status: 'active',
    sort_order: n,
    created_at: iso(-60),
    updated_at: iso(-1),
    ...overrides,
  };
}

const LONG = 'Northern Lights Opportunistic Credit and Special Situations Continuation Vehicle II';

export function buildFixtures(mode = 'normal', level = 'Premium') {
  if (mode === 'worst') {
    return {
      members: member(level),
      profiles: profile(),
      capital_deals: [
        deal(0, { name: LONG, manager_name: 'Kōbe 港 Partners & Associates International LLC', target_size: 2_400_000_000, raised_size: 2_399_999_999, min_commitment: 25_000_000 }),
        deal(1, { name: 'Ox', manager_name: 'Q', target_size: 0, raised_size: 0, min_commitment: null, target_irr: null, moic_target: null, geography: null, sectors: [] }),
        deal(2, { name: 'Søren Ålgård Nordic Fund', sectors: ['Climate', 'Industrial decarbonization', 'Grid software', 'Hydrogen', 'Carbon removal', 'Battery recycling'], target_size: 12, raised_size: 12 }),
        deal(3, { name: '서울 벤처 파트너스 펀드 III', manager_name: '서울 벤처 파트너스', status: 'closing', description: 'x'.repeat(400) }),
        ...Array.from({ length: 26 }, (_, i) => deal(10 + i)),
      ],
      capital_events: [
        event(0, { title: 'Allocator roundtable on continuation vehicles, secondaries and the liquidity squeeze in 2027', city: 'Washington, D.C.', capacity: 1000, registered_count: 999 }),
        event(1, { title: 'Dîner', city: 'Tokyo', capacity: null, registered_count: 0, location: '' }),
        event(2, { status: 'completed', starts_at: iso(-400), title: 'Past gathering', social_post_url: 'https://www.linkedin.com/posts/example' }),
      ],
      perks: [perk(0, { title: 'The Extraordinarily Long Named Members-Only Partner Hotel and Residences', benefits: Array.from({ length: 8 }, (_, i) => `Benefit number ${i + 1} with a long description`) }), perk(1, { image_url: 'https://invalid.example/missing.jpg' })],
      capital_member_profiles: [
        memberProfile(0, { display_name: 'Maximilian Alexander von Hohenzollern-Sigmaringen', firm: LONG, aum_display: null, aum_numeric: 1_000_000_000_000 }),
        memberProfile(1, { display_name: '李', firm: 'Z', title: null, location: null, focus_sectors: [] }),
        ...Array.from({ length: 40 }, (_, i) => memberProfile(10 + i)),
      ],
      capital_event_rsvps: [],
      capital_deal_interests: [],
      capital_deal_documents: [],
    };
  }
  return {
    members: member(level),
    profiles: profile(),
    capital_deals: [
      deal(0),
      deal(1, { name: 'Cedar Real Assets Fund', manager_name: 'Cedar Partners', asset_class: 'Real estate', target_irr: 14, sectors: ['Industrial', 'Logistics'] }),
      deal(2, { name: 'Atlas Secondaries', manager_name: 'Atlas', deal_type: 'secondary', status: 'closing' }),
      deal(3, { name: 'Meridian Robotics', manager_name: 'Harbor Capital', deal_type: 'co-invest', status: 'closing', target_size: 0, raised_size: 0, allocation_subscribed_percent: 0, min_commitment: null, close_date: null, target_irr: null, moic_target: null, description: 'A co-invest in a company building inspection robots for bridges, dams and tunnels.' }),
      deal(4, { name: 'Lakeshore Seed Fund I', manager_name: 'Lakeshore', target_size: 0, raised_size: 0, allocation_subscribed_percent: 0, min_commitment: null, close_date: null, target_irr: null, moic_target: null, description: 'A first fund writing early checks into industrial software companies across the Great Lakes.' }),
      deal(5, { name: 'Tidewater Energy', manager_name: 'Harbor Capital', deal_type: 'co-invest', status: 'closed' }),
      deal(6, { name: 'Northgate Compute', manager_name: 'Harbor Capital', deal_type: 'co-invest', status: 'closed' }),
    ],
    capital_events: [event(0), event(1, { title: 'LP breakfast', city: 'San Francisco' }), event(2, { status: 'completed', starts_at: iso(-30), title: 'Miami dinner', city: 'Miami', social_post_url: 'https://www.linkedin.com/posts/example' })],
    perks: [perk(0), perk(1, { title: 'Carbone', category: 'dining' })],
    capital_member_profiles: Array.from({ length: 8 }, (_, i) => memberProfile(i)),
    capital_event_rsvps: [],
    capital_deal_interests: [],
    capital_deal_documents: [],
  };
}

/** The deal-preview RPC (Standard members) returns locked rows built from deals. */
export function dealPreviews(deals) {
  return deals.map((d) => ({
    id: d.id,
    slug: d.slug,
    name: d.name,
    manager_name: d.manager_name,
    deal_type: d.deal_type,
    asset_class: d.asset_class,
    status: d.status,
    published_at: d.published_at,
    geography: d.geography,
    sectors: d.sectors,
    description: d.description,
    why_pier_selected: d.why_pier_selected,
    cover_image_url: d.cover_image_url,
    has_target: d.target_size > 0,
    has_min_commitment: (d.min_commitment ?? 0) > 0,
    has_return: (d.target_irr ?? 0) > 0,
    has_close_date: Boolean(d.close_date),
    has_progress: d.target_size > 0 || d.raised_size > 0,
    has_holding_period: (d.holding_period_years ?? 0) > 0,
    has_liquidity: Boolean(d.liquidity_note),
    has_vintage: (d.vintage ?? 0) > 0,
    has_moic: (d.moic_target ?? 0) > 0,
  }));
}

export { USER_ID as MOCK_USER_ID };
