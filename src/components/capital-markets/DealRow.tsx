import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { CapitalDeal } from '../../lib/api/capitalMarkets';
import { dealKind } from '../../lib/capitalDeals';
import { dealFacts, hasLockedTerms } from '../../lib/dealFacts';
import { cn } from '../../lib/utils';
import { RoundArrow } from '../ui/RoundArrow';
import { DealName, DealPhoto, LockedTerms } from './DealParts';

function Term({ label, value, className }: { label: string; value: ReactNode; className?: string }) {
  return (
    <div className={cn('text-[13px] leading-snug md:flex md:justify-between md:gap-3 md:py-[7px] md:text-[14px]', className)}>
      <dt className="shrink-0 text-slate">{label}</dt>
      <dd className="min-w-0 break-words text-[15.5px] font-medium text-ink md:text-right md:text-[14px]">{value}</dd>
    </div>
  );
}

/**
 * One deal per row: photo, story, then terms in a column that lines up down the page.
 * On phones it becomes the same photo card as DealPlate, so nothing gets squeezed.
 */
export function DealRow({ deal }: { deal: CapitalDeal }) {
  const locked = hasLockedTerms(deal);
  const facts = dealFacts(deal);
  const hasTerms = locked || facts.length > 0;

  return (
    <Link
      to={`/deals/${deal.id}`}
      aria-label={deal.name}
      className="group flex w-full min-w-0 flex-col rounded-pier-lg border border-border bg-card p-2.5 transition-colors duration-150 hover:border-ink/20 sm:grid sm:grid-cols-[30%_minmax(0,1fr)] md:min-h-[236px] md:grid-cols-[25%_minmax(0,1fr)_206px] xl:grid-cols-[27%_minmax(0,1fr)_256px]"
    >
      <DealPhoto
        deal={deal}
        sizes="(min-width: 640px) 300px, 100vw"
        className="aspect-[16/10] rounded-pier-md sm:row-span-2 sm:aspect-auto sm:min-h-full md:row-span-1"
      />
      <div className="flex min-w-0 flex-col gap-2.5 px-3 pb-2.5 pt-[18px] sm:pl-6 md:justify-center md:px-5 md:py-3.5 xl:pl-7 xl:pr-8">
        <p className="text-[13.5px] leading-snug text-slate">{dealKind(deal)}</p>
        <h3 className="max-w-[24ch] break-words font-display text-[25px] leading-[1.08] text-ink xl:text-[28px]">
          <DealName name={deal.name} />
        </h3>
        {deal.description ? (
          <p className="line-clamp-3 max-w-[60ch] break-words text-[15px] leading-normal text-body">
            {deal.description}
          </p>
        ) : null}
      </div>
      <div className="mt-auto flex min-w-0 items-end justify-between gap-4 px-3 pb-2.5 pt-1.5 font-mono-data sm:pl-6 md:my-2 md:flex-col md:items-stretch md:justify-start md:gap-0 md:border-l md:border-border md:py-1 md:pl-[18px] xl:pl-[26px] xl:pr-4">
        <dl className="flex min-w-0 flex-wrap gap-x-5 gap-y-2 md:block">
          {locked ? (
            <div>
              <dt className="sr-only">Terms</dt>
              <dd className="py-2 text-slate md:py-[7px]">
                <LockedTerms />
              </dd>
            </div>
          ) : (
            facts.map((fact) => <Term key={fact.label} {...fact} />)
          )}
          {deal.geography ? (
            <Term label="Region" value={deal.geography} className={cn(hasTerms && 'hidden md:flex')} />
          ) : null}
        </dl>
        <div className="flex shrink-0 items-center justify-between gap-3 md:mt-auto md:pt-2.5">
          <span className="hidden text-[14.5px] font-medium text-ink md:inline">View details</span>
          <RoundArrow />
        </div>
      </div>
    </Link>
  );
}
