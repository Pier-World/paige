import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, ExternalLink, MapPin } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { FadeImage } from '../motion/FadeImage';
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

type EventCardProps = {
  event: CapitalEvent;
  rsvp?: CapitalEventRsvp;
  compact?: boolean;
  featured?: boolean;
};

/**
 * Compact media bands — never let square source art expand to full content width.
 * List/featured use fixed heights; thumbs stay proportional in the narrow column.
 */
function coverFrameClass(fallback: 'featured' | 'list' | 'thumb') {
  if (fallback === 'thumb') return 'aspect-[3/2]';
  if (fallback === 'featured') return 'h-52 sm:h-60 lg:h-full lg:min-h-[18rem]';
  return 'h-44 sm:h-52';
}

function EventCoverImage({
  src,
  className,
  onError,
}: {
  src: string;
  className?: string;
  onError: () => void;
}) {
  return (
    <FadeImage
      src={src}
      alt=""
      className={cn('img-editorial', className)}
      loading="lazy"
      onError={onError}
    />
  );
}

function EventPlaceMeta({ event, emphasizeCity = false }: { event: CapitalEvent; emphasizeCity?: boolean }) {
  const city = event.city?.trim();
  const publicVenue =
    event.locationIsPublic && event.location.trim() ? event.location.trim() : '';
  const venueDistinct =
    publicVenue && city && publicVenue.toLowerCase() !== city.toLowerCase() ? publicVenue : publicVenue && !city ? publicVenue : '';

  return (
    <>
      {city ? (
        <span className={cn(emphasizeCity && 'font-medium text-ink')}>{city}</span>
      ) : null}
      {venueDistinct ? <span>{venueDistinct}</span> : null}
      {!publicVenue ? <span>{GUEST_ONLY_LOCATION_COPY}</span> : null}
    </>
  );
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

const actionLinkClass =
  'inline-flex h-9 items-center justify-center gap-2 rounded-pier border border-ink bg-ink px-4 text-[13px] font-medium text-parchment transition-colors duration-150 hover:bg-ink/90';

function RegisterAction({
  event,
  rsvp,
  rsvpLabel,
  registerLabel,
  hasExternalRegister,
  fullWidth = false,
}: {
  event: CapitalEvent;
  rsvp?: CapitalEventRsvp;
  rsvpLabel: string;
  registerLabel: string;
  hasExternalRegister: boolean;
  fullWidth?: boolean;
}) {
  const [mailStarted, setMailStarted] = useState(false);
  const externalRegistration = useExternalRegistration(event.databaseId);

  if (rsvp?.status === 'confirmed' || rsvp?.status === 'attended' || event.registered) {
    return (
      <div
        className={cn(
          'inline-flex items-center gap-2 rounded-pier border border-ledger/20 bg-ledger/[0.06] px-3 py-2',
          fullWidth && 'w-full justify-center'
        )}
      >
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-ledger" />
        <span className="text-[13px] font-medium text-ink">Going</span>
      </div>
    );
  }

  if (rsvp) {
    return (
      <div
        className={cn(
          'rounded-pier border border-border bg-paper px-3 py-2 text-[13px] font-medium text-ink',
          fullWidth && 'w-full text-center'
        )}
      >
        {rsvpLabel}
      </div>
    );
  }

  if (mailStarted) {
    return (
      <div
        className={cn(
          'rounded-pier border border-border bg-paper px-3 py-2 text-[13px] font-medium text-ink transition-opacity duration-150',
          fullWidth && 'w-full text-center'
        )}
        role="status"
      >
        RSVP request started
      </div>
    );
  }

  if (hasExternalRegister && externalRegistration.opened) {
    return (
      <div
        role="status"
        className={cn(
          'rounded-pier border border-border bg-paper px-3 py-2 transition-opacity duration-150',
          fullWidth ? 'w-full text-center' : 'inline-block'
        )}
      >
        <p className="text-[13px] font-medium text-ink">
          Registration opened on {registrationPlatformName(event.registrationUrl)}
        </p>
        <p className="mt-0.5 text-[12px] text-slate">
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
        className={cn(actionLinkClass, fullWidth && 'w-full')}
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
      className={cn(actionLinkClass, fullWidth && 'w-full')}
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

export function EventCard({ event, rsvp, compact, featured }: EventCardProps) {
  const hasExternalRegister = Boolean(event.registrationUrl?.trim());
  const hostLabel = event.hostName || (event.hostType === 'pier' ? 'Pier' : 'Partner event');
  const showPierBadge = event.hostType === 'pier' && event.featured;
  const registerLabel = getRegisterLabel(event);
  const coverImageUrl = event.coverImageUrl?.trim() ?? '';
  const [coverFailed, setCoverFailed] = useState(false);
  const showCover = Boolean(coverImageUrl) && !coverFailed;

  const rsvpLabel = (() => {
    if (rsvp?.status === 'confirmed' || rsvp?.status === 'attended' || event.registered) return 'Going';
    if (rsvp?.status === 'waitlisted') return 'Waitlist requested';
    if (rsvp?.status === 'requested') return 'RSVP requested';
    return registerLabel;
  })();

  if (compact) {
    return (
      <div className="rounded-pier border border-border bg-card p-4">
        <p className="text-[13px] font-medium leading-snug text-ink">{event.title}</p>
        {event.audience ? <p className="mt-1 text-[12px] text-slate">{event.audience}</p> : null}
        <div className="mt-2 flex flex-wrap gap-2 text-[12px] text-slate">
          <span>{event.dateIsTbd ? 'TBD' : formatEventDate(event.date, 'month-day', event.city)}</span>
          {event.city ? <span className="font-medium text-ink">{event.city}</span> : null}
        </div>
      </div>
    );
  }

  if (featured) {
    return (
      <article
        id={`event-${event.id}`}
        className="overflow-hidden rounded-pier border border-border bg-card"
      >
        <div className="grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-stretch">
          {showCover ? (
            <div className={cn('relative overflow-hidden bg-ink', coverFrameClass('featured'))}>
              <div className="absolute inset-0">
                <EventCoverImage src={coverImageUrl} onError={() => setCoverFailed(true)} />
              </div>
            </div>
          ) : (
            <div className="flex h-52 items-end bg-midnight p-6 text-parchment sm:h-60 lg:min-h-[18rem]">
              <p className="font-display text-[36px] leading-none tracking-[-0.03em]">Pier</p>
            </div>
          )}
          <div className="flex flex-col justify-between gap-10 p-6 sm:p-8 lg:min-h-[18rem]">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {showPierBadge ? (
                  <span className="rounded-[2px] bg-ink px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-parchment">
                    Pier gathering
                  </span>
                ) : (
                  <Badge variant={event.hostType === 'pier' ? 'members' : 'muted'}>{hostLabel}</Badge>
                )}
                {event.audience ? <span className="text-[12px] text-slate">{event.audience}</span> : null}
              </div>
              <h2 className="font-display text-[30px] leading-[1.05] tracking-[-0.02em] text-ink sm:text-[34px]">
                {event.title}
              </h2>
              <div className="space-y-2 text-[13px] text-slate">
                <p className="font-display text-[22px] leading-none tracking-[-0.02em] text-ink">
                  {event.dateIsTbd
                    ? 'Date TBD'
                    : formatEventDate(event.date, 'long', event.city)}
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {event.dateIsTbd ? null : (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      {formatEventTime(event.date, event.city)}
                    </span>
                  )}
                  <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <EventPlaceMeta event={event} emphasizeCity />
                  </span>
                </div>
              </div>
              {event.description ? (
                <p className="max-w-xl text-[14px] leading-relaxed text-slate">{event.description}</p>
              ) : null}
            </div>
            <div>
              <RegisterAction
                event={event}
                rsvp={rsvp}
                rsvpLabel={rsvpLabel}
                registerLabel={registerLabel}
                hasExternalRegister={hasExternalRegister}
              />
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      id={`event-${event.id}`}
      className="overflow-hidden rounded-pier border border-border bg-card"
    >
      {showCover ? (
        <div className={cn('overflow-hidden bg-ink', coverFrameClass('list'))}>
          <EventCoverImage src={coverImageUrl} onError={() => setCoverFailed(true)} />
        </div>
      ) : null}
      <div className="flex min-h-[9.5rem] flex-col gap-6 p-5 sm:min-h-[10.5rem] sm:flex-row sm:items-end sm:justify-between sm:p-6">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {showPierBadge ? (
              <span className="rounded-[2px] bg-ink px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-parchment">
                Pier gathering
              </span>
            ) : (
              <Badge variant={event.hostType === 'pier' ? 'members' : 'muted'}>{hostLabel}</Badge>
            )}
            <span className="text-[12px] text-slate">{eventTypeLabels[event.type]}</span>
          </div>
          <h2 className="font-display text-[22px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[24px]">
            {event.title}
          </h2>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-slate">
            <span>
              {event.dateIsTbd ? 'Date TBD' : formatEventDate(event.date, 'long', event.city)}
            </span>
            {event.dateIsTbd ? null : <span>{formatEventTime(event.date, event.city)}</span>}
            <EventPlaceMeta event={event} emphasizeCity />
            {event.audience ? <span>{event.audience}</span> : null}
          </div>
          {event.description ? (
            <p className="mt-3 line-clamp-2 max-w-2xl text-[13px] leading-relaxed text-slate">
              {event.description}
            </p>
          ) : null}
        </div>
        <div className="w-full shrink-0 sm:w-auto sm:pb-0.5 [&_a]:w-full sm:[&_a]:w-auto [&_>div]:w-full sm:[&_>div]:w-auto">
          <RegisterAction
            event={event}
            rsvp={rsvp}
            rsvpLabel={rsvpLabel}
            registerLabel={registerLabel}
            hasExternalRegister={hasExternalRegister}
          />
        </div>
      </div>
    </article>
  );
}

function eventMonthDay(event: CapitalEvent) {
  if (event.dateIsTbd) return { month: 'TBD', day: '' };
  const [month, day] = formatEventDate(event.date, 'month-day', event.city).split(' ');
  return { month, day };
}

function isGoing(event: CapitalEvent, rsvp?: CapitalEventRsvp) {
  return rsvp?.status === 'confirmed' || rsvp?.status === 'attended' || event.registered;
}

export function DashboardEventCard({
  event,
  rsvp,
}: {
  event: CapitalEvent;
  rsvp?: CapitalEventRsvp;
}) {
  const coverImageUrl = event.coverImageUrl?.trim() ?? '';
  const [coverFailed, setCoverFailed] = useState(false);
  const showCover = Boolean(coverImageUrl) && !coverFailed;
  const { month, day } = eventMonthDay(event);
  const going = isGoing(event, rsvp);
  const hasExternalRegister = Boolean(event.registrationUrl?.trim());
  const registerLabel = getRegisterLabel(event);
  const externalRegistration = useExternalRegistration(event.databaseId);
  const meta = showCover
    ? [event.city, event.audience].filter(Boolean).join(' · ')
    : event.audience;

  return (
    <article className="overflow-hidden rounded-pier border border-border bg-card">
      {showCover ? (
        <Link to={`/events#event-${event.id}`} className="block">
          <div className={cn('w-full overflow-hidden bg-ink', coverFrameClass('thumb'))}>
            <EventCoverImage src={coverImageUrl} onError={() => setCoverFailed(true)} />
          </div>
        </Link>
      ) : null}

      <div className="p-4">
        <div className="mb-3 flex items-center gap-3">
          <div className="min-w-[2.25rem] text-center">
            {event.dateIsTbd ? (
              <p className="font-mono-data text-[12px] font-medium uppercase tracking-[0.08em] text-ink">
                TBD
              </p>
            ) : (
              <>
                <p className="font-mono-data text-[10px] font-medium uppercase tracking-[0.08em] text-slate">
                  {month}
                </p>
                <p className="font-mono-data text-[16px] font-medium leading-none text-ink">{day}</p>
              </>
            )}
          </div>
          <div className="h-8 w-px bg-border" aria-hidden />
          <p className="text-[12px] text-slate">{meta || event.city || 'Gathering'}</p>
        </div>

        <Link to={`/events#event-${event.id}`} className="block">
          <p className="font-medium leading-snug text-ink hover:underline hover:underline-offset-4">
            {event.title}
          </p>
        </Link>

        <div className="mt-3">
          {going ? (
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ledger">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-ledger" />
              Going
            </span>
          ) : rsvp ? (
            <span className="text-[13px] font-medium text-ink">
              {rsvp.status === 'waitlisted' ? 'Waitlist requested' : 'RSVP requested'}
            </span>
          ) : hasExternalRegister && externalRegistration.opened ? (
            <p role="status" className="text-[13px] text-slate">
              Opened on {registrationPlatformName(event.registrationUrl)} ·{' '}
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
          ) : hasExternalRegister ? (
            <a
              href={event.registrationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-ink underline-offset-4 hover:underline"
              onClick={() => {
                captureAnalytics(ANALYTICS_EVENTS.eventRsvpClicked, {
                  event_id: event.databaseId,
                  event_type: event.type,
                  channel: 'external',
                });
                externalRegistration.markOpened();
              }}
            >
              {event.registrationLabel || 'Register'}
              <ExternalLink className="h-3 w-3 opacity-70" />
            </a>
          ) : (
            <Link
              to={`/events#event-${event.id}`}
              className="text-[13px] font-medium text-ink underline-offset-4 hover:underline"
            >
              {registerLabel} →
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
