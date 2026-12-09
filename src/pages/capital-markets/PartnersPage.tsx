import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { FeaturedPartnerCard, PartnerDetailModal, PartnerListRow } from '../../components/capital-markets/PartnerCards';
import { PageFrame } from '../../components/layout/PageFrame';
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

  const featured = filtered.filter((partner) => partner.featured);
  const regular = filtered.filter((partner) => !partner.featured);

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
      <header className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="page-title">Member benefits.</h1>
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-slate sm:text-[15px]">
            Privileges and preferred access across the Pier network.
          </p>
        </div>
        <label className="relative block w-full shrink-0 sm:mt-2 sm:w-60">
          <span className="sr-only">Search member benefits</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search benefits"
            className="h-9 w-full border-0 border-b border-border bg-transparent pl-6 pr-0 text-[13px] text-ink placeholder:text-slate focus:border-ink/50 focus:outline-none"
          />
        </label>
      </header>

      {error ? <ErrorState message={error} onRetry={loaded.reload} /> : null}
      <ContentReveal loading={loading} skeleton={<LoadingState label="Loading member benefits" variant="cards" />}>
        {!error ? (
          <>
            <ChipGroup
              label="Benefit categories"
              layoutGroupId="pier-chips-partners"
              className="no-scrollbar -mx-6 mb-8 flex flex-nowrap items-center gap-x-1 overflow-x-auto px-6 sm:-mx-10 sm:px-10 lg:mx-0 lg:px-0"
            >
              {categoryFilters.map((cat) => {
                const count = categoryCounts.get(cat) ?? 0;
                return (
                  <Chip
                    key={cat}
                    active={categoryFilter === cat}
                    underlineLayoutId="pier-chip-partners"
                    onClick={() => setCategoryFilter(cat)}
                    count={count}
                    disabled={cat !== 'all' && count === 0 && categoryFilter !== cat}
                    className="shrink-0 whitespace-nowrap"
                  >
                    {cat === 'all' ? 'All' : partnerCategoryLabels[cat] ?? cat}
                  </Chip>
                );
              })}
            </ChipGroup>

            <section className="mb-12">
              {featured.length === 0 ? (
                <EmptyState title="No featured benefits match." description="Adjust filters or search." />
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {featured.map((partner) => (
                    <FeaturedPartnerCard key={partner.id} partner={partner} onSelect={setSelectedPartner} />
                  ))}
                </div>
              )}
            </section>

            <section>
              <p className="eyebrow mb-4">All benefits</p>
              {regular.length === 0 ? (
                <EmptyState title="No additional benefits." description="Try a different filter or search term." />
              ) : (
                <div className="border-t border-border">
                  {regular.map((partner) => (
                    <PartnerListRow
                      key={partner.id}
                      partner={partner}
                      onSelect={setSelectedPartner}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </ContentReveal>
      <PartnerDetailModal partner={selectedPartner} onClose={() => setSelectedPartner(null)} />
    </PageFrame>
  );
}
