export type DealFlowStatus = 'open' | 'closing' | 'closed' | 'pending';

const DEAL_FLOW_STATUS_RANK: Record<DealFlowStatus, number> = {
  closing: 0,
  open: 1,
  closed: 2,
  pending: 3,
};

function closeTime(closeDate: string | undefined): number {
  if (!closeDate) return Number.POSITIVE_INFINITY;
  const time = Date.parse(closeDate);
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

type DealFlowSortable = { status: DealFlowStatus; closeDate?: string; sortOrder?: number };

/**
 * Deal Flow lists Closing Soon first, then Open, then Closed. Within a status, a lower
 * sort_order pins a deal higher (admins use it to choose the top deal), then the earliest
 * close date comes first.
 */
export function sortCapitalDealsForDealFlow<T extends DealFlowSortable>(deals: T[]): T[] {
  return [...deals].sort((a, b) => {
    const rank = DEAL_FLOW_STATUS_RANK[a.status] - DEAL_FLOW_STATUS_RANK[b.status];
    if (rank !== 0) return rank;
    const pinned = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (pinned !== 0) return pinned;
    return closeTime(a.closeDate) - closeTime(b.closeDate);
  });
}

/** Splits a deal description into paragraphs on blank lines, joining wrapped lines and dropping empty ones. */
export function descriptionParagraphs(text: string | null | undefined): string[] {
  return (text ?? '')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

const DEAL_TYPE_WORDS: Record<DealKindInput['type'], string> = {
  fund: 'fund',
  'co-invest': 'co-invest',
  secondary: 'secondary',
  spv: 'SPV',
};

type DealKindInput = { type: 'fund' | 'co-invest' | 'secondary' | 'spv'; assetClass: string };

/** Lowercases ordinary words ("Hedge Fund") and leaves acronyms and brand casing alone ("AI", "PropTech"). */
function sentenceCase(text: string): string {
  return text
    .split(/\s+/)
    .map((word, index) => (index > 0 && /^[A-Z][a-z]+$/.test(word) ? word.toLowerCase() : word))
    .join(' ');
}

/** One plain label for what a deal is: "Venture fund", "Hedge fund", "Secondary", "Real estate SPV". */
export function dealKind({ type, assetClass }: DealKindInput): string {
  const typeWord = DEAL_TYPE_WORDS[type];
  const asset = sentenceCase(assetClass.trim());
  const alone = typeWord.charAt(0).toUpperCase() + typeWord.slice(1);
  if (!asset) return alone;
  if (type === 'secondary' && /^secondar(y|ies)$/i.test(asset)) return alone;
  if (asset.toLowerCase().split(' ').pop() === typeWord.toLowerCase()) return asset;
  return `${asset} ${typeWord}`;
}

/** Closing, open and closed deals, each in Deal Flow order. Pending deals are left out. */
export function groupDealsByStatus<T extends DealFlowSortable>(deals: T[]) {
  const sorted = sortCapitalDealsForDealFlow(deals);
  const withStatus = (status: DealFlowStatus) => sorted.filter((deal) => deal.status === status);
  return { closing: withStatus('closing'), open: withStatus('open'), closed: withStatus('closed') };
}

const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/** The line under the dashboard greeting: what needs attention now, or null when nothing does. */
export function dashboardSummary(closingCount: number, nextGathering: string | null): string | null {
  const closing =
    closingCount > 0
      ? `${COUNT_WORDS[closingCount] ?? closingCount} ${closingCount === 1 ? 'deal is' : 'deals are'} closing soon`
      : null;
  if (closing && nextGathering) return `${closing}, and the next gathering is ${nextGathering}.`;
  if (closing) return `${closing}.`;
  if (nextGathering) return `The next gathering is ${nextGathering}.`;
  return null;
}
