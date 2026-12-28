import type { DealTermHints } from './dealPreview.ts';
import { formatCurrency, formatDate, hasPublicDealAmount } from './utils.ts';

export type DealFact = { label: string; value: string };

type DealFactsInput = {
  minCommitment: number;
  targetSize: number;
  raisedSize: number;
  allocationSubscribedPercent: number;
  currencyCode: string;
  closeDate: string;
};

/** A close date is a calendar day, so it counts as past only once that whole day is over locally. */
export function isPastCloseDate(closeDate: string, now: Date = new Date()): boolean {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(closeDate);
  if (!day) return false;
  const endOfDay = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]) + 1);
  return now.getTime() >= endOfDay.getTime();
}

/**
 * A close date as members read it. Built from its parts, because `new Date('2026-12-31')` is
 * midnight UTC and prints as December 30 anywhere in the Americas.
 */
export function formatCloseDate(closeDate: string, format: 'short' | 'long' | 'month-day'): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(closeDate);
  if (!day) return closeDate;
  return formatDate(new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])), format);
}

/** How much is raised, when both the amount and the target are known. */
export function dealProgress(deal: DealFactsInput) {
  if (!hasPublicDealAmount(deal.raisedSize) || !hasPublicDealAmount(deal.targetSize)) return null;
  const percent = Math.min(100, Math.max(0, deal.allocationSubscribedPercent));
  if (percent === 0) return null;
  return {
    percent,
    percentLabel: `${Number.isInteger(percent) ? percent : percent.toFixed(1)}%`,
    raised: formatCurrency(deal.raisedSize, deal.currencyCode, true),
    target: formatCurrency(deal.targetSize, deal.currencyCode, true),
  };
}

/** The short terms shown on a listing. Anything the deal doesn't have is left out. */
export function dealFacts(
  deal: DealFactsInput,
  { omitProgress = false, now = new Date() }: { omitProgress?: boolean; now?: Date } = {}
): DealFact[] {
  const facts: DealFact[] = [];
  const money = (amount: number) => formatCurrency(amount, deal.currencyCode, true);
  const progress = dealProgress(deal);

  if (hasPublicDealAmount(deal.minCommitment)) {
    facts.push({ label: 'Minimum', value: money(deal.minCommitment) });
  }
  if (progress) {
    if (!omitProgress) facts.push({ label: 'Raised', value: `${progress.raised} of ${progress.target}` });
  } else if (hasPublicDealAmount(deal.targetSize)) {
    facts.push({ label: 'Target', value: money(deal.targetSize) });
  }
  if (deal.closeDate) {
    facts.push({
      label: isPastCloseDate(deal.closeDate, now) ? 'Closed' : 'Closes',
      value: formatCloseDate(
        deal.closeDate,
        deal.closeDate.startsWith(String(now.getFullYear())) ? 'month-day' : 'short'
      ),
    });
  }
  return facts;
}

/** Whether a Standard preview is hiding any terms worth unlocking. */
export function hasLockedTerms(deal: { termsLocked?: boolean; termHints?: DealTermHints }): boolean {
  return deal.termsLocked === true && Object.values(deal.termHints ?? {}).some(Boolean);
}
