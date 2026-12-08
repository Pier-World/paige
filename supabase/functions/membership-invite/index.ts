/// <reference types="https://esm.sh/@supabase/functions-js/src/edge-runtime.d.ts" />
// "Send pier.vip invite" for one application (pier.vip /admin/applications). Admins only.
// This is the ONLY step in the application flow with side effects; changing a status does nothing.
//   POST {application_id, preview: true}  -> the email that would go out, and whether the invite is allowed
//   POST {application_id}                 -> creates the pier.vip account (Standard), prefills onboarding from the
//                                             application, issues a 14-day /welcome token, emails it from
//                                             hello@joinpier.com, sets status = invited. Returns welcome_url so the
//                                             team can send it by hand when email isn't configured.
// Re-running for an application that was already invited issues a fresh link (the old one still works until it expires).
import { createClient } from 'npm:@supabase/supabase-js@2.39.7';
import {
  INVITE_SUBJECT,
  INVITE_TTL_DAYS,
  inviteBlocker,
  inviteHtml,
  inviteText,
  memberPreferencesFor,
  randomToken,
  sha256Hex,
  welcomeUrl,
  type ApplicationRow,
} from './lib.ts';

const DEFAULT_FROM = 'Pier <hello@joinpier.com>';
const REPLY_TO = 'hello@joinpier.com';
const DEFAULT_ORIGINS = 'https://pier.vip,https://www.pier.vip,*.netlify.app,http://localhost:5173';

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  const list = (Deno.env.get('INVITE_ALLOWED_ORIGINS') ?? DEFAULT_ORIGINS).split(',').map((s) => s.trim()).filter(Boolean);
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  return list.some((e) => (e.startsWith('*.') ? u.protocol === 'https:' && u.hostname.endsWith(e.slice(1)) : e === u.origin));
}

function cors(origin: string | null): HeadersInit {
  return {
    'Access-Control-Allow-Origin': isAllowedOrigin(origin) && origin ? origin : 'https://pier.vip',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

async function sendInvite(to: string, firstName: string, url: string): Promise<{ status: 'sent' | 'failed' | 'not_configured'; id?: string; error?: string }> {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return { status: 'not_configured' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('APPLICATION_EMAIL_FROM') ?? DEFAULT_FROM,
        to: [to],
        reply_to: REPLY_TO,
        subject: INVITE_SUBJECT,
        html: inviteHtml(firstName, url),
        text: inviteText(firstName, url),
        tags: [{ name: 'type', value: 'member_invite' }],
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { status: 'failed', error: `${res.status} ${JSON.stringify(data)?.slice(0, 300)}` };
    return { status: 'sent', id: data?.id };
  } catch (err) {
    return { status: 'failed', error: String(err).slice(0, 300) };
  }
}

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, headers);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceKey) return json({ error: 'not_configured' }, 500, headers);
  const db = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

  // Admin check (members.role = 'admin'), same rule as fund_radar_is_admin().
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json({ error: 'unauthorized' }, 401, headers);
  const { data: auth } = await db.auth.getUser(jwt);
  if (!auth?.user) return json({ error: 'unauthorized' }, 401, headers);
  const { data: me } = await db.from('members').select('id, role').eq('id', auth.user.id).maybeSingle();
  if (me?.role !== 'admin') return json({ error: 'forbidden' }, 403, headers);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_json' }, 400, headers);
  }
  const applicationId = typeof body.application_id === 'string' ? body.application_id : '';
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) return json({ error: 'invalid_application_id' }, 400, headers);

  const { data: app, error: appError } = await db
    .from('membership_applications')
    .select('id, status, first_name, last_name, email, phone, linkedin_url, city, firm, title, investor_role, lp_type, interests, member_id')
    .eq('id', applicationId)
    .maybeSingle<ApplicationRow>();
  if (appError || !app) return json({ error: 'not_found' }, 404, headers);

  const blocker = inviteBlocker(app);
  const { data: existing } = await db
    .from('members')
    .select('id, onboarding_completed')
    .ilike('email', app.email.replace(/[\\%_]/g, (c) => `\\${c}`))
    .limit(1)
    .maybeSingle();
  const alreadyMember = Boolean(existing?.id) && existing?.id !== app.member_id;
  const emailConfigured = Boolean(Deno.env.get('RESEND_API_KEY'));

  if (body.preview === true) {
    return json(
      {
        ok: true,
        blocker,
        already_member: alreadyMember,
        resend: Boolean(app.member_id),
        email_configured: emailConfigured,
        to: app.email,
        subject: INVITE_SUBJECT,
        text: inviteText(app.first_name, 'https://pier.vip/welcome?token=…'),
      },
      200,
      headers,
    );
  }
  if (blocker) return json({ error: 'blocked', message: blocker }, 409, headers);

  const nowIso = new Date().toISOString();

  // Someone who already has a pier.vip account: link the application, send nothing.
  if (alreadyMember && existing) {
    await db
      .from('membership_applications')
      .update({ status: 'invited', member_id: existing.id, invited_at: nowIso, invited_by: me.id })
      .eq('id', app.id);
    await db.from('membership_application_events').insert({
      application_id: app.id,
      actor_id: me.id,
      kind: 'invite',
      to_value: 'already_member',
      body: 'Already had a pier.vip account. Linked it; no email sent.',
      detail: { member_id: existing.id },
    });
    return json({ ok: true, already_member: true, member_id: existing.id }, 200, headers);
  }

  let memberId = app.member_id;
  if (!memberId) {
    const { data: created, error: createError } = await db.auth.admin.createUser({
      email: app.email,
      email_confirm: true,
      user_metadata: { first_name: app.first_name, last_name: app.last_name },
    });
    if (createError || !created?.user) {
      console.error('createUser failed', createError?.message);
      return json({ error: 'create_user_failed', message: createError?.message ?? 'No user returned' }, 500, headers);
    }
    memberId = created.user.id;

    // The auth trigger creates the members stub; fill it in like the accepted-members importer does.
    const { data: updated, error: memberError } = await db
      .from('members')
      .update({
        first_name: app.first_name,
        last_name: app.last_name,
        email: app.email,
        phone: app.phone,
        role: 'member',
        membership_level: 'Standard',
        stripe_customer_id: null,
        subscription_status: null,
        subscription_tier: null,
        trial_ends_at: null,
        cards: [],
        onboarding_completed: false,
        preferences: memberPreferencesFor(app),
        updated_at: nowIso,
      })
      .eq('id', memberId)
      .select('id')
      .maybeSingle();
    if (memberError || !updated) {
      await db.auth.admin.deleteUser(memberId);
      console.error('member update failed', memberError?.message);
      return json({ error: 'member_update_failed', message: memberError?.message ?? 'Member row missing' }, 500, headers);
    }
    await db.from('profiles').upsert(
      {
        id: memberId,
        email: app.email,
        full_name: `${app.first_name} ${app.last_name}`.trim(),
        onboarding_completed: false,
        metadata: { source: 'membership_application', application_id: app.id },
        updated_at: nowIso,
      },
      { onConflict: 'id' },
    );
  }

  const raw = randomToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 86400000).toISOString();
  const { data: invite, error: inviteError } = await db
    .from('member_invites')
    .insert({ member_id: memberId, email: app.email, token_hash: await sha256Hex(raw), expires_at: expiresAt })
    .select('id')
    .single();
  if (inviteError || !invite) {
    console.error('invite insert failed', inviteError?.message);
    return json({ error: 'invite_failed', message: inviteError?.message, member_id: memberId }, 500, headers);
  }

  const url = welcomeUrl(Deno.env.get('WELCOME_BASE_URL') ?? 'https://pier.vip', raw);
  const email = await sendInvite(app.email, app.first_name, url);
  if (email.status === 'failed') console.error('invite email failed', email.error);
  await db.from('member_invites').update({ invite_email_status: email.status }).eq('id', invite.id);

  await db
    .from('membership_applications')
    .update({ status: 'invited', member_id: memberId, invited_at: nowIso, invited_by: me.id })
    .eq('id', app.id);
  await db.from('membership_application_events').insert({
    application_id: app.id,
    actor_id: me.id,
    kind: 'invite',
    to_value: email.status,
    body: app.member_id ? 'Sent a fresh pier.vip link.' : 'Created the pier.vip account and sent the invite.',
    detail: { member_id: memberId, invite_id: invite.id, expires_at: expiresAt, ...(email.id ? { resend_id: email.id } : {}), ...(email.error ? { error: email.error } : {}) },
  });

  // The link is returned so the team can send it themselves when email isn't set up or failed.
  return json({ ok: true, member_id: memberId, email_status: email.status, welcome_url: url, expires_at: expiresAt }, 200, headers);
});
