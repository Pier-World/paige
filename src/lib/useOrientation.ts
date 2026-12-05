import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  getCapitalEvents,
  getMyCapitalEventRsvps,
  type CapitalEventRsvp,
} from './api/capitalMarkets';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from './async';
import { dashboardIntroKey, readOpportunityShared } from './capitalOnboarding';
import { buildDashboardOrientedSteps, type OrientedStep } from './orientationSteps';
import { useCapitalLoad } from './useCapitalLoad';

const ACTIVE_RSVP = new Set(['confirmed', 'requested', 'waitlisted', 'attended']);
const DISMISS_EVENT = 'pier:orientation-dismissed';

function subscribeDismissed(callback: () => void) {
  window.addEventListener(DISMISS_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(DISMISS_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function readDismissed(userId?: string): boolean {
  if (!userId) return false;
  try {
    return window.localStorage.getItem(dashboardIntroKey(userId)) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(userId: string, dismissed: boolean) {
  try {
    if (dismissed) window.localStorage.setItem(dashboardIntroKey(userId), '1');
    else window.localStorage.removeItem(dashboardIntroKey(userId));
  } catch {
    // Storage can be unavailable (private mode); the in-memory UI still updates below.
  }
  window.dispatchEvent(new Event(DISMISS_EVENT));
}

async function loadOrientationInputs(memberId?: string) {
  const rsvps = memberId
    ? getMyCapitalEventRsvps(memberId).catch(() => [] as CapitalEventRsvp[])
    : Promise.resolve([] as CapitalEventRsvp[]);
  const [events, memberRsvps] = await withTimeout(
    Promise.all([getCapitalEvents(), rsvps]),
    CAPITAL_SUPABASE_TIMEOUT_MS,
    'orientation'
  );
  return { events, rsvps: memberRsvps };
}

export type OrientationState = {
  steps: OrientedStep[];
  done: number;
  total: number;
  percent: number;
  complete: boolean;
  next: OrientedStep | undefined;
  /** The member chose to hide the getting-started prompt. */
  dismissed: boolean;
  /** Whether the compact progress widget should be shown. */
  showWidget: boolean;
  setDismissed: (dismissed: boolean) => void;
};

/**
 * Membership onboarding progress shared by the side-nav widget, the mobile
 * widget and the dedicated getting-started page.
 */
export function useOrientation(): OrientationState {
  const { user } = useAuth();
  const location = useLocation();
  const userId = user?.id;
  const loaded = useCapitalLoad(
    `orientation:${userId ?? 'anon'}`,
    () => loadOrientationInputs(userId),
    'Unable to load the calendar.'
  );

  const dismissed = useSyncExternalStore(subscribeDismissed, () => readDismissed(userId));
  // Re-read on navigation: submitting an opportunity marks the step done in storage.
  const opportunityShared = useMemo(
    () => readOpportunityShared(userId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, location.key]
  );

  const steps = useMemo(() => {
    const events = loaded.data?.events ?? [];
    const rsvps = loaded.data?.rsvps ?? [];
    const futureEvents = events.filter((event) => event.upcoming);
    const joinedEvent = futureEvents.find((event) =>
      rsvps.some((rsvp) => rsvp.eventId === event.databaseId && ACTIVE_RSVP.has(rsvp.status))
    );
    return buildDashboardOrientedSteps({
      loading: loaded.loading,
      calendarError: Boolean(loaded.error),
      capitalRole: user?.preferences?.capital_role,
      firm: user?.preferences?.firm?.trim() || '',
      city: user?.preferences?.primary_city?.trim() || '',
      joinedEvent: joinedEvent ? { id: joinedEvent.id, title: joinedEvent.title } : null,
      hasUpcoming: futureEvents.length > 0,
      preferences: user?.preferences,
      opportunityShared,
    });
  }, [loaded.data, loaded.loading, loaded.error, user?.preferences, opportunityShared]);

  const setDismissed = useCallback(
    (next: boolean) => {
      if (userId) writeDismissed(userId, next);
    },
    [userId]
  );

  const done = steps.filter((step) => step.state === 'done').length;
  const total = steps.length;
  const complete = total > 0 && done === total;

  return {
    steps,
    done,
    total,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
    complete,
    next: steps.find((step) => step.state !== 'done'),
    dismissed,
    showWidget: Boolean(userId) && !dismissed && !complete,
    setDismissed,
  };
}
