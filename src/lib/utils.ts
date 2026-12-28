type ClassValue =
  | string
  | number
  | false
  | null
  | undefined
  | Record<string, boolean | null | undefined>
  | ClassValue[];

export function cn(...inputs: ClassValue[]): string {
  return inputs
    .flatMap((input): string[] => {
      if (!input) return [];
      if (Array.isArray(input)) return [cn(...input)];
      if (typeof input === 'object') {
        return Object.entries(input)
          .filter(([, value]) => Boolean(value))
          .map(([key]) => key);
      }
      return [String(input)];
    })
    .filter(Boolean)
    .join(' ');
}

/** Money as members read it: `$250,000`, or `$250K` when compact. Compact keeps up to two decimals (`$1.25M`). */
export function formatCurrency(amount: number, currency = 'USD', compact = false): string {
  const code = (currency || 'USD').toUpperCase();
  const digits: Intl.NumberFormatOptions = compact
    ? { notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: Math.abs(amount) < 1_000 ? 0 : 2 }
    : { minimumFractionDigits: 0, maximumFractionDigits: 0 };

  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: code, ...digits }).format(amount);
  } catch {
    // Not an ISO currency code: keep the label the deal was entered with.
    return `${code} ${new Intl.NumberFormat('en-US', digits).format(amount)}`;
  }
}

/** Normalize partner city labels for display without inventing locations. */
export function formatPartnerLocation(location: string): string {
  const trimmed = location.trim();
  if (!trimmed) return '';
  const key = trimmed.toLowerCase();
  if (key === 'new york city' || key === 'nyc' || key === 'new york, ny') return 'New York';
  if (key === 'san francisco, ca' || key === 'sf') return 'San Francisco';
  if (key === 'los angeles, ca' || key === 'la') return 'Los Angeles';
  return trimmed;
}

export function formatPercent(value: number, decimals = 2): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(decimals)}%`;
}

export function formatDate(
  date: string | Date,
  format: 'short' | 'long' | 'month-day' = 'short'
): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (format === 'long') {
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  }
  if (format === 'month-day') {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatEventDate(
  date: string | Date,
  format: 'short' | 'long' | 'month-day' = 'short',
  city?: string
): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const eventTimeZone = getEventTimeZone(city);
  const options: Intl.DateTimeFormatOptions =
    format === 'long'
      ? { year: 'numeric', month: 'long', day: 'numeric' }
      : format === 'month-day'
        ? { month: 'short', day: 'numeric' }
        : { year: 'numeric', month: 'short', day: 'numeric' };

  return d.toLocaleDateString('en-US', {
    ...options,
    timeZone: eventTimeZone?.timeZone,
  });
}

/** Calendar month an event falls in, in the event city's time zone. */
export function eventMonth(date: string | Date, city?: string): { key: string; label: string } {
  const d = typeof date === 'string' ? new Date(date) : date;
  const timeZone = getEventTimeZone(city)?.timeZone;
  const parts = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: '2-digit', timeZone }).formatToParts(d);
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const label = d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', timeZone });
  return { key: `${year}-${month}`, label };
}

export function truncate(str: string, length: number): string {
  return str.length <= length ? str : `${str.slice(0, length).trimEnd()}...`;
}

export function hasPublicDealAmount(amount: number | null | undefined): boolean {
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0;
}

export function formatDealReturn(
  metricType: 'irr' | 'moic' | 'yield' | 'custom' | 'none',
  targetIrr: number,
  moicTarget: number,
  returnDisplay: string
): string {
  if (metricType === 'custom' && returnDisplay.trim()) return returnDisplay.trim();
  if (metricType === 'moic' && moicTarget > 0) return `${moicTarget.toFixed(1)}x MOIC`;
  if (metricType === 'yield' && returnDisplay.trim()) return returnDisplay.trim();
  if (metricType === 'irr' && targetIrr > 0) return `${targetIrr}%`;
  if (metricType === 'none') return '—';
  if (returnDisplay.trim()) return returnDisplay.trim();
  if (targetIrr > 0) return `${targetIrr}%`;
  if (moicTarget > 0) return `${moicTarget.toFixed(1)}x`;
  return '—';
}

export function hasPublicDealReturn(
  metricType: 'irr' | 'moic' | 'yield' | 'custom' | 'none',
  targetIrr: number,
  moicTarget: number,
  returnDisplay: string
): boolean {
  return formatDealReturn(metricType, targetIrr, moicTarget, returnDisplay) !== '—';
}

export const GUEST_ONLY_LOCATION_COPY = 'Location shared with confirmed guests';

export function formatEventLocation(event: {
  location: string;
  locationIsPublic: boolean;
  city: string;
}): string {
  if (event.locationIsPublic && event.location.trim()) return event.location.trim();
  return GUEST_ONLY_LOCATION_COPY;
}

type EventTimeZone = {
  timeZone: string;
  label?: string;
};

function getEventTimeZone(city?: string): EventTimeZone | undefined {
  const normalizedCity = city?.trim().toLowerCase();

  if (!normalizedCity) return undefined;

  const eventTimeZones: Record<string, EventTimeZone> = {
    amsterdam: { timeZone: 'Europe/Amsterdam' },
    austin: { timeZone: 'America/Chicago', label: 'CT' },
    boston: { timeZone: 'America/New_York', label: 'ET' },
    chicago: { timeZone: 'America/Chicago', label: 'CT' },
    hamptons: { timeZone: 'America/New_York', label: 'ET' },
    nashville: { timeZone: 'America/Chicago', label: 'CT' },
    'new york': { timeZone: 'America/New_York', label: 'ET' },
    'new york city': { timeZone: 'America/New_York', label: 'ET' },
    london: { timeZone: 'Europe/London' },
    miami: { timeZone: 'America/New_York', label: 'ET' },
    'miami beach': { timeZone: 'America/New_York', label: 'ET' },
    'san francisco': { timeZone: 'America/Los_Angeles', label: 'PT' },
    'shelter island': { timeZone: 'America/New_York', label: 'ET' },
  };

  return eventTimeZones[normalizedCity];
}

function getShortTimeZoneLabel(date: Date, timeZone: string): string {
  const timeZoneName = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'short',
  })
    .formatToParts(date)
    .find((part) => part.type === 'timeZoneName')?.value;

  return timeZoneName ?? '';
}

export function formatEventTime(date: string, city?: string): string {
  const eventTimeZone = getEventTimeZone(city);
  const parsedDate = new Date(date);
  const time = parsedDate.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: eventTimeZone?.timeZone,
  });
  const label = eventTimeZone
    ? eventTimeZone.label ?? getShortTimeZoneLabel(parsedDate, eventTimeZone.timeZone)
    : '';

  return [time, label].filter(Boolean).join(' ');
}
