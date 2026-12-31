/**
 * Checks for problems a member would see but no error log records: a page that scrolls into empty
 * space, buttons hidden under something, broken photos. Each problem is one plain sentence.
 */

const MAX_CLS = 0.1;
/** Fixtures point here on purpose, to show the fallback for a photo that doesn't load. */
const EXPECTED_FAILURE = /invalid\.example/;

/** Everything measured inside the page. Runs in the browser, so it can't use anything from outside. */
async function measure() {
  const main = document.querySelector('main');
  const scrolls = (el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY);
  const pageScroller = document.scrollingElement;
  const scroller = main && scrolls(main) ? main : pageScroller;
  const roots = [document.documentElement, document.body];
  const isShown = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const isFixed = (el) => {
    for (let e = el; e && e !== scroller; e = e.parentElement) {
      if (getComputedStyle(e).position === 'fixed') return true;
    }
    return false;
  };
  const nameOf = (el) =>
    (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 50);

  // Member pages scroll inside <main>, so any scrolling left in the document itself is empty space.
  const extraScroll = scroller === main ? Math.max(...roots.map((el) => el.scrollHeight - el.clientHeight)) : 0;
  const sideways = Math.max(...[...roots, scroller].map((el) => el.scrollWidth - el.clientWidth));

  // Empty space inside the scroller: from the last thing anyone can see to the end of the scroll.
  // Measured at the end, where sticky panels have settled.
  scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'instant' });
  let lastBottom = 0;
  const offset = scroller.scrollTop - (scroller === main ? main.getBoundingClientRect().top : 0);
  for (const el of scroller.querySelectorAll('*')) {
    const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    if (!hasText && !el.matches('img, svg, input, textarea, select, video, canvas')) continue;
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2 || !isShown(el) || isFixed(el)) continue;
    lastBottom = Math.max(lastBottom, box.bottom + offset);
  }
  const canScroll = scroller.scrollHeight - scroller.clientHeight > 1;
  const emptyEnd = canScroll && lastBottom > 0 ? Math.round(scroller.scrollHeight - lastBottom) : 0;

  const brokenImages = [...document.images]
    .filter((img) => img.complete && img.naturalWidth === 0 && img.currentSrc && isShown(img) && img.getBoundingClientRect().width > 0)
    .map((img) => img.currentSrc.split('?')[0]);
  const failedFonts = [...document.fonts].filter((font) => font.status === 'error').map((font) => font.family);

  // Bring each control to the middle of the screen and see whether a tap there would reach it.
  const covered = [];
  for (const el of document.querySelectorAll('a[href], button, input, select, textarea')) {
    if (el.disabled || !isShown(el) || el.closest('[aria-hidden=true], [inert]')) continue;
    if (getComputedStyle(el).pointerEvents === 'none') continue;
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const box = el.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (box.width < 5 || box.height < 5 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit || el.contains(hit) || hit.contains(el) || el.closest('label')?.contains(hit)) continue;
    covered.push(`"${nameOf(el)}" is covered by "${nameOf(hit)}"`);
  }
  for (const el of [scroller, ...roots]) el.scrollTop = 0;

  return { extraScroll, sideways, emptyEnd, emptyLimit: Math.max(240, innerHeight * 0.4), brokenImages, failedFonts, covered, textLength: document.body.innerText.trim().length, embeds: [...document.querySelectorAll('iframe')].filter(isShown).length };
}

/**
 * Lists what is wrong with a loaded page.
 * @param page Playwright page, already settled
 * @param seen What the caller recorded while it loaded: { route, cls, errors }
 */
export async function checkPage(page, { route, cls, errors }) {
  const found = await page.evaluate(measure);
  const landed = new URL(page.url()).pathname;
  const problems = [];
  if (!landed.startsWith(route)) problems.push(`opened ${landed} instead`);
  // An embedded tool's text isn't in this document, so its page can't be judged by length.
  if (found.textLength < 80 && !found.embeds) problems.push('looks blank');
  if (found.extraScroll > 1) problems.push(`keeps scrolling ${found.extraScroll}px past its end`);
  if (found.emptyEnd > found.emptyLimit) problems.push(`ends with ${found.emptyEnd}px of empty space`);
  if (found.sideways > 1) problems.push(`is ${found.sideways}px wider than the screen`);
  if (cls > MAX_CLS) problems.push(`jumps while loading (layout shift ${cls.toFixed(2)})`);
  problems.push(...new Set(found.covered));
  for (const src of new Set(found.brokenImages)) problems.push(`broken photo: ${src}`);
  for (const family of new Set(found.failedFonts)) problems.push(`font did not load: ${family}`);
  for (const error of new Set(errors)) problems.push(`error: ${error}`);
  return { extraScroll: found.extraScroll, problems: problems.filter((p) => !EXPECTED_FAILURE.test(p)) };
}
