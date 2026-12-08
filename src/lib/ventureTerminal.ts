/**
 * Venture Terminal: the venture-only lens on Fund Radar.
 *
 * Fund Radar stores every private fund it sees (PE, credit, hedge, SPVs, wrappers).
 * This module holds the pure rules that decide what the terminal shows and how it
 * groups it: which programs count as venture managers, the vintage rows, the region
 * columns, the size bands and a light focus guess from the fund's own name.
 * Kept free of React and Supabase so it can be unit tested with node --test.
 */

/** The subset of a `fund_radar_programs` row the terminal needs. */
export type VentureProgramInput = {
  program_key: string;
  name: string;
  family_name: string | null;
  fund_number: number | null;
  strategy: string;
  manager_firm: string | null;
  city: string | null;
  state_or_country: string | null;
  state_or_country_description: string | null;
  offering_amount: number | null;
  offering_indefinite: boolean;
  amount_sold: number | null;
  first_filed_on: string | null;
  is_new_raise: boolean;
  prior_fund_count: number | null;
  vehicle_names: string[] | null;
  tags: string[] | null;
};

/** Tags that mark a vehicle as a single deal or a wrapper rather than a manager's own fund. */
export const NON_MANAGER_TAGS = ['notable_spv', 'access_wrapper'] as const;

export function isVentureManagerFund(p: Pick<VentureProgramInput, 'strategy' | 'tags'>): boolean {
  if (p.strategy !== 'venture') return false;
  const tags = p.tags ?? [];
  return !NON_MANAGER_TAGS.some((t) => tags.includes(t));
}

// ---------------------------------------------------------------- vintage

export type Vintage = 'fund_1' | 'fund_2' | 'fund_3' | 'fund_4_plus' | 'unnumbered';

export const VINTAGES: { key: Vintage; label: string; hint: string }[] = [
  { key: 'fund_1', label: 'Fund I', hint: 'Numbered Fund I, or unnumbered with no earlier fund on record' },
  { key: 'fund_2', label: 'Fund II', hint: 'Second numbered fund' },
  { key: 'fund_3', label: 'Fund III', hint: 'Third numbered fund' },
  { key: 'fund_4_plus', label: 'Fund IV+', hint: 'Fourth fund or later' },
  { key: 'unnumbered', label: 'Unnumbered', hint: 'No fund number in the name and an earlier fund on record' },
];

/**
 * A debut is a Fund I, or an unnumbered fund flagged as possibly first, whose manager has no
 * earlier fund on EDGAR. A "Fund I" from a manager with earlier funds (a growth or
 * co-invest series) sits in the Fund I row but is not a debut.
 */
export function isDebut(p: Pick<VentureProgramInput, 'fund_number' | 'tags' | 'prior_fund_count'>): boolean {
  if ((p.prior_fund_count ?? 0) > 0) return false;
  return p.fund_number === 1 || (p.fund_number == null && (p.tags ?? []).includes('possible_first_fund'));
}

export function vintageOf(p: Pick<VentureProgramInput, 'fund_number' | 'tags' | 'prior_fund_count'>): Vintage {
  const n = p.fund_number;
  if (n === 1 || (n == null && isDebut(p))) return 'fund_1';
  if (n === 2) return 'fund_2';
  if (n === 3) return 'fund_3';
  if (n != null && n >= 4) return 'fund_4_plus';
  return 'unnumbered';
}

// ---------------------------------------------------------------- region

export type Region = 'bay_area' | 'west' | 'new_york' | 'new_england' | 'southeast' | 'central' | 'international';

export const REGIONS: { key: Region; label: string; short: string }[] = [
  { key: 'bay_area', label: 'Bay Area', short: 'Bay Area' },
  { key: 'west', label: 'West & Mountain', short: 'West' },
  { key: 'new_york', label: 'New York metro', short: 'New York' },
  { key: 'new_england', label: 'New England', short: 'New England' },
  { key: 'southeast', label: 'Mid-Atlantic & South', short: 'South' },
  { key: 'central', label: 'Texas & Midwest', short: 'Central' },
  { key: 'international', label: 'International', short: 'Int’l' },
];

/** Cities and towns of the nine Bay Area counties that appear as fund addresses. */
const BAY_AREA_CITIES = new Set(
  [
    'Alameda', 'Albany', 'American Canyon', 'Antioch', 'Atherton', 'Belmont', 'Belvedere', 'Benicia', 'Berkeley',
    'Brisbane', 'Burlingame', 'Calistoga', 'Campbell', 'Corte Madera', 'Cupertino', 'Daly City', 'Danville', 'Dublin',
    'East Palo Alto', 'El Cerrito', 'Emeryville', 'Fairfax', 'Foster City', 'Fremont', 'Gilroy', 'Greenbrae',
    'Half Moon Bay', 'Hayward', 'Healdsburg', 'Hillsborough', 'Kentfield', 'Lafayette', 'Larkspur', 'Livermore',
    'Los Altos', 'Los Altos Hills', 'Los Gatos', 'Menlo Park', 'Mill Valley', 'Millbrae', 'Milpitas', 'Moraga',
    'Morgan Hill', 'Mountain View', 'Napa', 'Newark', 'Novato', 'Oakland', 'Orinda', 'Pacifica', 'Palo Alto',
    'Petaluma', 'Piedmont', 'Pleasant Hill', 'Pleasanton', 'Portola Valley', 'Redwood City', 'Redwood Shores',
    'Richmond', 'Ross', 'Rutherford', 'St. Helena', 'Saint Helena', 'San Anselmo', 'San Bruno', 'San Carlos',
    'San Francisco', 'San Jose', 'San Leandro', 'San Mateo', 'San Rafael', 'San Ramon', 'Santa Clara', 'Santa Rosa',
    'Saratoga', 'Sausalito', 'Sonoma', 'South San Francisco', 'Sunnyvale', 'Tiburon', 'Union City', 'Walnut Creek',
    'Woodside', 'Yountville',
  ].map((c) => normalizeCity(c)),
);

const WEST = new Set(['CA', 'WA', 'OR', 'NV', 'AZ', 'UT', 'CO', 'NM', 'ID', 'MT', 'WY', 'AK', 'HI']);
const NEW_YORK = new Set(['NY', 'NJ', 'CT']);
const NEW_ENGLAND = new Set(['MA', 'NH', 'VT', 'ME', 'RI']);
const SOUTHEAST = new Set(['PA', 'DE', 'MD', 'DC', 'VA', 'WV', 'NC', 'SC', 'GA', 'FL', 'TN', 'KY', 'AL', 'MS', 'PR', 'VI']);
const CENTRAL = new Set(['TX', 'OK', 'LA', 'AR', 'IL', 'IN', 'OH', 'MI', 'WI', 'MN', 'IA', 'MO', 'KS', 'NE', 'SD', 'ND']);

function normalizeCity(city: string): string {
  return city
    .toUpperCase()
    .replace(/[^A-Z ]/g, ' ')
    .replace(/\bST\b/g, 'SAINT')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Small misspellings in Form D addresses ("San Francsico") should still land in the right city. */
function nearBayAreaCity(city: string): boolean {
  if (BAY_AREA_CITIES.has(city)) return true;
  if (city.length < 6) return false;
  for (const known of BAY_AREA_CITIES) {
    if (Math.abs(known.length - city.length) <= 1 && editDistanceAtMost(known, city, 2)) return true;
  }
  return false;
}

function editDistanceAtMost(a: string, b: string, max: number): boolean {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    let rowMin = prev[0];
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
      rowMin = Math.min(rowMin, prev[j]);
    }
    if (rowMin > max) return false;
  }
  return prev[b.length] <= max;
}

/** Form D uses two-letter US state codes; any other code is a foreign jurisdiction. */
export function isUsJurisdiction(code: string | null): boolean {
  if (!code) return false;
  return WEST.has(code) || NEW_YORK.has(code) || NEW_ENGLAND.has(code) || SOUTHEAST.has(code) || CENTRAL.has(code);
}

export function regionOf(p: Pick<VentureProgramInput, 'city' | 'state_or_country'>): Region {
  const code = (p.state_or_country ?? '').toUpperCase();
  if (!isUsJurisdiction(code)) return 'international';
  if (code === 'CA' && p.city && nearBayAreaCity(normalizeCity(p.city))) return 'bay_area';
  if (WEST.has(code)) return 'west';
  if (NEW_YORK.has(code)) return 'new_york';
  if (NEW_ENGLAND.has(code)) return 'new_england';
  if (SOUTHEAST.has(code)) return 'southeast';
  return 'central';
}

// ---------------------------------------------------------------- size

export type SizeBand = 'micro' | 'small' | 'mid' | 'large' | 'undisclosed';

export const SIZE_BANDS: { key: SizeBand; label: string; min: number; max: number }[] = [
  { key: 'micro', label: 'Under $25M', min: 0, max: 25e6 },
  { key: 'small', label: '$25M to $100M', min: 25e6, max: 100e6 },
  { key: 'mid', label: '$100M to $500M', min: 100e6, max: 500e6 },
  { key: 'large', label: '$500M+', min: 500e6, max: Number.POSITIVE_INFINITY },
  { key: 'undisclosed', label: 'Open-ended', min: 0, max: 0 },
];

/** The fund's target from Form D; open-ended offerings fall back to what has been sold. */
export function targetSize(p: Pick<VentureProgramInput, 'offering_amount' | 'offering_indefinite' | 'amount_sold'>): number | null {
  const target = p.offering_indefinite ? null : Number(p.offering_amount);
  if (target && Number.isFinite(target) && target > 0) return target;
  return null;
}

export function sizeBandOf(p: Pick<VentureProgramInput, 'offering_amount' | 'offering_indefinite' | 'amount_sold'>): SizeBand {
  const size = targetSize(p);
  if (size == null) return 'undisclosed';
  return SIZE_BANDS.find((b) => b.key !== 'undisclosed' && size >= b.min && size < b.max)?.key ?? 'large';
}

// ---------------------------------------------------------------- focus

export type Focus = 'ai' | 'bio' | 'climate' | 'fintech' | 'crypto' | 'frontier' | 'consumer' | 'enterprise' | 'impact';

/**
 * A guess from words in the fund's own names only. Most venture funds are named after
 * the firm, so most get no focus; that is reported as unknown, never as "generalist".
 */
export const FOCUS_RULES: { key: Focus; label: string; pattern: RegExp }[] = [
  { key: 'ai', label: 'AI', pattern: /\b(ai|artificial intelligence|intelligence|machine learning|robotics?|autonom\w*|agentic)\b/i },
  { key: 'bio', label: 'Bio & health', pattern: /\b(bio\w*|health\w*|life sciences?|therapeutics?|medical|medtech|pharma\w*|genomics?|clinical)\b/i },
  { key: 'climate', label: 'Climate & energy', pattern: /\b(climate|energy|carbon|clean ?tech|decarboni\w*|sustainab\w*|planetary)\b/i },
  { key: 'fintech', label: 'Fintech', pattern: /\b(fintech|financial technology|payments?|insurtech|proptech)\b/i },
  { key: 'crypto', label: 'Crypto', pattern: /\b(crypto\w*|blockchain|web ?3|digital assets?|tokens?|defi|bitcoin|onchain)\b/i },
  { key: 'frontier', label: 'Frontier & defense', pattern: /\b(deep ?tech|frontier|defen[cs]e|space|aerospace|quantum|hard ?tech|industrial tech|national security)\b/i },
  { key: 'consumer', label: 'Consumer', pattern: /\b(consumer|brands?|food|cpg|gaming|media|creator|sports?)\b/i },
  { key: 'enterprise', label: 'Software & infra', pattern: /\b(enterprise|saas|software|b2b|infrastructure|cyber\w*|devtools|data)\b/i },
  { key: 'impact', label: 'Impact & access', pattern: /\b(impact|diverse|diversity|underrepresented|inclusion|inclusive|opportunity zone|women|female founders?)\b/i },
];

export function focusOf(p: Pick<VentureProgramInput, 'name' | 'family_name' | 'vehicle_names'>): Focus | null {
  const text = [p.name, p.family_name, ...(p.vehicle_names ?? [])].filter(Boolean).join(' · ');
  return FOCUS_RULES.find((r) => r.pattern.test(text))?.key ?? null;
}

export const FOCUS_LABELS = Object.fromEntries(FOCUS_RULES.map((r) => [r.key, r.label])) as Record<Focus, string>;

// ---------------------------------------------------------------- derived row

export type VentureFund<T extends VentureProgramInput = VentureProgramInput> = T & {
  vintage: Vintage;
  region: Region;
  sizeBand: SizeBand;
  focus: Focus | null;
  debut: boolean;
  target: number | null;
  /** Display name for the manager: the firm from Form D, else the fund family. */
  manager: string;
};

export function toVentureFund<T extends VentureProgramInput>(p: T): VentureFund<T> {
  return {
    ...p,
    vintage: vintageOf(p),
    region: regionOf(p),
    sizeBand: sizeBandOf(p),
    focus: focusOf(p),
    debut: isDebut(p),
    target: targetSize(p),
    manager: titleCase(p.manager_firm || p.family_name || p.name),
  };
}

/** Form D names are often all caps; show them in title case, keeping short acronyms. */
export function titleCase(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/\b([a-z])([a-z']*)/g, (_, a: string, rest: string) => a.toUpperCase() + rest)
    .replace(/\b(Lp|Llc|Gp|Ltd|L\.p\.|Llp|Vc|Ai|Us|Usa|Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii|Spv|Scsp|Sca|Sicav)\b/g, (m) => m.toUpperCase());
}

// ---------------------------------------------------------------- grouping

export type VentureFilters = {
  search: string;
  regions: Region[];
  vintages: Vintage[];
  sizeBands: SizeBand[];
  focus: Focus | 'unknown' | null;
  sinceDays: number | null;
  newRaisesOnly: boolean;
};

export const EMPTY_FILTERS: VentureFilters = {
  search: '',
  regions: [],
  vintages: [],
  sizeBands: [],
  focus: null,
  sinceDays: null,
  newRaisesOnly: true,
};

export function applyFilters<F extends VentureFund>(funds: F[], f: VentureFilters, now = Date.now()): F[] {
  const q = f.search.trim().toLowerCase();
  const cutoff = f.sinceDays == null ? null : now - f.sinceDays * 86_400_000;
  return funds.filter((p) => {
    if (f.newRaisesOnly && !p.is_new_raise) return false;
    if (f.regions.length && !f.regions.includes(p.region)) return false;
    if (f.vintages.length && !f.vintages.includes(p.vintage)) return false;
    if (f.sizeBands.length && !f.sizeBands.includes(p.sizeBand)) return false;
    if (f.focus === 'unknown' ? p.focus !== null : f.focus && p.focus !== f.focus) return false;
    if (cutoff != null && (!p.first_filed_on || Date.parse(p.first_filed_on) < cutoff)) return false;
    if (q) {
      const hay = [p.name, p.manager, p.family_name, p.city, p.state_or_country_description, ...(p.vehicle_names ?? [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

const byNewest = (a: VentureFund, b: VentureFund) =>
  (b.first_filed_on ?? '').localeCompare(a.first_filed_on ?? '') || (b.target ?? 0) - (a.target ?? 0);

/** The map: one cell per vintage x region, newest raises first. */
export function buildMatrix<F extends VentureFund>(funds: F[]): Map<string, F[]> {
  const cells = new Map<string, F[]>();
  for (const f of funds) {
    const key = cellKey(f.vintage, f.region);
    const list = cells.get(key);
    if (list) list.push(f);
    else cells.set(key, [f]);
  }
  for (const list of cells.values()) list.sort(byNewest);
  return cells;
}

export const cellKey = (v: Vintage, r: Region) => `${v}|${r}`;

export function sortNewest<F extends VentureFund>(funds: F[]): F[] {
  return [...funds].sort(byNewest);
}

export type VentureStats = {
  funds: number;
  managers: number;
  targetCapital: number;
  sold: number;
  debuts: number;
  last30: number;
};

export function summarize(funds: VentureFund[], now = Date.now()): VentureStats {
  const managers = new Set(funds.map((f) => f.manager.toLowerCase()));
  const cutoff = now - 30 * 86_400_000;
  return {
    funds: funds.length,
    managers: managers.size,
    targetCapital: funds.reduce((s, f) => s + (f.target ?? 0), 0),
    sold: funds.reduce((s, f) => s + (Number(f.amount_sold) || 0), 0),
    debuts: funds.filter((f) => f.debut).length,
    last30: funds.filter((f) => f.first_filed_on && Date.parse(f.first_filed_on) >= cutoff).length,
  };
}

export type Period = 'week' | 'month';

const periodStart = (iso: string, unit: Period) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (unit === 'week') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  else d.setUTCDate(1);
  return d.toISOString().slice(0, 10);
};

/** Raises started per week (Monday start) or calendar month, oldest first, with empty periods kept. */
export function periodCounts(funds: VentureFund[], unit: Period = 'week'): { week: string; total: number; debuts: number }[] {
  const counts = new Map<string, { total: number; debuts: number }>();
  for (const f of funds) {
    if (!f.first_filed_on) continue;
    const w = periodStart(f.first_filed_on, unit);
    const c = counts.get(w) ?? { total: 0, debuts: 0 };
    c.total += 1;
    if (f.debut) c.debuts += 1;
    counts.set(w, c);
  }
  const periods = [...counts.keys()].sort();
  if (!periods.length) return [];
  const out: { week: string; total: number; debuts: number }[] = [];
  const cursor = new Date(`${periods[0]}T00:00:00Z`);
  const last = periods[periods.length - 1];
  while (cursor.toISOString().slice(0, 10) <= last) {
    const w = cursor.toISOString().slice(0, 10);
    out.push({ week: w, ...(counts.get(w) ?? { total: 0, debuts: 0 }) });
    if (unit === 'week') cursor.setUTCDate(cursor.getUTCDate() + 7);
    else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return out;
}

/** Kept for callers that think in weeks. */
export const weeklyCounts = (funds: VentureFund[]) => periodCounts(funds, 'week');

export function countBy<F extends VentureFund, K extends string>(funds: F[], key: (f: F) => K | null): Map<K, number> {
  const m = new Map<K, number>();
  for (const f of funds) {
    const k = key(f);
    if (k != null) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

/* ------------------------------------------------------------------ Proof: news, press and posts */

export type EvidenceKind = 'news' | 'press_release' | 'linkedin_post' | 'linkedin_page' | 'x_post' | 'x_profile';
/** Something someone published about a raise, as opposed to a profile page that only shows the firm exists. */
export const PUBLISHED_KINDS: EvidenceKind[] = ['news', 'press_release', 'linkedin_post', 'x_post'];
export const EVIDENCE_LABELS: Record<EvidenceKind, string> = {
  news: 'News',
  press_release: 'Press release',
  linkedin_post: 'LinkedIn post',
  linkedin_page: 'LinkedIn',
  x_post: 'Post on X',
  x_profile: 'X',
};
export const EVIDENCE_EVENT_LABELS: Record<string, string> = {
  launch: 'Launch',
  first_close: 'First close',
  final_close: 'Final close',
  raise: 'Raise',
};

export type VentureEvidence = {
  firm_key: string;
  fund_cik: string | null;
  kind: EvidenceKind;
  url: string;
  title: string | null;
  publisher: string | null;
  published_on: string | null;
  event: string | null;
  amount_usd: number | null;
  found_via: string;
};

export type ProofSummary = { published: number; linkedin: number; x: number; latest: string | null };

export function summarizeProof(rows: Pick<VentureEvidence, 'kind' | 'published_on'>[]): ProofSummary {
  const published = rows.filter((r) => PUBLISHED_KINDS.includes(r.kind));
  return {
    published: published.length,
    linkedin: rows.filter((r) => r.kind === 'linkedin_post' || r.kind === 'linkedin_page').length,
    x: rows.filter((r) => r.kind === 'x_post' || r.kind === 'x_profile').length,
    latest: published.map((r) => r.published_on).filter((d): d is string => !!d).sort().at(-1) ?? null,
  };
}

/** Newest first; undated items after dated ones, published items before profile pages. */
export function sortEvidence<T extends Pick<VentureEvidence, 'kind' | 'published_on'>>(rows: T[]): T[] {
  const rank = (r: T) => (PUBLISHED_KINDS.includes(r.kind) ? 0 : 1);
  return [...rows].sort((a, b) => rank(a) - rank(b) || (b.published_on ?? '').localeCompare(a.published_on ?? ''));
}

/* ------------------------------------------------------------------ Active managers and raise timing */

/** A manager is active when its latest raise is this recent, or a curated list marks it active. */
export const ACTIVE_YEARS = 4;
/** A fund typically takes about a year from first close to final close: a raise this recent is still open. */
export const RAISING_MONTHS = 12;

export type VentureFirmTiming = {
  last_raise_on: string | null;
  raise_dates: string[];
  typical_gap_months: number | null;
  next_raise_from: string | null;
  next_raise_to: string | null;
  next_raise_basis: 'own_history' | 'typical_next_fund' | 'list_reported' | 'list_only' | null;
  latest_fund_cik: string | null;
  latest_fund_number: number | null;
  latest_fund_amount_sold_usd: number | null;
  latest_fund_investors: number | null;
  latest_fund_open_ended: boolean | null;
  latest_fund_last_filing_on: string | null;
  listed_active: boolean;
};

export type ActiveFirmInput = VentureFirmTiming & {
  firm_key: string;
  name: string;
  website: string | null;
  hq_city: string | null;
  hq_state: string | null;
  hq_country: string | null;
  sectors: string[];
  stages: string[];
  sources: string[];
  fund_count: number | null;
  latest_fund_name: string | null;
  latest_fund_size_usd: number | null;
  latest_fund_vintage: number | null;
};

const FROM_TRACKED_HISTORY = new Set(['own_history', 'typical_next_fund']);

/**
 * One manager as a map entry: its latest fund, placed by its headquarters.
 * Debut only when tracked history (since 2008) shows a single raise and no higher fund number; a manager
 * known only from a list has unknown history, so it is unnumbered rather than a debut.
 */
export function firmToProgram<T extends ActiveFirmInput>(f: T): T & VentureProgramInput {
  const us = f.hq_country === 'United States';
  const tracked = f.next_raise_basis != null && FROM_TRACKED_HISTORY.has(f.next_raise_basis);
  const raises = f.raise_dates?.length ?? 0;
  return {
    ...f,
    program_key: f.firm_key,
    name: f.latest_fund_name || f.name,
    family_name: f.name,
    fund_number: f.latest_fund_number,
    strategy: 'venture',
    manager_firm: f.name,
    city: f.hq_city,
    state_or_country: us ? f.hq_state : f.hq_country,
    state_or_country_description: f.hq_country,
    offering_amount: f.latest_fund_size_usd,
    offering_indefinite: f.latest_fund_size_usd == null && !!f.latest_fund_open_ended,
    amount_sold: f.latest_fund_amount_sold_usd,
    first_filed_on: f.last_raise_on,
    is_new_raise: true,
    prior_fund_count: tracked ? Math.max(raises - 1, 0) : null,
    vehicle_names: null,
    tags: tracked && raises === 1 ? ['possible_first_fund'] : [],
  };
}

export type RaiseStatus = 'raising' | 'window' | 'soon' | 'past' | 'later' | 'unknown';

export const RAISE_STATUS_LABELS: Record<RaiseStatus, string> = {
  raising: 'Raising now',
  window: 'Next raise window open',
  soon: 'Next raise within a year',
  past: 'Past its usual window',
  later: 'Next raise later',
  unknown: 'No raise date',
};

const monthsBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / (30.44 * 86_400_000);

/** Where a manager is in its fundraising cycle today, from its last raise and the estimated next window. */
export function raiseStatus(f: Pick<VentureFirmTiming, 'last_raise_on' | 'next_raise_from' | 'next_raise_to'>, now = new Date()): RaiseStatus {
  if (!f.last_raise_on) return 'unknown';
  if (monthsBetween(new Date(`${f.last_raise_on}T00:00:00Z`), now) <= RAISING_MONTHS) return 'raising';
  if (!f.next_raise_from || !f.next_raise_to) return 'unknown';
  const from = new Date(`${f.next_raise_from}T00:00:00Z`);
  const to = new Date(`${f.next_raise_to}T00:00:00Z`);
  if (now >= from && now <= to) return 'window';
  if (now > to) return 'past';
  return monthsBetween(now, from) <= 12 ? 'soon' : 'later';
}

export const RAISE_BASIS_LABELS: Record<NonNullable<VentureFirmTiming['next_raise_basis']>, string> = {
  own_history: 'From its own gaps between funds, weighted toward the typical gap',
  typical_next_fund: "Typical gap before a manager's next fund; one tracked raise so far",
  list_reported: 'Latest fund year from a list; gap from its own history',
  list_only: 'Latest fund year from a list; typical gap before the next fund',
};

export const fmtMonth = (iso: string | null) =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '—';

/** "2027" or "2027–28": the years the estimated next-raise window spans. */
export function nextWindow(f: Pick<VentureFirmTiming, 'next_raise_from' | 'next_raise_to'>): string | null {
  if (!f.next_raise_from || !f.next_raise_to) return null;
  const a = f.next_raise_from.slice(0, 4);
  const b = f.next_raise_to.slice(0, 4);
  return a === b ? a : `${a}–${b.slice(2)}`;
}

/** Short timing tag for cards and rows. */
export function timingTag(f: Pick<VentureFirmTiming, 'last_raise_on' | 'next_raise_from' | 'next_raise_to'>, now = new Date()): string | null {
  const status = raiseStatus(f, now);
  if (status === 'raising') return 'Raising now';
  if (status === 'unknown') return null;
  if (status === 'window') return 'Window open';
  if (status === 'past') return 'Past window';
  return `Next ${nextWindow(f)}`;
}
