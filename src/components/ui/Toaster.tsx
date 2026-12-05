import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';
import { EASE_ENTER, EASE_HOUSE, MOTION } from '../../lib/motion';
import { useToastStore } from '../../lib/toast';

/** Renders toasts queued with `toast()` from lib/toast. Mount once per layout. */
export function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  const reduce = useReducedMotion();

  return (
    <div
      aria-live="polite"
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[80] flex flex-col items-center gap-2 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:items-end sm:px-6 sm:pb-6"
    >
      <AnimatePresence initial={false}>
        {toasts.map((item) => (
          <motion.div
            key={item.id}
            layout={!reduce}
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{
              duration: reduce ? 0 : MOTION.overlay,
              ease: EASE_ENTER,
              exit: { duration: reduce ? 0 : MOTION.overlayExit, ease: EASE_HOUSE },
            }}
            className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-full bg-ink py-2.5 pl-3 pr-4 text-[13.5px] text-parchment shadow-modal"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gilt/90 text-ink">
              <Check className="h-3 w-3" strokeWidth={2.25} />
            </span>
            {item.message}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
