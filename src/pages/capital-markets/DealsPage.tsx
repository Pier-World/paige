import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ClosedDealList } from '../../components/capital-markets/ClosedDealList';
import { DealPlate } from '../../components/capital-markets/DealPlate';
import { DealRow } from '../../components/capital-markets/DealRow';
import { SubmitOpportunityDialog } from '../../components/capital-markets/SubmitOpportunityDialog';
import { PageFrame } from '../../components/layout/PageFrame';
import { PageHeader } from '../../components/layout/PageHeader';
import { ContentReveal } from '../../components/motion/ContentReveal';
import { Disclosure } from '../../components/motion/Disclosure';
import { Button } from '../../components/ui/Button';
import { Chip, ChipGroup } from '../../components/ui/Chip';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { useAuth } from '../../context/AuthContext';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import { getCapitalDealPreviews, getCapitalDeals, type CapitalDeal, type DealType } from '../../lib/api/capitalMarkets';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from '../../lib/async';
import { groupDealsByStatus } from '../../lib/capitalDeals';
import { isPierPlus } from '../../lib/membership';
import { readCollectionState, writeCollectionState } from '../../lib/routeMemory';
import { useCapitalLoad } from '../../lib/useCapitalLoad';
import { cn } from '../../lib/utils';
import { EmptyState, ErrorState, LoadingState } from './PageStates';

const filters: Array<'all' | DealType> = ['all', 'fund', 'co-invest', 'secondary', 'spv'];
const PATH = '/deals';

const filterLabels: Record<'all' | DealType, string> = {
  all: 'All',
  fund: 'Funds',
  'co-invest': 'Co-invests',
  secondary: 'Secondaries',
  spv: 'SPVs',
};

type DealsMemory = { filter?: 'all' | DealType };

export default function DealsPage() {
  const { user } = useAuth();
  const pierPlus = isPierPlus(user);
  const [activeFilter, setActiveFilter] = useState<'all' | DealType>(() => {
    const remembered = readCollectionState<DealsMemory>(PATH);
    return remembered?.filter && filters.includes(remembered.filter) ? remembered.filter : 'all';
  });
  const [submitOpen, setSubmitOpen] = useState(false);
  const [showSubmitDetail, setShowSubmitDetail] = useState(false);
  const loaded = useCapitalLoad(
    pierPlus ? 'deals' : 'deal-previews',
    () =>
      withTimeout(
        pierPlus ? getCapitalDeals() : getCapitalDealPreviews(),
        CAPITAL_SUPABASE_TIMEOUT_MS,
        pierPlus ? 'capital deals' : 'capital deal previews'
      ),
    'Unable to load capital deals.'
  );
  const deals = useMemo(() => loaded.data ?? [], [loaded.data]);
  const loading = loaded.loading;
  const error = loaded.error;

  useEffect(() => {
    writeCollectionState(PATH, { filter: activeFilter });
  }, [activeFilter]);

  const groups = useMemo(
    () => groupDealsByStatus(activeFilter === 'all' ? deals : deals.filter((deal) => deal.type === activeFilter)),
    [activeFilter, deals]
  );

  // Only types with a listing get a filter. The count is what a member can still act on.
  const availableFilters = useMemo(
    () => filters.filter((filter) => filter === 'all' || deals.some((deal) => deal.type === filter)),
    [deals]
  );
  const activeCount = (filter: 'all' | DealType) =>
    deals.filter((deal) => deal.status !== 'closed' && (filter === 'all' || deal.type === filter)).length;

  // A remembered filter can point at a type that has since emptied out; fall back to All.
  useEffect(() => {
    if (!loading && !availableFilters.includes(activeFilter)) {
      setActiveFilter('all');
    }
  }, [loading, activeFilter, availableFilters]);


  return (
    <PageFrame>
      <PageHeader
        title="Deal Flow"
        description={
          <>
            <p>
              Opportunities reviewed for Pier members with Vestera Capital Partners.{' '}
              <button
                type="button"
                onClick={() => setShowSubmitDetail((value) => !value)}
                aria-expanded={showSubmitDetail}
                className="group inline-flex items-center gap-1 whitespace-nowrap font-medium text-ink underline decoration-ink/20 underline-offset-4 transition-colors duration-150 hover:decoration-ink"
              >
                {showSubmitDetail ? 'Hide review process' : 'Our review process'}
                <ArrowRight
                  aria-hidden
                  className={cn(
                    'h-3.5 w-3.5 transition-transform duration-200',
                    showSubmitDetail && 'rotate-90'
                  )}
                />
              </button>
            </p>
            <Disclosure open={showSubmitDetail}>
              <p className="mt-3 rounded-pier bg-sage-wash px-4 py-3 text-[14px] leading-relaxed text-body">
                Share a fund, co-invest, secondary, or SPV with the community. Pier and Vestera
                review every submission before it appears in deal flow.
              </p>
            </Disclosure>
          </>
        }
      >
        <Button
          variant="outline"
          onClick={() => {
            captureAnalytics(ANALYTICS_EVENTS.dealOpportunitySubmitStarted);
            setSubmitOpen(true);
          }}
          className="shrink-0 self-start md:self-auto"
        >
          Share an opportunity
        </Button>
      </PageHeader>

      <SubmitOpportunityDialog open={submitOpen} onClose={() => setSubmitOpen(false)} />

      {error ? <ErrorState message={error} onRetry={loaded.reload} /> : null}

      <ContentReveal
        loading={loading}
        skeleton={<LoadingState label="Loading deal flow" variant="rows" />}
      >
        {!error ? (
          <>
            {availableFilters.length > 2 ? (
              <ChipGroup label="Opportunity type" className="mb-8 sm:mb-9">
                {availableFilters.map((filter) => (
                  <Chip
                    key={filter}
                    active={activeFilter === filter}
                    onClick={() => setActiveFilter(filter)}
                    count={activeCount(filter)}
                  >
                    {filterLabels[filter]}
                  </Chip>
                ))}
              </ChipGroup>
            ) : null}

            {deals.length === 0 ? (
              <EmptyState
                title="No opportunities right now."
                description="Come back soon when new deals are published, or submit your own to the community above."
              />
            ) : (
              <div className="space-y-9 sm:space-y-12">
                {groups.closing.length > 0 ? (
                  <section aria-labelledby="deals-closing">
                    <SectionHeader id="deals-closing" title="Closing soon" />
                    <ClosingDeals deals={groups.closing} />
                  </section>
                ) : null}
                {groups.open.length > 0 ? (
                  <section aria-labelledby="deals-open">
                    <SectionHeader
                      id="deals-open"
                      title="Open"
                      aside={
                        <span className="font-mono-data">
                          {groups.open.length} {groups.open.length === 1 ? 'opportunity' : 'opportunities'}
                        </span>
                      }
                    />
                    <div className="grid min-w-0 gap-3.5 sm:gap-4">
                      {groups.open.map((deal) => (
                        <DealRow key={deal.id} deal={deal} />
                      ))}
                    </div>
                  </section>
                ) : null}
                {groups.closed.length > 0 ? (
                  <section aria-labelledby="deals-closed">
                    <SectionHeader id="deals-closed" title="Closed" />
                    <ClosedDealList deals={groups.closed} />
                  </section>
                ) : null}
              </div>
            )}
          </>
        ) : null}
      </ContentReveal>
    </PageFrame>
  );
}

/** Two photo cards across. An odd one out takes a full row, so no half stays empty. */
function ClosingDeals({ deals }: { deals: CapitalDeal[] }) {
  const paired = deals.slice(0, deals.length - (deals.length % 2));
  const rest = deals.slice(paired.length);
  return (
    <div className="grid min-w-0 gap-3.5 sm:gap-4 md:grid-cols-2 md:gap-5">
      {paired.map((deal) => (
        <DealPlate key={deal.id} deal={deal} />
      ))}
      {rest.map((deal) => (
        <div key={deal.id} className="min-w-0 md:col-span-2">
          <DealRow deal={deal} />
        </div>
      ))}
    </div>
  );
}
