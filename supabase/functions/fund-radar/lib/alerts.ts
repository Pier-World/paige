// Formats and delivers the hourly digest of newly found funds and announcements.
// Delivery is configured with env vars; with none set, alerts are only recorded (alerted_at) and visible in the UI.
import { spvCompanyOf } from './classify.ts';

export type AlertFund = {
  programKey: string;
  name: string;
  strategy: string;
  offeringAmount: number | null;
  offeringIndefinite: boolean;
  amountSold: number | null;
  city: string | null;
  state: string | null;
  /** EDGAR's description of the state/country code, used for non-US codes like "N4" (Luxembourg). */
  stateDescription?: string | null;
  managerFirm: string | null;
  managers: string[];
  vehicleCount: number;
  filedOn: string | null;
  priority: number;
  tags: string[];
  secUrl: string;
};

export type AlertNews = { title: string; url: string; source: string; amountText: string | null; fundName: string | null };

const STRATEGY_LABEL: Record<string, string> = {
  venture: 'Venture',
  private_equity: 'Private equity',
  credit: 'Credit',
  hedge: 'Hedge fund',
  quant: 'Quant',
  fund_of_funds: 'Fund of funds',
  other: 'Other fund',
  real_estate: 'Real estate',
};

export function formatUsd(n: number | null): string | null {
  if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) return null;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace(/\.0$/, '')}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

export function sizeLabel(f: Pick<AlertFund, 'offeringAmount' | 'offeringIndefinite' | 'amountSold'>): string {
  const target = f.offeringIndefinite ? 'open-ended' : formatUsd(f.offeringAmount);
  const sold = formatUsd(f.amountSold);
  if (target && sold) return `${target} target · ${sold} raised`;
  if (target) return `${target} target`;
  if (sold) return `${sold} raised`;
  return 'size not disclosed';
}

const US_STATES = new Set(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI SC SD TN TX UT VT VA WA WV WI WY GU VI'.split(' '),
);

export function placeLabel(f: Pick<AlertFund, 'city' | 'state' | 'stateDescription'>): string {
  const region = f.state && !US_STATES.has(f.state) && f.stateDescription ? f.stateDescription : f.state;
  return [f.city, region].filter(Boolean).join(', ');
}

/** Slack rejects section text over 3,000 characters; keep whole lines and stop before the limit. */
function fitLines(lines: string[], max = 2900): string {
  const out: string[] = [];
  let len = 0;
  for (const l of lines) {
    if (len + l.length + 1 > max) break;
    out.push(l);
    len += l.length + 1;
  }
  return out.join('\n');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function slackDigest(funds: AlertFund[], news: AlertNews[], uiUrl: string | null) {
  const blocks: unknown[] = [];
  const parts = [funds.length && `${funds.length} new fund${funds.length > 1 ? 's' : ''} on Form D`, news.length && `${news.length} announcement${news.length > 1 ? 's' : ''}`].filter(Boolean);
  const headline = `Fund Radar: ${parts.join(' and ')}`;
  blocks.push({ type: 'header', text: { type: 'plain_text', text: headline.slice(0, 150) } });

  for (const f of funds.slice(0, 20)) {
    const where = placeLabel(f);
    const who = f.managers.slice(0, 4).join(', ');
    const lines = [
      `*<${f.secUrl}|${esc(f.name)}>*${f.vehicleCount > 1 ? ` (+${f.vehicleCount - 1} parallel vehicle${f.vehicleCount > 2 ? 's' : ''})` : ''}`,
      [STRATEGY_LABEL[f.strategy] ?? f.strategy, sizeLabel(f), where].filter(Boolean).join(' · '),
      [f.managerFirm && `Manager: ${esc(f.managerFirm)}`, who && `People: ${esc(who)}`].filter(Boolean).join(' · '),
      f.tags.includes('possible_first_fund') ? '_Possible first-time fund_' : '',
      spvCompanyOf(f.tags) ? `_SPV into ${esc(spvCompanyOf(f.tags)!)}_` : '',
      f.tags.includes('access_wrapper') ? "_Access / feeder vehicle into another manager's fund_" : '',
    ].filter(Boolean);
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: lines.join('\n') } });
  }
  if (funds.length > 20) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: `…and ${funds.length - 20} more in Fund Radar.` }] });

  if (news.length) {
    blocks.push({ type: 'divider' });
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: fitLines(
          news
            .slice(0, 10)
            .map((n) => `• <${n.url}|${esc(n.title)}>${n.amountText ? ` · ${esc(n.amountText)}` : ''} _(${esc(n.source)})_`),
        ),
      },
    });
  }
  if (uiUrl) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: `<${uiUrl}|Open Fund Radar>` }] });
  return { text: headline, blocks };
}

export async function deliver(
  funds: AlertFund[],
  news: AlertNews[],
  env: { slackWebhookUrl?: string | null; uiUrl?: string | null },
  fetchImpl: typeof fetch = fetch,
): Promise<{ channel: string; sent: boolean; error?: string }> {
  if (!funds.length && !news.length) return { channel: 'none', sent: false };
  if (env.slackWebhookUrl) {
    const res = await fetchImpl(env.slackWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(slackDigest(funds, news, env.uiUrl ?? null)),
    });
    const body = await res.text();
    return res.ok ? { channel: 'slack', sent: true } : { channel: 'slack', sent: false, error: `${res.status} ${body.slice(0, 200)}` };
  }
  return { channel: 'none', sent: false };
}
