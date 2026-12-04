import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ANALYTICS_EVENTS, captureAnalytics, captureException } from '../../lib/analytics';
import { submitMemberFeedback } from '../../lib/api/memberFeedback';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MESSAGE_MAX,
  buildFeedbackInsert,
  feedbackPageContext,
  validateFeedback,
  type FeedbackCategory,
} from '../../lib/memberFeedback';
import { EASE_ENTER, EASE_HOUSE, MOTION } from '../../lib/motion';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';

type Phase = 'editing' | 'sending' | 'sent';

/**
 * Short feedback form. The current page is captured when the dialog opens (not
 * when it is sent) so triage sees where the member was when the thought struck.
 */
export function FeedbackDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const location = useLocation();
  const reduce = useReducedMotion();
  const titleId = useId();
  const messageId = useId();
  const errorId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<FeedbackCategory | null>(null);
  const [phase, setPhase] = useState<Phase>('editing');
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(() => feedbackPageContext(location));

  useEffect(() => {
    if (!open) return;
    setPage(feedbackPageContext(location));
    setPhase('editing');
    setError(null);
    captureAnalytics(ANALYTICS_EVENTS.feedbackOpened, { page: feedbackPageContext(location) });
    // Only on open: the route can't change underneath a modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => textareaRef.current?.focus(), 30);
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

  const handleClose = () => {
    if (phase === 'sent') {
      setMessage('');
      setCategory(null);
    }
    onClose();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (phase === 'sending') return;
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

    setPhase('sending');
    setError(null);
    try {
      await submitMemberFeedback(
        buildFeedbackInsert(draft, {
          userId: user.id,
          page,
          userAgent: typeof navigator === 'undefined' ? null : navigator.userAgent,
        })
      );
      captureAnalytics(ANALYTICS_EVENTS.feedbackSubmitted, { page, category });
      setPhase('sent');
    } catch (err) {
      captureException(err instanceof Error ? err : new Error(String(err)), {
        source: 'member_feedback_submit',
      });
      setError('That didn’t go through. Try again in a moment.');
      setPhase('editing');
    }
  };

  const remaining = FEEDBACK_MESSAGE_MAX - message.length;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="member-feedback"
          className="fixed inset-0 z-[70] overflow-y-auto bg-ink/70 backdrop-blur-sm"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: reduce ? 0 : MOTION.overlay,
            ease: EASE_HOUSE,
            exit: { duration: reduce ? 0 : MOTION.overlayExit },
          }}
        >
          <div
            className="flex min-h-full items-end justify-center px-3 py-3 sm:items-center sm:px-4 sm:py-8"
            onClick={handleClose}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="w-full max-w-md rounded-pier-md border border-border bg-card p-6 shadow-modal sm:p-7"
              onClick={(event) => event.stopPropagation()}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{
                duration: reduce ? 0 : MOTION.overlay,
                ease: EASE_ENTER,
                exit: { duration: reduce ? 0 : MOTION.overlayExit, ease: EASE_HOUSE },
              }}
            >
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <p className="eyebrow mb-2 flex items-center gap-2">
                    <span className="h-px w-3 bg-gilt" aria-hidden />
                    Member feedback
                  </p>
                  <h2
                    id={titleId}
                    className="font-display text-[26px] leading-none tracking-[-0.02em] text-ink"
                  >
                    {phase === 'sent' ? 'Received, with thanks' : 'Help shape Pier'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border text-slate transition-colors hover:border-ink/30 hover:text-ink"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {phase === 'sent' ? (
                <div>
                  <div className="flex gap-3 rounded-pier-md border border-border/70 bg-paper px-4 py-4">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-gilt/60 text-gilt">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <p className="text-[14px] leading-relaxed text-ink/80">
                      The Pier team reads every note. If we act on it, you’ll see the change
                      in the platform.
                    </p>
                  </div>
                  <div className="mt-6 flex justify-end">
                    <Button type="button" variant="secondary" onClick={handleClose}>
                      Done
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate>
                  <p className="mb-5 text-[14px] leading-relaxed text-slate">
                    What’s working, what isn’t, what you wish were here. A sentence is plenty.
                  </p>

                  <fieldset className="mb-4">
                    <legend className="sr-only">Category (optional)</legend>
                    <div className="flex flex-wrap gap-1.5">
                      {FEEDBACK_CATEGORIES.map((option) => {
                        const selected = category === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setCategory(selected ? null : option.id)}
                            className={cn(
                              'h-8 rounded-full border px-3 text-[12.5px] transition-colors duration-150',
                              selected
                                ? 'border-ink bg-ink text-parchment'
                                : 'border-border text-ink/70 hover:border-ink/30 hover:text-ink'
                            )}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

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
                    rows={5}
                    maxLength={FEEDBACK_MESSAGE_MAX}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    placeholder="e.g. I’d like to filter deals by check size."
                    className={cn(
                      'block w-full resize-none rounded-pier-md border bg-paper px-3.5 py-3 text-[14px] leading-relaxed text-ink placeholder:text-slate/70 focus:outline-none focus:ring-1',
                      error
                        ? 'border-danger focus:border-danger focus:ring-danger/40'
                        : 'border-border focus:border-ink/40 focus:ring-ink/10'
                    )}
                  />

                  <div className="mt-2 flex items-center justify-between gap-3 text-[11.5px] text-slate">
                    <span className="truncate">
                      Sent from <span className="font-mono-data text-ink/70">{page}</span>
                    </span>
                    {remaining < 400 ? (
                      <span className="font-mono-data shrink-0">{remaining}</span>
                    ) : null}
                  </div>

                  {error ? (
                    <p id={errorId} role="alert" className="mt-3 text-[13px] text-danger">
                      {error}
                    </p>
                  ) : null}

                  <div className="mt-6 flex items-center justify-end gap-2 border-t border-border/60 pt-5">
                    <Button type="button" variant="ghost" onClick={handleClose}>
                      Cancel
                    </Button>
                    <Button type="submit" loading={phase === 'sending'}>
                      Send feedback
                    </Button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}

/** Quiet text link for the bottom of the side nav. Owns its dialog. */
export function FeedbackLink({ onNavigate }: { onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group mt-2 flex w-full items-center gap-2 rounded-pier px-3 py-1.5 text-left text-[12px] text-slate transition-colors duration-150 hover:text-ink"
      >
        <span
          aria-hidden
          className="h-px w-3 bg-border transition-all duration-200 group-hover:w-4 group-hover:bg-gilt"
        />
        Share feedback
      </button>
      <FeedbackDialog
        open={open}
        onClose={() => {
          setOpen(false);
          onNavigate?.();
        }}
      />
    </>
  );
}
