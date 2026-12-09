// Pure helpers for the membership application on joinpier.com/apply.
// Free of Deno-only APIs so they run under `node --test` and in the edge runtime.
// The option lists here are the single source of truth: the Webflow form posts these keys,
// the admin tracker (pier.vip /admin/applications) imports the labels.

export type Option = { value: string; label: string };

export const INVESTOR_ROLES: readonly Option[] = [
  { value: 'lp', label: 'I invest in funds (LP)' },
  { value: 'gp', label: 'I manage a fund (GP)' },
  { value: 'both', label: 'Both' },
  { value: 'other', label: 'Neither: founder, operator or advisor' },
];

/** Same values as the member profile's investor type (src/lib/profilePreferences.ts). */
export const LP_TYPES: readonly Option[] = [
  { value: 'single_family_office', label: 'Single family office' },
  { value: 'multi_family_office', label: 'Multi-family office' },
  { value: 'individual', label: 'Individual / HNWI' },
  { value: 'fund_of_funds', label: 'Fund of funds' },
  { value: 'endowment', label: 'Endowment' },
  { value: 'foundation', label: 'Foundation' },
  { value: 'pension', label: 'Pension fund' },
  { value: 'sovereign_wealth', label: 'Sovereign wealth fund' },
  { value: 'insurance', label: 'Insurance company' },
  { value: 'wealth_manager', label: 'RIA / wealth manager' },
  { value: 'corporate', label: 'Corporate / strategic' },
  { value: 'other', label: 'Other' },
];

export const CHECK_SIZES: readonly Option[] = [
  { value: 'under_250k', label: 'Under $250K' },
  { value: '250k_1m', label: '$250K to $1M' },
  { value: '1m_5m', label: '$1M to $5M' },
  { value: '5m_25m', label: '$5M to $25M' },
  { value: '25m_plus', label: '$25M+' },
];

export const FUND_NUMBERS: readonly Option[] = [
  { value: '1', label: 'Fund I' },
  { value: '2', label: 'Fund II' },
  { value: '3', label: 'Fund III' },
  { value: '4_plus', label: 'Fund IV or later' },
];

export const FUND_SIZES: readonly Option[] = [
  { value: 'under_50m', label: 'Under $50M' },
  { value: '50m_150m', label: '$50M to $150M' },
  { value: '150m_500m', label: '$150M to $500M' },
  { value: '500m_1b', label: '$500M to $1B' },
  { value: '1b_plus', label: '$1B+' },
];

export const FUND_STRATEGIES: readonly Option[] = [
  { value: 'venture', label: 'Venture' },
  { value: 'growth', label: 'Growth' },
  { value: 'private_equity', label: 'Private equity / buyout' },
  { value: 'credit', label: 'Private credit' },
  { value: 'real_assets', label: 'Real estate / real assets' },
  { value: 'hedge', label: 'Hedge fund' },
  { value: 'other', label: 'Other' },
];

/** Ids match the platform's onboarding intents (src/lib/capitalOnboarding.ts). */
export const INTERESTS: readonly Option[] = [
  { value: 'exclusive-funds', label: 'Fund opportunities' },
  { value: 'co-invests', label: 'Directs and co-investments' },
  { value: 'network', label: 'Meeting other LPs and GPs' },
  { value: 'gatherings', label: 'Dinners and events' },
  { value: 'emerging-managers', label: 'Emerging managers' },
];

export const HEARD_FROM: readonly Option[] = [
  { value: 'member', label: 'A Pier member' },
  { value: 'event', label: 'A Pier event' },
  { value: 'newsletter', label: 'The Pier newsletter' },
  { value: 'social', label: 'LinkedIn or X' },
  { value: 'search', label: 'Search' },
  { value: 'other', label: 'Somewhere else' },
];

export const STATUSES: readonly Option[] = [
  { value: 'new', label: 'New' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'call', label: 'Call' },
  { value: 'approved', label: 'Approved' },
  { value: 'invited', label: 'Invited' },
  { value: 'declined', label: 'Declined' },
  { value: 'on_hold', label: 'On hold' },
];

export function labelFor(options: readonly Option[], value: string | null | undefined): string {
  if (!value) return '';
  return options.find((o) => o.value === value)?.label ?? value;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

/** Trim, collapse whitespace, strip control characters, cap length. Empty -> null. */
export function cleanText(raw: unknown, max = 120): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.slice(0, max);
}

/** Multi-line free text: keeps line breaks, strips other control characters. */
export function cleanLongText(raw: unknown, max = 1500): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) return null;
  return text.slice(0, max);
}

/** Accepts "linkedin.com/in/x", "https://www.linkedin.com/in/x/", etc. Returns a canonical https URL or null. */
export function normalizeLinkedIn(raw: unknown): string | null {
  const text = cleanText(raw, 200);
  if (!text) return null;
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) return null;
  const path = url.pathname.replace(/\/+$/, '');
  if (!path || !/^\/(in|pub)\/[^/]+/i.test(path)) return null;
  return `https://www.linkedin.com${path}`;
}

export function normalizePhone(raw: unknown): string | null {
  const text = cleanText(raw, 40);
  if (!text) return null;
  const digits = text.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return text.replace(/[^\d+()\-.\s]/g, '').trim();
}

function pick(options: readonly Option[], raw: unknown): string | null {
  return typeof raw === 'string' && options.some((o) => o.value === raw) ? raw : null;
}

function pickMany(options: readonly Option[], raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  const out: string[] = [];
  for (const item of list) {
    const v = typeof item === 'string' ? item.trim() : '';
    if (options.some((o) => o.value === v) && !out.includes(v)) out.push(v);
  }
  return out;
}

function yesNo(raw: unknown): boolean | null {
  if (raw === true || raw === 'yes' || raw === 'true') return true;
  if (raw === false || raw === 'no' || raw === 'false') return false;
  return null;
}

export interface ApplicationInput {
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  linkedin_url: string;
  city: string;
  firm: string;
  title: string;
  investor_role: string;
  lp_type: string | null;
  check_size: string | null;
  fund_number: string | null;
  fund_target_size: string | null;
  fund_strategy: string | null;
  raising_now: boolean | null;
  interests: string[];
  goals: string | null;
  referrer_name: string | null;
  heard_from: string | null;
}

export type FieldErrors = Record<string, string>;

export const isLpSide = (role: string | null) => role === 'lp' || role === 'both';
export const isGpSide = (role: string | null) => role === 'gp' || role === 'both';

/**
 * Validate a submission. Branch questions are required only for the branch the person chose;
 * answers for the other branch are dropped so a changed mind leaves no stale values.
 */
export function parseApplication(body: Record<string, unknown>): { value: ApplicationInput | null; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const need = <T>(key: string, value: T | null, message: string): T | null => {
    if (value === null || value === undefined || value === '') errors[key] = message;
    return value;
  };

  const first_name = need('first_name', cleanText(body.first_name, 80), 'Add your first name');
  const last_name = need('last_name', cleanText(body.last_name, 80), 'Add your last name');
  const email = need('email', normalizeEmail(body.email), 'Add a valid email');
  const linkedinRaw = cleanText(body.linkedin_url, 200);
  const linkedin_url = normalizeLinkedIn(linkedinRaw);
  if (!linkedinRaw) errors.linkedin_url = 'Add your LinkedIn profile';
  else if (!linkedin_url) errors.linkedin_url = 'Use your LinkedIn profile link (linkedin.com/in/…)';
  const phoneRaw = cleanText(body.phone, 40);
  const phone = normalizePhone(phoneRaw);
  if (phoneRaw && !phone) errors.phone = 'Check the phone number';
  const city = need('city', cleanText(body.city, 80), 'Add your city');
  const firm = need('firm', cleanText(body.firm, 160), 'Add your firm');
  const title = need('title', cleanText(body.title, 120), 'Add your title');
  const investor_role = need('investor_role', pick(INVESTOR_ROLES, body.investor_role), 'Choose one');

  const lp = isLpSide(investor_role);
  const gp = isGpSide(investor_role);
  const lp_type = lp ? need('lp_type', pick(LP_TYPES, body.lp_type), 'Choose one') : null;
  const check_size = lp ? need('check_size', pick(CHECK_SIZES, body.check_size), 'Choose one') : null;
  const fund_number = gp ? need('fund_number', pick(FUND_NUMBERS, body.fund_number), 'Choose one') : null;
  const fund_target_size = gp ? need('fund_target_size', pick(FUND_SIZES, body.fund_target_size), 'Choose one') : null;
  const fund_strategy = gp ? need('fund_strategy', pick(FUND_STRATEGIES, body.fund_strategy), 'Choose one') : null;
  const raising_now = gp ? need('raising_now', yesNo(body.raising_now), 'Choose yes or no') : null;

  const interests = pickMany(INTERESTS, body.interests);
  const goals = cleanLongText(body.goals, 1500);
  const referrer_name = cleanText(body.referrer_name, 120);
  const heard_from = pick(HEARD_FROM, body.heard_from);
  if (body.consent !== true && body.consent !== 'yes' && body.consent !== 'true') {
    errors.consent = 'Please agree to the Terms and Privacy Policy';
  }

  if (Object.keys(errors).length) return { value: null, errors };
  return {
    value: {
      first_name: first_name!,
      last_name: last_name!,
      email: email!,
      phone,
      linkedin_url: linkedin_url!,
      city: city!,
      firm: firm!,
      title: title!,
      investor_role: investor_role!,
      lp_type,
      check_size,
      fund_number,
      fund_target_size,
      fund_strategy,
      raising_now,
      interests,
      goals,
      referrer_name,
      heard_from,
    },
    errors,
  };
}

export function parseAttribution(body: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'referring_site', 'page']) {
    const v = cleanText(body[key], 300);
    if (v) out[key] = v;
  }
  return out;
}

/** Exact origins, plus "*.suffix" entries for preview hosts such as *.webflow.io. */
export function isAllowedOrigin(origin: string | null, allowlist: string[]): boolean {
  if (!origin) return false;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' && u.hostname !== 'localhost') return false;
  return allowlist.some((entry) => {
    const e = entry.trim().toLowerCase();
    if (!e) return false;
    if (e.startsWith('*.')) return u.hostname.endsWith(e.slice(1));
    try {
      return new URL(e).origin === u.origin;
    } catch {
      return false;
    }
  });
}

/** An application still being considered blocks a duplicate from the same email. */
export const OPEN_STATUSES = ['new', 'reviewing', 'call', 'approved', 'on_hold'] as const;

// ---------------------------------------------------------------- receipt email

export const RECEIPT_SUBJECT = 'We received your Pier application';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const RECEIPT_STEPS = [
  'Someone on our team reads your application. That usually takes 3 to 4 weeks.',
  "If it looks like a fit, we'll email you to set up a short call.",
  "After that, we'll get you set up as a member.",
];

export function receiptText(firstName: string): string {
  return [
    `Hi ${firstName},`,
    '',
    'Thanks for applying to Pier. A person on our team reads every application, so this isn\'t a waitlist that goes nowhere.',
    '',
    "Here's what happens next:",
    '',
    ...RECEIPT_STEPS.map((s, i) => `${i + 1}. ${s}`),
    '',
    "Pier is a small community of LPs and GPs who share opportunities, introductions and what they're seeing in the market. We keep it small on purpose, so we can't say yes to everyone, but we read every application with care.",
    '',
    'If you want to add anything in the meantime, just reply to this email.',
    '',
    'The Pier team',
    'joinpier.com',
  ].join('\n');
}

export function receiptHtml(firstName: string): string {
  const name = escapeHtml(firstName);
  const ink = '#141415';
  const mute = '#6F6F6F';
  const line = '#E4E2DC';
  const steps = RECEIPT_STEPS.map(
    (s, i) =>
      `<tr><td style="padding:0 0 14px 0;vertical-align:top;width:28px;font:500 14px/22px Helvetica,Arial,sans-serif;color:${mute};">${i + 1}</td>` +
      `<td style="padding:0 0 14px 0;font:15px/22px Helvetica,Arial,sans-serif;color:${ink};">${escapeHtml(s)}</td></tr>`,
  ).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${RECEIPT_SUBJECT}</title></head>
<body style="margin:0;padding:0;background:#F6F5F1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F5F1;"><tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid ${line};border-radius:14px;">
<tr><td style="padding:36px 40px 8px 40px;font:400 30px/1 Georgia,'Times New Roman',serif;letter-spacing:.02em;color:${ink};">PIER</td></tr>
<tr><td style="padding:24px 40px 0 40px;font:15px/24px Helvetica,Arial,sans-serif;color:${ink};">
<p style="margin:0 0 16px 0;">Hi ${name},</p>
<p style="margin:0 0 16px 0;">Thanks for applying to Pier. A person on our team reads every application, so this isn&#39;t a waitlist that goes nowhere.</p>
<p style="margin:0 0 14px 0;">Here&#39;s what happens next:</p>
</td></tr>
<tr><td style="padding:0 40px;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-top:1px solid ${line};padding-top:16px;">${steps}</table></td></tr>
<tr><td style="padding:4px 40px 0 40px;font:15px/24px Helvetica,Arial,sans-serif;color:${ink};border-top:1px solid ${line};">
<p style="margin:16px 0 16px 0;">Pier is a small community of LPs and GPs who share opportunities, introductions and what they&#39;re seeing in the market. We keep it small on purpose, so we can&#39;t say yes to everyone, but we read every application with care.</p>
<p style="margin:0 0 16px 0;">If you want to add anything in the meantime, just reply to this email.</p>
<p style="margin:0 0 32px 0;">The Pier team</p>
</td></tr>
</table>
<p style="margin:16px 0 0 0;font:12px/18px Helvetica,Arial,sans-serif;color:${mute};">Pier World, Inc. &middot; <a href="https://joinpier.com" style="color:${mute};text-decoration:none;">joinpier.com</a></p>
</td></tr></table>
</body></html>`;
}

/** Plain one-line summary for alerts (Slack) and the tracker list. */
export function summaryLine(a: Pick<ApplicationInput, 'first_name' | 'last_name' | 'title' | 'firm' | 'city' | 'investor_role' | 'lp_type' | 'check_size' | 'fund_number' | 'fund_target_size' | 'fund_strategy' | 'raising_now'>): string {
  const who = `${a.first_name} ${a.last_name}, ${a.title} at ${a.firm} (${a.city})`;
  const parts: string[] = [];
  if (isLpSide(a.investor_role)) parts.push(`LP: ${labelFor(LP_TYPES, a.lp_type)}, ${labelFor(CHECK_SIZES, a.check_size)} checks`);
  if (isGpSide(a.investor_role)) {
    parts.push(
      `GP: ${labelFor(FUND_NUMBERS, a.fund_number)}, ${labelFor(FUND_STRATEGIES, a.fund_strategy)}, ${labelFor(FUND_SIZES, a.fund_target_size)}${a.raising_now ? ', raising now' : ''}`,
    );
  }
  if (a.investor_role === 'other') parts.push('Founder, operator or advisor');
  return `${who}. ${parts.join('; ')}`;
}
