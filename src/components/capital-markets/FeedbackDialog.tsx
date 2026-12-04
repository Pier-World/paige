import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  Lightbulb,
  MessageSquare,
  TrendingUp,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ANALYTICS_EVENTS, captureAnalytics, captureException } from '../../lib/analytics';
import { submitMemberFeedback } from '../../lib/api/memberFeedback';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MESSAGE_MAX,
  FEEDBACK_THANKS,
  buildFeedbackInsert,
  feedbackPageContext,
  validateFeedback,
  type FeedbackCategory,
} from '../../lib/memberFeedback';
import { EASE_ENTER, EASE_HOUSE, MOTION } from '../../lib/motion';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';
import { toast } from '../../lib/toast';

/**
 * Three candidate layouts for review:
 * - chips:   topic chips above the message (one screen)
 * - steps:   pick a topic from a list first, then write
 * - compose: message first, topic as a small "About" picker beside Send
 */
export type FeedbackLayout = 'chips' | 'steps' | 'compose';

/** Area categories reuse the side-nav icons so members connect them. */
const CATEGORY_ICONS: Record<FeedbackCategory, LucideIcon> = {
  deal_flow: TrendingUp,
  gatherings: Calendar,
  network: Users,
  partners: Building2,
  bug: AlertTriangle,
  idea: Lightbulb,
};

function categoryLabel(id: FeedbackCategory) {
  return FEEDBACK_CATEGORIES.find((category) => category.id === id)?.label ?? id;
}

/** Matches Tailwind's `sm` breakpoint: below it the form is a bottom tray. */
const DESKTOP_QUERY = '(min-width: 640px)';

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function useIsDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true
  );
}

/**
 * The feedback form: one field and a send button. The page is captured when the
 * form opens and sent with the note for triage, but is not shown to the member.
 * Centered dialog on desktop; full-width slide-up tray on mobile.
 */
export function FeedbackDialog({
  open,
  onClose,
  layout = 'chips',
}: {
  open: boolean;
  onClose: () => void;
  layout?: FeedbackLayout;
}) {
  const { user } = useAuth();
  const location = useLocation();
  const reduce = useReducedMotion();
  const isDesktop = useIsDesktop();
  const titleId = useId();
  const messageId = useId();
  const errorId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<FeedbackCategory | null>(null);
  // Steps layout: show the topic list until a topic is picked (or skipped).
  const [step, setStep] = useState<'topic' | 'write'>('topic');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(() => feedbackPageContext(location));

  useEffect(() => {
    if (!open) return;
    const current = feedbackPageContext(location);
    setPage(current);
    setError(null);
    setStep(category ? 'write' : 'topic');
    captureAnalytics(ANALYTICS_EVENTS.feedbackOpened, { page: current });
    // Only on open: the route can't change underneath a modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => textareaRef.current?.focus(), 40);
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onCloseRef.current();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open && step === 'write') textareaRef.current?.focus();
  }, [open, step]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    const draft = { message, category };
    const invalid = validateFeedback(draft);
    if (invalid) {
      setError(invalid);
      textareaRef.current?.focus();
      return;
    }
    if (!user?.id) {
      setError('Your session has expired. Sign in again to send feedback.');
      return;
    }

    setSending(true);
    setError(null);
    try {
      await submitMemberFeedback(
        buildFeedbackInsert(draft, {
          userId: user.id,
          page,
          userAgent: typeof navigator === 'undefined' ? null : navigator.userAgent,
        })
      );
      captureAnalytics(ANALYTICS_EVENTS.feedbackSubmitted, { page, category, layout });
      setMessage('');
      setCategory(null);
      onClose();
      toast(FEEDBACK_THANKS);
    } catch (err) {
      captureException(err instanceof Error ? err : new Error(String(err)), {
        source: 'member_feedback_submit',
      });
      setError('That didn’t go through. Try again in a moment.');
    } finally {
      setSending(false);
    }
  };

  const panelMotion = isDesktop
    ? { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 4 } }
    : { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } };

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="member-feedback"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/60 backdrop-blur-[2px] sm:items-center sm:px-4"
          onClick={onClose}
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: reduce ? 0 : MOTION.overlay,
            ease: EASE_HOUSE,
            exit: { duration: reduce ? 0 : MOTION.overlayExit },
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={cn(
              'w-full bg-card shadow-modal',
              'rounded-t-[14px] border-t border-border px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3',
              'sm:max-w-md sm:rounded-pier-md sm:border sm:p-7'
            )}
            onClick={(event) => event.stopPropagation()}
            initial={reduce ? false : panelMotion.initial}
            animate={panelMotion.animate}
            exit={reduce ? { opacity: 0 } : panelMotion.exit}
            transition={{
              duration: reduce ? 0 : isDesktop ? MOTION.overlay : 0.32,
              ease: EASE_ENTER,
              exit: { duration: reduce ? 0 : MOTION.overlayExit + 0.06, ease: EASE_HOUSE },
            }}
          >
            {/* Grab handle: a visual cue that this is a tray on mobile. */}
            <div aria-hidden className="mx-auto mb-4 h-1 w-9 rounded-full bg-ink/15 sm:hidden" />

            <div className="mb-4 flex items-center justify-between gap-4">
              <h2
                id={titleId}
                className="font-display text-[26px] leading-none tracking-[-0.02em] text-ink"
              >
                Help shape Pier
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="-mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate transition-colors hover:bg-ink/[0.05] hover:text-ink"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {layout === 'steps' && step === 'topic' ? (
              <TopicList
                onPick={(id) => {
                  setCategory(id);
                  setStep('write');
                }}
                onSkip={() => {
                  setCategory(null);
                  setStep('write');
                }}
              />
            ) : (
              <form onSubmit={handleSubmit} noValidate>
                {layout === 'steps' ? (
                  <button
                    type="button"
                    onClick={() => setStep('topic')}
                    className="-ml-1 mb-3 inline-flex items-center gap-1.5 rounded-pier px-1 py-0.5 text-[13px] text-slate transition-colors hover:text-ink"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    {category ? categoryLabel(category) : 'Choose a topic'}
                  </button>
                ) : null}

                {layout === 'chips' ? (
                  <CategoryChips value={category} onChange={setCategory} />
                ) : null}

                <label htmlFor={messageId} className="sr-only">
                  Your feedback
                </label>
                <textarea
                  id={messageId}
                  ref={textareaRef}
                  value={message}
                  onChange={(event) => {
                    setMessage(event.target.value);
                    if (error) setError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                      void handleSubmit(event);
                    }
                  }}
                  rows={layout === 'compose' ? 6 : 5}
                  maxLength={FEEDBACK_MESSAGE_MAX}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  placeholder="What’s working, what isn’t, what you wish were here…"
                  className={cn(
                    'block w-full resize-none rounded-pier-md border bg-paper px-3.5 py-3 text-[15px] leading-relaxed text-ink placeholder:text-slate/75 focus:outline-none focus:ring-1 sm:text-[14px]',
                    error
                      ? 'border-danger focus:border-danger focus:ring-danger/40'
                      : 'border-border focus:border-ink/40 focus:ring-ink/10'
                  )}
                />

                {error ? (
                  <p id={errorId} role="alert" className="mt-2.5 text-[13px] text-danger">
                    {error}
                  </p>
                ) : null}

                <div
                  className={cn(
                    'mt-4 flex items-center gap-2',
                    layout === 'compose' ? 'justify-between' : 'justify-end'
                  )}
                >
                  {layout === 'compose' ? (
                    <AboutPicker value={category} onChange={setCategory} />
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={onClose}
                      className="hidden sm:inline-flex"
                    >
                      Cancel
                    </Button>
                  )}
                  <Button
                    type="submit"
                    loading={sending}
                    className={layout === 'compose' ? 'shrink-0' : 'w-full sm:w-auto'}
                  >
                    Send
                  </Button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}

function CategoryChips({
  value,
  onChange,
}: {
  value: FeedbackCategory | null;
  onChange: (value: FeedbackCategory | null) => void;
}) {
  return (
    <fieldset className="mb-3.5">
      <legend className="sr-only">Topic (optional)</legend>
      <div className="flex flex-wrap gap-1.5">
        {FEEDBACK_CATEGORIES.map((option) => {
          const selected = value === option.id;
          const Icon = CATEGORY_ICONS[option.id];
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(selected ? null : option.id)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors duration-150',
                selected
                  ? 'border-ink bg-ink text-parchment'
                  : 'border-border text-ink/70 hover:border-ink/30 hover:text-ink'
              )}
            >
              <Icon className={cn('h-3.5 w-3.5 stroke-[1.5]', selected ? 'text-gilt' : 'text-slate')} />
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function TopicList({
  onPick,
  onSkip,
}: {
  onPick: (value: FeedbackCategory) => void;
  onSkip: () => void;
}) {
  return (
    <div>
      <p className="mb-3 text-[14px] text-slate">What’s it about?</p>
      <ul className="-mx-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-2">
        {FEEDBACK_CATEGORIES.map((option) => {
          const Icon = CATEGORY_ICONS[option.id];
          return (
            <li key={option.id}>
              <button
                type="button"
                onClick={() => onPick(option.id)}
                className="group flex w-full items-center gap-3 rounded-pier-md px-2 py-2.5 text-left transition-colors duration-150 hover:bg-ink/[0.04] sm:h-full sm:items-start sm:border sm:border-border sm:p-3 sm:hover:border-ink/25 sm:hover:bg-transparent"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-slate transition-colors group-hover:border-gilt/60 group-hover:text-ink sm:h-7 sm:w-7">
                  <Icon className="h-3.5 w-3.5 stroke-[1.5]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium leading-tight text-ink">
                    {option.label}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-slate">{option.hint}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate/60 sm:hidden" />
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={onSkip}
        className="mt-3 text-[13px] text-slate underline decoration-border underline-offset-4 transition-colors hover:text-ink"
      >
        Something else
      </button>
    </div>
  );
}

function AboutPicker({
  value,
  onChange,
}: {
  value: FeedbackCategory | null;
  onChange: (value: FeedbackCategory | null) => void;
}) {
  const id = useId();
  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="sr-only">
        Topic (optional)
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => onChange((event.target.value || null) as FeedbackCategory | null)}
        className={cn(
          'h-9 max-w-full appearance-none truncate rounded-full border border-border bg-transparent py-0 pl-3.5 pr-8 text-[13px] transition-colors hover:border-ink/30 focus:border-ink/40 focus:outline-none focus:ring-1 focus:ring-ink/10',
          value ? 'text-ink' : 'text-slate'
        )}
      >
        <option value="">About… (optional)</option>
        {FEEDBACK_CATEGORIES.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate" />
    </div>
  );
}

/**
 * Floating feedback button, bottom-right on every member page. Quiet by design:
 * a small outlined pill on desktop, an icon-only circle on mobile.
 */
export function FeedbackLauncher({ layout = 'chips' }: { layout?: FeedbackLayout }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Share feedback"
        aria-haspopup="dialog"
        className={cn(
          'fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-30 flex items-center gap-2 rounded-full border border-border bg-card/90 text-slate shadow-raised backdrop-blur-md transition-colors duration-150 hover:border-ink/25 hover:text-ink',
          'h-11 w-11 justify-center sm:bottom-6 sm:right-6 sm:h-9 sm:w-auto sm:px-3.5'
        )}
      >
        <MessageSquare className="h-4 w-4 stroke-[1.5] sm:h-3.5 sm:w-3.5" />
        <span className="hidden text-[12.5px] sm:inline">Feedback</span>
      </button>
      <FeedbackDialog open={open} onClose={() => setOpen(false)} layout={layout} />
    </>
  );
}
