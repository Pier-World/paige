import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { PartnerCard, PartnerDetailModal } from '../../components/capital-markets/PartnerCards';
import { PageFrame } from '../../components/layout/PageFrame';
import { PageHeader } from '../../components/layout/PageHeader';
import { ContentReveal } from '../../components/motion/ContentReveal';
import { Chip, ChipGroup } from '../../components/ui/Chip';
import {
  getCapitalPartners,
  type CapitalPartner,
  type PartnerCategory,
} from '../../lib/api/capitalMarkets';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from '../../lib/async';
import { readCollectionState, writeCollectionState } from '../../lib/routeMemory';
import { useCapitalLoad } from '../../lib/useCapitalLoad';
import { partnerAccessLabel } from '../../lib/partnerAccess';
import { partnerCategoryLabels } from './mockData';
import { EmptyState, ErrorState, LoadingState } from './PageStates';

const PATH = '/partners';
type PartnersMemory = {
  category?: 'all' | PartnerCategory;
  search?: string;
};

const categorySortOrder: PartnerCategory[] = [
  'dining',
  'dining-platform',
  'hotels',
  'travel',
  'transportation',
  'wellness',
  'business',
  'coworking',
  'experiences',
  'retail',
  'services',
  'lifestyle',
  'finance',
  'health',
  'restaurants',
];

export default function PartnersPage() {
  const [categoryFilter, setCategoryFilter] = useState<'all' | PartnerCategory>(() => {
    return readCollectionState<PartnersMemory>(PATH)?.category ?? 'all';
  });
  const [search, setSearch] = useState(() => readCollectionState<PartnersMemory>(PATH)?.search ?? '');
  const [selectedPartner, setSelectedPartner] = useState<CapitalPartner | null>(null);
  const loaded = useCapitalLoad(
    'partners',
    () => withTimeout(getCapitalPartners(), CAPITAL_SUPABASE_TIMEOUT_MS, 'partners'),
    'Unable to load partners.'
  );
  const partners = useMemo(() => loaded.data ?? [], [loaded.data]);
  const loading = loaded.loading;
  const error = loaded.error;

  const query = search.trim().toLowerCase();

  const categoryFilters = useMemo<Array<'all' | PartnerCategory>>(() => {
    const categories = Array.from(new Set(partners.map((partner) => partner.category)));
    categories.sort((a, b) => {
      const aIndex = categorySortOrder.indexOf(a);
      const bIndex = categorySortOrder.indexOf(b);
      if (aIndex === -1 && bIndex === -1) return a.localeCompare(b);
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });
    return ['all', ...categories];
  }, [partners]);

  // Search narrows every category; counts reflect what each tab would show.
  const searchMatches = useMemo(() => {
    return partners.filter((partner) => {
      if (!query) return true;
      const haystack = [
        partner.name,
        partner.description,
        partner.benefit,
        partner.benefits.join(' '),
        partner.location,
        partner.minimumLevel,
        partnerAccessLabel(partner.minimumLevel) ?? '',
        partner.redemptionInstructions,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [partners, query]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<'all' | PartnerCategory, number>([['all', searchMatches.length]]);
    for (const partner of searchMatches) {
      counts.set(partner.category, (counts.get(partner.category) ?? 0) + 1);
    }
    return counts;
  }, [searchMatches]);

  const filtered = useMemo(
    () =>
      categoryFilter === 'all'
        ? searchMatches
        : searchMatches.filter((partner) => partner.category === categoryFilter),
    [searchMatches, categoryFilter]
  );

  // Featured benefits lead; the rest keep the order the team set.
  const ordered = useMemo(
    () => [...filtered.filter((partner) => partner.featured), ...filtered.filter((partner) => !partner.featured)],
    [filtered]
  );

  useEffect(() => {
    writeCollectionState(PATH, {
      category: categoryFilter,
      search,
    });
  }, [categoryFilter, search]);

  useEffect(() => {
    if (!selectedPartner) return;
    captureAnalytics(ANALYTICS_EVENTS.partnerViewed, {
      partner_id: selectedPartner.id,
      category: selectedPartner.category,
    });
  }, [selectedPartner]);

  return (
    <PageFrame>
      <PageHeader title="Member Benefits" description="Tables, travel, and preferred access across the Pier network.">
        <label className="relative block w-full shrink-0 md:w-[270px]">
          <span className="sr-only">Search member benefits</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-[18px] top-1/2 h-[18px] w-[18px] -translate-y-1/2 stroke-[1.6] text-slate"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search benefits"
            className="h-[46px] w-full rounded-full border border-border bg-card pl-[46px] pr-5 text-[15px] text-ink placeholder:text-slate focus:border-sage-deep focus:outline-none"
          />
        </label>
      </PageHeader>

      {error ? <ErrorState message={error} onRetry={loaded.reload} /> : null}
      <ContentReveal loading={loading} skeleton={<LoadingState label="Loading member benefits" variant="cards" />}>
        {!error ? (
          <>
            <ChipGroup label="Benefit categories" className="mb-6">
              {categoryFilters.map((cat) => {
                const count = categoryCounts.get(cat) ?? 0;
                return (
                  <Chip
                    key={cat}
                    active={categoryFilter === cat}
                    onClick={() => setCategoryFilter(cat)}
                    count={count}
                    disabled={cat !== 'all' && count === 0 && categoryFilter !== cat}
                  >
                    {cat === 'all' ? 'All' : partnerCategoryLabels[cat] ?? cat}
                  </Chip>
                );
              })}
            </ChipGroup>

            {ordered.length === 0 ? (
              <EmptyState title="No benefits match." description="Try another filter or search term." />
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
                {ordered.map((partner) => (
                  <PartnerCard key={partner.id} partner={partner} onSelect={setSelectedPartner} />
                ))}
              </div>
            )}
          </>
        ) : null}
      </ContentReveal>
      <PartnerDetailModal partner={selectedPartner} onClose={() => setSelectedPartner(null)} />
    </PageFrame>
  );
}
