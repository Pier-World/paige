/** Session-scoped scroll and filter memory for collection ↔ detail continuity. */

const SCROLL_PREFIX = 'pier:main-scroll:';
const FILTER_PREFIX = 'pier:collection-state:';

const COLLECTION_ROOTS = ['/deals', '/events', '/partners'] as const;

export function collectionRoot(pathname: string): string | null {
  for (const root of COLLECTION_ROOTS) {
    if (pathname === root || pathname.startsWith(`${root}/`)) return root;
  }
  return null;
}

export function isCollectionIndex(pathname: string): boolean {
  return (COLLECTION_ROOTS as readonly string[]).includes(pathname);
}

export function isDetailOf(pathname: string, root: string): boolean {
  return pathname.startsWith(`${root}/`) && pathname !== root;
}

function mainEl(): HTMLElement | null {
  return document.querySelector('main');
}

export function saveMainScroll(pathname: string): void {
  const root = collectionRoot(pathname);
  if (!root || !isCollectionIndex(pathname)) return;
  const main = mainEl();
  if (!main) return;
  try {
    sessionStorage.setItem(`${SCROLL_PREFIX}${root}`, String(main.scrollTop));
  } catch {
    // private mode / quota
  }
}

export function restoreMainScroll(pathname: string): boolean {
  if (!isCollectionIndex(pathname)) return false;
  try {
    const raw = sessionStorage.getItem(`${SCROLL_PREFIX}${pathname}`);
    if (raw == null) return false;
    const top = Number(raw);
    if (!Number.isFinite(top)) return false;
    const main = mainEl();
    if (!main) return false;
    main.scrollTop = top;
    return true;
  } catch {
    return false;
  }
}

export function clearMainScroll(pathname: string): void {
  try {
    sessionStorage.removeItem(`${SCROLL_PREFIX}${pathname}`);
  } catch {
    // ignore
  }
}

export function readCollectionState<T extends Record<string, unknown>>(pathname: string): T | null {
  if (!isCollectionIndex(pathname)) return null;
  try {
    const raw = sessionStorage.getItem(`${FILTER_PREFIX}${pathname}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeCollectionState(pathname: string, state: Record<string, unknown>): void {
  if (!isCollectionIndex(pathname)) return;
  try {
    sessionStorage.setItem(`${FILTER_PREFIX}${pathname}`, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function clearRouteMemory(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(SCROLL_PREFIX) || key?.startsWith(FILTER_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // ignore
  }
}
