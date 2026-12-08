/// <reference types="https://esm.sh/@supabase/functions-js/src/edge-runtime.d.ts" />
// Public membership application for joinpier.com/apply.
//   POST {first_name, last_name, email, ..., consent, website(honeypot), utm_*, page}
// Saves one row in public.membership_applications (+ a 'submitted' event), then sends the
// receipt email from hello@joinpier.com (Resend) and an optional Slack alert. Nothing here
// changes a status or creates an account: review happens in pier.vip /admin/applications.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (provided), RESEND_API_KEY (optional until the
// joinpier.com domain is verified in Resend), APPLICATION_EMAIL_FROM (default "Pier <hello@joinpier.com>"),
// APPLICATION_SLACK_WEBHOOK_URL (optional), APPLY_ALLOWED_ORIGINS (optional).
import { createClient } from 'npm:@supabase/supabase-js@2.39.7';
import {
  OPEN_STATUSES,
  RECEIPT_SUBJECT,
  cleanText,
  isAllowedOrigin,
  parseApplication,
  parseAttribution,
  receiptHtml,
  receiptText,
  summaryLine,
} from './lib.ts';

const DEFAULT_ORIGINS = 'https://joinpier.com,https://www.joinpier.com,*.webflow.io';
const DEFAULT_FROM = 'Pier <hello@joinpier.com>';
const REPLY_TO = 'hello@joinpier.com';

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

type EmailResult = { status: 'sent' | 'failed' | 'not_configured'; id?: string; error?: string };

async function sendReceipt(to: string, firstName: string): Promise<EmailResult> {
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
        subject: RECEIPT_SUBJECT,
        html: receiptHtml(firstName),
        text: receiptText(firstName),
        tags: [{ name: 'type', value: 'application_receipt' }],
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { status: 'failed', error: `${res.status} ${JSON.stringify(data)?.slice(0, 300)}` };
    return { status: 'sent', id: data?.id };
  } catch (err) {
    return { status: 'failed', error: String(err).slice(0, 300) };
  }
}

async function slackAlert(text: string): Promise<void> {
  const url = Deno.env.get('APPLICATION_SLACK_WEBHOOK_URL');
  if (!url) return;
  try {
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
  } catch (err) {
    console.error('slack alert failed', String(err));
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const allowlist = (Deno.env.get('APPLY_ALLOWED_ORIGINS') ?? DEFAULT_ORIGINS).split(',');
  const allowed = isAllowedOrigin(origin, allowlist);
  const headers = cors(origin, allowed);

  if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, headers);
  if (!allowed) return json({ error: 'origin_not_allowed' }, 403, headers);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
  } catch {
    return json({ error: 'invalid_json' }, 400, headers);
  }

  // Honeypot: bots fill every field. Pretend success and save nothing.
  if (cleanText(body.website)) return json({ ok: true }, 200, headers);

  const { value: app, errors } = parseApplication(body);
  if (!app) return json({ error: 'invalid', fields: errors }, 422, headers);

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json({ error: 'not_configured' }, 500, headers);
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

  try {
    // Same person applying twice while the first is still open: keep one row, log the resubmission.
    const { data: open } = await db
      .from('membership_applications')
      .select('id')
      .eq('email', app.email)
      .in('status', OPEN_STATUSES as unknown as string[])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (open?.id) {
      await db.from('membership_application_events').insert({
        application_id: open.id,
        kind: 'submitted',
        body: 'Applied again while this application was open. Answers in detail.',
        detail: { resubmission: true, answers: app },
      });
      return json({ ok: true }, 200, headers);
    }

    const tags: string[] = [];
    const { data: existingMember } = await db.from('members').select('id').ilike('email', app.email.replace(/[\\%_]/g, (c) => `\\${c}`)).limit(1).maybeSingle();
    if (existingMember?.id) tags.push('existing_member');

    const answers: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(body)) {
      if (k === 'website' || k.startsWith('utm_')) continue;
      if (typeof v === 'string') answers[k] = v.slice(0, 2000);
      else if (typeof v === 'boolean' || typeof v === 'number') answers[k] = v;
      else if (Array.isArray(v)) answers[k] = v.filter((x) => typeof x === 'string').slice(0, 30).map((x) => (x as string).slice(0, 200));
    }

    const { data: row, error } = await db
      .from('membership_applications')
      .insert({
        ...app,
        tags,
        answers,
        attribution: parseAttribution(body),
        user_agent: cleanText(req.headers.get('user-agent'), 400),
      })
      .select('id')
      .single();
    if (error || !row) {
      console.error('insert failed', error?.message);
      return json({ error: 'save_failed' }, 500, headers);
    }

    await db.from('membership_application_events').insert({ application_id: row.id, kind: 'submitted' });

    const email = await sendReceipt(app.email, app.first_name);
    if (email.status === 'failed') console.error('receipt email failed', email.error);
    await db
      .from('membership_applications')
      .update({ receipt_email_status: email.status, receipt_sent_at: email.status === 'sent' ? new Date().toISOString() : null })
      .eq('id', row.id);
    if (email.status !== 'not_configured') {
      await db.from('membership_application_events').insert({
        application_id: row.id,
        kind: 'receipt_email',
        to_value: email.status,
        detail: email.id ? { resend_id: email.id } : email.error ? { error: email.error } : {},
      });
    }

    await slackAlert(
      `New Pier application: ${summaryLine(app)}${tags.length ? ` [${tags.join(', ')}]` : ''}\nhttps://pier.vip/admin/applications?id=${row.id}`,
    );

    return json({ ok: true }, 200, headers);
  } catch (err) {
    console.error('membership-apply failed', String(err));
    return json({ error: 'server_error' }, 500, headers);
  }
});
