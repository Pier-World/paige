// Option lists and labels for membership applications. The edge function
// (supabase/functions/membership-apply/lib.ts) is the source of truth so the
// joinpier.com form, the server and this admin tracker never drift.
export {
  CHECK_SIZES,
  FUND_NUMBERS,
  FUND_SIZES,
  FUND_STRATEGIES,
  HEARD_FROM,
  INTERESTS,
  INVESTOR_ROLES,
  LP_TYPES,
  STATUSES,
  isGpSide,
  isLpSide,
  labelFor,
  type Option,
} from '../../supabase/functions/membership-apply/lib.ts';

/** Days after which an application is past the 3 to 4 week promise. */
export const OVERDUE_DAYS = 21;

/** Statuses that still need a decision (shown in the default "Open" view). */
export const OPEN_REVIEW_STATUSES = ['new', 'reviewing', 'call', 'approved', 'on_hold'];

export function daysSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000));
}

/** Overdue = still undecided and older than the promise. Invited/declined are never overdue. */
export function isOverdue(status: string, createdAt: string, now = Date.now()): boolean {
  return OPEN_REVIEW_STATUSES.includes(status) && daysSince(createdAt, now) > OVERDUE_DAYS;
}
