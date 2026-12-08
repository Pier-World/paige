// Pure helpers for the public newsletter signup on joinpier.com.
// Kept free of Deno-only APIs so they run under `node --test` as well as the edge runtime.

/**
 * Options of the existing beehiiv list field "Identity". Values must match beehiiv's option labels exactly;
 * keys are what the form posts. To add an option, add it in beehiiv first, then here and in the embed.
 */
export const IDENTITY_OPTIONS = {
  family_office: 'Family Office',
  fund_of_funds: 'Fund of Funds',
  endowment: 'Endowment',
  private_equity: 'Private Equity (non-VC)',
  vc_firm: 'VC Firm',
  hedge_fund: 'Hedge Fund',
  sponsor: 'Sponsor',
} as const;
export type IdentityKey = keyof typeof IDENTITY_OPTIONS;

/** beehiiv custom field display names the function writes to. All already exist in the Pier publication. */
export const BEEHIIV_FIELDS = {
  firstName: 'First Name',
  lastName: 'Last Name',
  title: 'Title/Role',
  firm: 'Company',
  city: 'Location',
  linkedin: 'LinkedIn',
  identity: 'Identity',
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_EMAIL = 254;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > MAX_EMAIL || !EMAIL_RE.test(email)) return null;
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

export function splitName(full: string | null): { first: string | null; last: string | null } {
  if (!full) return { first: null, last: null };
  const parts = full.split(' ');
  const first = parts.shift() ?? null;
  const last = parts.length ? parts.join(' ') : null;
  return { first, last };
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
  if (!path || path === '') return null;
  return `https://www.linkedin.com${path}`;
}

function pick<T extends Record<string, string>>(options: T, raw: unknown): keyof T | null {
  return typeof raw === 'string' && Object.prototype.hasOwnProperty.call(options, raw) ? (raw as keyof T) : null;
}

export interface ProfileInput {
  identity: IdentityKey | null;
  fullName: string | null;
  title: string | null;
  firm: string | null;
  city: string | null;
  linkedin: string | null;
}

export function parseProfile(body: Record<string, unknown>): ProfileInput {
  return {
    identity: pick(IDENTITY_OPTIONS, body.identity) as IdentityKey | null,
    fullName: cleanText(body.full_name, 120),
    title: cleanText(body.title, 120),
    firm: cleanText(body.firm, 160),
    city: cleanText(body.city, 80),
    linkedin: normalizeLinkedIn(body.linkedin),
  };
}

export function hasAnyProfileValue(p: ProfileInput): boolean {
  return Boolean(p.identity || p.fullName || p.title || p.firm || p.city || p.linkedin);
}

export type CustomField = { name: string; value: string };

/** Only fields the person filled in are sent, so a skipped field never blanks an existing value. */
export function buildCustomFields(p: ProfileInput, fields = BEEHIIV_FIELDS): CustomField[] {
  const out: CustomField[] = [];
  const { first, last } = splitName(p.fullName);
  if (first) out.push({ name: fields.firstName, value: first });
  if (last) out.push({ name: fields.lastName, value: last });
  if (p.title) out.push({ name: fields.title, value: p.title });
  if (p.firm) out.push({ name: fields.firm, value: p.firm });
  if (p.city) out.push({ name: fields.city, value: p.city });
  if (p.linkedin) out.push({ name: fields.linkedin, value: p.linkedin });
  if (p.identity) out.push({ name: fields.identity, value: IDENTITY_OPTIONS[p.identity] });
  return out;
}

export interface Attribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  referring_site?: string;
}

export function parseAttribution(body: Record<string, unknown>): Attribution {
  const out: Attribution = {};
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const) {
    const v = cleanText(body[key], 100);
    if (v) out[key] = v;
  }
  const ref = cleanText(body.referring_site, 300);
  if (ref) out.referring_site = ref;
  return out;
}

/** Exact origins, plus "*.suffix" entries for preview hosts such as *.webflow.io. */
export function isAllowedOrigin(origin: string | null, allowlist: string[]): boolean {
  if (!origin) return false;
  let host: string;
  try {
    const u = new URL(origin);
    if (u.protocol !== 'https:' && u.hostname !== 'localhost') return false;
    host = u.hostname;
  } catch {
    return false;
  }
  return allowlist.some((entry) => {
    const e = entry.trim().toLowerCase();
    if (!e) return false;
    if (e.startsWith('*.')) return host.endsWith(e.slice(1));
    try {
      return new URL(e).origin === new URL(origin).origin;
    } catch {
      return false;
    }
  });
}

// ---- Step-2 token: proves the caller just completed step 1 for this subscription ----

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export interface TokenClaims {
  sub: string; // beehiiv subscription id
  email: string;
  exp: number; // unix seconds
}

export const TOKEN_TTL_SECONDS = 60 * 60;

export async function signToken(claims: TokenClaims, secret: string): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify(claims)));
  const sig = b64url(await hmac(secret, payload));
  return `${payload}.${sig}`;
}

export async function verifyToken(token: unknown, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<TokenClaims | null> {
  if (typeof token !== 'string' || token.length > 2000) return null;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined) return null;
  let given: Uint8Array;
  try {
    given = fromB64url(sig);
  } catch {
    return null;
  }
  if (!timingSafeEqual(given, await hmac(secret, payload))) return null;
  let claims: TokenClaims;
  try {
    claims = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
  } catch {
    return null;
  }
  if (typeof claims?.sub !== 'string' || typeof claims?.email !== 'string' || typeof claims?.exp !== 'number') return null;
  if (claims.exp < nowSeconds) return null;
  return claims;
}
