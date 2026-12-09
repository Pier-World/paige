// Pure helpers for the "Send pier.vip invite" button in /admin/applications.
// No Deno-only APIs, so they run under `node --test` too.

export const INVITE_TTL_DAYS = 14;
export const INVITE_SUBJECT = "You're in: welcome to Pier";

/** Labels the platform stores in members.preferences.interests (src/lib/capitalOnboarding.ts INTENT_LABELS). */
const INTENT_LABELS: Record<string, string> = {
  'exclusive-funds': 'Exclusive Fund Deals',
  'co-invests': 'Directs and co-investments',
  network: 'The membership',
  gatherings: 'Gatherings worldwide',
  'emerging-managers': 'Emerging managers',
};

export interface ApplicationRow {
  id: string;
  status: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  linkedin_url: string | null;
  city: string | null;
  firm: string | null;
  title: string | null;
  investor_role: string | null;
  lp_type: string | null;
  interests: string[] | null;
  member_id: string | null;
}

/** The platform only knows gp | lp. "Both" managers onboard as GPs; they can switch in their profile. */
export function capitalRoleFor(role: string | null): 'gp' | 'lp' | null {
  if (role === 'lp') return 'lp';
  if (role === 'gp' || role === 'both') return 'gp';
  return null;
}

/**
 * members.preferences for a new member, so onboarding opens prefilled (prefillOnboardingFromUser)
 * and the profile already shows firm, title, city and LP type. Accreditation stays for the member to confirm.
 */
export function memberPreferencesFor(app: ApplicationRow): Record<string, unknown> {
  const role = capitalRoleFor(app.investor_role);
  const city = app.city?.trim() || null;
  const interests = Array.from(new Set((app.interests ?? []).map((id) => INTENT_LABELS[id]).filter(Boolean)));
  return {
    ...(role ? { capital_role: role } : {}),
    ...(app.firm ? { firm: app.firm } : {}),
    ...(app.title ? { role_label: app.title } : {}),
    ...(city ? { primary_city: city, preferred_cities: [city] } : { preferred_cities: [] }),
    ...(app.lp_type && (app.investor_role === 'lp' || app.investor_role === 'both') ? { investor_type: app.lp_type } : {}),
    ...(app.linkedin_url ? { linkedin_url: app.linkedin_url } : {}),
    interests,
  };
}

/** Why the button must refuse. null = OK to invite. */
export function inviteBlocker(app: Pick<ApplicationRow, 'status' | 'member_id'>): string | null {
  if (app.status === 'declined') return 'This application is declined. Change the status first if you meant to invite them.';
  return null;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text.trim());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 32 random bytes, base64url, same shape as scripts/lib/accepted-members-import.mjs createInviteToken. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function welcomeUrl(base: string, rawToken: string): string {
  return `${base.replace(/\/$/, '')}/welcome?token=${encodeURIComponent(rawToken)}`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function inviteText(firstName: string, url: string): string {
  return [
    `Hi ${firstName},`,
    '',
    "You're in. Welcome to Pier.",
    '',
    'Pier lives at pier.vip. Use the link below to set up your account. It takes about two minutes, and the link works for the next 14 days.',
    '',
    url,
    '',
    "Once you're in, you'll see the opportunities members are sharing, upcoming dinners and events, and the people in the community. Tell us what you're looking for and we'll start making introductions.",
    '',
    'Questions, or anything we can help with? Just reply to this email.',
    '',
    'The Pier team',
  ].join('\n');
}

export function inviteHtml(firstName: string, url: string): string {
  const name = escapeHtml(firstName);
  const href = escapeHtml(url);
  const ink = '#141415';
  const mute = '#6F6F6F';
  const line = '#E4E2DC';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(INVITE_SUBJECT)}</title></head>
<body style="margin:0;padding:0;background:#F6F5F1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F5F1;"><tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid ${line};border-radius:14px;">
<tr><td style="padding:36px 40px 8px 40px;font:400 30px/1 Georgia,'Times New Roman',serif;letter-spacing:.02em;color:${ink};">PIER</td></tr>
<tr><td style="padding:24px 40px 0 40px;font:15px/24px Helvetica,Arial,sans-serif;color:${ink};">
<p style="margin:0 0 16px 0;">Hi ${name},</p>
<p style="margin:0 0 16px 0;">You&#39;re in. Welcome to Pier.</p>
<p style="margin:0 0 24px 0;">Pier lives at pier.vip. Use the button below to set up your account. It takes about two minutes, and the link works for the next 14 days.</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${ink};border-radius:999px;">
<a href="${href}" style="display:inline-block;padding:13px 26px;font:600 15px/1 Helvetica,Arial,sans-serif;color:#ffffff;text-decoration:none;">Set up your account</a>
</td></tr></table>
<p style="margin:24px 0 16px 0;">Once you&#39;re in, you&#39;ll see the opportunities members are sharing, upcoming dinners and events, and the people in the community. Tell us what you&#39;re looking for and we&#39;ll start making introductions.</p>
<p style="margin:0 0 16px 0;">Questions, or anything we can help with? Just reply to this email.</p>
<p style="margin:0 0 32px 0;">The Pier team</p>
</td></tr>
<tr><td style="padding:16px 40px 28px 40px;border-top:1px solid ${line};font:12px/18px Helvetica,Arial,sans-serif;color:${mute};">If the button doesn&#39;t work, paste this into your browser:<br><a href="${href}" style="color:${mute};word-break:break-all;">${href}</a></td></tr>
</table>
<p style="margin:16px 0 0 0;font:12px/18px Helvetica,Arial,sans-serif;color:${mute};">Pier World, Inc. &middot; <a href="https://joinpier.com" style="color:${mute};text-decoration:none;">joinpier.com</a></p>
</td></tr></table>
</body></html>`;
}
