/**
 * Pier motion tokens — continuity over spectacle.
 * Prefer CSS for ordinary interactions; Framer Motion for presence and shared layout.
 */

export const MOTION = {
  micro: 0.12,
  color: 0.15,
  financialPage: 0.16,
  state: 0.2,
  page: 0.22,
  onboarding: 0.23,
  overlay: 0.2,
  overlayExit: 0.14,
  popover: 0.12,
  navIndicator: 0.26,
  chipUnderline: 0.2,
  image: 0.28,
  disclosure: 0.21,
  actionAck: 0.15,
  progress: 0.5,
} as const;

/**
 * Easing, chosen by what the element is doing:
 * - entering or leaving (overlays, toasts, reveals, press feedback) → EASE_OUT
 * - moving or morphing while it stays on screen → EASE_IN_OUT
 * - color and hover changes → EASE_HOUSE (set globally in index.css)
 * Never ease-in for UI: it delays the first movement, the moment the eye is watching.
 */

/** Color and hover changes only. Too soft for anything that moves or appears. */
export const EASE_HOUSE = [0.4, 0, 0.2, 1] as const;

/** Strong ease-out, no overshoot: instant response, gentle settle. Enter and exit. */
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;

/** Entrance curve; same as EASE_OUT (kept for existing imports). */
export const EASE_ENTER = EASE_OUT;

/** Strong ease-in-out for elements that move while staying on screen. */
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;

/** Critically damped shared-layout spring (hairline / underline). */
export const LAYOUT_SPRING = { type: 'spring' as const, stiffness: 520, damping: 42, mass: 0.8 };

export const FINANCIAL_PATHS = ['/deals', '/profile'] as const;

export function isFinancialPath(pathname: string): boolean {
  return FINANCIAL_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Pages whose sub-paths are tabs of one page (/profile/personal, /profile/privacy).
 * The shell keeps them mounted across tab changes and lets the page animate
 * only the panel that changed.
 */
export const TABBED_PATHS = ['/profile'] as const;

/** Key for the shell's enter transition: one key per page, not per tab. */
export function pageTransitionKey(pathname: string): string {
  const tabbed = TABBED_PATHS.find((path) => pathname === path || pathname.startsWith(`${path}/`));
  return tabbed ?? pathname;
}
