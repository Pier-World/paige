import { useEffect, useMemo, useState } from 'react';
import { EventCard } from '../../components/capital-markets/EventCard';
import { PastEventsSection } from '../../components/capital-markets/PastEvents';
import { PageFrame } from '../../components/layout/PageFrame';
import { PageHeader } from '../../components/layout/PageHeader';
import { ContentReveal } from '../../components/motion/ContentReveal';
import { Chip, ChipGroup } from '../../components/ui/Chip';
import { SectionHeader } from '../../components/ui/SectionHeader';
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
  const [chosenFilter, setChosenFilter] = useState<EventFilter>(() => {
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
    writeCollectionState(PATH, { filter: chosenFilter });
  }, [chosenFilter]);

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

  // With only one kind of host there is nothing to filter, so a remembered choice is ignored.
  const hasBothHosts = pierUpcoming.length > 0 && partnerUpcoming.length > 0;
  const activeFilter = hasBothHosts ? chosenFilter : 'all';

  const featured =
    activeFilter === 'partner'
      ? partnerUpcoming[0]
      : pierUpcoming[0] ?? (activeFilter === 'all' ? partnerUpcoming[0] : undefined);

  const remainingPier = pierUpcoming.filter((event) => event.id !== featured?.id);
  const remainingPartner = partnerUpcoming.filter((event) => event.id !== featured?.id);

  const renderEventGrid = (list: CapitalEvent[]) => (
    <div className="grid gap-3.5 sm:gap-5 md:grid-cols-2">
      {list.map((event) => (
        <EventCard key={event.id} event={event} rsvp={rsvpByEventId.get(event.databaseId)} />
      ))}
    </div>
  );

  const showPier = activeFilter === 'all' || activeFilter === 'pier';
  const showPartner = activeFilter === 'all' || activeFilter === 'partner';

  return (
    <PageFrame>
      <PageHeader
        title="Gatherings"
        description="Dinners, summits, and curated experiences where members meet in person."
      />

      {error ? <ErrorState message={error} onRetry={loaded.reload} /> : null}

      <ContentReveal loading={loading} skeleton={<LoadingState label="Loading events" variant="cards" />}>
        {!error ? (
          <div className="space-y-9 sm:space-y-12">
            <div>
              {hasBothHosts ? (
                <ChipGroup label="Event filters" className="mb-5 sm:mb-6">
                  {filterOptions.map((opt) => (
                    <Chip key={opt.id} active={activeFilter === opt.id} onClick={() => setChosenFilter(opt.id)}>
                      {opt.label}
                    </Chip>
                  ))}
                </ChipGroup>
              ) : null}

              {featured ? (
                <EventCard event={featured} rsvp={rsvpByEventId.get(featured.databaseId)} featured />
              ) : null}

              {upcoming.length === 0 ? (
                <EmptyState
                  title="Nothing on the calendar yet."
                  description="New gatherings will appear here when they are published."
                />
              ) : null}
            </div>

            {showPier && remainingPier.length > 0 ? (
              <section aria-labelledby="events-pier">
                <SectionHeader id="events-pier" title="Hosted by Pier" />
                {renderEventGrid(remainingPier)}
              </section>
            ) : null}

            {showPartner && remainingPartner.length > 0 ? (
              <section aria-labelledby="events-partner">
                <SectionHeader id="events-partner" title="Partners and network" />
                {renderEventGrid(remainingPartner)}
              </section>
            ) : null}

            <PastEventsSection events={past} />
          </div>
        ) : null}
      </ContentReveal>
    </PageFrame>
  );
}
