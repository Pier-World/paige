import { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { FadeImage } from '../motion/FadeImage';
import type { CapitalEvent, EventType } from '../../lib/api/capitalMarkets';
import { cn, eventMonth, formatEventDate } from '../../lib/utils';
import { eventTypeLabels } from '../../pages/capital-markets/mockData';

const TYPE_ORDER: EventType[] = ['dinner', 'experience', 'roundtable', 'summit', 'webinar'];

const TYPE_PLURALS: Record<EventType, string> = {
  dinner: 'Dinners',
  experience: 'Experiences',
  roundtable: 'Roundtables',
  summit: 'Summits',
  webinar: 'Webinars',
};

type MonthGroup = { key: string; label: string; events: CapitalEvent[] };

/** Most recent month first; events within a month newest first. */
function groupEventsByMonth(events: CapitalEvent[]): MonthGroup[] {
  const sorted = events
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const groups = new Map<string, MonthGroup>();
  for (const event of sorted) {
    const { key, label } = eventMonth(event.date, event.city);
    const group = groups.get(key) ?? { key, label, events: [] };
    group.events.push(event);
    groups.set(key, group);
  }
  return Array.from(groups.values());
}

function socialPlatformLabel(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (host.endsWith('linkedin.com')) return 'LinkedIn';
    if (host.endsWith('instagram.com')) return 'Instagram';
    if (host === 'x.com' || host.endsWith('twitter.com')) return 'X';
    if (host.endsWith('luma.com') || host.endsWith('lu.ma')) return 'Luma';
  } catch {
    // Fall through to the generic label for malformed URLs.
  }
  return 'Post';
}

function OutLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="group/link inline-flex items-center gap-1 text-[12px] font-medium text-ink underline-offset-4 hover:underline"
    >
      {children}
      <ArrowUpRight className="h-3.5 w-3.5 text-slate transition-transform duration-200 group-hover/link:-translate-y-0.5 group-hover/link:translate-x-0.5 group-hover/link:text-ink" />
    </a>
  );
}

function PastEventMedia({ event, className }: { event: CapitalEvent; className?: string }) {
  const [failed, setFailed] = useState(false);
  const cover = event.coverImageUrl?.trim();

  if (cover && !failed) {
    return (
      <div className={cn('relative overflow-hidden bg-ink', className)}>
        <FadeImage
          src={cover}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-center transition-[opacity,transform] duration-700 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  // No photography yet: a typographic plate keeps the feed visually even.
  const { day, month } = (() => {
    const [m, d] = formatEventDate(event.date, 'month-day', event.city).split(' ');
    return { month: m, day: d };
  })();
  return (
    <div
      aria-hidden
      className={cn(
        'relative flex flex-col justify-between overflow-hidden bg-midnight p-4 text-parchment',
        className
      )}
    >
      <span
        className="pointer-events-none absolute inset-0 opacity-[0.18]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(135deg, rgb(var(--gilt-rgb) / 0.55) 0 1px, transparent 1px 14px)',
        }}
      />
      <span className="relative text-[10px] font-medium uppercase tracking-[0.16em] text-parchment/55">
        {eventTypeLabels[event.type]}
      </span>
      <span className="relative flex items-baseline gap-2 font-display leading-none">
        <span className="text-[44px] tracking-[-0.03em]">{day}</span>
        <span className="text-[15px] uppercase tracking-[0.12em] text-gilt">{month}</span>
      </span>
    </div>
  );
}

function PastEventCard({ event, wide }: { event: CapitalEvent; wide: boolean }) {
  const recap = event.recapUrl?.trim();
  const post = event.socialPostUrl?.trim();
  const meta = [formatEventDate(event.date, 'long', event.city), event.city, event.audience]
    .filter(Boolean)
    .join(' · ');

  return (
    <article
      id={`event-${event.id}`}
      className={cn(
        'group overflow-hidden rounded-pier border border-border bg-white transition-[box-shadow,border-color] duration-300 hover:border-ink/20 hover:shadow-[0_14px_30px_-22px_rgba(20,20,20,0.45)]',
        wide && 'md:grid md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]'
      )}
    >
      <PastEventMedia
        event={event}
        className={wide ? 'aspect-[16/9] md:aspect-auto md:h-full md:min-h-[280px]' : 'aspect-[16/9]'}
      />
      <div className={cn('flex flex-col gap-3', wide ? 'p-5 sm:p-7' : 'p-4 sm:p-5')}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-slate">
            {eventTypeLabels[event.type]}
          </span>
          {event.registered ? (
            <span className="rounded-full bg-ledger/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-ledger">
              Attended
            </span>
          ) : null}
        </div>
        <h4
          className={cn(
            'font-display leading-[1.1] tracking-[-0.02em] text-ink',
            wide ? 'text-[26px] sm:text-[30px]' : 'text-[20px]'
          )}
        >
          {event.title}
        </h4>
        <p className="text-[12px] text-slate">{meta}</p>
        {wide && event.description ? (
          <p className="max-w-xl text-[14px] leading-relaxed text-slate">{event.description}</p>
        ) : null}
        {recap || post ? (
          <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
            {post ? <OutLink href={post}>{`View on ${socialPlatformLabel(post)}`}</OutLink> : null}
            {recap ? <OutLink href={recap}>Recap</OutLink> : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function MonthRow({ group }: { group: MonthGroup }) {
  const solo = group.events.length === 1;
  return (
    <section aria-labelledby={`past-${group.key}`}>
      <div className="mb-4 flex items-baseline gap-3">
        <h3 id={`past-${group.key}`} className="font-display text-[22px] tracking-[-0.02em] text-ink">
          {group.label}
        </h3>
        <span className="h-px flex-1 bg-border" aria-hidden />
        <span className="font-mono-data text-[12px] text-slate">
          {group.events.length} {group.events.length === 1 ? 'gathering' : 'gatherings'}
        </span>
      </div>
      <div
        className={cn(
          'grid gap-4',
          group.events.length === 2 && 'sm:grid-cols-2',
          group.events.length >= 3 && 'sm:grid-cols-2 lg:grid-cols-3'
        )}
      >
        {group.events.map((event) => (
          <PastEventCard key={event.id} event={event} wide={solo} />
        ))}
      </div>
    </section>
  );
}

/**
 * Archive of past gatherings: headline counts by type, then a month-by-month
 * feed. A month with one gathering gets a full-width card; busier months stack
 * smaller cards.
 */
export function PastEventsSection({ events }: { events: CapitalEvent[] }) {
  const [typeFilter, setTypeFilter] = useState<EventType | 'all'>('all');

  const typeCounts = useMemo(() => {
    const counts = new Map<EventType, number>();
    for (const event of events) counts.set(event.type, (counts.get(event.type) ?? 0) + 1);
    return TYPE_ORDER.filter((type) => counts.has(type)).map((type) => ({
      type,
      count: counts.get(type) ?? 0,
    }));
  }, [events]);

  const cities = useMemo(
    () => new Set(events.map((event) => event.city?.trim()).filter(Boolean)).size,
    [events]
  );

  const groups = useMemo(
    () =>
      groupEventsByMonth(
        typeFilter === 'all' ? events : events.filter((event) => event.type === typeFilter)
      ),
    [events, typeFilter]
  );

  if (events.length === 0) return null;

  const kpis: Array<{ id: EventType | 'all'; label: string; count: number }> = [
    { id: 'all', label: 'Gatherings hosted', count: events.length },
    ...typeCounts.map(({ type, count }) => ({ id: type, label: TYPE_PLURALS[type], count })),
  ];

  return (
    <section
      aria-labelledby="past-events-heading"
      className="relative border-t border-border bg-porcelain"
    >
      <div className="page-frame">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="past-events-heading" className="page-title">
              Past events.
            </h2>
            <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-slate">
              Where the network has already gathered, across {cities}{' '}
              {cities === 1 ? 'city' : 'cities'}.
            </p>
          </div>
        </header>

        <div
          role="group"
          aria-label="Filter past events by type"
          className="mb-10 grid grid-cols-2 overflow-hidden rounded-pier border border-border bg-white sm:grid-cols-3 lg:flex"
        >
          {kpis.map((kpi) => {
            const active = typeFilter === kpi.id;
            return (
              <button
                key={kpi.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTypeFilter(active && kpi.id !== 'all' ? 'all' : kpi.id)}
                className={cn(
                  'relative flex-1 border-b border-r border-border px-5 py-4 text-left transition-colors duration-150 lg:border-b-0 lg:last:border-r-0',
                  active ? 'bg-paper' : 'hover:bg-paper/60'
                )}
              >
                <span className="block font-mono-data text-[28px] font-medium leading-none text-ink">
                  {kpi.count}
                </span>
                <span className="mt-2 block text-[12px] text-slate">{kpi.label}</span>
                {active ? (
                  <span aria-hidden className="absolute inset-x-5 bottom-0 h-[2px] bg-gilt" />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="space-y-12">
          {groups.map((group) => (
            <MonthRow key={group.key} group={group} />
          ))}
        </div>
      </div>
    </section>
  );
}
