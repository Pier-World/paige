// Turns a parsed Form D into a Fund Radar classification: strategy, whether it is a "real" fund
// worth tracking (vs. SPVs, deal-by-deal vehicles, real estate syndications), fund family,
// fund number and vehicle role, and a priority score used to rank alerts.
import type { FormDFiling } from './formd.ts';
import { notableCompanyIn } from './notable.ts';

export type Strategy =
  | 'venture'
  | 'private_equity'
  | 'credit'
  | 'hedge'
  | 'quant'
  | 'real_estate'
  | 'fund_of_funds'
  | 'other';

export type VehicleRole = 'main' | 'parallel' | 'feeder' | 'annex' | 'co_invest' | 'continuation' | 'spv';

export type Classification = {
  isPooledFund: boolean;
  strategy: Strategy;
  isTracked: boolean;
  exclusionReason: string | null;
  familyName: string;
  fundNumber: number | null;
  vehicleRole: VehicleRole;
  programKey: string;
  managerFirm: string | null;
  managers: string[];
  priority: number;
  tags: string[];
};

/** Keyword rules, evaluated against the fund's name (and previous names). Order matters within a rule list. */
const KEYWORDS = {
  realEstate:
    /\b(real estate|realty|reits?|(?<!intellectual )propert(y|ies)|apartments?|multi-?family|self[- ]storage|storage partners|housing|residential|industrial outdoor storage|(?<!data |energy |battery |cloud )storage|ios|hospitality|hotels?|rentals?|build[- ]to[- ]rent|btr|opportunity zone|qof|qozb?|dst|single[- ]family|manufactured homes?|mobile home|rv park|student housing|senior living|medical office|retail center|shopping center|land fund|farmland|timberland|industrial (value|logistics|outdoor|propert(y|ies)|real estate)|logistics (real estate|propert(y|ies)|parks?|value)|net lease|triple[- ]net|cold storage|workforce housing)\b/i,
  credit:
    /\b(credit|lending|lender|loans?|debt|direct lending|mezzanine|mezz|income|yield|private debt|specialty finance|asset[- ]based|abf|structured|clo|receivables|royalt(y|ies)|distressed|special situations|mortgage)\b/i,
  quant:
    /\b(quant|quantitative|systematic|algorithmic|algo|statistical|stat[- ]arb|arbitrage|machine learning|\bml\b|high[- ]frequency|hft|market[- ]neutral|cta|managed futures|trend[- ]following|volatility arbitrage)\b/i,
  venture:
    /\b(venture|ventures|vc|seed|pre-?seed|early[- ]stage|growth[- ]stage|angels?|accelerator|venture studio)\b/i,
  hedge:
    /\b(hedge|long[- ]short|long\/short|macro|master fund|absolute return|global equity|activist|crypto|digital assets?|bitcoin|blockchain)\b/i,
  fundOfFunds: /\b(fund of funds|fof|multi[- ]manager|secondar(y|ies)|gp stakes|emerging manager program)\b/i,
  privateEquity:
    /\b(private equity|buyout|equity partners|lbo|search fund|holdco|growth equity|infrastructure|infra|energy transition)\b/i,
};

/** Signals that a vehicle is a single-deal SPV / series of a platform LLC rather than a commingled fund. */
const SPV_NAME =
  /(\ba series of\b|\bseries\s+\d+\b|-\s*series\s+\d|\bspv\b|\bspecial purpose\b|\bsidecar\b|\bdeal\s*\d+\b|\bproject\s+[a-z]+\b|\b\d{2,5}\s+[a-z]+\s+(st|street|ave|avenue|rd|road|blvd|drive|dr|lane|way)\b)/i;

/** "Fund LP - Series Sand", "LLC - Series I251": a named series at the end (single-letter share classes and roman numerals excepted). */
const NAMED_SERIES_SUFFIX = /\bseries\s+(?![ivxl]+\s*$)(?:[a-z]*\d[a-z\d-]*|[a-z]{2,}[a-z\d-]*)\s*$/i;

/** "Blue Sky Capital Group, LLC - BSC Vudoo": a deal-named vehicle hung off a platform entity. */
const ENTITY_DASH_DEAL = /\b(llc|l\.?p\.?)\s*[-\u2013]\s+(?!(series|class)\s+[a-z0-9]{1,2}\s*$)\S/i;

/** "OurCrowd (Investment in Kela) L.P.", "AVSF - Secureframe 2022, LLC", "Coinbase FC Fund I LLC" (FundersClub),
 *  "American Ventures LLC, Series XIX SKBL": per-deal vehicles that syndicate platforms file one at a time. */
const DEAL_VEHICLE = /(\(\s*investment in\b|\bFC Fund\b|\b(llc|l\.?p\.?),?\s+series\s+(?![a-z]\s*$|[ivxl]+\s*$)\S+)/i;
/** Upper-case platform prefix, a dash, the company and a year: "AVSF - Levels 2022, LLC". */
const PLATFORM_DEAL_YEAR = /^[A-Z0-9]{2,6}\s*[-\u2013]\s+.+\b(19|20)\d{2}\b/;

/** "AEH Investors, LLC", "Acme Holdings LLC": typical single-purpose holding vehicles, unless the name also reads like a fund. */
const HOLDING_VEHICLE = /\b(investors?|investment|holdings),?\s+llc\.?$/i;
const FUND_WORDS = /\b(fund|credit|capital|partners|opportunit(y|ies)|strateg(y|ies)|ventures?)\b/i;

/** Single-deal co-investment vehicles. A numbered co-investment *fund* or *partners* program is a real raise. */
const CO_INVEST = /\bco-?invest(ment)?\b|\bcoinvest(ment)?\b/i;
const CO_INVEST_PROGRAM = /\bco-?invest(ment)?\s+(fund|partners|opportunities)\b/i;

/** SPV / fund-admin platforms that file Form Ds for single-asset series on behalf of syndicate leads. */
const SPV_PLATFORMS =
  /\b(sydecar|angellist|angel list|fundersclub|belltower|assure spv|assure fund management|allocations\.com|roll ?up vehicles?|carta spv|cgf20\d\d|mv portfolios)\b/i;

/** Access / feeder platforms that wrap another manager's fund for wealth or insurance channels: not a new manager raise. */
const ACCESS_PLATFORMS =
  /\b(icapital|cais|alternative strategies (?:[\w&]+ )*platform|sali (multi-series|fund partners)|insurance dedicated fund|bluearc core alternatives|moonfare|titanbay|opto investments|allocate access|access (fund|llc|l\.?p\.?)|feeder platform)\b/i;

/** Single-deal vehicle test on a name alone. Also used to discount earlier SPV filings when judging fund history. */
export function looksLikeSpvName(name: string): boolean {
  if (/\btrust\b/i.test(name) && !SPV_PLATFORMS.test(name)) return false; // "Fund X, a series of Y Trust" is a real fund
  if (CO_INVEST.test(name) && !CO_INVEST_PROGRAM.test(name)) return true;
  if (HOLDING_VEHICLE.test(name) && !FUND_WORDS.test(name.replace(HOLDING_VEHICLE, ''))) return true;
  return SPV_NAME.test(name) || NAMED_SERIES_SUFFIX.test(name) || ENTITY_DASH_DEAL.test(name) || DEAL_VEHICLE.test(name) || PLATFORM_DEAL_YEAR.test(name);
}

const VEHICLE_ROLES: [VehicleRole, RegExp][] = [
  ['continuation', /\bcontinuation\b/i],
  ['annex', /\b(annex|opportunity fund annex)\b/i],
  ['co_invest', /\bco-?invest(ment)?\b|\bcoinvest\b/i],
  ['feeder', /\b(feeder|offshore|onshore|cayman|ltd\.?$|ltd,|\(usd\)|\(eur\)|\(gbp\)|blocker|aiv|ai feeder|tax[- ]exempt|erisa)\b/i],
  ['parallel', /(\bparallel\b|\bplus\b|\b[ivxl\d]+-[a-z]{1,2}\b|\bside[- ]by[- ]side\b|\bselect\b|\bqp\b|\bentrepreneurs?\b|\baffiliates?\b|\bprincipals?\b|\bexecutive\b)/i],
];

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 };
export function romanToInt(s: string): number | null {
  const up = s.toUpperCase();
  if (!/^[IVXL]+$/.test(up)) return null;
  let total = 0;
  for (let i = 0; i < up.length; i++) {
    const cur = ROMAN[up[i]];
    const next = ROMAN[up[i + 1]] ?? 0;
    total += cur < next ? -cur : cur;
  }
  return total > 0 && total <= 60 ? total : null;
}

const LEGAL_SUFFIX =
  /[\s,]*(\b(l\.?\s?p\.?|l\.?\s?l\.?\s?c\.?|ltd\.?|limited|inc\.?|corp\.?|corporation|lllp|llp|scsp|sca|s\.?a\.?r\.?l\.?|sicav|plc|gmbh|co\.?|company|trust|fund\s+(lp|llc))\b\.?[\s,]*)+$/i;

/** Splits "Franklin Park Venture Capital Fund XVI, L.P." into family "Franklin Park Venture Capital" + number 16. */
export function parseFundName(rawName: string): { familyName: string; fundNumber: number | null; base: string } {
  let name = rawName.replace(/\s+/g, ' ').trim();
  // Drop parentheticals such as (USD), (Cayman), (A) and anything after " - " that marks a series.
  name = name.replace(/\([^)]*\)/g, ' ').replace(/\s+-\s+.*$/, '').replace(/\s+/g, ' ').trim();
  const base = name.replace(LEGAL_SUFFIX, '').replace(/[,.\s]+$/, '').trim();

  const tokens = base.split(' ');
  let fundNumber: number | null = null;
  let cut = tokens.length;
  for (let i = tokens.length - 1; i >= 1; i--) {
    // Strip parallel-vehicle markers glued to the number: "III-A", "2-B", "IV-Q".
    const t = tokens[i].replace(/[,.]$/, '').replace(/-[A-Za-z]{1,2}$/, '');
    const roman = /^[IVXL]+$/.test(t) ? romanToInt(t) : null;
    const arabic = /^\d{1,2}$/.test(t) ? Number(t) : null;
    const n = roman ?? arabic;
    if (n !== null) {
      fundNumber = n;
      cut = i;
      break;
    }
    // Only look a few tokens back from the end so street numbers / years in the middle don't count.
    if (tokens.length - i >= 4) break;
  }

  let family = tokens
    .slice(0, cut)
    .join(' ')
    // Onshore/offshore and domicile variants of one fund share a family: "Harvey Capital Offshore Fund" = "Harvey Capital Onshore Fund".
    .replace(/\b(offshore|onshore|feeder|master|delaware|cayman|international|intl|us|u\.s\.|usd|eur|gbp|ltd)\b\.?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Remove generic trailing words so "Acme Ventures Fund" and "Acme Ventures" group together.
  family = family
    .replace(/\b(fund|funds|partners fund|feeder|master|offshore|onshore|parallel|annex|plus|select|opportunity|opportunities)\s*$/i, '')
    .replace(LEGAL_SUFFIX, '')
    .replace(/[,\s-]+$/, '')
    .trim();
  if (!family) family = base;
  return { familyName: family, fundNumber, base };
}

export const normalizeKey = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(the|capital|partners|management|ventures?|fund|funds|group|investments?|advisors?|lp|llc)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Tracked SPVs and access wrappers are not a manager's own fund, so they skip the first-fund history check. */
export const isSpvOrWrapper = (tags: string[]) => tags.includes('notable_spv') || tags.includes('access_wrapper');

/** The company a tracked SPV invests in, from its `company:` tag. */
export const spvCompanyOf = (tags: string[]) => tags.find((t) => t.startsWith('company:'))?.slice('company:'.length) ?? null;

/** The GP or manager entity names real estate outright ("EQT Real Estate Industrial Value Management"). */
const REAL_ESTATE_MANAGER = /\b(real estate|realty|reits?)\b/i;

function pickStrategy(f: FormDFiling, haystack: string): Strategy {
  const ft = (f.investmentFundType ?? '').toLowerCase();
  if (KEYWORDS.realEstate.test(haystack)) return 'real_estate';
  if (f.relatedPersons.some((p) => p.isEntity && REAL_ESTATE_MANAGER.test(p.name))) return 'real_estate';
  if (KEYWORDS.fundOfFunds.test(haystack)) return 'fund_of_funds';
  if (ft.includes('hedge')) {
    if (KEYWORDS.quant.test(haystack)) return 'quant';
    if (KEYWORDS.credit.test(haystack)) return 'credit';
    return 'hedge';
  }
  if (ft.includes('venture')) return 'venture';
  if (ft.includes('private equity')) {
    if (KEYWORDS.credit.test(haystack)) return 'credit';
    if (KEYWORDS.venture.test(haystack)) return 'venture';
    return 'private_equity';
  }
  // "Other Investment Fund" or missing: infer from the name.
  if (KEYWORDS.quant.test(haystack)) return 'quant';
  if (KEYWORDS.credit.test(haystack)) return 'credit';
  if (KEYWORDS.venture.test(haystack)) return 'venture';
  if (KEYWORDS.privateEquity.test(haystack)) return 'private_equity';
  if (KEYWORDS.hedge.test(haystack)) return 'hedge';
  return 'other';
}

/** Related persons that are entities (no first name) are usually the GP / investment manager. */
function pickManagerFirm(f: FormDFiling, familyName: string): string | null {
  const entities = f.relatedPersons.filter((p) => p.isEntity).map((p) => p.name);
  const preferred =
    entities.find((n) => /\b(management|advisors?|adviser|capital|partners)\b/i.test(n) && !/\bgp\b|general partner/i.test(n)) ??
    entities.find((n) => /\bgp\b|general partner|managing member/i.test(n)) ??
    entities[0];
  if (preferred) return preferred.replace(LEGAL_SUFFIX, '').trim();
  return familyName || null;
}

export function classify(f: FormDFiling): Classification {
  const names = [f.entityName, ...f.previousNames];
  const haystack = names.join(' | ');
  const isPooledFund = /pooled investment fund/i.test(f.industryGroup ?? '');
  const { familyName, fundNumber } = parseFundName(f.entityName);
  const tags: string[] = [];

  let vehicleRole: VehicleRole = 'main';
  for (const [role, re] of VEHICLE_ROLES) {
    if (re.test(f.entityName)) {
      vehicleRole = role;
      break;
    }
  }

  const strategy: Strategy = isPooledFund
    ? pickStrategy(f, haystack)
    : /real estate|reit/i.test(f.industryGroup ?? '')
      ? 'real_estate'
      : 'other';

  const platformText = [
    ...f.relatedPersons.map((p) => `${p.name} ${p.clarification ?? ''}`),
    ...f.salesRecipients.map((r) => `${r.name} ${r.broker ?? ''}`),
    f.entityName,
  ].join(' | ');

  // Wrappers of another manager's fund (iCapital, SALI, insurance-dedicated series...) are tracked and labelled.
  // Single-deal SPVs are set aside unless their name says they invest in a notable late-stage company.
  const wrapper = isPooledFund && ACCESS_PLATFORMS.test(platformText);
  const spvReason = SPV_PLATFORMS.test(platformText)
    ? 'SPV platform series'
    : !wrapper && looksLikeSpvName(f.entityName)
      ? 'Looks like an SPV / single-deal vehicle'
      : null;
  const spvCompany = spvReason || wrapper ? notableCompanyIn(names) : null;

  let exclusionReason: string | null = null;
  if (!isPooledFund) exclusionReason = `Not a pooled fund (${f.industryGroup ?? 'unknown industry'})`;
  else if (f.is40Act) exclusionReason = 'Registered (40 Act) fund';
  else if (strategy === 'real_estate') exclusionReason = 'Real estate vehicle';
  else if (spvReason && !spvCompany) exclusionReason = spvReason;

  let effectiveStrategy = strategy;
  if (isPooledFund && !exclusionReason && spvCompany) {
    vehicleRole = 'spv';
    tags.push('notable_spv', `company:${spvCompany}`);
    if (effectiveStrategy === 'other') effectiveStrategy = 'venture'; // a direct stake in a late-stage private company
  } else if (isPooledFund && !exclusionReason && wrapper) {
    vehicleRole = 'feeder';
    tags.push('access_wrapper');
  } else if (spvReason) {
    vehicleRole = 'spv';
  }

  // People (not entities) named on the filing: executive officers, directors and promoters of the fund or its GP.
  const managers = [...new Set(f.relatedPersons.filter((p) => !p.isEntity).map((p) => p.name))];

  const size = f.offeringAmount ?? f.amountSold ?? 0;
  // Only a numbered "Fund I" is a hint on its own. Unnumbered funds are judged later against the managers' EDGAR history
  // (pipeline enrichFundHistory), which also clears this tag when the managers have raised before.
  if (fundNumber === 1 && !isSpvOrWrapper(tags)) tags.push('possible_first_fund');
  if (f.firstSaleYetToOccur) tags.push('pre_first_close');
  if (f.offeringIndefinite) tags.push('indefinite_offering');
  if (f.salesRecipients.length) tags.push('placement_agent');
  if (size >= 1_000_000_000) tags.push('billion_plus');

  // Priority: 0..100. Real, sizeable, brand-new raises from in-scope strategies float to the top.
  let priority = 0;
  if (isPooledFund && !exclusionReason) {
    priority += 40;
    priority += { venture: 15, private_equity: 12, credit: 12, hedge: 12, quant: 15, fund_of_funds: 6, other: 0, real_estate: 0 }[effectiveStrategy];
    if (isSpvOrWrapper(tags)) priority -= 10; // a manager's own new fund ranks above a deal SPV or a feeder
    if (!f.isAmendment) priority += 15;
    if (vehicleRole === 'main') priority += 8;
    if (size >= 500_000_000) priority += 12;
    else if (size >= 100_000_000) priority += 9;
    else if (size >= 25_000_000) priority += 6;
    else if (size >= 5_000_000) priority += 3;
    else if (size > 0 && size < 1_000_000) priority -= 10;
    if (tags.includes('possible_first_fund')) priority += 5;
    if (f.firstSaleYetToOccur || (f.totalInvestors ?? 0) <= 5) priority += 3;
  }

  return {
    isPooledFund,
    strategy: effectiveStrategy,
    isTracked: isPooledFund && !exclusionReason,
    exclusionReason,
    familyName,
    fundNumber,
    vehicleRole,
    programKey: `${normalizeKey(familyName) || normalizeKey(f.entityName)}#${fundNumber ?? 0}`,
    managerFirm: pickManagerFirm(f, familyName),
    managers,
    priority: Math.max(0, Math.min(100, priority)),
    tags,
  };
}
