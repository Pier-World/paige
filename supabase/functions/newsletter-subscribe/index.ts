/// <reference types="https://esm.sh/@supabase/functions-js/src/edge-runtime.d.ts" />
// Public newsletter signup for joinpier.com.
//   POST {step:"email", email, utm_*, referring_site, page, website(honeypot)}  -> creates the beehiiv subscription, returns a step-2 token
//   POST {step:"profile", token, identity, full_name, title, firm, city, linkedin}  -> writes beehiiv custom fields
// Every signup is also kept in public.newsletter_signups (best effort) for the CRM.
import { createClient } from 'npm:@supabase/supabase-js@2.39.7';
import {
  TOKEN_TTL_SECONDS,
  buildCustomFields,
  hasAnyProfileValue,
  isAllowedOrigin,
  normalizeEmail,
  parseAttribution,
  parseProfile,
  cleanText,
  signToken,
  verifyToken,
  splitName,
} from './lib.ts';

const BEEHIIV_API = 'https://api.beehiiv.com/v2';
const DEFAULT_ORIGINS = 'https://joinpier.com,https://www.joinpier.com,*.webflow.io';

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

function cors(origin: string | null, allowed: boolean): HeadersInit {
  return {
    'Access-Control-Allow-Origin': allowed && origin ? origin : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

async function beehiiv(path: string, method: 'POST' | 'PUT', body: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(`${BEEHIIV_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env('BEEHIIV_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  return { ok: res.ok, status: res.status, data };
}

function admin() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function record(row: Record<string, unknown>): Promise<void> {
  const db = admin();
  if (!db) return;
  const { error } = await db.from('newsletter_signups').upsert(
    { ...row, updated_at: new Date().toISOString() },
    { onConflict: 'email' },
  );
  if (error) console.error('newsletter_signups upsert failed', error.message);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const allowlist = (Deno.env.get('NEWSLETTER_ALLOWED_ORIGINS') ?? DEFAULT_ORIGINS).split(',');
  const allowed = isAllowedOrigin(origin, allowlist);
  const headers = cors(origin, allowed);

  if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, headers);
  if (!allowed) return json({ error: 'origin_not_allowed' }, 403, headers);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== 'object') throw new Error();
  } catch {
    return json({ error: 'invalid_json' }, 400, headers);
  }

  try {
    const publicationId = env('BEEHIIV_PUBLICATION_ID');
    const secret = env('NEWSLETTER_TOKEN_SECRET');

    if (body.step === 'email') {
      // Honeypot: bots fill every field. Pretend success and do nothing.
      if (cleanText(body.website)) return json({ ok: true }, 200, headers);

      const email = normalizeEmail(body.email);
      if (!email) return json({ error: 'invalid_email' }, 422, headers);
      const attribution = parseAttribution(body);

      const res = await beehiiv(`/publications/${publicationId}/subscriptions`, 'POST', {
        email,
        reactivate_existing: false,
        send_welcome_email: true,
        ...attribution,
      });
      const subId: string | undefined = res.data?.data?.id;
      if (!res.ok || !subId) {
        console.error('beehiiv create failed', res.status, JSON.stringify(res.data)?.slice(0, 500));
        return json({ error: 'subscribe_failed' }, 502, headers);
      }

      await record({
        email,
        beehiiv_subscription_id: subId,
        source_page: cleanText(body.page, 300),
        ...attribution,
      });

      const token = await signToken({ sub: subId, email, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS }, secret);
      return json({ ok: true, token }, 200, headers);
    }

    if (body.step === 'profile') {
      const claims = await verifyToken(body.token, secret);
      if (!claims) return json({ error: 'invalid_token' }, 401, headers);

      const profile = parseProfile(body);
      if (!hasAnyProfileValue(profile)) return json({ ok: true }, 200, headers);

      const res = await beehiiv(`/publications/${publicationId}/subscriptions/${encodeURIComponent(claims.sub)}`, 'PUT', {
        custom_fields: buildCustomFields(profile),
      });
      if (!res.ok) {
        console.error('beehiiv update failed', res.status, JSON.stringify(res.data)?.slice(0, 500));
        return json({ error: 'update_failed' }, 502, headers);
      }
      if (Array.isArray(res.data?.warnings) && res.data.warnings.length) {
        console.warn('beehiiv custom field warnings', JSON.stringify(res.data.warnings).slice(0, 500));
      }

      const { first, last } = splitName(profile.fullName);
      await record({
        email: claims.email,
        beehiiv_subscription_id: claims.sub,
        identity: profile.identity,
        first_name: first,
        last_name: last,
        title: profile.title,
        firm: profile.firm,
        city: profile.city,
        linkedin_url: profile.linkedin,
      });
      return json({ ok: true }, 200, headers);
    }

    return json({ error: 'unknown_step' }, 400, headers);
  } catch (err) {
    console.error('newsletter-subscribe error', err instanceof Error ? err.message : err);
    return json({ error: 'server_error' }, 500, headers);
  }
});
