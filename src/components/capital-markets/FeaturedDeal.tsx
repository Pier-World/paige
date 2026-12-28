import { Link } from 'react-router-dom';
import type { CapitalDeal } from '../../lib/api/capitalMarkets';
import { dealKind } from '../../lib/capitalDeals';
import { dealFacts, hasLockedTerms } from '../../lib/dealFacts';
import { RoundArrow } from '../ui/RoundArrow';
import { DealName, DealPhoto, LockedTerms } from './DealParts';

/** The one deal the dashboard leads with, set over its photo. */
export function FeaturedDeal({ deal }: { deal: CapitalDeal }) {
  const facts = dealFacts(deal);

  return (
    <Link
      to={`/deals/${deal.id}`}
      aria-label={deal.name}
      className="group relative flex min-h-[430px] w-full min-w-0 flex-col justify-end overflow-hidden rounded-pier-lg bg-ink p-[22px] pt-24 text-parchment sm:rounded-pier-xl sm:p-[30px] sm:pt-24 xl:min-h-[440px]"
    >
      <DealPhoto deal={deal} sizes="(min-width: 1024px) 700px, 100vw" loading="eager" className="!absolute inset-0" />
      <span
        aria-hidden
        className="absolute inset-0 bg-gradient-to-b from-ink/5 via-ink/70 via-60% to-ink/90"
      />
      <span className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-ink px-3 py-2 text-[12.5px] font-medium leading-none sm:left-6 sm:top-6">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-sage" />
        {deal.status === 'closing' ? 'Closing soon' : dealKind(deal)}
      </span>
      <div className="relative">
        <h2 className="max-w-[17ch] break-words font-display text-[31px] leading-[1.04] sm:text-[38px]">
          <DealName name={deal.name} />
        </h2>
        {deal.description ? (
          <p className="mt-3 line-clamp-2 max-w-[56ch] text-[15px] leading-normal text-parchment/85">
            {deal.description}
          </p>
        ) : null}
        <div className="mt-[22px] flex items-end justify-between gap-4">
          {hasLockedTerms(deal) ? (
            <LockedTerms className="py-2" />
          ) : facts.length > 0 ? (
            <dl className="flex min-w-0 flex-wrap gap-x-5 gap-y-2 font-mono-data sm:gap-x-[30px]">
              {facts.map((fact) => (
                <div key={fact.label} className="text-[13px] leading-snug text-parchment/75">
                  <dt>{fact.label}</dt>
                  <dd className="text-[15.5px] font-medium text-parchment">{fact.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="py-2 text-[13.5px] text-parchment/75">{deal.geography}</p>
          )}
          <RoundArrow />
        </div>
      </div>
    </Link>
  );
}
