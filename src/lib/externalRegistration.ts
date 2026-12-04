import { useCallback, useState } from 'react';

const KEY_PREFIX = 'pier:event-registration-opened:';

/** Human name for where an external registration link goes ("Luma", "Eventbrite", or the host). */
export function registrationPlatformName(url: string | undefined): string {
  if (!url) return 'the event page';
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'lu.ma' || host === 'luma.com' || host.endsWith('.luma.com')) return 'Luma';
    if (host.endsWith('eventbrite.com')) return 'Eventbrite';
    if (host.endsWith('partiful.com')) return 'Partiful';
    return host;
  } catch {
    return 'the event page';
  }
}

function read(eventId: string): number | null {
  try {
    const raw = window.localStorage.getItem(KEY_PREFIX + eventId);
    const at = raw ? Number(raw) : NaN;
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

/**
 * Remembers that a member opened an event's external registration page.
 *
 * Registration finishes off-platform, so Pier cannot know whether it completed.
 * What it can do is acknowledge the click, so the button does not look inert
 * and members are not left clicking it again. Kept per device in localStorage.
 */
export function useExternalRegistration(eventId: string) {
  const [openedAt, setOpenedAt] = useState<number | null>(() => read(eventId));

  const markOpened = useCallback(() => {
    const at = Date.now();
    try {
      window.localStorage.setItem(KEY_PREFIX + eventId, String(at));
    } catch {
      // Storage unavailable: the acknowledgement still shows for this visit.
    }
    setOpenedAt(at);
  }, [eventId]);

  return { opened: openedAt !== null, markOpened };
}
