#!/usr/bin/env node
/**
 * Release check: opens every page of the built app as each kind of visitor, on desktop and phone,
 * uses the main flows, and tries to break them. Exits 1 if anything fails.
 *
 *   npm run verify                 # everything
 *   npm run verify -- --only access
 *
 * Runs on mocked Supabase data, so it proves what the app does, not what the database allows.
 * Database rules (RLS) need their own check: see docs/SECURITY.md.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFixtures, now } from '../shots/fixtures.mjs';
import { checkPage } from '../shots/pageChecks.mjs';
import { BLOCKED_HOSTS, VIEWPORTS, fakeSession, installMocks, launchBrowser, startApp } from '../shots/harness.mjs';

const OUT = join('shots', 'verify');
const PARALLEL = Number(process.env.VERIFY_PARALLEL) || 4;
/** Amounts from fixtures.mjs as the app prints them: raised, target and minimum commitment. */
const DEAL_AMOUNTS = /\$62M|\$150M|\$250K/;
const CRASH_TEXT = /Something went wrong|Unexpected Application Error/i;

/** Route patterns in App.tsx mapped to a concrete URL. A new route must be added here or the check fails. */
const MEMBER_ROUTES = {
  '/dashboard': '/dashboard',
  '/deals': '/deals',
  '/deals/:id': '/deals/deal-0',
  '/events': '/events',
  '/partners': '/partners',
  '/getting-started': '/getting-started',
  '/profile/:section?': '/profile',
};
const ADMIN_ROUTES = {
  '/admin/members/new': '/admin/members/new',
  '/admin/deals': '/admin/deals',
  '/admin/fund-radar': '/admin/fund-radar',
  '/admin/applications': '/admin/applications',
  '/admin/venture': '/admin/venture',
  '/admin/atlas': '/admin/atlas',
};
const PUBLIC_ROUTES = {
  '/login': '/login',
  '/forgot-password': '/forgot-password',
  '/reset-password': '/reset-password',
  '*': '/no-such-page',
};
/** Retired or alias URLs → where a signed-in member should land. */
const REDIRECTS = {
  '/': '/dashboard',
  '/auth/callback': '/dashboard',
  '/concierge': '/dashboard',
  '/members': '/dashboard',
  '/home': '/dashboard',
  '/calendar': '/events',
  '/perks': '/partners',
  '/perks/:id': '/partners',
  '/memberships': '/dashboard',
  '/experiences': '/dashboard',
  '/preferences/all': '/profile/personal',
  '/conversation/:taskId?': '/dashboard',
  '/travel': '/dashboard',
  '/tasks': '/dashboard',
  '/admin': '/dashboard',
  '/explore': '/dashboard',
  '/explore/:id': '/dashboard',
  '/membership': '/dashboard',
};
/** Need a live token or an unfinished account, so they are checked by hand when they change. */
const MANUAL_ROUTES = ['/auth/confirm', '/welcome', '/oauth-callback', '/onboarding'];

const VISITORS = {
  premium: { level: 'Premium', role: 'member' },
  standard: { level: 'Standard', role: 'member' },
  admin: { level: 'Premium', role: 'admin' },
  signedOut: null,
};

const results = [];
const jobs = [];
const fill = (pattern) => pattern.replace(/\/:[^/]+/g, (part) => (part.endsWith('?') ? '' : '/example'));

/** Runs one check now and records the result, with a screenshot if it fails. */
async function check(suite, name, page, fn) {
  try {
    await fn();
    results.push({ suite, name, ok: true });
  } catch (error) {
    const file = join(OUT, `${`${suite}-${name}`.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`);
    if (page) await page.screenshot({ path: file }).catch(() => {});
    results.push({ suite, name, ok: false, error: String(error.message ?? error).split('\n')[0], screenshot: page ? file : null });
  }
}

/** Queues a check that gets its own browser context, so checks can run side by side. */
function queue(suite, name, browser, visitor, options, fn) {
  jobs.push(async () => {
    const session = await openAs(browser, visitor, options);
    await check(suite, name, session.page, () => fn(session));
    await session.context.close();
  });
}

async function drain() {
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  }));
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** A signed-in (or signed-out) browser context. Collects page errors and the data calls the app makes. */
async function openAs(browser, visitor, { viewport = VIEWPORTS[0], data = 'normal', failRest = false } = {}) {
  const context = await browser.newContext({ ...viewport.options, reducedMotion: 'reduce' });
  await context.clock.setFixedTime(now);
  await context.route(BLOCKED_HOSTS, (route) => route.abort());
  const rows = buildFixtures(data, visitor?.level ?? 'Standard');
  if (visitor) {
    rows.members.role = visitor.role;
    await context.addInitScript(([key, value]) => { window.localStorage.setItem(key, value); }, ['pier_auth_token', JSON.stringify(fakeSession())]);
  }
  const requests = [];
  await installMocks(context, rows, fakeSession(), { failRest, onRequest: (request) => requests.push(request) });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return { context, page, errors, requests };
}

/** Loads a URL and waits for the app to finish redirecting and loading. Returns the path it landed on. */
async function visit(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle').catch(() => {});
  // A heading, the "Try again" panel, or an embedded tool: whichever the page is meant to show.
  await page.locator('h1, h2, button:has-text("Try again"), iframe[title]').first().waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('[aria-busy="true"]').first().waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
  return new URL(page.url()).pathname;
}

async function assertHealthy(page, errors) {
  let text = await page.locator('body').innerText();
  if (await page.locator('iframe[title]').count()) {
    const frame = page.frameLocator('iframe[title]').first();
    await frame.locator('h1').first().waitFor({ state: 'visible', timeout: 10_000 });
    text += await frame.locator('body').innerText();
  }
  assert(errors.length === 0, `script error: ${errors[0]}`);
  assert(text.trim().length > 20, 'the page is blank');
  assert(!CRASH_TEXT.test(text), 'the page crashed and shows the error screen');
  assert(await page.locator('[aria-busy="true"]').count() === 0, 'still loading after 10 seconds');
  assert(!/\bundefined\b(?! \(reading)|\bNaN\b|\[object Object\]/.test(text), 'raw "undefined", "NaN" or "[object Object]" is visible');
  // Compare with the set viewport: a phone browser zooms out to fit wide content, so innerWidth grows with it.
  const { overflow, cutOff } = await page.evaluate((width) => {
    // Containers that clip sideways hide the problem instead of scrolling, so look for what sticks out of
    // them. Text trimmed with an ellipsis and decoration hidden from screen readers are trimmed on purpose.
    const sticksOut = (box) => {
      const style = getComputedStyle(box);
      if (!/hidden|clip/.test(style.overflowX) || style.textOverflow === 'ellipsis') return null;
      if (box.clientWidth <= 1 || box.scrollWidth - box.clientWidth <= 1 || box.closest('[aria-hidden="true"]')) return null;
      const edge = box.getBoundingClientRect().right + 1;
      return [...box.querySelectorAll('*')].find((el) => !el.closest('[aria-hidden="true"]') && el.getBoundingClientRect().width > 1 && el.getBoundingClientRect().right > edge);
    };
    const found = [...document.querySelectorAll('body, body *')].map((box) => [box, sticksOut(box)]).find(([, el]) => el);
    return {
      overflow: document.documentElement.scrollWidth - width,
      cutOff: found && `${found[1].tagName.toLowerCase()} "${(found[1].textContent ?? '').trim().slice(0, 40)}" inside ${found[0].tagName.toLowerCase()}`,
    };
  }, page.viewportSize().width);
  assert(overflow <= 1, `content is ${overflow}px wider than the screen`);
  assert(!cutOff, `content is cut off at the side: ${cutOff?.replace(/\s+/g, ' ')}`);
}

/** Every route in App.tsx is accounted for above, so new pages can't skip this check. */
async function coverage() {
  const src = readFileSync('src/App.tsx', 'utf8');
  const declared = [...src.matchAll(/\bpath="([^"]+)"/g)].map((match) => match[1]);
  const known = new Set([MEMBER_ROUTES, ADMIN_ROUTES, PUBLIC_ROUTES, REDIRECTS].flatMap((group) => Object.keys(group)).concat(MANUAL_ROUTES));
  await check('coverage', 'every route is covered', null, () => {
    assert(declared.length > 0, 'found no routes in src/App.tsx');
    const missing = declared.filter((path) => !known.has(path));
    assert(missing.length === 0, `add to scripts/verify/verify.mjs: ${missing.join(', ')}`);
    const stale = [...known].filter((path) => !declared.includes(path));
    assert(stale.length === 0, `no longer in App.tsx: ${stale.join(', ')}`);
  });
  // Admin pages also check the role themselves, which would hide a missing wrapper from the access checks.
  await check('coverage', 'every admin route is wrapped in AdminRoute', null, () => {
    const unguarded = [...src.matchAll(/<Route\s+path="(\/admin\/[^"]+)"\s+element=\{\s*<(\w+)/g)].filter((match) => match[2] !== 'AdminRoute');
    assert(unguarded.length === 0, `not wrapped: ${unguarded.map((match) => match[1]).join(', ')}`);
  });
}

function pages(browser, base) {
  const runs = [
    { who: 'premium', routes: MEMBER_ROUTES, data: 'normal' },
    { who: 'premium', routes: MEMBER_ROUTES, data: 'worst' },
    { who: 'standard', routes: MEMBER_ROUTES, data: 'normal' },
    { who: 'admin', routes: ADMIN_ROUTES, data: 'normal' },
    { who: 'signedOut', routes: PUBLIC_ROUTES, data: 'normal' },
  ];
  for (const { who, routes, data } of runs) {
    for (const viewport of VIEWPORTS) {
      for (const url of Object.values(routes)) {
        queue('pages', `${who} ${data} ${viewport.name} ${url}`, browser, VISITORS[who], { viewport, data }, async ({ page, errors }) => {
          const landed = await visit(page, base + url);
          assert(landed === url || landed.startsWith(`${url}/`), `landed on ${landed}`);
          await assertHealthy(page, errors);
          const { problems } = await checkPage(page, { route: url, cls: 0, errors });
          assert(problems.length === 0, problems.join('; '));
        });
      }
    }
  }
}

function access(browser, base) {
  for (const url of [...Object.values(MEMBER_ROUTES), ...Object.values(ADMIN_ROUTES)]) {
    queue('access', `signed out ${url} goes to login`, browser, VISITORS.signedOut, {}, async ({ page }) => {
      const landed = await visit(page, base + url);
      assert(landed === '/login', `landed on ${landed}`);
    });
  }
  for (const who of ['standard', 'premium']) {
    for (const url of Object.values(ADMIN_ROUTES)) {
      queue('access', `${who} member cannot open ${url}`, browser, VISITORS[who], {}, async ({ page }) => {
        const landed = await visit(page, base + url);
        assert(landed === '/dashboard', `landed on ${landed}`);
        assert(await page.getByText('Admin tools').count() === 0, 'admin menu is visible to a member');
      });
    }
  }
  for (const url of ['/dashboard', '/deals', '/deals/deal-0']) {
    queue('access', `standard member gets previews only on ${url}`, browser, VISITORS.standard, {}, async ({ page, requests }) => {
      await visit(page, base + url);
      assert(!requests.some((request) => request.path === '/rest/v1/capital_deals'), 'the app asked for full deal rows on behalf of a Standard member');
      assert(requests.some((request) => request.path.endsWith('/published_capital_deal_previews')), 'no deal preview was requested');
      assert(!DEAL_AMOUNTS.test(await page.locator('main').innerText()), 'a locked deal amount is visible');
    });
  }
  queue('access', 'premium member sees deal terms', browser, VISITORS.premium, {}, async ({ page }) => {
    await visit(page, `${base}/deals/deal-0`);
    assert(DEAL_AMOUNTS.test(await page.locator('main').innerText()), 'deal amounts are missing');
  });
}

function redirects(browser, base) {
  for (const [pattern, target] of Object.entries(REDIRECTS)) {
    queue('redirects', `${pattern} to ${target}`, browser, VISITORS.premium, {}, async ({ page }) => {
      const landed = await visit(page, base + fill(pattern));
      assert(landed === target, `landed on ${landed}`);
    });
  }
}

function flows(browser, base) {
  for (const viewport of VIEWPORTS.filter(({ name }) => name !== 'laptop-1280')) {
    const mobile = viewport.name.startsWith('mobile');
    queue('flows', `main navigation ${viewport.name}`, browser, VISITORS.premium, { viewport }, async ({ page, errors }) => {
      await visit(page, `${base}/dashboard`);
      for (const [label, path] of [['Deal Flow', '/deals'], ['Gatherings', '/events'], ['Member Benefits', '/partners'], ['Dashboard', '/dashboard']]) {
        await page.getByRole('navigation', { name: mobile ? 'Main pages' : 'Primary' }).getByRole('link', { name: label }).click();
        await page.waitForURL(`${base}${path}`, { timeout: 5_000 });
      }
      await assertHealthy(page, errors);
    });
    queue('flows', `open a deal and go back ${viewport.name}`, browser, VISITORS.premium, { viewport }, async ({ page, errors }) => {
      await visit(page, `${base}/deals`);
      await page.locator('main a[href^="/deals/"]').first().click();
      await page.waitForURL(/\/deals\/.+/, { timeout: 5_000 });
      await page.goBack();
      await page.waitForURL(`${base}/deals`, { timeout: 5_000 });
      await assertHealthy(page, errors);
    });
    queue('flows', `send feedback ${viewport.name}`, browser, VISITORS.premium, { viewport }, async ({ page, requests }) => {
      const sent = () => requests.filter((request) => request.method === 'POST' && request.path === '/rest/v1/member_feedback');
      await visit(page, `${base}/dashboard`);
      if (mobile) await page.getByRole('button', { name: 'Open menu' }).click();
      await page.getByRole('button', { name: 'Share feedback' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Something else' }).click();
      await dialog.getByRole('button', { name: 'Send' }).click();
      await dialog.getByRole('alert').waitFor({ timeout: 5_000 });
      assert(sent().length === 0, 'an empty note was sent');
      await dialog.getByRole('textbox').fill('Release check <b>note</b> with "quotes" & emoji 🚀');
      await dialog.getByRole('button', { name: 'Send' }).dblclick();
      await dialog.waitFor({ state: 'detached', timeout: 5_000 });
      assert(sent().length === 1, `sent ${sent().length} times on a double click`);
    });
  }
}

/** Data calls fail: pages must say so or show an empty state, never go blank or crash. */
function outage(browser, base) {
  for (const [who, routes] of [['premium', MEMBER_ROUTES], ['admin', ADMIN_ROUTES]]) {
    for (const url of Object.values(routes)) {
      queue('outage', `${who} ${url} when data calls fail`, browser, VISITORS[who], { failRest: true }, async ({ page, errors }) => {
        const landed = await visit(page, base + url);
        assert(landed === url || landed.startsWith(`${url}/`), `landed on ${landed}`);
        await assertHealthy(page, errors);
      });
    }
  }
}

const SUITES = { coverage, pages, access, redirects, flows, outage };

async function main() {
  const argv = process.argv.slice(2);
  const only = argv[0] === '--only' ? argv[1]?.split(',') : null;
  const unknown = (only ?? []).filter((name) => !SUITES[name]);
  if ((argv.length && !only) || unknown.length) throw new Error(`Usage: npm run verify [-- --only ${Object.keys(SUITES).join(',')}]`);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  const { base, stop } = await startApp();
  try {
    const browser = await launchBrowser();
    for (const [name, suite] of Object.entries(SUITES)) if (!only || only.includes(name)) await suite(browser, base);
    await drain();
    await browser.close();
  } finally {
    stop();
  }

  results.sort((a, b) => `${a.suite} ${a.name}`.localeCompare(`${b.suite} ${b.name}`));
  const failed = results.filter((result) => !result.ok);
  const lines = [
    '# Release check',
    '',
    `${results.length - failed.length} of ${results.length} checks passed.`,
    '',
    ...failed.map((result) => `- FAILED ${result.suite}: ${result.name}. ${result.error}${result.screenshot ? ` (${result.screenshot})` : ''}`),
  ];
  writeFileSync(join(OUT, 'report.md'), `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => { console.error(error); process.exit(1); });
