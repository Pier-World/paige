// Public fund announcements: press-release wires, trade press RSS and GDELT's open news index.
// Only headline-level data is stored (title, link, date, source, extracted size); articles are linked, not copied.
import { decodeEntities } from './sec.ts';
import { normalizeKey } from './classify.ts';

export type NewsSource = { id: string; name: string; kind: 'rss' | 'gdelt'; url: string };

export const NEWS_SOURCES: NewsSource[] = [
  { id: 'prn-vc', name: 'PR Newswire · Venture Capital', kind: 'rss', url: 'https://www.prnewswire.com/rss/financial-services-latest-news/venture-capital-list.rss' },
  { id: 'prn-pe', name: 'PR Newswire · Private Equity', kind: 'rss', url: 'https://www.prnewswire.com/rss/financial-services-latest-news/private-equity-list.rss' },
  { id: 'techcrunch-venture', name: 'TechCrunch · Venture', kind: 'rss', url: 'https://techcrunch.com/category/venture/feed/' },
  { id: 'hedgeweek', name: 'Hedgeweek', kind: 'rss', url: 'https://www.hedgeweek.com/feed/' },
  { id: 'pe-wire', name: 'Private Equity Wire', kind: 'rss', url: 'https://www.privateequitywire.co.uk/feed/' },
  { id: 'prn-hedge', name: 'PR Newswire · Hedge Funds', kind: 'rss', url: 'https://www.prnewswire.com/rss/financial-services-latest-news/hedge-funds-list.rss' },
  // HedgeCo republishes fund-launch and fund-close press releases across hedge, PE, VC and credit.
  { id: 'hedgeco', name: 'HedgeCo News', kind: 'rss', url: 'https://www.hedgeco.net/news/feed/' },
  { id: 'techcrunch-fundraising', name: 'TechCrunch · Fundraising', kind: 'rss', url: 'https://techcrunch.com/tag/fundraising/feed/' },
  { id: 'tech-eu', name: 'Tech.eu', kind: 'rss', url: 'https://tech.eu/feed/' },
  { id: 'crunchbase-news', name: 'Crunchbase News', kind: 'rss', url: 'https://news.crunchbase.com/feed/' },
  {
    id: 'gdelt',
    name: 'GDELT news index',
    kind: 'gdelt',
    url:
      'https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&format=json&maxrecords=250&timespan=6h&sort=datedesc&query=' +
      encodeURIComponent(
        '("first close" OR "final close" OR "closes fund" OR "closed fund" OR "debut fund" OR "new fund" OR "oversubscribed" OR "hard cap" OR "launches fund" OR "raises fund") sourcelang:english',
      ),
  },
];

export type NewsItem = {
  url: string;
  title: string;
  source: string;
  sourceId: string;
  publishedAt: string | null;
  summary: string | null;
  amountUsd: number | null;
  amountText: string | null;
  eventType: 'final_close' | 'first_close' | 'launch' | 'raise' | 'other';
};

// A singular "fund"/"vehicle" right after a fundraising verb: "closes $150M Fund III", "targets $750m for credit fund".
const ACTION_NEAR_FUND =
  /\b(clos(e|es|ed|ing)|rais(e|es|ed|ing)|launch(es|ed|ing)?|unveil(s|ed)?|secur(es|ed)|surpass(es|ed)?|exceed(s|ed)?|targets?|targeting|seeks?|seeking|files? to raise|debuts?|introduc(es|ed)|announc(es|ed)|reach(es|ed)|hits?)\b.{0,80}\b(fund|vehicle|fund [ivx\d]+)\b/i;
const CLOSE_PHRASE = /\b(first|final|initial|interim|hard[- ]cap) close\b|\bat (its )?hard cap\b|\b(debut|inaugural|maiden) fund\b/i;
// Startup rounds and market commentary are the main false positives.
const NOISE =
  /\b(series [a-h]|seed round|funding round|round led by|led the round|raises? \S+ from|stake|holdings|selloff|sell-off|exposure|warns?|outflows?|inflows?|redemptions?|performance|returns?|assets hit|aum|index fund|etf|mutual fund|sovereign wealth fund|pension fund|imf|monetary fund|leverage|regulat\w*|reforms?|rules?|to new (capital|investors|money|subscriptions))\b/i;

export function isFundAnnouncement(title: string, _summary = ''): boolean {
  if (NOISE.test(title)) return false;
  return CLOSE_PHRASE.test(title) || ACTION_NEAR_FUND.test(title);
}

export function eventTypeOf(text: string): NewsItem['eventType'] {
  if (/\b(final|hard[- ]cap|oversubscribed)\b.*\bclose|\bclos(es|ed)\b.*\b(fund|at hard cap)|\bat (its )?hard cap\b/i.test(text)) return 'final_close';
  if (/\b(first|initial|interim) close\b/i.test(text)) return 'first_close';
  if (/\b(rais(e|es|ed|ing)|targets?|targeting|seeks?|seeking|files? to raise)\b/i.test(text)) return 'raise';
  if (/\b(launch(es|ed)?|unveil(s|ed)?|debut|inaugural|introduc(es|ed))\b/i.test(text)) return 'launch';
  return 'other';
}

const FX: Record<string, number> = { $: 1, 'US$': 1, '€': 1.08, '£': 1.27, 'EUR': 1.08, 'GBP': 1.27, 'USD': 1 };

/** Pulls the headline fund size, e.g. "$1.2 billion", "€300M", "USD 50 million". Returns USD (approx. FX). */
export function extractAmount(text: string): { usd: number; text: string } | null {
  const re =
    /(US\$|\$|€|£|USD\s?|EUR\s?|GBP\s?)\s?(\d{1,3}(?:[,.]\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s?(billion|bn|b|million|mn|mm|m)\b/gi;
  let best: { usd: number; text: string } | null = null;
  for (const m of text.matchAll(re)) {
    const rate = FX[m[1].trim().toUpperCase()] ?? 1;
    const n = Number(m[2].replace(/,/g, ''));
    const mult = /^b/i.test(m[3]) ? 1e9 : 1e6;
    const usd = n * mult * rate;
    if (!best || usd > best.usd) best = { usd, text: m[0].trim() };
  }
  return best;
}

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  if (!m) return null;
  // Feeds put HTML in descriptions either raw (CDATA) or entity-escaped; strip tags in both forms.
  const raw = m[1].replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '');
  return decodeEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export function parseRss(xml: string, source: NewsSource): NewsItem[] {
  return xml
    .split(/<item[\s>]/i)
    .slice(1)
    .map((chunk) => {
      const title = tag(chunk, 'title') ?? '';
      const summary = tag(chunk, 'description');
      const link = tag(chunk, 'link') ?? tag(chunk, 'guid') ?? '';
      const pub = tag(chunk, 'pubDate') ?? tag(chunk, 'dc:date');
      return toItem({ title, summary, url: link, publishedAt: pub ? new Date(pub).toISOString() : null }, source);
    })
    .filter((x): x is NewsItem => !!x);
}

export function parseGdelt(json: string, source: NewsSource): NewsItem[] {
  let body: { articles?: { url: string; title: string; seendate?: string; domain?: string }[] };
  try {
    body = JSON.parse(json);
  } catch {
    return []; // GDELT answers rate limits with plain text
  }
  return (body.articles ?? [])
    .map((a) => {
      const d = a.seendate?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
      return toItem(
        {
          title: a.title,
          summary: null,
          url: a.url,
          publishedAt: d ? `${d[1]}-${d[2]}-${d[3]}T${d[4]}:${d[5]}:${d[6]}Z` : null,
          domain: a.domain,
        },
        source,
      );
    })
    .filter((x): x is NewsItem => !!x);
}

function toItem(
  raw: { title: string; summary: string | null; url: string; publishedAt: string | null; domain?: string },
  source: NewsSource,
): NewsItem | null {
  const title = raw.title?.trim();
  if (!title || !/^https?:\/\//.test(raw.url ?? '')) return null;
  if (!isFundAnnouncement(title, raw.summary ?? '')) return null;
  // Headline amounts are the fund size; summaries often cite market-wide figures, so they are only a fallback.
  const amount = extractAmount(title) ?? extractAmount(raw.summary ?? '');
  return {
    url: raw.url.trim(),
    title,
    source: raw.domain ? `${raw.domain}` : source.name,
    sourceId: source.id,
    publishedAt: raw.publishedAt,
    summary: raw.summary ? raw.summary.slice(0, 600) : null,
    amountUsd: amount?.usd ?? null,
    amountText: amount?.text ?? null,
    eventType: eventTypeOf(title) !== 'other' ? eventTypeOf(title) : eventTypeOf(raw.summary ?? ''),
  };
}

/** Finds which known fund family a headline is about. Prefers the longest (most specific) family key. */
export function matchFamily(title: string, families: { key: string; id: string }[]): string | null {
  const t = ` ${normalizeKey(title)} `;
  let best: { id: string; len: number } | null = null;
  for (const f of families) {
    if (f.key.length < 4) continue;
    if (t.includes(` ${f.key} `) && (!best || f.key.length > best.len)) best = { id: f.id, len: f.key.length };
  }
  return best?.id ?? null;
}
