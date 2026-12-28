import { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { CapitalEvent } from '../../lib/api/capitalMarkets';
import { formatEventDate } from '../../lib/utils';
import { Button } from '../ui/Button';
import { SectionHeader } from '../ui/SectionHeader';
import { EventPhoto } from './EventPhoto';

/** Two rows on desktop. The rest wait behind "Show all". */
const FIRST_SHOWN = 8;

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
      className="inline-flex items-center gap-1 text-[13.5px] font-medium text-ink underline-offset-4 hover:underline"
    >
      {children}
      <ArrowUpRight aria-hidden className="h-3.5 w-3.5 text-slate" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

function PastEventCard({ event }: { event: CapitalEvent }) {
  const recap = event.recapUrl?.trim();
  const post = event.socialPostUrl?.trim();

  return (
    <article id={`event-${event.id}`} className="min-w-0 scroll-mt-6">
      <EventPhoto event={event} className="mb-3.5 aspect-square rounded-[20px]" />
      <h3 className="break-words text-[16px] font-medium leading-snug text-ink">{event.title}</h3>
      <p className="mt-0.5 font-mono-data text-[13.5px] leading-normal text-slate">
        {[event.city, formatEventDate(event.date, 'short', event.city), event.registered ? 'Attended' : '']
          .filter(Boolean)
          .join(', ')}
      </p>
      {recap || post ? (
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          {post ? <OutLink href={post}>{`View on ${socialPlatformLabel(post)}`}</OutLink> : null}
          {recap ? <OutLink href={recap}>Recap</OutLink> : null}
        </p>
      ) : null}
    </article>
  );
}

/** Past gatherings, newest first. A link to one that would be hidden opens the full list. */
export function PastEventsSection({ events }: { events: CapitalEvent[] }) {
  const sorted = useMemo(
    () => events.slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [events]
  );
  const [showAll, setShowAll] = useState(() => {
    const linked = window.location.hash.replace(/^#event-/, '');
    return sorted.findIndex((event) => event.id === linked) >= FIRST_SHOWN;
  });
  const cityCount = useMemo(
    () => new Set(events.map((event) => event.city?.trim()).filter(Boolean)).size,
    [events]
  );

  if (sorted.length === 0) return null;

  const total = `${sorted.length} ${sorted.length === 1 ? 'gathering' : 'gatherings'}`;
  const cities = cityCount > 0 ? ` in ${cityCount} ${cityCount === 1 ? 'city' : 'cities'}` : '';

  return (
    <section aria-labelledby="past-events-heading">
      <SectionHeader
        id="past-events-heading"
        title="Past gatherings"
        aside={
          <span className="font-mono-data">
            {total}
            {cities}
          </span>
        }
      />
      <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:gap-x-5 sm:gap-y-9 lg:grid-cols-4">
        {(showAll ? sorted : sorted.slice(0, FIRST_SHOWN)).map((event) => (
          <PastEventCard key={event.id} event={event} />
        ))}
      </div>
      {!showAll && sorted.length > FIRST_SHOWN ? (
        <Button variant="outline" className="mt-9" onClick={() => setShowAll(true)}>
          Show all {sorted.length}
        </Button>
      ) : null}
    </section>
  );
}
