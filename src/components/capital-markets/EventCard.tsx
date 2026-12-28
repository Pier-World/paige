import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { buttonClass } from '../ui/buttonClass';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import { registrationPlatformName, useExternalRegistration } from '../../lib/externalRegistration';
import type { CapitalEvent, CapitalEventRsvp } from '../../lib/api/capitalMarkets';
import { conciergeMailto } from '../../lib/conciergeMailto';
import {
  cn,
  formatEventDate,
  formatEventTime,
  GUEST_ONLY_LOCATION_COPY,
} from '../../lib/utils';
import { eventTypeLabels } from '../../pages/capital-markets/mockData';
import { EventPhoto } from './EventPhoto';

type EventCardProps = {
  event: CapitalEvent;
  rsvp?: CapitalEventRsvp;
  featured?: boolean;
};

/** "New York City, location shared with confirmed guests", or the venue itself when it is public. */
function placeLine(event: CapitalEvent): string {
  const city = event.city?.trim() ?? '';
  const venue = event.locationIsPublic ? event.location.trim() : '';
  if (!venue) return city ? `${city}, ${GUEST_ONLY_LOCATION_COPY.toLowerCase()}` : GUEST_ONLY_LOCATION_COPY;
  return !city || venue.toLowerCase().includes(city.toLowerCase()) ? venue : `${venue}, ${city}`;
}

function whenLine(event: CapitalEvent): string {
  if (event.dateIsTbd) return 'Date to be confirmed';
  return `${formatEventDate(event.date, 'long', event.city)}, ${formatEventTime(event.date, event.city)}`;
}

/** "Dinner in New York City", then the host when it isn't Pier. */
function kindLine(event: CapitalEvent): string {
  const kind = [eventTypeLabels[event.type], event.city?.trim()].filter(Boolean).join(' in ');
  const host = event.hostType === 'partner' ? event.hostName?.trim() : '';
  return host ? `${kind}, hosted by ${host}` : kind;
}

function isMultiDayExperience(event: CapitalEvent): boolean {
  if (event.type !== 'experience') return false;
  const start = new Date(event.date).getTime();
  const end = new Date(event.endDate).getTime();
  return end - start > 24 * 60 * 60 * 1000;
}

function getEventInviteHref(event: CapitalEvent): string {
  const when = event.dateIsTbd
    ? '(date TBD)'
    : `on ${formatEventDate(event.date, 'long', event.city)}`;
  return conciergeMailto(
    `RSVP: ${event.title}`,
    `I'd like to attend ${event.title} ${when}. Please let me know if a spot remains.`
  );
}

function getRegisterLabel(event: CapitalEvent): string {
  if (event.registrationUrl?.trim() && event.registrationLabel?.trim()) return event.registrationLabel;
  return isMultiDayExperience(event) ? 'Request details' : 'Request RSVP';
}

const statusPillClass =
  'inline-flex min-h-11 items-center gap-2 rounded-full bg-sage-wash px-5 text-[15px] font-medium text-sage-deep';

function RegisterAction({
  event,
  rsvp,
  registerLabel,
  hasExternalRegister,
}: {
  event: CapitalEvent;
  rsvp?: CapitalEventRsvp;
  registerLabel: string;
  hasExternalRegister: boolean;
}) {
  const [mailStarted, setMailStarted] = useState(false);
  const externalRegistration = useExternalRegistration(event.databaseId);

  if (isGoing(event, rsvp)) {
    return (
      <p className={statusPillClass}>
        <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-sage-deep" />
        Going
      </p>
    );
  }

  if (rsvp) return <p className={statusPillClass}>{rsvpStatusLabel(rsvp)}</p>;

  if (mailStarted) {
    return (
      <p role="status" className={statusPillClass}>
        RSVP request started
      </p>
    );
  }

  if (hasExternalRegister && externalRegistration.opened) {
    return (
      <div
        role="status"
        className="rounded-pier-md bg-sage-wash px-5 py-3"
      >
        <p className="text-[14px] font-medium text-ink">
          Registration opened on {registrationPlatformName(event.registrationUrl)}
        </p>
        <p className="mt-0.5 text-[13.5px] text-slate">
          Finish in the new tab.{' '}
          <a
            href={event.registrationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink/60"
          >
            Reopen
            <span className="sr-only"> {event.title} registration (opens in a new tab)</span>
          </a>
        </p>
      </div>
    );
  }

  if (hasExternalRegister) {
    return (
      <a
        href={event.registrationUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass()}
        onClick={() => {
          captureAnalytics(ANALYTICS_EVENTS.eventRsvpClicked, {
            event_id: event.databaseId,
            event_type: event.type,
            channel: 'external',
          });
          externalRegistration.markOpened();
        }}
      >
        {registerLabel}
        <ExternalLink aria-hidden className="h-3.5 w-3.5 opacity-80" />
        <span className="sr-only">(opens {registrationPlatformName(event.registrationUrl)} in a new tab)</span>
      </a>
    );
  }

  return (
    <a
      href={getEventInviteHref(event)}
      className={buttonClass()}
      onClick={() => {
        captureAnalytics(ANALYTICS_EVENTS.eventRsvpClicked, {
          event_id: event.databaseId,
          event_type: event.type,
          channel: 'mailto',
        });
        setMailStarted(true);
      }}
    >
      {registerLabel}
    </a>
  );
}

function isGoing(event: CapitalEvent, rsvp?: CapitalEventRsvp) {
  return rsvp?.status === 'confirmed' || rsvp?.status === 'attended' || event.registered;
}

function rsvpStatusLabel(rsvp: CapitalEventRsvp): string {
  return rsvp.status === 'waitlisted' ? 'Waitlist requested' : 'RSVP requested';
}

export function EventCard({ event, rsvp, featured }: EventCardProps) {
  const action = (
    <RegisterAction
      event={event}
      rsvp={rsvp}
      registerLabel={getRegisterLabel(event)}
      hasExternalRegister={Boolean(event.registrationUrl?.trim())}
    />
  );

  if (featured) {
    return (
      <article
        id={`event-${event.id}`}
        className="grid scroll-mt-6 overflow-hidden rounded-pier-lg border border-border bg-card sm:rounded-pier-xl lg:grid-cols-[1.15fr_1fr]"
      >
        <EventPhoto event={event} loading="eager" className="min-h-[210px] sm:min-h-[300px] lg:min-h-[360px]" />
        <div className="flex min-w-0 flex-col items-start justify-center gap-3.5 px-5 pb-6 pt-6 sm:p-[38px]">
          <Badge variant="muted">Next up</Badge>
          <h2 className="break-words font-display text-[31px] leading-[1.04] text-ink sm:text-[38px]">{event.title}</h2>
          <div className="text-[15px] leading-normal text-slate">
            <p className="font-mono-data">{whenLine(event)}</p>
            <p>{placeLine(event)}</p>
            {event.audience ? <p>{event.audience}</p> : null}
          </div>
          {event.description ? (
            <p className="line-clamp-4 max-w-xl text-[15px] leading-normal text-body">{event.description}</p>
          ) : null}
          <div className="mt-1.5">{action}</div>
        </div>
      </article>
    );
  }

  return (
    <article
      id={`event-${event.id}`}
      className="flex min-w-0 scroll-mt-6 flex-col rounded-pier-lg border border-border bg-card p-2.5"
    >
      <EventPhoto event={event} className="aspect-[16/10] rounded-pier-md" />
      <div className="flex flex-1 flex-col gap-2 px-3 pb-3 pt-[18px]">
        <p className="text-[13.5px] leading-snug text-slate">{kindLine(event)}</p>
        <h3 className="break-words font-display text-[24px] leading-[1.08] text-ink">{event.title}</h3>
        <p className="font-mono-data text-[15px] leading-normal text-slate">{whenLine(event)}</p>
        {event.description ? (
          <p className="line-clamp-3 text-[15px] leading-normal text-body">{event.description}</p>
        ) : null}
        <div className="mt-auto pt-3">{action}</div>
      </div>
    </article>
  );
}

/** One gathering in the dashboard panel: a date tile, the title, and where it is. */
export function EventListItem({ event, rsvp }: { event: CapitalEvent; rsvp?: CapitalEventRsvp }) {
  const [month, day] = event.dateIsTbd
    ? ['Date', 'TBD']
    : formatEventDate(event.date, 'month-day', event.city).split(' ');
  const status = isGoing(event, rsvp) ? 'Going' : rsvp ? rsvpStatusLabel(rsvp) : null;

  return (
    <Link to={`/events#event-${event.id}`} className="group flex items-center gap-4 py-4">
      <span className="flex h-[60px] w-14 shrink-0 flex-col items-center justify-center rounded-pier bg-sage-wash font-mono-data text-[12px] leading-tight text-sage-deep">
        {month}
        <span className={cn('font-medium text-ink', event.dateIsTbd ? 'text-[15px]' : 'text-[20px]')}>{day}</span>
      </span>
      <span className="min-w-0">
        <span className="block break-words text-[16px] font-medium leading-snug text-ink underline-offset-4 group-hover:underline">
          {event.title}
        </span>
        <span className="text-[13.5px] text-slate">
          {[event.city, status].filter(Boolean).join(', ')}
        </span>
      </span>
    </Link>
  );
}
