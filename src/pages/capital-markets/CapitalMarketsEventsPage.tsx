import { useEffect, useMemo, useState } from 'react';
import { EventCard } from '../../components/capital-markets/EventCard';
import { PastEventsSection } from '../../components/capital-markets/PastEvents';
import { PageFrame } from '../../components/layout/PageFrame';
import { ContentReveal } from '../../components/motion/ContentReveal';
import { Chip, ChipGroup } from '../../components/ui/Chip';
import { useAuth } from '../../context/AuthContext';
import {
  getCapitalEvents,
  getMyCapitalEventRsvps,
  isPastCapitalEvent,
  isUpcomingCapitalEvent,
  type CapitalEvent,
  type CapitalEventRsvp,
} from '../../lib/api/capitalMarkets';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from '../../lib/async';
import { readCollectionState, writeCollectionState } from '../../lib/routeMemory';
import { useCapitalLoad } from '../../lib/useCapitalLoad';
import { cn } from '../../lib/utils';
import { EmptyState, ErrorState, LoadingState } from './PageStates';

type EventFilter = 'all' | 'pier' | 'partner';

const PATH = '/events';
const filterOptions: Array<{ id: EventFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pier', label: 'Pier' },
  { id: 'partner', label: 'Partners' },
];
const FILTER_IDS = new Set(filterOptions.map((opt) => opt.id));

function getEventTime(event: CapitalEvent): number {
  return new Date(event.date).getTime();
}

export default function CapitalMarketsEventsPage() {
  const { user } = useAuth();
  const [activeFilter, setActiveFilter] = useState<EventFilter>(() => {
    const remembered = readCollectionState<{ filter?: EventFilter }>(PATH);
    return remembered?.filter && FILTER_IDS.has(remembered.filter) ? remembered.filter : 'all';
  });
  const loaded = useCapitalLoad(
    `events:${user?.id ?? 'anon'}`,
    async () => {
      const rsvps = user?.id
        ? getMyCapitalEventRsvps(user.id).catch(() => [] as CapitalEventRsvp[])
        : Promise.resolve([] as CapitalEventRsvp[]);
      const [eventData, rsvpData] = await withTimeout(
        Promise.all([getCapitalEvents(), rsvps]),
        CAPITAL_SUPABASE_TIMEOUT_MS,
        'events'
      );
      const registeredEventIds = new Set(
        rsvpData
          .filter((rsvp) => rsvp.status === 'confirmed' || rsvp.status === 'attended')
          .map((rsvp) => rsvp.eventId)
      );
      return {
        events: eventData.map((event) => ({
          ...event,
          registered: registeredEventIds.has(event.databaseId),
        })),
        rsvps: rsvpData,
      };
    },
    'Unable to load capital events.'
  );
  const events = useMemo(() => loaded.data?.events ?? [], [loaded.data]);
  const rsvps = useMemo(() => loaded.data?.rsvps ?? [], [loaded.data]);
  const loading = loaded.loading;
  const error = loaded.error;

  useEffect(() => {
    writeCollectionState(PATH, { filter: activeFilter });
  }, [activeFilter]);

  useEffect(() => {
    if (loading || error) return;
    const id = window.location.hash.replace(/^#/, '');
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loading, error, events]);

  const rsvpByEventId = new Map(rsvps.map((rsvp) => [rsvp.eventId, rsvp]));

  const upcoming = useMemo(() => {
    return events
      .filter((event) => isUpcomingCapitalEvent(event))
      .slice()
      .sort((a, b) => getEventTime(a) - getEventTime(b));
  }, [events]);

  const pierUpcoming = upcoming.filter((e) => e.hostType === 'pier');
  const partnerUpcoming = upcoming.filter((e) => e.hostType === 'partner');
  const past = useMemo(() => {
    return events
      .filter((event) => isPastCapitalEvent(event));
  }, [events]);

  const featured =
    activeFilter === 'partner'
      ? partnerUpcoming[0]
      : pierUpcoming[0] ?? (activeFilter === 'all' ? partnerUpcoming[0] : undefined);

  const remainingPier = pierUpcoming.filter((event) => event.id !== featured?.id);
  const remainingPartner = partnerUpcoming.filter((event) => event.id !== featured?.id);

  function renderEventGrid(list: CapitalEvent[], emptyTitle: string) {
    if (list.length === 0) {
      return (
        <EmptyState
          title={emptyTitle}
          description="Try another filter or check back when new gatherings are published."
        />
      );
    }

    return (
      <div className={cn('grid gap-4', list.length > 1 && 'lg:grid-cols-2')}>
        {list.map((event) => (
          <EventCard key={event.id} event={event} rsvp={rsvpByEventId.get(event.databaseId)} />
        ))}
      </div>
    );
  }

  const showPier = activeFilter === 'all' || activeFilter === 'pier';
  const showPartner = activeFilter === 'all' || activeFilter === 'partner';
  const forceEmptyPier = activeFilter === 'pier' && pierUpcoming.length === 0;
  const forceEmptyPartner = activeFilter === 'partner' && partnerUpcoming.length === 0;

  return (
    <>
    <PageFrame>
      <header className="mb-6 border-b border-border pb-6 sm:mb-8">
        <h1 className="page-title">Gatherings.</h1>
        <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-slate sm:text-[15px]">
          Dinners, summits, and curated experiences where capital relationships are built.
        </p>
      </header>

      {error ? <ErrorState message={error} onRetry={loaded.reload} /> : null}

      <ContentReveal loading={loading} skeleton={<LoadingState label="Loading events" variant="list" />}>
        {!error ? (
          <>
            <ChipGroup
              label="Event filters"
              layoutGroupId="pier-chips-events"
              className="mb-6 flex flex-wrap gap-x-1 gap-y-0"
            >
              {filterOptions.map((opt) => (
                <Chip
                  key={opt.id}
                  active={activeFilter === opt.id}
                  underlineLayoutId="pier-chip-events"
                  onClick={() => setActiveFilter(opt.id)}
                >
                  {opt.label}
                </Chip>
              ))}
            </ChipGroup>

            {featured ? (
              <section className="mb-10">
                <EventCard
                  event={featured}
                  rsvp={rsvpByEventId.get(featured.databaseId)}
                  featured
                />
              </section>
            ) : null}

            {showPier && (remainingPier.length > 0 || forceEmptyPier) ? (
              <section className="mb-10">
                <p className="eyebrow mb-4">Pier-hosted</p>
                {renderEventGrid(remainingPier, 'No upcoming Pier events.')}
              </section>
            ) : null}

            {showPartner && (remainingPartner.length > 0 || forceEmptyPartner) ? (
              <section className="mb-10">
                <p className="eyebrow mb-4">Partner & network</p>
                {renderEventGrid(remainingPartner, 'No upcoming partner events.')}
              </section>
            ) : null}

            {activeFilter === 'all' &&
            pierUpcoming.length === 0 &&
            partnerUpcoming.length === 0 ? (
              <EmptyState
                title="Nothing on the calendar yet."
                description="New gatherings will appear here when they are published."
              />
            ) : null}
          </>
        ) : null}
      </ContentReveal>
    </PageFrame>
    {!loading && !error ? <PastEventsSection events={past} /> : null}
    </>
  );
}
