import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { DashboardEventCard } from '../../components/capital-markets/EventCard';
import { GetOrientedCard } from '../../components/capital-markets/GetOrientedCard';
import { MembershipReveal } from '../../components/capital-markets/MembershipReveal';
import { OpportunityRow } from '../../components/capital-markets/OpportunityRow';
import { PageFrame } from '../../components/layout/PageFrame';
import { useAuth } from '../../context/AuthContext';
import {
  getCapitalDealPreviews,
  getCapitalDeals,
  getCapitalEvents,
  getMyCapitalEventRsvps,
  type CapitalEvent,
  type CapitalEventRsvp,
} from '../../lib/api/capitalMarkets';
import {
  consumeMembershipReveal,
  dashboardIntroKey,
  eventMatchesCapitalRole,
  readOpportunityShared,
} from '../../lib/capitalOnboarding';
import { buildDashboardOrientedSteps } from '../../lib/orientationSteps';
import { isPierPlus } from '../../lib/membership';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from '../../lib/async';
import { useCapitalLoad } from '../../lib/useCapitalLoad';
import { sortCapitalDealsForDealFlow } from '../../lib/capitalDeals';
import { formatEventDate } from '../../lib/utils';
import { ContentReveal } from '../../components/motion/ContentReveal';
import { EmptyState, ErrorState, LoadingState } from './PageStates';

const THREE_WEEKS_MS = 21 * 24 * 60 * 60 * 1000;
const ACTIVE_RSVP = new Set(['confirmed', 'requested', 'waitlisted', 'attended']);

function readIntroDismissed(userId?: string) {
  if (!userId) return false;
  try {
    return window.localStorage.getItem(dashboardIntroKey(userId)) === '1';
  } catch {
    return false;
  }
}

async function loadDashboard(pierPlus: boolean, memberId?: string) {
  const rsvps = memberId
    ? getMyCapitalEventRsvps(memberId).catch(() => [] as CapitalEventRsvp[])
    : Promise.resolve([] as CapitalEventRsvp[]);

  const [deals, events, memberRsvps] = await withTimeout(
    Promise.all([
      pierPlus ? getCapitalDeals() : getCapitalDealPreviews(),
      getCapitalEvents(),
      rsvps,
    ]),
    CAPITAL_SUPABASE_TIMEOUT_MS,
    pierPlus ? 'dashboard summary' : 'dashboard preview'
  );
  return { deals, events, rsvps: memberRsvps };
}

function roleCopy(role?: string) {
  if (role === 'gp') {
    return 'Private gatherings and allocator context. Introductions stay Pier-mediated.';
  }
  if (role === 'lp') {
    return 'Private gatherings, curated managers, and capital in context.';
  }
  return 'A private community of managers and allocators.';
}

function FeaturedGathering({ event }: { event: CapitalEvent }) {
  const cover = event.coverImageUrl?.trim() ?? '';
  const when = event.dateIsTbd
    ? 'Date TBD'
    : formatEventDate(event.date, 'long', event.city);
  const meta = [when, event.city].filter(Boolean).join(' · ');

  return (
    <article className="overflow-hidden rounded-pier border border-border bg-midnight text-parchment">
      <div className="grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <Link
          to={`/events#event-${event.id}`}
          className="relative block min-h-[200px] bg-ink md:min-h-[248px]"
        >
          {cover ? (
            <img
              src={cover}
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-center"
              loading="lazy"
            />
          ) : null}
        </Link>
        <div className="flex flex-col justify-between gap-5 p-5 sm:gap-6 sm:p-6">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-parchment/55">
              Upcoming gathering
            </p>
            <p className="mt-2 font-mono-data text-[13px] text-parchment/80">{meta}</p>
            <h2 className="mt-3 font-display text-[28px] leading-[1.08] tracking-[-0.02em] text-parchment sm:text-[32px]">
              <Link to={`/events#event-${event.id}`} className="hover:underline hover:underline-offset-4">
                {event.title}
              </Link>
            </h2>
            {event.audience ? (
              <p className="mt-2 text-[13px] text-parchment/60">{event.audience}</p>
            ) : null}
            {event.description ? (
              <p className="mt-3 line-clamp-3 text-[14px] leading-relaxed text-parchment/70">
                {event.description}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            {event.registrationUrl?.trim() ? (
              <a
                href={event.registrationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-pier border border-parchment/25 bg-parchment px-4 text-[13px] font-medium text-ink transition-colors duration-150 hover:bg-porcelain"
              >
                {event.registrationLabel || 'Register'}
                <ExternalLink className="h-3.5 w-3.5 opacity-70" />
              </a>
            ) : (
              <Link
                to={`/events#event-${event.id}`}
                className="inline-flex h-9 items-center rounded-pier border border-parchment/25 bg-parchment px-4 text-[13px] font-medium text-ink transition-colors duration-150 hover:bg-porcelain"
              >
                View gathering
              </Link>
            )}
            <Link
              to="/events"
              className="text-[13px] text-parchment/65 underline-offset-4 hover:text-parchment hover:underline"
            >
              All gatherings
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const fromOnboarding =
    (location.state as { fromOnboarding?: boolean } | null)?.fromOnboarding === true;
  const pierPlus = isPierPlus(user);
  const capitalRole = user?.preferences?.capital_role;
  const [introDismissed, setIntroDismissed] = useState(() => readIntroDismissed(user?.id));
  const [opportunityShared, setOpportunityShared] = useState(() =>
    readOpportunityShared(user?.id)
  );
  const [showReveal, setShowReveal] = useState(() =>
    consumeMembershipReveal(user?.id, fromOnboarding)
  );
  const [handoffGreeting, setHandoffGreeting] = useState(false);
  const loaded = useCapitalLoad(
    `dashboard:${user?.id ?? 'anon'}:${pierPlus ? 'plus' : 'community'}`,
    () => loadDashboard(pierPlus, user?.id),
    'Unable to load the dashboard.'
  );
  const deals = useMemo(() => loaded.data?.deals ?? [], [loaded.data]);
  const events = useMemo(() => loaded.data?.events ?? [], [loaded.data]);
  const rsvps = useMemo(() => loaded.data?.rsvps ?? [], [loaded.data]);
  const loading = loaded.loading;
  const error = loaded.error;

  useEffect(() => {
    setIntroDismissed(readIntroDismissed(user?.id));
  }, [user?.id]);

  useEffect(() => {
    setOpportunityShared(readOpportunityShared(user?.id));
  }, [location.key, user?.id]);

  useEffect(() => {
    if (!fromOnboarding) return;
    navigate('.', { replace: true, state: {} });
  }, [fromOnboarding, navigate]);

  const firstName = user?.first_name || user?.full_name?.split(' ')[0] || 'there';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const subtitle = roleCopy(capitalRole);
  const todayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  const openDeals = sortCapitalDealsForDealFlow(
    deals.filter((deal) => deal.status === 'open' || deal.status === 'closing')
  );
  const upcomingEvents = useMemo(() => {
    const now = Date.now();
    return events
      .filter((event) => event.upcoming)
      .filter((event) => eventMatchesCapitalRole(event.audience, capitalRole))
      .filter((event) => {
        if (event.dateIsTbd) return true;
        const t = new Date(event.date).getTime();
        return t >= now && t - now <= THREE_WEEKS_MS;
      })
      .slice(0, 4);
  }, [events, capitalRole]);

  const featuredEvent = useMemo(() => {
    return (
      upcomingEvents.find((event) => Boolean(event.coverImageUrl?.trim())) ??
      upcomingEvents[0] ??
      null
    );
  }, [upcomingEvents]);

  const sidebarEvents = useMemo(() => {
    if (!featuredEvent) return upcomingEvents;
    return upcomingEvents.filter((event) => event.id !== featuredEvent.id).slice(0, 3);
  }, [upcomingEvents, featuredEvent]);

  const showIntro = Boolean(user?.id) && !introDismissed;
  const firm = user?.preferences?.firm?.trim() || '';
  const city = user?.preferences?.primary_city?.trim() || '';
  const futureEvents = events.filter((event) => event.upcoming);
  const joinedUpcoming = rsvps.some(
    (rsvp) =>
      ACTIVE_RSVP.has(rsvp.status) && futureEvents.some((event) => event.databaseId === rsvp.eventId)
  );
  const joinedEvent = futureEvents.find((event) =>
    rsvps.some((rsvp) => rsvp.eventId === event.databaseId && ACTIVE_RSVP.has(rsvp.status))
  );
  const orientedSteps = buildDashboardOrientedSteps({
    loading,
    calendarError: Boolean(error),
    capitalRole,
    firm,
    city,
    joinedEvent: joinedUpcoming && joinedEvent ? { id: joinedEvent.id, title: joinedEvent.title } : null,
    hasUpcoming: futureEvents.length > 0,
    preferences: user?.preferences,
    opportunityShared,
  });

  function dismissIntro() {
    if (!user?.id) return;
    window.localStorage.setItem(dashboardIntroKey(user.id), '1');
    setIntroDismissed(true);
  }

  return (
    <PageFrame>
      {showReveal ? (
        <MembershipReveal
          onLeaving={() => setHandoffGreeting(true)}
          onComplete={() => setShowReveal(false)}
        />
      ) : null}

      <header
        className={`mb-6 border-b border-border pb-6 sm:mb-8 ${handoffGreeting ? 'membership-handoff' : ''}`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="eyebrow">Overview</p>
          <p className="font-mono-data text-[12px] text-slate">{todayLabel}</p>
        </div>
        <h1 className="page-title mt-2">
          {greeting}, {firstName}.
        </h1>
        <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-slate sm:text-[15px]">
          {subtitle}
        </p>
        <p className="mt-3 text-[12px] text-slate">
          <span className="font-medium text-ink">Privacy.</span> Your profile stays unlisted by
          default.
        </p>
      </header>

      {error ? <ErrorState message={error} onRetry={loaded.reload} /> : null}

      <ContentReveal
        loading={loading}
        skeleton={<LoadingState label="Loading overview" variant="dashboard" />}
      >
        {!error ? (
        <div className="space-y-8 sm:space-y-10">
          {featuredEvent ? <FeaturedGathering event={featuredEvent} /> : null}

          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-10">
            <section>
              <div className="mb-4 flex items-baseline justify-between gap-3">
                <div>
                  <p className="eyebrow">Selected opportunities</p>
                  <h2 className="mt-1 font-display text-[22px] leading-tight tracking-[-0.02em] text-ink">
                    Deal flow
                  </h2>
                </div>
                <Link
                  to="/deals"
                  className="flex items-center gap-1 text-[12px] text-slate transition-colors duration-150 hover:text-ink"
                >
                  View all <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {openDeals.length === 0 ? (
                <EmptyState
                  title="No open opportunities right now."
                  description="When Pier publishes a fund, co-invest, or SPV, it will appear here."
                />
              ) : (
                <div className="grid min-w-0 gap-3 overflow-x-hidden">
                  {openDeals.slice(0, 3).map((deal) => (
                    <OpportunityRow key={deal.id} deal={deal} compact />
                  ))}
                </div>
              )}
            </section>

            <aside className="lg:sticky lg:top-8">
              <div className="mb-4 flex items-baseline justify-between gap-3">
                <div>
                  <p className="eyebrow">Programming</p>
                  <h2 className="mt-1 font-display text-[22px] leading-tight tracking-[-0.02em] text-ink">
                    Gatherings
                  </h2>
                </div>
                <Link
                  to="/events"
                  className="flex items-center gap-1 text-[12px] text-slate transition-colors duration-150 hover:text-ink"
                >
                  All <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {upcomingEvents.length === 0 ? (
                <EmptyState
                  title="We’ll invite you to the next gathering."
                  description="Nothing is on the calendar in the next three weeks. Add your city in Profile so invitations can meet you there."
                />
              ) : sidebarEvents.length === 0 ? (
                <p className="rounded-pier border border-border bg-card px-4 py-3 text-[13px] text-slate">
                  Your next gathering is featured above.
                </p>
              ) : (
                <div className="grid gap-3">
                  {sidebarEvents.map((event) => (
                    <DashboardEventCard
                      key={event.id}
                      event={event}
                      rsvp={rsvps.find((rsvp) => rsvp.eventId === event.databaseId)}
                    />
                  ))}
                </div>
              )}
            </aside>
          </div>

          {showIntro ? (
            <GetOrientedCard steps={orientedSteps} onDismiss={dismissIntro} />
          ) : null}
        </div>
        ) : null}
      </ContentReveal>
    </PageFrame>
  );
}
