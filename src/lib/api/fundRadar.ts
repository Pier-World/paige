// Data access for the internal Fund Radar page (admin-only tables written by the `fund-radar` edge function).
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import {
  ACTIVE_YEARS,
  PUBLISHED_KINDS,
  sortEvidence,
  type ActiveFirmInput,
  type EvidenceKind,
  type VentureEvidence,
  type VentureFirmTiming,
} from '../ventureTerminal';

// The generated Database types predate these tables; query them through an untyped client.
const db = supabase as unknown as SupabaseClient;

export type FundStrategy =
  | 'venture'
  | 'private_equity'
  | 'credit'
  | 'hedge'
  | 'quant'
  | 'fund_of_funds'
  | 'real_estate'
  | 'other';

export type ReviewStatus = 'new' | 'watching' | 'reached_out' | 'in_pipeline' | 'passed' | 'not_relevant';

export const STRATEGY_LABELS: Record<FundStrategy, string> = {
  venture: 'Venture',
  private_equity: 'Private equity',
  credit: 'Credit',
  hedge: 'Hedge',
  quant: 'Quant',
  fund_of_funds: 'Fund of funds',
  real_estate: 'Real estate',
  other: 'Other',
};

export const REVIEW_LABELS: Record<ReviewStatus, string> = {
  new: 'New',
  watching: 'Watching',
  reached_out: 'Reached out',
  in_pipeline: 'In pipeline',
  passed: 'Passed',
  not_relevant: 'Not relevant',
};

export type FundProgram = {
  program_key: string;
  lead_fund_id: string;
  lead_cik: string;
  name: string;
  family_name: string | null;
  fund_number: number | null;
  strategy: FundStrategy;
  form_d_fund_type: string | null;
  manager_firm: string | null;
  managers: string[];
  city: string | null;
  state_or_country: string | null;
  state_or_country_description: string | null;
  minimum_investment: number | null;
  date_of_first_sale: string | null;
  review_status: ReviewStatus;
  review_notes: string | null;
  offering_amount: number | null;
  offering_indefinite: boolean;
  amount_sold: number | null;
  total_investors: number | null;
  first_filed_on: string | null;
  latest_filed_on: string | null;
  vehicle_count: number;
  is_new_raise: boolean;
  priority: number;
  prior_fund_count: number | null;
  first_seen_at: string;
  vehicle_names: string[];
  tags: string[];
};

export type RelatedPerson = {
  name: string;
  isEntity: boolean;
  relationships: string[];
  clarification: string | null;
  city: string | null;
  state: string | null;
};

export type FundVehicle = {
  id: string;
  cik: string;
  name: string;
  vehicle_role: string;
  strategy: FundStrategy;
  form_d_fund_type: string | null;
  is_tracked: boolean;
  exclusion_reason: string | null;
  manager_firm: string | null;
  related_persons: RelatedPerson[];
  sales_recipients: { name: string; crd: string | null; broker: string | null; states: string[] }[];
  street: string | null;
  city: string | null;
  state_or_country: string | null;
  zip: string | null;
  phone: string | null;
  entity_type: string | null;
  jurisdiction: string | null;
  year_of_inc: string | null;
  offering_amount: number | null;
  offering_indefinite: boolean;
  amount_sold: number | null;
  amount_remaining: number | null;
  minimum_investment: number | null;
  total_investors: number | null;
  aggregate_nav_range: string | null;
  date_of_first_sale: string | null;
  first_sale_yet_to_occur: boolean;
  exemptions: string[];
  tags: string[];
  first_filed_on: string | null;
  latest_filed_on: string | null;
  review_status: ReviewStatus;
  review_notes: string | null;
  program_key: string;
};

export type FundFiling = {
  accession: string;
  fund_id: string | null;
  form_type: string;
  is_amendment: boolean;
  filed_on: string;
  offering_amount: number | null;
  amount_sold: number | null;
  total_investors: number | null;
  document_url: string;
  index_url: string;
};

export type FundNews = {
  id: string;
  url: string;
  title: string;
  source: string;
  published_at: string | null;
  amount_usd: number | null;
  amount_text: string | null;
  event_type: 'final_close' | 'first_close' | 'launch' | 'raise' | 'other';
  fund_id: string | null;
  created_at: string;
};

export type FundRadarRun = {
  id: string;
  trigger: string;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'ok' | 'partial' | 'error';
  filings_discovered: number;
  filings_new: number;
  tracked_new: number;
  news_new: number;
  alerts_sent: number;
  backlog: number;
  error: string | null;
};

export type ProgramFilters = {
  search: string;
  strategies: FundStrategy[];
  sinceDays: number | null;
  minSize: number | null;
  location: string;
  review: ReviewStatus | 'all' | 'open';
  firstTimeOnly: boolean;
  newRaisesOnly: boolean;
  sort: 'newest' | 'largest' | 'priority';
};

export const PAGE_SIZE = 50;

const daysAgoIso = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** Escapes user input for PostgREST `ilike` / `or` filters. */
const likeValue = (s: string) => s.replace(/[%_,()*\\]/g, ' ').trim();

export async function listPrograms(filters: ProgramFilters, page: number) {
  let q = db.from('fund_radar_programs').select('*', { count: 'exact' });

  const terms = likeValue(filters.search.toLowerCase()).split(/\s+/).filter(Boolean);
  for (const term of terms) q = q.ilike('search_text', `%${term}%`);
  if (filters.strategies.length) q = q.in('strategy', filters.strategies);
  if (filters.sinceDays) q = q.gte('latest_filed_on', daysAgoIso(filters.sinceDays));
  if (filters.minSize) q = q.or(`offering_amount.gte.${filters.minSize},amount_sold.gte.${filters.minSize}`);
  if (filters.location.trim()) {
    const loc = likeValue(filters.location);
    q = q.or(`city.ilike.%${loc}%,state_or_country.ilike.${loc},state_or_country_description.ilike.%${loc}%`);
  }
  if (filters.review === 'open') q = q.not('review_status', 'in', '(passed,not_relevant)');
  else if (filters.review !== 'all') q = q.eq('review_status', filters.review);
  if (filters.firstTimeOnly) q = q.contains('tags', ['possible_first_fund']);
  if (filters.newRaisesOnly) q = q.eq('is_new_raise', true);

  if (filters.sort === 'largest') q = q.order('offering_amount', { ascending: false, nullsFirst: false });
  else if (filters.sort === 'priority') q = q.order('priority', { ascending: false });
  q = q.order('first_filed_on', { ascending: false, nullsFirst: false }).order('program_key');

  const { data, error, count } = await q.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
  if (error) throw error;
  return { rows: (data ?? []) as FundProgram[], count: count ?? 0 };
}

export async function getProgramDetail(programKey: string) {
  const { data: vehicles, error } = await db
    .from('fund_radar_funds')
    .select('*')
    .eq('program_key', programKey)
    .order('vehicle_role')
    .order('first_filed_on');
  if (error) throw error;
  const ids = (vehicles ?? []).map((v) => v.id);
  const [filings, news] = await Promise.all([
    db.from('fund_radar_filings').select('*').in('fund_id', ids).order('filed_on', { ascending: false }),
    db.from('fund_radar_news').select('*').in('fund_id', ids).order('published_at', { ascending: false }),
  ]);
  if (filings.error) throw filings.error;
  if (news.error) throw news.error;
  return {
    vehicles: (vehicles ?? []) as FundVehicle[],
    filings: (filings.data ?? []) as FundFiling[],
    news: (news.data ?? []) as FundNews[],
  };
}

/** Review status lives on every vehicle of a program so the grouped view stays consistent. */
export async function updateProgramReview(programKey: string, review_status: ReviewStatus, review_notes: string) {
  const { error } = await db
    .from('fund_radar_funds')
    .update({ review_status, review_notes: review_notes.trim() || null })
    .eq('program_key', programKey);
  if (error) throw error;
}

export async function listNews(search: string, sinceDays: number | null, page: number) {
  let q = db.from('fund_radar_news').select('*', { count: 'exact' });
  const term = likeValue(search);
  if (term) q = q.ilike('title', `%${term}%`);
  if (sinceDays) q = q.gte('created_at', daysAgoIso(sinceDays));
  const { data, error, count } = await q
    .order('published_at', { ascending: false, nullsFirst: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
  if (error) throw error;
  return { rows: (data ?? []) as FundNews[], count: count ?? 0 };
}

export async function listExcluded(search: string, sinceDays: number | null, page: number) {
  let q = db
    .from('fund_radar_funds')
    .select('id, cik, name, strategy, exclusion_reason, offering_amount, offering_indefinite, city, state_or_country, latest_filed_on, program_key', {
      count: 'exact',
    })
    .eq('is_tracked', false);
  const term = likeValue(search);
  if (term) q = q.ilike('name', `%${term}%`);
  if (sinceDays) q = q.gte('latest_filed_on', daysAgoIso(sinceDays));
  const { data, error, count } = await q
    .order('latest_filed_on', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
  if (error) throw error;
  return { rows: (data ?? []) as (Pick<FundVehicle, 'id' | 'cik' | 'name' | 'strategy' | 'exclusion_reason' | 'offering_amount' | 'offering_indefinite' | 'city' | 'state_or_country' | 'latest_filed_on' | 'program_key'>)[], count: count ?? 0 };
}

export async function getRadarSummary() {
  const week = daysAgoIso(7);
  const month = daysAgoIso(30);
  const [runs, newWeek, firstTime, newsWeek, raising] = await Promise.all([
    db.from('fund_radar_runs').select('*').eq('trigger', 'hourly').order('started_at', { ascending: false }).limit(1),
    db.from('fund_radar_programs').select('program_key', { count: 'exact', head: true }).eq('is_new_raise', true).gte('first_filed_on', week),
    db
      .from('fund_radar_programs')
      .select('program_key', { count: 'exact', head: true })
      .contains('tags', ['possible_first_fund'])
      .gte('first_filed_on', month),
    db.from('fund_radar_news').select('id', { count: 'exact', head: true }).gte('created_at', week),
    db.from('fund_radar_programs').select('offering_amount').eq('is_new_raise', true).gte('first_filed_on', month).limit(5000),
  ]);
  const targetSum = (raising.data ?? []).reduce((s, r) => s + (Number(r.offering_amount) || 0), 0);
  return {
    lastRun: (runs.data?.[0] ?? null) as FundRadarRun | null,
    newThisWeek: newWeek.count ?? 0,
    firstTimeThisMonth: firstTime.count ?? 0,
    newsThisWeek: newsWeek.count ?? 0,
    targetThisMonth: targetSum,
  };
}

export function formatFundSize(n: number | null | undefined): string {
  const v = Number(n);
  if (!n || !Number.isFinite(v) || v <= 0) return '—';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(v >= 1e10 ? 0 : 1).replace(/\.0$/, '')}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(v >= 1e8 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (v >= 1e3) return `$${Math.round(v / 1e3)}K`;
  return `$${Math.round(v)}`;
}

export const secIssuerUrl = (cik: string) =>
  `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=D&dateb=&owner=include&count=40`;

/** Columns the Venture Terminal reads; contacts and review fields stay out of it. */
const VENTURE_COLUMNS =
  'program_key,lead_cik,name,family_name,fund_number,strategy,manager_firm,managers,city,state_or_country,' +
  'state_or_country_description,minimum_investment,offering_amount,offering_indefinite,amount_sold,total_investors,' +
  'first_filed_on,latest_filed_on,vehicle_count,is_new_raise,prior_fund_count,vehicle_names,tags';

export type VentureProgramRow = Pick<
  FundProgram,
  | 'program_key' | 'lead_cik' | 'name' | 'family_name' | 'fund_number' | 'strategy' | 'manager_firm' | 'managers'
  | 'city' | 'state_or_country' | 'state_or_country_description' | 'minimum_investment' | 'offering_amount'
  | 'offering_indefinite' | 'amount_sold' | 'total_investors' | 'first_filed_on' | 'latest_filed_on' | 'vehicle_count'
  | 'is_new_raise' | 'prior_fund_count' | 'vehicle_names' | 'tags'
>;

/**
 * Every venture program except single-deal SPVs and access/feeder wrappers. The set is
 * small (low thousands), so the terminal loads it whole and groups it in the browser.
 */
export async function listVenturePrograms(): Promise<VentureProgramRow[]> {
  const pageSize = 1000;
  const rows: VentureProgramRow[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from('fund_radar_programs')
      .select(VENTURE_COLUMNS)
      .eq('strategy', 'venture')
      .not('tags', 'ov', '{notable_spv,access_wrapper}')
      .order('program_key')
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as VentureProgramRow[]));
    if (!data || data.length < pageSize) return rows;
  }
}

// ---------------------------------------------------------------------------- Venture manager universe

export type VentureSource = 'sec_form_d' | 'emerging_manager_map' | 'shai_sheet' | 'fundmomentum' | 'everythingstartups';

export const VENTURE_SOURCE_LABELS: Record<VentureSource, string> = {
  sec_form_d: 'Fund filings',
  emerging_manager_map: 'Emerging Manager Map',
  shai_sheet: "Shai's new VCs",
  fundmomentum: 'FundMomentum',
  everythingstartups: 'EverythingStartups',
};

export type VentureFirm = {
  firm_key: string;
  name: string;
  website: string | null;
  linkedin_url: string | null;
  hq_city: string | null;
  hq_state: string | null;
  hq_country: string | null;
  founded_year: number | null;
  aum_usd: number | null;
  latest_fund_name: string | null;
  latest_fund_size_usd: number | null;
  latest_fund_vintage: number | null;
  fund_count: number | null;
  stages: string[];
  sectors: string[];
  check_min_usd: number | null;
  check_max_usd: number | null;
  lead_follow: string | null;
  solo_gp: boolean | null;
  partners: string[];
  about: string | null;
  sources: VentureSource[];
  sec_ciks: string[];
  first_fund_filed_on: string | null;
  latest_fund_filed_on: string | null;
  review_notes: string | null;
} & VentureFirmTiming;

export type VentureFirmFilters = {
  search: string;
  /** An outside list the manager appears on. */
  source: Exclude<VentureSource, 'sec_form_d'> | null;
  /** published: news, a press release or a public post; any: also a LinkedIn or X page. */
  proof: 'published' | 'any' | null;
  geography: 'us' | 'international' | null;
  sort: 'recent' | 'next' | 'funds' | 'name';
  /** Only managers whose latest raise is within ACTIVE_YEARS or that a curated list marks active. */
  activeOnly: boolean;
};

// ---------------------------------------------------------------------------- Proof (news, press, posts)

const EVIDENCE_COLUMNS = 'firm_key,fund_cik,kind,url,title,publisher,published_on,event,amount_usd,found_via';
/** Links a person can open to look for more proof by hand; nothing is fetched from these sites. */
export function proofSearchLinks(query: string) {
  const q = encodeURIComponent(query);
  return {
    news: `https://news.google.com/search?q=${q}`,
    linkedin: `https://www.linkedin.com/search/results/content/?keywords=${q}`,
  };
}

export const FIRM_PAGE_SIZE = 60;

export type VentureFirmWithProof = VentureFirm & { proof: Pick<VentureEvidence, 'kind' | 'published_on'>[] };

export async function listVentureFirms(filters: VentureFirmFilters, page: number) {
  const proofJoin = filters.proof ? ',matched:venture_evidence!inner(kind)' : '';
  let q = db.from('venture_firms').select(`*,proof:venture_evidence(kind,published_on)${proofJoin}`, { count: 'exact' });
  const terms = likeValue(filters.search.toLowerCase()).split(/\s+/).filter(Boolean);
  for (const term of terms) q = q.or(`name.ilike.%${term}%,hq_city.ilike.%${term}%,latest_fund_name.ilike.%${term}%`);
  if (filters.source) q = q.contains('sources', [filters.source]);
  if (filters.proof === 'published') q = q.in('matched.kind', PUBLISHED_KINDS);
  if (filters.geography === 'us') q = q.eq('hq_country', 'United States');
  else if (filters.geography === 'international') q = q.not('hq_country', 'is', null).neq('hq_country', 'United States');
  if (filters.activeOnly) {
    const since = new Date();
    since.setUTCFullYear(since.getUTCFullYear() - ACTIVE_YEARS);
    q = q.or(`last_raise_on.gte.${since.toISOString().slice(0, 10)},listed_active.is.true`);
  }
  if (filters.sort === 'funds') q = q.order('fund_count', { ascending: false, nullsFirst: false });
  else if (filters.sort === 'next') q = q.gte('next_raise_to', new Date().toISOString().slice(0, 10)).order('next_raise_from', { ascending: true });
  else if (filters.sort === 'name') q = q.order('name');
  else q = q.order('last_raise_on', { ascending: false, nullsFirst: false });
  q = q.order('firm_key');
  const { data, error, count } = await q.range(page * FIRM_PAGE_SIZE, page * FIRM_PAGE_SIZE + FIRM_PAGE_SIZE - 1);
  if (error) throw error;
  return { rows: (data ?? []) as unknown as VentureFirmWithProof[], count: count ?? 0 };
}

const ACTIVE_FIRM_COLUMNS =
  'firm_key,name,website,hq_city,hq_state,hq_country,sectors,stages,sources,fund_count,latest_fund_name,latest_fund_size_usd,' +
  'latest_fund_vintage,latest_fund_cik,latest_fund_number,latest_fund_amount_sold_usd,latest_fund_investors,latest_fund_open_ended,' +
  'latest_fund_last_filing_on,last_raise_on,raise_dates,typical_gap_months,next_raise_from,next_raise_to,next_raise_basis,listed_active,' +
  'proof:venture_evidence(kind,published_on)';

export type ActiveFirmRow = ActiveFirmInput & { proof: Pick<VentureEvidence, 'kind' | 'published_on'>[] };

/** Every active venture manager: latest raise within ACTIVE_YEARS, or marked active by a curated list. */
export async function listActiveVentureFirms(now = new Date()): Promise<ActiveFirmRow[]> {
  const since = new Date(now);
  since.setUTCFullYear(since.getUTCFullYear() - ACTIVE_YEARS);
  const rows: ActiveFirmRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('venture_firms')
      .select(ACTIVE_FIRM_COLUMNS)
      .or(`last_raise_on.gte.${since.toISOString().slice(0, 10)},listed_active.is.true`)
      .order('firm_key')
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as ActiveFirmRow[]));
    if (!data || data.length < 1000) return rows;
  }
}

export type VentureFirmSourceRow = {
  source: VentureSource;
  source_key: string;
  name: string;
  source_url: string | null;
  match_method: string | null;
  fetched_at: string;
};

export type VentureFundRow = {
  cik: string;
  name: string;
  fund_number: number | null;
  vehicle_role: string | null;
  city: string | null;
  state_or_country: string | null;
  offering_amount: number | null;
  offering_indefinite: boolean;
  amount_sold: number | null;
  total_investors: number | null;
  first_filed_on: string | null;
  latest_filed_on: string | null;
};

export async function getVentureFirmDetail(firmKey: string) {
  const [firm, sources, funds, evidence] = await Promise.all([
    db.from('venture_firms').select('*').eq('firm_key', firmKey).maybeSingle(),
    db.from('venture_firm_sources').select('source,source_key,name,source_url,match_method,fetched_at').eq('firm_key', firmKey).order('source'),
    db
      .from('venture_funds')
      .select('cik,name,fund_number,vehicle_role,city,state_or_country,offering_amount,offering_indefinite,amount_sold,total_investors,first_filed_on,latest_filed_on')
      .eq('firm_key', firmKey)
      .order('first_filed_on', { ascending: false, nullsFirst: false })
      .limit(200),
    db.from('venture_evidence').select(EVIDENCE_COLUMNS).eq('firm_key', firmKey).limit(500),
  ]);
  if (sources.error) throw sources.error;
  if (funds.error) throw funds.error;
  if (evidence.error) throw evidence.error;
  if (firm.error) throw firm.error;
  return {
    firm: firm.data as VentureFirm | null,
    sources: (sources.data ?? []) as VentureFirmSourceRow[],
    funds: (funds.data ?? []) as VentureFundRow[],
    evidence: sortEvidence((evidence.data ?? []) as VentureEvidence[]),
  };
}

type FirmQuery = ReturnType<ReturnType<typeof db.from>['select']>;

async function countFirms(apply: (q: FirmQuery) => FirmQuery = (q) => q): Promise<number> {
  const { count, error } = await apply(db.from('venture_firms').select('firm_key', { count: 'exact', head: true }));
  if (error) throw error;
  return count ?? 0;
}

export const OUTSIDE_LISTS = (Object.keys(VENTURE_SOURCE_LABELS) as VentureSource[]).filter(
  (s): s is Exclude<VentureSource, 'sec_form_d'> => s !== 'sec_form_d',
);

/** Head counts for the universe header: every firm, firms with proof, firms per outside list, and funds tracked. */
export async function getVentureUniverseCounts() {
  const fundCount = db.from('venture_funds').select('cik', { count: 'exact', head: true });
  const withProof = countFirmsWith;
  const [total, published, anyProof, funds, ...perSource] = await Promise.all([
    countFirms(),
    withProof(PUBLISHED_KINDS),
    withProof(null),
    fundCount,
    ...OUTSIDE_LISTS.map((s) => countFirms((q) => q.contains('sources', [s]))),
  ]);
  if (funds.error) throw funds.error;
  return {
    total,
    published,
    anyProof,
    funds: funds.count ?? 0,
    bySource: Object.fromEntries(OUTSIDE_LISTS.map((s, i) => [s, perSource[i]])) as Record<Exclude<VentureSource, 'sec_form_d'>, number>,
  };
}

async function countFirmsWith(kinds: EvidenceKind[] | null): Promise<number> {
  let q = db.from('venture_firms').select('firm_key,matched:venture_evidence!inner(kind)', { count: 'exact', head: true });
  if (kinds) q = q.in('matched.kind', kinds);
  const { count, error } = await q;
  if (error) throw error;
  return count ?? 0;
}
