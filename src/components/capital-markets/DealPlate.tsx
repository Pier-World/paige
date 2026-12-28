import { Link } from 'react-router-dom';
import type { CapitalDeal } from '../../lib/api/capitalMarkets';
import { dealKind } from '../../lib/capitalDeals';
import { dealFacts, hasLockedTerms } from '../../lib/dealFacts';
import { RoundArrow } from '../ui/RoundArrow';
import { DealName, DealPhoto, LockedTerms, RaisedMeter } from './DealParts';

/** A deal as a photo card. Used two across for deals that are closing soon. */
export function DealPlate({ deal }: { deal: CapitalDeal }) {
  const facts = dealFacts(deal, { omitProgress: true });

  return (
    <Link
      to={`/deals/${deal.id}`}
      aria-label={deal.name}
      className="group flex w-full min-w-0 flex-col rounded-pier-lg border border-border bg-card p-2.5 transition-colors duration-150 hover:border-ink/20"
    >
      <DealPhoto deal={deal} sizes="(min-width: 768px) 520px, 100vw" loading="eager" className="aspect-[16/10] rounded-pier-md sm:aspect-[2/1]" />
      <div className="flex flex-1 flex-col gap-2.5 px-3 pb-2.5 pt-[18px]">
        <p className="text-[13.5px] leading-snug text-slate">{dealKind(deal)}</p>
        <h3 className="break-words font-display text-[25px] leading-[1.08] text-ink sm:text-[28px]">
          <DealName name={deal.name} />
        </h3>
        {deal.description ? (
          <p className="line-clamp-3 break-words text-[15px] leading-normal text-body">{deal.description}</p>
        ) : null}
        <RaisedMeter deal={deal} />
        <div className="mt-auto flex items-end justify-between gap-4 pt-3">
          {hasLockedTerms(deal) ? (
            <LockedTerms className="py-2 text-slate" />
          ) : facts.length > 0 ? (
            <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2 font-mono-data">
              {facts.map((fact) => (
                <div key={fact.label} className="text-[13px] leading-snug text-slate">
                  <dt>{fact.label}</dt>
                  <dd className="text-[15.5px] font-medium text-ink">{fact.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="min-w-0 break-words py-2 text-[13.5px] text-slate">{deal.geography}</p>
          )}
          <RoundArrow />
        </div>
      </div>
    </Link>
  );
}
