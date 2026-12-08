/**
 * Pure helpers for the member profile form: list preferences stored as
 * comma-separated strings, investor type, and the average check size.
 * Every reader accepts values saved by older versions of the form.
 */

/** Split a stored "A, B, C" preference into trimmed, de-duplicated parts. */
export function splitPreferenceList(value?: string | null): string[] {
  if (!value?.trim()) return [];
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const raw of value.split(',')) {
    const part = raw.trim();
    if (!part || seen.has(part.toLowerCase())) continue;
    seen.add(part.toLowerCase());
    parts.push(part);
  }
  return parts;
}

/** Store a list in the existing comma-separated format. */
export function joinPreferenceList(values: readonly string[]): string {
  return values.join(', ');
}

/**
 * Resolve saved parts against known options. `canonical` maps a saved value to
 * an option name (or null). Unknown parts are kept, so nothing a member saved is lost.
 */
export function resolvePreferenceList(
  value: string | undefined | null,
  canonical: (part: string) => string | null
): string[] {
  const out: string[] = [];
  for (const part of splitPreferenceList(value)) {
    const resolved = canonical(part) ?? part;
    if (!out.some((item) => item.toLowerCase() === resolved.toLowerCase())) out.push(resolved);
  }
  return out;
}

/** Match a saved word against an option, ignoring case and a plural suffix ("Dinners" → "Dinner"). */
export function optionMatcher(options: readonly string[]) {
  return (part: string): string | null => {
    const normalized = part.trim().toLowerCase();
    return (
      options.find((option) => {
        const target = option.toLowerCase();
        return normalized === target || normalized === `${target}s` || normalized === `${target}es`;
      }) ?? null
    );
  };
}

export const EVENT_INTERESTS = ['Dinner', 'Summit', 'Roundtable', 'Experience', 'Webinar'] as const;

/* ------------------------------------------------------------------ investor type */

export type InvestorTypeOption = { value: string; label: string; aliases?: readonly string[] };

export const INVESTOR_TYPES: readonly InvestorTypeOption[] = [
  { value: 'single_family_office', label: 'Single family office', aliases: ['family office', 'sfo', 'fo'] },
  { value: 'multi_family_office', label: 'Multi-family office', aliases: ['multi family office', 'mfo'] },
  { value: 'individual', label: 'Individual / HNWI', aliases: ['hnwi', 'hnw', 'high net worth', 'angel', 'individual investor', 'uhnw'] },
  { value: 'fund_of_funds', label: 'Fund of funds', aliases: ['fof', 'funds of funds'] },
  { value: 'endowment', label: 'Endowment', aliases: ['university endowment'] },
  { value: 'foundation', label: 'Foundation' },
  { value: 'pension', label: 'Pension fund', aliases: ['pension', 'public pension'] },
  { value: 'sovereign_wealth', label: 'Sovereign wealth fund', aliases: ['swf', 'sovereign wealth'] },
  { value: 'insurance', label: 'Insurance company', aliases: ['insurance', 'insurer'] },
  { value: 'wealth_manager', label: 'RIA / wealth manager', aliases: ['ria', 'wealth manager', 'wealth management', 'private bank'] },
  { value: 'corporate', label: 'Corporate / strategic', aliases: ['corporate', 'strategic', 'cvc', 'corporate venture'] },
  { value: 'gp_commitment', label: 'Fund manager (GP commit)', aliases: ['gp', 'fund manager'] },
  { value: 'other', label: 'Other' },
];

function normalizeWords(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Map a saved investor type (stored as free text before this was a select) to
 * an option value. Returns null for text that matches no option, so the caller
 * can keep showing it rather than silently dropping it.
 */
export function investorTypeValue(saved?: string | null): string | null {
  if (!saved?.trim()) return null;
  const needle = normalizeWords(saved);
  for (const option of INVESTOR_TYPES) {
    if (
      normalizeWords(option.value) === needle ||
      normalizeWords(option.label) === needle ||
      option.aliases?.some((alias) => normalizeWords(alias) === needle)
    ) {
      return option.value;
    }
  }
  return null;
}

/** Label for a stored investor type, falling back to the saved text itself. */
export function investorTypeLabel(saved?: string | null): string {
  const value = investorTypeValue(saved);
  return INVESTOR_TYPES.find((option) => option.value === value)?.label ?? saved?.trim() ?? '';
}

/* ------------------------------------------------------------------ check size */

const SUFFIX: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mm: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };

/** Parse one money amount such as "$250K", "1.5m", "2,000,000" or "$1 million". */
export function parseMoney(text: string): number | null {
  const match = text
    .toLowerCase()
    .replace(/usd|us\$/g, '')
    .match(/(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(thousand|million|billion|mm|mn|bn|k|m|b)?\b/);
  if (!match) return null;
  const base = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(base)) return null;
  const amount = base * (match[2] ? SUFFIX[match[2]] : 1);
  return Math.round(amount);
}

/**
 * Average check from what an older profile saved: the midpoint of min/max when
 * either is set, otherwise the midpoint of a range typed into the display text
 * ("$250K - $1M" → 625,000), otherwise a single typed amount.
 */
export function averageCheckFromLegacy(input: {
  min?: number | null;
  max?: number | null;
  display?: string | null;
}): number | null {
  const { min, max, display } = input;
  if (min != null && max != null) return Math.round((min + max) / 2);
  if (min != null) return min;
  if (max != null) return max;
  if (!display?.trim()) return null;

  const pieces = display.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
  const amounts = pieces.map(parseMoney).filter((n): n is number => n !== null);
  if (amounts.length === 0) return null;
  if (amounts.length === 1) return amounts[0];

  // "1-2M" means 1M to 2M: a bare first number takes the last amount's unit.
  const lastUnit = unitOf(pieces[pieces.length - 1]);
  const first = unitOf(pieces[0]) === 1 ? amounts[0] * lastUnit : amounts[0];
  return Math.round((first + amounts[amounts.length - 1]) / 2);
}

function unitOf(text: string): number {
  const match = text.toLowerCase().match(/\d\s*(thousand|million|billion|mm|mn|bn|k|m|b)\b/);
  return match ? SUFFIX[match[1]] : 1;
}

/** Group digits for the input field: 1250000 → "1,250,000". */
export function formatCurrencyInput(amount: number | null): string {
  if (amount == null || !Number.isFinite(amount)) return '';
  return Math.round(amount).toLocaleString('en-US');
}

/** Read the digits a member typed, ignoring "$", commas and spaces. */
export function parseCurrencyInput(text: string): number | null {
  const digits = text.replace(/[^\d]/g, '');
  if (!digits) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

/** Compact display for the directory: 625000 → "$625K", 1500000 → "$1.5M". */
export function formatCompactUsd(amount: number): string {
  const abs = Math.abs(amount);
  const units: [number, string][] = [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  for (const [size, suffix] of units) {
    if (abs >= size) {
      const scaled = amount / size;
      const rounded = scaled >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10;
      return `$${String(rounded).replace(/\.0$/, '')}${suffix}`;
    }
  }
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

/** The directory line saved alongside the number. */
export function averageCheckDisplay(amount: number): string {
  return `${formatCompactUsd(amount)} average check`;
}
