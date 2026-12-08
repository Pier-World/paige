import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import {
  collectionRoot,
  isCollectionIndex,
  isDetailOf,
  restoreMainScroll,
  saveMainScroll,
} from '../../lib/routeMemory';
import { pageTransitionKey } from '../../lib/motion';

function scrollShellToTop() {
  const main = document.querySelector('main');
  if (main) main.scrollTop = 0;
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

/**
 * Scroll policy for the capital shell:
 * - Leaving a collection index for its detail → remember main scroll.
 * - Returning to that collection (back/forward or detail→index) → restore.
 * - Forward navigation to a new collection or unrelated page → reset.
 * - Hash targets keep their own scroll behavior.
 * - Switching tabs within one page (/profile/*) leaves scroll to the page.
 */
export const ScrollToTop: React.FC = () => {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const previousPath = useRef(pathname);

  useLayoutEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    const from = previousPath.current;
    const to = pathname;
    previousPath.current = to;

    if (hash) return;
    if (from !== to && pageTransitionKey(from) === pageTransitionKey(to)) return;

    const fromRoot = collectionRoot(from);
    if (fromRoot && isCollectionIndex(from) && isDetailOf(to, fromRoot)) {
      saveMainScroll(from);
    }

    const toRoot = collectionRoot(to);
    const returningToCollection =
      isCollectionIndex(to) &&
      (navigationType === 'POP' ||
        (toRoot != null && isDetailOf(from, toRoot)));

    if (returningToCollection) {
      const restored = restoreMainScroll(to);
      if (!restored) scrollShellToTop();
      return;
    }

    scrollShellToTop();
  }, [pathname, hash, navigationType]);

  return null;
};
