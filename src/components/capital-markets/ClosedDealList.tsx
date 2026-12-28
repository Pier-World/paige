import { Link } from 'react-router-dom';
import type { CapitalDeal } from '../../lib/api/capitalMarkets';
import { dealKind } from '../../lib/capitalDeals';

/** Past investments: a name and what it was. Members on every plan see the real names. */
export function ClosedDealList({ deals }: { deals: CapitalDeal[] }) {
  return (
    <ul className="border-t border-border">
      {deals.map((deal) => (
        <li key={deal.id} className="border-b border-border">
          <Link
            to={`/deals/${deal.id}`}
            className="group flex flex-col gap-0.5 px-0.5 py-[15px] text-[15px] leading-normal sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
          >
            <span className="min-w-0 break-words text-ink underline-offset-4 group-hover:underline">{deal.name}</span>
            <span className="shrink-0 text-[14px] text-slate">{dealKind(deal)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
