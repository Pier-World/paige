#!/usr/bin/env node
/**
 * Screenshot harness: signed-in pages at 1440px and 390px with mocked Supabase data,
 * plus a layout-shift (CLS) readout per page. Use it for before/after on every UI PR.
 *
 *   npm run shots                         # normal data, Premium member → shots/<git sha>/
 *   npm run shots -- --worst              # worst-case data (long names, missing fields, extremes)
 *   npm run shots -- --level Standard     # Standard member (locked deal terms)
 *   npm run shots -- --slow               # throttle the network to find shifts while loading
 *   npm run shots -- --routes /deals,/events --out shots/before
 *
 * Needs Playwright's Chromium once: npx playwright install chromium
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildFixtures, now } from './fixtures.mjs';
import { BLOCKED_HOSTS, VIEWPORTS, fakeSession, installMocks, launchBrowser, startApp } from './harness.mjs';

const DEFAULT_ROUTES = ['/dashboard', '/deals', '/deals/deal-0', '/events', '/partners', '/profile', '/getting-started'];
const MAX_SHOT_HEIGHT = 8000;

function parseArgs(argv) {
  const args = { worst: false, slow: false, level: 'Premium', routes: DEFAULT_ROUTES, out: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--worst') args.worst = true;
    else if (a === '--slow') args.slow = true;
    else if (a === '--level') args.level = argv[++i];
    else if (a === '--routes') args.routes = argv[++i].split(',').map((r) => r.trim()).filter(Boolean);
    else if (a === '--out') args.out = argv[++i];
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!args.out) {
    let sha = 'local';
    try { sha = execSync('git rev-parse --short HEAD').toString().trim(); } catch { /* not a git checkout */ }
    args.out = join('shots', `${sha}${args.worst ? '-worst' : ''}`);
  }
  return args;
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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const out = resolve(args.out);
  const data = buildFixtures(args.worst ? 'worst' : 'normal', args.level);
  const session = fakeSession();
  const { base, stop } = await startApp();
  const report = [];

  try {
    const browser = await launchBrowser();
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({ ...vp.options, reducedMotion: 'reduce' });
      await context.addInitScript(([key, value]) => { window.localStorage.setItem(key, value); }, ['pier_auth_token', JSON.stringify(session)]);
      await context.clock.setFixedTime(now);
      await context.addInitScript(CLS_SCRIPT);
      // Third-party scripts add noise and network calls; screenshots don't need them.
      await context.route(BLOCKED_HOSTS, (r) => r.abort());
      await installMocks(context, data, session);
      mkdirSync(join(out, vp.name), { recursive: true });

      for (const routePath of args.routes) {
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
        await page.mouse.move(5, 5); // keep hover states out of the picture
        await page.goto(base + routePath, { waitUntil: 'networkidle', timeout: args.slow ? 90_000 : 30_000 }).catch(() => {});
        await page.waitForTimeout(800);
        // Read before the viewport grows for the screenshot, which moves things members never see move.
        const { cls, shifts } = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }));
        const file = `${routePath.replace(/^\//, '').replace(/\//g, '_') || 'home'}.png`;
        // App shells often scroll inside a panel, which fullPage can't see. Grow the viewport
        // to the tallest scroll container so the whole page is captured, then put it back.
        const size = page.viewportSize();
        const inner = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('*')]
          .filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight)
          .map((el) => el.scrollHeight + el.getBoundingClientRect().top)));
        if (size && inner > size.height) {
          await page.setViewportSize({ width: size.width, height: Math.min(Math.ceil(inner), MAX_SHOT_HEIGHT) });
          await page.waitForTimeout(300);
        }
        await page.screenshot({ path: join(out, vp.name, file), fullPage: true });
        if (size) await page.setViewportSize(size);
        report.push({ viewport: vp.name, route: routePath, finalUrl: new URL(page.url()).pathname, cls: Number(cls.toFixed(4)), shifts: shifts.slice(0, 5), errors: errors.slice(0, 5) });
        await page.close();
      }
      await context.close();
    }
    await browser.close();
  } finally {
    stop();
  }

  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  const lines = [
    `# Screenshots: ${args.worst ? 'worst-case' : 'normal'} data, ${args.level} member${args.slow ? ', slow network' : ''}`,
    '',
    'CLS under 0.1 is good; anything above 0 on a financial page is worth a look.',
    '',
    '| Viewport | Route | Landed on | CLS | Errors |',
    '| --- | --- | --- | --- | --- |',
    ...report.map((r) => `| ${r.viewport} | ${r.route} | ${r.finalUrl} | ${r.cls} | ${r.errors.length} |`),
  ];
  writeFileSync(join(out, 'report.md'), `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
  console.log(`\nSaved to ${out}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
