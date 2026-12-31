/**
 * Shared by the screenshot harness (shots.mjs) and the release check (../verify/verify.mjs):
 * a production build served locally, with every Supabase call answered from fixtures.
 */
import { spawn } from 'node:child_process';
import { chromium, devices } from 'playwright';
import { dealPreviews, USER_ID } from './fixtures.mjs';

const PORT = 4319;
// Third-party hosts (analytics, chat). Matched on the full URL, so keep these host-specific:
// a bare /posthog/ would also catch Vite's local deps.
export const BLOCKED_HOSTS = /^https?:\/\/[^/]*(posthog\.com|intercom\.io|intercomcdn\.com|cloudflareinsights\.com|frontapp\.com)\//;
const MOCK_SUPABASE = 'https://mock.supabase.co';
/** Any Supabase project, so a live build is answered from the fixtures too and never reaches real data. */
const SUPABASE = /^https:\/\/[^/]+\.supabase\.co\//;

export const VIEWPORTS = [
  { name: 'desktop-1440', options: { viewport: { width: 1440, height: 900 } } },
  // A short window: problems below the fold can hide on a tall one.
  { name: 'laptop-1280', options: { viewport: { width: 1280, height: 640 } } },
  { name: 'mobile-390', options: { ...devices['iPhone 13'] } },
];

function run(cmd, cmdArgs, env) {
  return new Promise((ok, fail) => {
    const child = spawn(cmd, cmdArgs, { stdio: 'inherit', env: { ...process.env, ...env } });
    child.on('exit', (code) => (code === 0 ? ok() : fail(new Error(`${cmd} ${cmdArgs.join(' ')} exited ${code}`))));
  });
}

async function waitFor(url, ms = 20_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not start at ${url}`);
}

export function fakeSession() {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const access = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER_ID, exp, role: 'authenticated', email: 'member@example.com' })}.sig`;
  const user = { id: USER_ID, email: 'member@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  return { access_token: access, refresh_token: 'mock-refresh', token_type: 'bearer', expires_in: 86400, expires_at: exp, user };
}

/**
 * Answers Supabase REST, RPC and auth calls from the fixtures. Writes succeed and change nothing.
 * `failRest` answers every data call with a 500 except the member's own rows, to show how pages
 * behave in an outage. `onRequest({ method, path, body })` sees each call.
 */
export function installMocks(context, data, session, { failRest = false, onRequest } = {}) {
  const json = (route, body, status = 200, headers = {}) =>
    route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(body) });

  return context.route(SUPABASE, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    onRequest?.({ method: req.method(), path, body: req.postData() });
    const ownRow = path === '/rest/v1/members' || path === '/rest/v1/profiles';
    if (failRest && path.startsWith('/rest/v1/') && !ownRow) return json(route, { message: 'Simulated outage' }, 500);
    if (path.startsWith('/auth/v1/user')) return json(route, session.user);
    if (path.startsWith('/auth/v1/token')) return json(route, session);
    if (path.startsWith('/auth/v1/')) return json(route, {});
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/').pop();
      if (fn === 'published_capital_deal_previews') {
        let body = {};
        try { body = req.postDataJSON() ?? {}; } catch { /* no body */ }
        const rows = dealPreviews(data.capital_deals).filter((d) => (!body.p_id || d.id === body.p_id) && (!body.p_slug || d.slug === body.p_slug));
        return json(route, rows);
      }
      return json(route, []);
    }
    if (path.startsWith('/rest/v1/')) {
      const table = path.slice('/rest/v1/'.length);
      if (req.method() !== 'GET' && req.method() !== 'HEAD') return json(route, [], 201);
      const source = data[table];
      let rows = source === undefined ? [] : Array.isArray(source) ? source : [source];
      for (const [key, value] of url.searchParams) {
        if (value.startsWith('eq.') && ['slug', 'deal_id', 'member_id'].includes(key)) rows = rows.filter((r) => String(r[key]) === value.slice(3));
        if (value.startsWith('eq.') && key === 'id' && rows.some((r) => r.id === value.slice(3))) rows = rows.filter((r) => r.id === value.slice(3));
      }
      const wantsObject = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
      if (wantsObject) return rows.length ? json(route, rows[0]) : json(route, { message: 'No rows' }, 406);
      return json(route, rows, 200, { 'content-range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` });
    }
    return json(route, {});
  });
}

/** SHOTS_CHROMIUM points at an existing Chromium when Playwright's own download isn't installed. */
export function launchBrowser() {
  return chromium.launch(process.env.SHOTS_CHROMIUM ? { executablePath: process.env.SHOTS_CHROMIUM } : {});
}

/** Builds the app against the mock backend and serves it. Production build, so timing matches what members get. */
export async function startApp() {
  const env = { VITE_SUPABASE_URL: MOCK_SUPABASE, VITE_SUPABASE_ANON_KEY: 'mock-anon-key', VITE_POSTHOG_KEY: '', VITE_POSTHOG_PROJECT_TOKEN: '' };
  await run('npx', ['vite', 'build', '--outDir', 'dist-shots', '--logLevel', 'warn'], env);
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist-shots', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', env: { ...process.env, ...env } });
  const base = `http://localhost:${PORT}`;
  // --strictPort makes the server exit if the port is taken. Without this, another build already
  // running there would answer and be checked in place of this one.
  const exited = new Promise((_, reject) => server.once('exit', () => reject(new Error(`The preview server stopped. Is port ${PORT} already in use?`))));
  exited.catch(() => {});
  try {
    await Promise.race([exited, new Promise((ok) => setTimeout(ok, 1_000)).then(() => waitFor(base))]);
  } catch (error) {
    server.kill();
    throw error;
  }
  return { base, stop: () => server.kill() };
}
