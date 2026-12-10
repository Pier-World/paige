// Review feedback for membership applications: the reviewer's first call, the pre-read
// accuracy check and decline reasons. These are the labels the model scorecard grades the
// nightly pre-read against (supabase/migrations/20261210000000_model_scorecard.sql).

export type FirstCall = 'invite' | 'hold' | 'decline';

export const FIRST_CALLS: { value: FirstCall; label: string }[] = [
  { value: 'invite', label: 'Invite' },
  { value: 'hold', label: 'Hold' },
  { value: 'decline', label: 'Decline' },
];

/** Must match membership_applications_decline_reason_check. */
export const DECLINE_REASONS: { value: string; label: string }[] = [
  { value: 'not_investor', label: 'Not an investor' },
  { value: 'not_individual', label: 'Not an individual' },
  { value: 'off_thesis', label: 'Outside private markets' },
  { value: 'too_early', label: 'Too early' },
  { value: 'duplicate', label: 'Duplicate' },
  { value: 'unverified', label: "Couldn't verify who they are" },
  { value: 'other', label: 'Other' },
];

/** Statuses where a first call still makes sense (no final decision yet). */
const UNDECIDED = ['new', 'reviewing', 'call', 'on_hold'];

/**
 * "Call first, then reveal": ask for a first call only while the application is undecided
 * and nobody has made one. Decided applications never ask, so old rows aren't relabeled by hand.
 */
export function needsFirstCall(app: { status: string; review_call: string | null }): boolean {
  return app.review_call == null && UNDECIDED.includes(app.status);
}

/** The score is revealed only after a first call exists. */
export function scoreRevealed(app: { review_call: string | null }): boolean {
  return app.review_call != null;
}

export type Agreement = 'agree' | 'disagree' | 'unknown';

/** Did the pre-read's predicted decision match the reviewer's first call? */
export function agreement(call: string | null | undefined, predicted: string | null | undefined): Agreement {
  if (!call || !predicted) return 'unknown';
  return call === predicted ? 'agree' : 'disagree';
}

/** Fit score is 1 to 5. Out-of-range or missing values read as null rather than a fake number. */
export function fitScore(raw: unknown): number | null {
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 1 || n > 5) return null;
  return Math.round(n * 10) / 10;
}

export function firstCallLabel(value: string | null | undefined): string {
  return FIRST_CALLS.find((c) => c.value === value)?.label ?? (value ?? '');
}

export function declineReasonLabel(value: string | null | undefined): string {
  return DECLINE_REASONS.find((r) => r.value === value)?.label ?? (value ?? '');
}
