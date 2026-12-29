#!/usr/bin/env node
/**
 * Screenshot harness: signed-in pages at 1440px and 390px with mocked Supabase data,
 * plus a list of problems per page (see pageChecks.mjs). Use it for before/after on every UI PR.
 *
 *   npm run shots                         # normal data, Premium member → shots/<git sha>/
 *   npm run shots -- --worst              # worst-case data (long names, missing fields, extremes)
 *   npm run shots -- --level Standard     # Standard member (locked deal terms)
 *   npm run shots -- --slow               # throttle the network to find shifts while loading
 *   npm run shots -- --clock 2026-12-31T20:00:00Z   # another moment, for anything that depends on the date
 *   npm run check:pages                   # same pages, exit code 1 if any page has a problem
 *   npm run check:pages -- --url https://pier.vip   # check the live build, still with sample data
 *   npm run shots -- --routes /deals,/events --out shots/before
 *
 * Needs Playwright's Chromium once: npx playwright install chromium
 */
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, devices } from 'playwright';
import { buildFixtures, dealPreviews, now, USER_ID } from './fixtures.mjs';
import { checkPage } from './pageChecks.mjs';

const DEFAULT_ROUTES = ['/dashboard', '/deals', '/deals/deal-0', '/events', '/partners', '/profile', '/getting-started'];
/** Pages for people who aren't signed in. */
const SIGNED_OUT_ROUTES = ['/login', '/forgot-password'];
const PORT = 4319;
const MAX_SHOT_HEIGHT = 8000;
// Third-party hosts (analytics, chat). Matched on the full URL, so keep these host-specific:
// a bare /posthog/ would also catch Vite's local deps.
const BLOCKED_HOSTS = /^https?:\/\/[^/]*(posthog\.com|intercom\.io|intercomcdn\.com|cloudflareinsights\.com|frontapp\.com)\//;
const MOCK_SUPABASE = 'https://mock.supabase.co';
/** Any Supabase project, so a live build is answered from the fixtures too and never reaches real data. */
const SUPABASE = /^https:\/\/[^/]+\.supabase\.co\//;

function parseArgs(argv) {
  const args = { worst: false, slow: false, level: 'Premium', routes: [...DEFAULT_ROUTES, ...SIGNED_OUT_ROUTES], clock: now, url: null, strict: false, out: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--worst') args.worst = true;
    else if (a === '--slow') args.slow = true;
    else if (a === '--level') args.level = argv[++i];
    else if (a === '--strict') args.strict = true;
    else if (a === '--url') args.url = new URL(argv[++i]).origin;
    else if (a === '--routes') args.routes = argv[++i].split(',').map((r) => r.trim()).filter(Boolean);
    else if (a === '--clock') {
      args.clock = new Date(argv[++i]);
      if (Number.isNaN(args.clock.getTime())) throw new Error('--clock needs an ISO date');
    } else if (a === '--out') args.out = argv[++i];
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!args.out) {
    let sha = 'local';
    try { sha = execSync('git rev-parse --short HEAD').toString().trim(); } catch { /* not a git checkout */ }
    args.out = join('shots', `${sha}${args.worst ? '-worst' : ''}`);
  }
  return args;
}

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

function fakeSession() {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const access = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER_ID, exp, role: 'authenticated', email: 'member@example.com' })}.sig`;
  const user = { id: USER_ID, email: 'member@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  return { access_token: access, refresh_token: 'mock-refresh', token_type: 'bearer', expires_in: 86400, expires_at: exp, user };
}

/** Answers Supabase REST, RPC and auth calls from the fixtures. Writes succeed and change nothing. */
function installMocks(context, data, session) {
  const json = (route, body, status = 200, headers = {}) =>
    route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(body) });

  return context.route(SUPABASE, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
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

const CLS_SCRIPT = `
  window.__cls = 0; window.__shifts = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue;
      window.__cls += e.value;
      window.__shifts.push({ value: e.value, nodes: (e.sources || []).map((s) => s.node && s.node.nodeName + (s.node.className && typeof s.node.className === 'string' ? '.' + s.node.className.split(' ').slice(0, 3).join('.') : '')).filter(Boolean) });
    }
  }).observe({ type: 'layout-shift', buffered: true });
`;

/** Builds the app against the mocked backend and serves it. Returns its address and how to stop it. */
async function serveBuild() {
  const env = { VITE_SUPABASE_URL: MOCK_SUPABASE, VITE_SUPABASE_ANON_KEY: 'mock-anon-key', VITE_POSTHOG_KEY: '' };
  // A production build, so load timing and shifts match what members get.
  await run('npx', ['vite', 'build', '--outDir', 'dist-shots', '--logLevel', 'warn'], env);
  const server = spawn('npx', ['vite', 'preview', '--outDir', 'dist-shots', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', env: { ...process.env, ...env } });
  const base = `http://localhost:${PORT}`;
  const stop = () => server.kill();
  try {
    await waitFor(base);
  } catch (e) {
    stop();
    throw e;
  }
  return { base, stop };
}

async function openContext(browser, options, { args, data, session, signedIn }) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' });
  if (signedIn) {
    await context.addInitScript(([key, value]) => { window.localStorage.setItem(key, value); }, ['pier_auth_token', JSON.stringify(session)]);
  }
  await context.clock.setFixedTime(args.clock);
  await context.addInitScript(CLS_SCRIPT);
  // Nothing here may change anything outside the browser, on a live site least of all.
  await context.route('**/*', (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.fallback() : r.abort()));
  // Third-party scripts add noise and network calls; screenshots don't need them.
  await context.route(BLOCKED_HOSTS, (r) => r.abort());
  await installMocks(context, data, session);
  return context;
}

async function capture(context, { args, base, out, viewport, route }) {
  const page = await context.newPage();
  if (args.slow) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Request failures are reported with their URL below; the console's copy has none.
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
  page.on('requestfailed', (r) => { if (!BLOCKED_HOSTS.test(r.url())) errors.push(`${r.failure()?.errorText ?? 'failed'}: ${r.url()}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
  await page.mouse.move(5, 5); // keep hover states out of the picture
  await page.goto(base + route, { waitUntil: 'networkidle', timeout: args.slow ? 90_000 : 30_000 }).catch((e) => errors.push(e.message.split('\n')[0]));
  await page.waitForTimeout(800);
  // Read before the viewport grows for the screenshot, which moves things members never see move.
  const { cls, shifts } = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }));
  const { extraScroll, problems } = await checkPage(page, { route, cls, errors });
  const file = `${route.replace(/^\//, '').replace(/\//g, '_') || 'home'}.png`;
  // App shells often scroll inside a panel, which fullPage can't see. Grow the viewport
  // to the tallest scroll container so the whole page is captured.
  const size = page.viewportSize();
  const inner = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('*')]
    .filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight)
    .map((el) => el.scrollHeight + el.getBoundingClientRect().top)));
  if (size && inner > size.height) {
    await page.setViewportSize({ width: size.width, height: Math.min(Math.ceil(inner), MAX_SHOT_HEIGHT) });
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: join(out, viewport, file), fullPage: true });
  const finalUrl = new URL(page.url()).pathname;
  await page.close();
  return { viewport, route, finalUrl, cls: Number(cls.toFixed(4)), extraScroll, shifts: shifts.slice(0, 5), problems };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const out = resolve(args.out);
  const data = buildFixtures(args.worst ? 'worst' : 'normal', args.level);
  const session = fakeSession();
  const viewports = [
    { name: 'desktop-1440', options: { viewport: { width: 1440, height: 900 } } },
    // A short window: problems below the fold can hide on a tall one.
    { name: 'laptop-1280', options: { viewport: { width: 1280, height: 640 } } },
    { name: 'mobile-390', options: { ...devices['iPhone 13'] } },
  ];
  const { base, stop } = args.url ? { base: args.url, stop: () => {} } : await serveBuild();
  let report = [];

  try {
    // SHOTS_CHROMIUM points at an existing Chromium when Playwright's own download isn't installed.
    const browser = await chromium.launch(process.env.SHOTS_CHROMIUM ? { executablePath: process.env.SHOTS_CHROMIUM } : {});
    const perViewport = await Promise.all(viewports.map(async ({ name, options }) => {
      mkdirSync(join(out, name), { recursive: true });
      const rows = [];
      for (const signedIn of [true, false]) {
        const routes = args.routes.filter((route) => SIGNED_OUT_ROUTES.includes(route) !== signedIn);
        if (!routes.length) continue;
        const context = await openContext(browser, options, { args, data, session, signedIn });
        for (const route of routes) rows.push(await capture(context, { args, base, out, viewport: name, route }));
        await context.close();
      }
      return rows;
    }));
    report = perViewport.flat();
    await browser.close();
  } finally {
    stop();
  }

  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  const withProblems = report.filter((r) => r.problems.length);
  const lines = [
    `# Pages: ${args.worst ? 'worst-case' : 'normal'} data, ${args.level} member${args.slow ? ', slow network' : ''}${args.url ? `, ${args.url}` : ''}`,
    '',
    'CLS under 0.1 is good; anything above 0 on a financial page is worth a look.',
    'Extra scroll should be 0: it is how far (px) the page keeps scrolling past its end.',
    '',
    '| Viewport | Route | Landed on | CLS | Extra scroll | Problems |',
    '| --- | --- | --- | --- | --- | --- |',
    ...report.map((r) => `| ${r.viewport} | ${r.route} | ${r.finalUrl} | ${r.cls} | ${r.extraScroll} | ${r.problems.length} |`),
    '',
    withProblems.length ? '## Problems' : 'No problems found.',
    ...withProblems.flatMap((r) => r.problems.map((p) => `- ${r.route} (${r.viewport}): ${p}`)),
  ];
  writeFileSync(join(out, 'report.md'), `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
  console.log(`\nSaved to ${out}`);
  if (args.strict && withProblems.length) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(2); });
