import { useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { EASE_ENTER, isFinancialPath, MOTION, pageTransitionKey } from '../../lib/motion';

/**
 * Enter-only main-column transition. Exit is intentionally omitted so navigation
 * is never delayed and rapid route changes prioritize the latest destination.
 * Same-route clicks and search-param-only changes do not remount (pathname key).
 * Tabbed pages (/profile/*) share one key, so switching tabs keeps the page
 * mounted and the page animates only its panel.
 */
export function PageTransition({
  children,
  suppressEnter = false,
}: {
  children: React.ReactNode;
  /** Skip entrance (e.g. membership reveal handoff owns the greeting motion). */
  suppressEnter?: boolean;
}) {
  const { pathname } = useLocation();
  const reduce = useReducedMotion();
  const financial = isFinancialPath(pathname);
  const duration = financial ? MOTION.financialPage : MOTION.page;
  const rise = financial ? 4 : 6;

  if (reduce || suppressEnter) {
    return <div className="min-w-0 flex-[1_0_auto]">{children}</div>;
  }

  return (
    <motion.div
      key={pageTransitionKey(pathname)}
      className="min-w-0 flex-[1_0_auto]"
      initial={{ opacity: 0, y: rise }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration, ease: EASE_ENTER }}
    >
      {children}
    </motion.div>
  );
}
