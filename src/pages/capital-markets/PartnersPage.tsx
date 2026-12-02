import { useEffect, useMemo, useState } from 'react';
import { FeaturedPartnerCard, PartnerDetailModal, PartnerListRow } from '../../components/capital-markets/PartnerCards';
import { PageFrame } from '../../components/layout/PageFrame';
import { Chip } from '../../components/ui/Chip';
import {
  getCapitalPartners,
  type CapitalPartner,
  type PartnerCategory,
} from '../../lib/api/capitalMarkets';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from '../../lib/async';
import { useCapitalLoad } from '../../lib/useCapitalLoad';
import { partnerAccessLabel } from '../../lib/partnerAccess';
import { partnerCategoryLabels } from './mockData';
import { EmptyState, ErrorState, LoadingState } from './PageStates';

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

/** Visible by default; remaining categories under All categories. Based on existing taxonomy order. */
const PRIMARY_VISIBLE = 5;

export default function PartnersPage() {
  const [categoryFilter, setCategoryFilter] = useState<'all' | PartnerCategory>('all');
  const [search, setSearch] = useState('');
  const [showAllCategories, setShowAllCategories] = useState(false);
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

  const visibleCategories = useMemo(() => {
    if (showAllCategories || categoryFilters.length <= PRIMARY_VISIBLE + 1) {
      return categoryFilters;
    }
    const primary = categoryFilters.slice(0, PRIMARY_VISIBLE + 1);
    if (categoryFilter !== 'all' && !primary.includes(categoryFilter)) {
      return [...primary, categoryFilter];
    }
    return primary;
  }, [categoryFilters, showAllCategories, categoryFilter]);

  const hiddenCount = Math.max(0, categoryFilters.length - visibleCategories.length);

  const filtered = useMemo(() => {
    return partners.filter((partner) => {
      if (categoryFilter !== 'all' && partner.category !== categoryFilter) return false;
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
  }, [partners, categoryFilter, query]);

  const featured = filtered.filter((partner) => partner.featured);
  const regular = filtered.filter((partner) => !partner.featured);

  useEffect(() => {
    if (!selectedPartner) return;
    captureAnalytics(ANALYTICS_EVENTS.partnerViewed, {
      partner_id: selectedPartner.id,
      category: selectedPartner.category,
    });
  }, [selectedPartner]);

  return (
    <PageFrame>
      <header className="mb-6 border-b border-border pb-6 sm:mb-8">
        <p className="eyebrow mb-2">Member privileges</p>
        <h1 className="page-title">Partner network.</h1>
        <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-slate sm:text-[15px]">
          Privileges and preferred access across the Pier network.
        </p>
      </header>

      {loading ? <LoadingState label="Loading partners" variant="cards" /> : null}
      {error ? <ErrorState message={error} onRetry={loaded.reload} /> : null}
      {!loading && !error ? (
        <>
          <div
            className="mb-8 flex flex-wrap items-center gap-x-1 gap-y-1 border-b border-border pb-3"
            role="group"
            aria-label="Partner discovery"
          >
            {visibleCategories.map((cat) => (
              <Chip
                key={cat}
                active={categoryFilter === cat}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat === 'all' ? 'All' : partnerCategoryLabels[cat] ?? cat}
              </Chip>
            ))}
            {hiddenCount > 0 ? (
              <button type="button" onClick={() => setShowAllCategories(true)} className="chip">
                All categories
              </button>
            ) : null}
            {showAllCategories && categoryFilters.length > PRIMARY_VISIBLE + 1 ? (
              <button type="button" onClick={() => setShowAllCategories(false)} className="chip">
                Fewer
              </button>
            ) : null}
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search partners"
              aria-label="Search partners"
              className="ml-auto h-9 w-full min-w-[12rem] border-0 border-b border-border bg-transparent px-0 text-[13px] text-ink placeholder:text-slate focus:border-ink/50 focus:outline-none sm:w-48 sm:flex-none"
            />
          </div>

          <section className="mb-12">
            <p className="eyebrow mb-4">From our partner network</p>
            {featured.length === 0 ? (
              <EmptyState title="No featured partners match." description="Adjust filters or search." />
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                {featured.map((partner) => (
                  <FeaturedPartnerCard key={partner.id} partner={partner} onSelect={setSelectedPartner} />
                ))}
              </div>
            )}
          </section>

          <section>
            <p className="eyebrow mb-4">All partners</p>
            {regular.length === 0 ? (
              <EmptyState title="No additional partners." description="Try a different filter or search term." />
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
      <PartnerDetailModal partner={selectedPartner} onClose={() => setSelectedPartner(null)} />
    </PageFrame>
  );
}
