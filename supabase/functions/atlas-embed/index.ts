/// <reference types="https://esm.sh/@supabase/functions-js/src/edge-runtime.d.ts" />
// Network Atlas: meaning-based matching (pier.vip /admin/atlas). Admins only.
//   POST {query: "fund description"}  -> {n, p90, p99, hits: [[person_key, cosine], ...]} for the closest tenth
//   POST {backfill: 5, shard, shards} -> embeds up to that many people whose text is new or changed; {done, full}
//                                        shard/shards split the queue so several callers can run side by side
// Embeddings come from Supabase's built-in gte-small model, so no text leaves Supabase.
// Queries run with the caller's own token, so atlas_semantic's admin check applies. The backfill also accepts the
// service role key (the nightly sync uses it) and writes through atlas_embed_store, which only the service role can call.
import { createClient } from 'npm:@supabase/supabase-js@2.39.7';

const DEFAULT_ORIGINS = 'https://pier.vip,https://www.pier.vip,*.netlify.app,http://localhost:5173';
const MAX_QUERY = 4000;
// gte-small runs on the function's CPU budget: about five profiles fit in one call.
const MAX_BACKFILL = 5;

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  const list = (Deno.env.get('ATLAS_ALLOWED_ORIGINS') ?? DEFAULT_ORIGINS).split(',').map((s) => s.trim()).filter(Boolean);
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  return list.some((e) => (e.startsWith('*.') ? u.protocol === 'https:' && u.hostname.endsWith(e.slice(1)) : e === u.origin));
}

function cors(origin: string | null): HeadersInit {
  return isAllowedOrigin(origin)
    ? {
        'Access-Control-Allow-Origin': origin as string,
        'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        Vary: 'Origin',
      }
    : { Vary: 'Origin' };
}

const model = new Supabase.ai.Session('gte-small');
const embed = async (text: string): Promise<number[]> =>
  (await model.run(text, { mean_pool: true, normalize: true })) as number[];

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const headers = { ...cors(origin), 'Content-Type': 'application/json' };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: isAllowedOrigin(origin) ? 204 : 403, headers });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  if (origin && !isAllowedOrigin(origin)) return reply(403, { error: 'origin not allowed' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'sign in first' });
  const isService = token === service;
  const asCaller = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });

  let body: { query?: unknown; backfill?: unknown; shard?: unknown; shards?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'JSON body expected' });
  }

  if (typeof body.query === 'string') {
    const q = body.query.trim().slice(0, MAX_QUERY);
    if (q.length < 3) return reply(400, { error: 'query too short' });
    const vec = await embed(q);
    const { data, error } = await asCaller.rpc('atlas_semantic', { p_query: JSON.stringify(vec), p_limit: 2000 });
    if (error) return reply(error.code === '42501' ? 403 : 500, { error: error.message });
    return reply(200, data);
  }

  if (body.backfill !== undefined) {
    if (!isService) {
      const { data: ok, error } = await asCaller.rpc('fund_radar_is_admin');
      if (error || ok !== true) return reply(403, { error: 'admins only' });
    }
    const n = Math.max(1, Math.min(MAX_BACKFILL, Number(body.backfill) || MAX_BACKFILL));
    const shards = Math.max(1, Math.min(64, Math.floor(Number(body.shards) || 1)));
    const shard = Math.max(0, Math.min(shards - 1, Math.floor(Number(body.shard) || 0)));
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data: queue, error } = await admin.rpc('atlas_embed_queue', { p_limit: n, p_shard: shard, p_shards: shards });
    if (error) return reply(500, { error: error.message });
    const rows: { person_key: string; text_hash: string; embedding: string }[] = [];
    for (const r of (queue ?? []) as { person_key: string; body: string; text_hash: string }[]) {
      rows.push({ person_key: r.person_key, text_hash: r.text_hash, embedding: JSON.stringify(await embed(r.body)) });
    }
    if (rows.length) {
      const { error: e2 } = await admin.rpc('atlas_embed_store', { p_rows: rows });
      if (e2) return reply(500, { error: e2.message });
    }
    return reply(200, { done: rows.length, full: rows.length === n });
  }

  return reply(400, { error: 'send {query} or {backfill}' });
});
