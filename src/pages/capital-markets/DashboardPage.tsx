import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DealRow } from '../../components/capital-markets/DealRow';
import { EventListItem } from '../../components/capital-markets/EventCard';
import { FeaturedDeal } from '../../components/capital-markets/FeaturedDeal';
import { MembershipReveal } from '../../components/capital-markets/MembershipReveal';
import { OrientationWidget } from '../../components/capital-markets/OrientationWidget';
import { BenefitTile } from '../../components/capital-markets/PartnerCards';
import { PageFrame } from '../../components/layout/PageFrame';
import { PageHeader } from '../../components/layout/PageHeader';
import { navItem, type NavSection } from '../../components/layout/navItems';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { useAuth } from '../../context/AuthContext';
import {
  getCapitalDealPreviews,
  getCapitalDeals,
  getCapitalEvents,
  getCapitalPartners,
  getMyCapitalEventRsvps,
  type CapitalEventRsvp,
  type CapitalPartner,
} from '../../lib/api/capitalMarkets';
import { consumeMembershipReveal, eventMatchesCapitalRole } from '../../lib/capitalOnboarding';
import { isPierPlus } from '../../lib/membership';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from '../../lib/async';
import { useCapitalLoad } from '../../lib/useCapitalLoad';
import { dashboardSummary, groupDealsByStatus } from '../../lib/capitalDeals';
import { formatEventDate } from '../../lib/utils';
import { ContentReveal } from '../../components/motion/ContentReveal';
import { EmptyState, ErrorState, LoadingState } from './PageStates';

const THREE_WEEKS_MS = 21 * 24 * 60 * 60 * 1000;

/** "View all" for a section that previews another page. */
function ViewAll({ section }: { section: NavSection }) {
  const { path, label } = navItem(section);
  return (
    <Link
      to={path}
      className="inline-flex min-h-8 items-center font-medium text-ink underline-offset-4 hover:underline"
    >
      View all<span className="sr-only"> in {label}</span>
    </Link>
  );
}

async function loadDashboard(pierPlus: boolean, memberId?: string) {
  const rsvps = memberId
    ? getMyCapitalEventRsvps(memberId).catch(() => [] as CapitalEventRsvp[])
    : Promise.resolve([] as CapitalEventRsvp[]);

  // Benefits are a preview strip here; the dashboard still loads without them.
  const partners = getCapitalPartners().catch(() => [] as CapitalPartner[]);

  const [deals, events, memberRsvps, benefits] = await withTimeout(
    Promise.all([
      pierPlus ? getCapitalDeals() : getCapitalDealPreviews(),
      getCapitalEvents(),
      rsvps,
      partners,
    ]),
    CAPITAL_SUPABASE_TIMEOUT_MS,
    pierPlus ? 'dashboard summary' : 'dashboard preview'
  );
  return { deals, events, rsvps: memberRsvps, benefits };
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

export default function DashboardPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const fromOnboarding =
    (location.state as { fromOnboarding?: boolean } | null)?.fromOnboarding === true;
  const pierPlus = isPierPlus(user);
  const capitalRole = user?.preferences?.capital_role;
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
    if (!fromOnboarding) return;
    navigate('.', { replace: true, state: {} });
  }, [fromOnboarding, navigate]);

  const firstName = user?.first_name || user?.full_name?.split(' ')[0] || 'there';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const { closing, open } = useMemo(() => groupDealsByStatus(deals), [deals]);
  // The deal closing first leads the page. The rest of the list picks up where it left off.
  const [featuredDeal, ...otherDeals] = [...closing, ...open];
  const nextDeals = otherDeals.slice(0, 3);
  const benefits = useMemo(() => {
    const withPhotos = (loaded.data?.benefits ?? []).filter((partner) => partner.imageUrl);
    return [
      ...withPhotos.filter((partner) => partner.featured),
      ...withPhotos.filter((partner) => !partner.featured),
    ].slice(0, 4);
  }, [loaded.data]);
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

  const nextEvent = upcomingEvents.find((event) => !event.dateIsTbd);
  const summary =
    dashboardSummary(closing.length, nextEvent ? formatEventDate(nextEvent.date, 'month-day', nextEvent.city) : null) ??
    roleCopy(capitalRole);

  return (
    <PageFrame>
      {showReveal ? (
        <MembershipReveal
          onLeaving={() => setHandoffGreeting(true)}
          onComplete={() => setShowReveal(false)}
        />
      ) : null}

      <PageHeader
        title={`${greeting}, ${firstName}.`}
        description={<p className={loading ? 'invisible' : undefined}>{summary}</p>}
        className={handoffGreeting ? 'membership-handoff' : undefined}
      />
      {/* Phones have no side nav, so the getting-started progress sits under the greeting. */}
      <OrientationWidget className="mb-6 lg:hidden" />

      {error ? <ErrorState message={error} onRetry={loaded.reload} /> : null}

      <ContentReveal
        loading={loading}
        skeleton={<LoadingState label="Loading overview" variant="dashboard" />}
      >
        {!error ? (
          <div className="space-y-9 sm:space-y-12">
            <div className="grid min-w-0 gap-3.5 sm:gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
              {featuredDeal ? (
                <FeaturedDeal deal={featuredDeal} />
              ) : (
                <EmptyState
                  title="No open opportunities right now."
                  description="When Pier publishes a fund, co-invest, or SPV, it will appear here."
                />
              )}
              <section
                aria-labelledby="dashboard-gatherings"
                className="flex min-w-0 flex-col rounded-pier-lg border border-border bg-card px-5 pb-2 pt-[22px] sm:rounded-pier-xl sm:px-[26px] sm:pb-3.5 sm:pt-[26px]"
              >
                <SectionHeader
                  id="dashboard-gatherings"
                  title="Gatherings"
                  aside={<ViewAll section="events" />}
                  className="!mb-1"
                />
                {upcomingEvents.length === 0 ? (
                  <p className="pb-4 pt-2 text-[15px] leading-normal text-body">
                    We’ll invite you to the next gathering. Nothing is on the calendar in the next three
                    weeks. Add your city in{' '}
                    <Link to="/profile" className="font-medium text-ink underline underline-offset-4">
                      your profile
                    </Link>{' '}
                    so invitations can meet you there.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {upcomingEvents.map((event) => (
                      <li key={event.id}>
                        <EventListItem
                          event={event}
                          rsvp={rsvps.find((rsvp) => rsvp.eventId === event.databaseId)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {nextDeals.length > 0 ? (
              <section aria-labelledby="dashboard-deals">
                <SectionHeader
                  id="dashboard-deals"
                  title="Open opportunities"
                  aside={<ViewAll section="deals" />}
                />
                <div className="grid min-w-0 gap-3.5 sm:gap-4">
                  {nextDeals.map((deal) => (
                    <DealRow key={deal.id} deal={deal} />
                  ))}
                </div>
              </section>
            ) : null}

            {benefits.length > 0 ? (
              <section aria-labelledby="dashboard-benefits">
                <SectionHeader
                  id="dashboard-benefits"
                  title="Member benefits"
                  aside={<ViewAll section="partners" />}
                />
                <ul className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 xl:grid-cols-4">
                  {benefits.map((partner) => (
                    <li key={partner.id} className="w-[220px] shrink-0 snap-start sm:w-auto">
                      <BenefitTile partner={partner} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        ) : null}
      </ContentReveal>
    </PageFrame>
  );
}
