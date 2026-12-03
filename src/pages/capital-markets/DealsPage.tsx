import { useEffect, useMemo, useState } from 'react';
import { OpportunityRow } from '../../components/capital-markets/OpportunityRow';
import { SubmitOpportunityDialog } from '../../components/capital-markets/SubmitOpportunityDialog';
import { PageFrame } from '../../components/layout/PageFrame';
import { ContentReveal } from '../../components/motion/ContentReveal';
import { Disclosure } from '../../components/motion/Disclosure';
import { Chip, ChipGroup } from '../../components/ui/Chip';
import { useAuth } from '../../context/AuthContext';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import { getCapitalDealPreviews, getCapitalDeals, type DealType } from '../../lib/api/capitalMarkets';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from '../../lib/async';
import { sortCapitalDealsForDealFlow } from '../../lib/capitalDeals';
import { isPierPlus } from '../../lib/membership';
import { readCollectionState, writeCollectionState } from '../../lib/routeMemory';
import { useCapitalLoad } from '../../lib/useCapitalLoad';
import { typeLabels } from './mockData';
import { EmptyState, ErrorState, LoadingState } from './PageStates';

const filters: Array<'all' | DealType> = ['all', 'fund', 'co-invest', 'secondary', 'spv'];
const PATH = '/deals';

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
  const deals = loaded.data ?? [];
  const loading = loaded.loading;
  const error = loaded.error;

  useEffect(() => {
    writeCollectionState(PATH, { filter: activeFilter });
  }, [activeFilter]);

  const filteredDeals = useMemo(() => {
    const next = activeFilter === 'all' ? deals : deals.filter((deal) => deal.type === activeFilter);
    return sortCapitalDealsForDealFlow(next);
  }, [activeFilter, deals]);

  const openCount = deals.filter((deal) => deal.status === 'open').length;
  const closingCount = deals.filter((deal) => deal.status === 'closing').length;

  return (
    <PageFrame>
      <header className="mb-6 border-b border-border pb-6 sm:mb-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="eyebrow mb-2">Deal flow</p>
            <h1 className="page-title">Selected opportunities.</h1>
            <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-slate sm:text-[15px]">
              Funds, co-investments, secondaries, and SPVs reviewed for Pier members with Vestera
              Capital Partners.
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
            <button
              type="button"
              onClick={() => {
                captureAnalytics(ANALYTICS_EVENTS.dealOpportunitySubmitStarted);
                setSubmitOpen(true);
              }}
              className="inline-flex h-9 items-center justify-center rounded-pier border border-ink bg-ink px-4 text-[13px] font-medium text-parchment transition-colors duration-150 hover:bg-ink/90"
            >
              Share an opportunity
            </button>
            <button
              type="button"
              onClick={() => setShowSubmitDetail((value) => !value)}
              aria-expanded={showSubmitDetail}
              className="text-left text-[12px] text-slate underline-offset-4 hover:text-ink hover:underline sm:text-right"
            >
              {showSubmitDetail ? 'Hide review process' : 'Our review process'}
            </button>
          </div>
        </div>
        <Disclosure open={showSubmitDetail}>
          <div className="mt-4 rounded-pier border border-border bg-paper/70 px-4 py-3 text-[13px] leading-relaxed text-slate">
            Share a fund, co-invest, secondary, or SPV with the community. Pier and Vestera review
            every submission before it appears in deal flow.
          </div>
        </Disclosure>
      </header>

      <SubmitOpportunityDialog open={submitOpen} onClose={() => setSubmitOpen(false)} />

      {error ? <ErrorState message={error} onRetry={loaded.reload} /> : null}

      <ContentReveal
        loading={loading}
        skeleton={<LoadingState label="Loading deal flow" variant="rows" />}
      >
        {!error ? (
          <>
            <div className="mb-5 flex flex-wrap items-baseline gap-x-6 gap-y-2 border-b border-border pb-4">
              <div className="flex items-baseline gap-2">
                <p className="font-mono-data text-[22px] font-medium text-ink">{deals.length}</p>
                <p className="text-[12px] text-slate">total</p>
              </div>
              <div className="hidden h-4 w-px bg-border sm:block" aria-hidden />
              <div className="flex items-baseline gap-2">
                <p className="font-mono-data text-[22px] font-medium text-ink">{openCount}</p>
                <p className="text-[12px] text-slate">open</p>
              </div>
              <div className="hidden h-4 w-px bg-border sm:block" aria-hidden />
              <div className="flex items-baseline gap-2">
                <p className="font-mono-data text-[22px] font-medium text-ink">{closingCount}</p>
                <p className="text-[12px] text-slate">closing soon</p>
              </div>
            </div>

            <ChipGroup
              label="Opportunity type"
              layoutGroupId="pier-chips-deals"
              className="mb-5 flex flex-wrap gap-x-1 gap-y-0"
            >
              {filters.map((filter) => (
                <Chip
                  key={filter}
                  active={activeFilter === filter}
                  underlineLayoutId="pier-chip-deals"
                  onClick={() => setActiveFilter(filter)}
                >
                  {filter === 'all' ? 'All' : typeLabels[filter]}
                </Chip>
              ))}
            </ChipGroup>

            {filteredDeals.length === 0 ? (
              <EmptyState
                title="No matching opportunities."
                description="Come back soon when new deals are published, or submit your own to the community above."
              />
            ) : (
              <div className="grid min-w-0 gap-3 overflow-x-hidden">
                {filteredDeals.map((deal) => (
                  <OpportunityRow key={deal.id} deal={deal} />
                ))}
              </div>
            )}
          </>
        ) : null}
      </ContentReveal>
    </PageFrame>
  );
}
