import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { Menu, MessageSquare, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isPierPlus, membershipBadgeLabel } from '../../lib/membership';
import { LAYOUT_SPRING, MOTION } from '../../lib/motion';
import { cn } from '../../lib/utils';
import type { User as PierUser } from '../../types';
import { AccountMenu } from './AccountMenu';
import { AdminToolsNav } from './AdminToolsNav';
import { NAV_ITEMS } from './navItems';
import { FeedbackDialog } from '../capital-markets/FeedbackDialog';
import { OrientationWidget } from '../capital-markets/OrientationWidget';


function prefetchRoute(path: string) {
  switch (path) {
    case '/dashboard':
      void import('../../pages/capital-markets/DashboardPage');
      break;
    case '/deals':
      void import('../../pages/capital-markets/DealsPage');
      break;
    case '/events':
      void import('../../pages/capital-markets/CapitalMarketsEventsPage');
      break;
    case '/partners':
      void import('../../pages/capital-markets/PartnersPage');
      break;
    default:
      break;
  }
}

function getDisplayName(user: PierUser | null) {
  if (!user) return 'Member';
  const fullName = user.full_name || `${user.first_name || ''} ${user.last_name || ''}`.trim();
  return fullName || user.email || 'Member';
}

function getInitials(name: string, email?: string) {
  const source = name !== 'Member' ? name : email || name;
  return source
    .split(/\s|@/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

function BrandLockup({
  onNavigate,
  compact = false,
}: {
  onNavigate?: () => void;
  compact?: boolean;
}) {
  const { user } = useAuth();
  const tierLabel = membershipBadgeLabel(user);

  return (
    <Link
      to="/dashboard"
      onClick={onNavigate}
      className={cn('flex min-w-0 items-center', compact ? 'gap-2.5' : 'gap-3')}
    >
      <img
        src="/pier-logo-mark.png"
        alt=""
        className={cn(
          'shrink-0 rounded-[3px] object-contain',
          compact ? 'h-7 w-7' : 'h-8 w-8'
        )}
      />
      <span className="min-w-0">
        <span
          className={cn(
            'block font-display leading-none tracking-[-0.03em] text-ink',
            compact ? 'text-[22px]' : 'text-[26px]'
          )}
        >
          Pier
        </span>
        {!compact ? (
          <span className="mt-2 inline-flex items-center gap-2">
            <span className="h-px w-3 bg-gilt" aria-hidden />
            <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate">
              {tierLabel}
            </span>
          </span>
        ) : (
          <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.14em] text-slate">
            {tierLabel}
          </span>
        )}
      </span>
      <span className="sr-only">Pier home</span>
    </Link>
  );
}

function NavHairline({ active, layoutId }: { active: boolean; layoutId: string }) {
  const reduce = useReducedMotion();
  if (!active) return null;
  if (reduce) {
    return <span aria-hidden className="absolute left-0 top-2.5 bottom-2.5 w-px bg-gilt" />;
  }
  return (
    <motion.span
      layoutId={layoutId}
      aria-hidden
      className="absolute left-0 top-2.5 bottom-2.5 w-px bg-gilt"
      transition={{ ...LAYOUT_SPRING, duration: MOTION.navIndicator }}
    />
  );
}

function SidebarContent({
  onNavigate,
  onFeedback,
  feedbackRef,
  hairlineId,
}: {
  onNavigate?: () => void;
  onFeedback: () => void;
  feedbackRef?: RefObject<HTMLButtonElement>;
  hairlineId: string;
}) {
  const { user, signOut } = useAuth();
  const pierPlus = isPierPlus(user);
  const tierLabel = membershipBadgeLabel(user);
  const displayName = getDisplayName(user);
  const initials = getInitials(displayName, user?.email) || 'P';

  const handleSignOut = async () => {
    await signOut();
    onNavigate?.();
  };

  return (
    <div className="flex h-full w-full flex-col border-r border-border bg-paper">
      <div className="border-b border-border px-5 pb-5 pt-6">
        <BrandLockup onNavigate={onNavigate} />
      </div>

      {/* One scroll area, so the admin block never squeezes the primary nav on short screens. */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <nav className="px-3 py-6" aria-label="Primary">
          <LayoutGroup id={hairlineId}>
            <ul className="space-y-0.5">
              {NAV_ITEMS.map(({ label, path, icon: Icon, pierPlusOnly }) => {
                const locked = pierPlusOnly && !pierPlus;
                return (
                  <li key={path}>
                    <NavLink
                      to={path}
                      onClick={onNavigate}
                      onMouseEnter={() => prefetchRoute(path)}
                      onFocus={() => prefetchRoute(path)}
                      className={({ isActive }) =>
                        cn(
                          'group relative flex h-10 items-center gap-3 rounded-pier px-3 text-[14px] transition-colors duration-150',
                          isActive
                            ? 'font-medium text-ink'
                            : locked
                              ? 'text-ink/45 hover:bg-porcelain/60 hover:text-ink'
                              : 'text-ink/70 hover:bg-porcelain/60 hover:text-ink'
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <NavHairline active={isActive} layoutId={`${hairlineId}-mark`} />
                          <Icon
                            className={cn(
                              'h-4 w-4 flex-shrink-0 stroke-[1.25]',
                              isActive ? 'text-ink' : 'text-slate group-hover:text-ink'
                            )}
                          />
                          <span className="flex-1 tracking-[-0.01em]">{label}</span>
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </LayoutGroup>
  </nav>

        <AdminToolsNav onNavigate={onNavigate} />
      </div>

      <div className="px-3 pb-3">
        <OrientationWidget onNavigate={onNavigate} />
      </div>

      <div className="space-y-1 border-t border-border px-3 py-3">
        <button
          ref={feedbackRef}
          type="button"
          onClick={onFeedback}
          aria-haspopup="dialog"
          className="group flex h-10 w-full items-center gap-3 rounded-pier px-3 text-left text-[14px] text-ink/70 pressable hover:bg-porcelain/60 hover:text-ink"
        >
          <MessageSquare className="h-4 w-4 flex-shrink-0 stroke-[1.25] text-slate group-hover:text-ink" />
          <span className="flex-1 tracking-[-0.01em]">Share feedback</span>
        </button>
        <AccountMenu
          displayName={displayName}
          email={user?.email}
          tierLabel={tierLabel}
          initials={initials}
          onSignOut={handleSignOut}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
}

export function CapitalMarketsSidebar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  // Held here, not in the drawer: the drawer unmounts as the form opens.
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const feedbackRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const reduce = useReducedMotion();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const openFeedback = () => {
    setMobileOpen(false);
    setFeedbackOpen(true);
  };

  /** Focus goes back to whichever control led here: the nav item, or the menu button on phones. */
  const closeFeedback = () => {
    setFeedbackOpen(false);
    const desktopTrigger = feedbackRef.current;
    const trigger = desktopTrigger?.offsetParent ? desktopTrigger : menuButtonRef.current;
    trigger?.focus({ preventScroll: true });
  };

  return (
    <>
      <aside className="hidden h-full w-[252px] flex-shrink-0 lg:flex">
        <SidebarContent
          hairlineId="pier-nav-desktop"
          onFeedback={openFeedback}
          feedbackRef={feedbackRef}
        />
      </aside>

      <div className="lg:hidden">
        <div className="fixed left-0 right-0 top-[var(--site-banner-h,0px)] z-30 flex h-14 items-center justify-between border-b border-border bg-paper pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
          <BrandLockup compact />
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            className="flex h-10 w-10 items-center justify-center rounded-pier border border-border text-ink"
            aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {mobileOpen ? (
          <motion.div
            className="fixed inset-0 z-40 bg-ink/40"
            onClick={() => setMobileOpen(false)}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: MOTION.popover }}
          >
            <aside
              className="h-full w-[280px] max-w-[85vw]"
              onClick={(event) => event.stopPropagation()}
            >
              <SidebarContent
                hairlineId="pier-nav-mobile"
                onNavigate={() => setMobileOpen(false)}
                onFeedback={openFeedback}
              />
            </aside>
          </motion.div>
        ) : null}
      </div>

      <FeedbackDialog open={feedbackOpen} onClose={closeFeedback} />
    </>
  );
}
