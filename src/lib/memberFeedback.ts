/**
 * Member feedback — the quiet "Share feedback" entry point in the side nav.
 *
 * Rows land in public.member_feedback (see supabase/migrations/20261204233000_member_feedback.sql).
 * Members may insert only their own rows; status and triage columns are owned by Pier.
 */

/**
 * What members can give feedback on, in the order shown. The first four mirror
 * Pier's core product areas (side nav + member network); the last two are the
 * kinds of note that cut across areas. Category is optional on submit.
 * Keep ids in sync with the member_feedback_category_valid CHECK constraint.
 */
export const FEEDBACK_CATEGORIES = [
  { id: 'deal_flow', label: 'Deal flow', hint: 'Deals, data rooms, sharing an opportunity' },
  { id: 'gatherings', label: 'Gatherings', hint: 'Dinners, summits, RSVPs' },
  { id: 'network', label: 'Members & intros', hint: 'Finding people, introductions' },
  { id: 'partners', label: 'Partners', hint: 'Partner offers and perks' },
  { id: 'bug', label: 'Something broke', hint: 'An error, or something not working' },
  { id: 'idea', label: 'An idea', hint: 'Something you wish Pier did' },
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]['id'];

export const FEEDBACK_STATUSES = ['new', 'triaged', 'in_progress', 'resolved', 'dismissed'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

/** Toast shown after a successful send. */
export const FEEDBACK_THANKS = 'Thank you. We read every note.';

/** Mirrors the CHECK constraint on member_feedback.message. */
export const FEEDBACK_MESSAGE_MAX = 4000;
export const FEEDBACK_MESSAGE_MIN = 3;

export type FeedbackDraft = {
  message: string;
  category: FeedbackCategory | null;
};

export type FeedbackInsert = {
  user_id: string;
  message: string;
  category: FeedbackCategory | null;
  page: string;
  user_agent: string | null;
};

export function isFeedbackCategory(value: unknown): value is FeedbackCategory {
  return FEEDBACK_CATEGORIES.some((category) => category.id === value);
}

/** Returns an error message for an invalid draft, or null when it can be sent. */
export function validateFeedback(draft: FeedbackDraft): string | null {
  const length = draft.message.trim().length;
  if (length < FEEDBACK_MESSAGE_MIN) return 'Add a few words so we know what to look at.';
  if (length > FEEDBACK_MESSAGE_MAX) {
    return `Keep it under ${FEEDBACK_MESSAGE_MAX.toLocaleString('en-US')} characters.`;
  }
  if (draft.category !== null && !isFeedbackCategory(draft.category)) return 'Pick a category.';
  return null;
}

/**
 * Page context for triage: path plus search, without the hash. Query strings can
 * carry filters ("?tab=past") that matter when reproducing an issue.
 */
export function feedbackPageContext(location: { pathname: string; search?: string }): string {
  const path = location.pathname || '/';
  const search = location.search && location.search !== '?' ? location.search : '';
  return `${path}${search}`.slice(0, 500);
}

export function buildFeedbackInsert(
  draft: FeedbackDraft,
  context: { userId: string; page: string; userAgent?: string | null }
): FeedbackInsert {
  return {
    user_id: context.userId,
    message: draft.message.trim(),
    category: draft.category,
    page: context.page,
    user_agent: context.userAgent ? context.userAgent.slice(0, 500) : null,
  };
}
