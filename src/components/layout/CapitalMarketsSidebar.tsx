import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { MessageSquare } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { membershipBadgeLabel } from '../../lib/membership';
import { MOTION } from '../../lib/motion';
import { Avatar } from '../ui/Avatar';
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

function TierPill() {
  const { user } = useAuth();
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-ink/15 px-2.5 py-1 text-[12px] font-medium leading-tight text-ink">
      {membershipBadgeLabel(user)}
    </span>
  );
}

function Wordmark({ onNavigate, className }: { onNavigate?: () => void; className: string }) {
  return (
    <Link to="/dashboard" onClick={onNavigate} className="flex min-h-10 items-center">
      <img src="/pier-wordmark.svg" alt="Pier home" width={600} height={186} className={cn('w-auto', className)} />
    </Link>
  );
}

function SidebarContent({
  onNavigate,
  onFeedback,
  feedbackRef,
}: {
  onNavigate?: () => void;
  onFeedback: () => void;
  feedbackRef?: RefObject<HTMLButtonElement>;
}) {
  const { user, signOut } = useAuth();
  const tierLabel = membershipBadgeLabel(user);
  const displayName = getDisplayName(user);
  const initials = getInitials(displayName, user?.email) || 'P';

  const handleSignOut = async () => {
    await signOut();
    onNavigate?.();
  };

  return (
    <div className="flex h-full w-full flex-col border-r border-border bg-parchment">
      <div className="flex items-center justify-between px-[26px] pb-3 pt-4">
        <Wordmark onNavigate={onNavigate} className="h-[19px]" />
        <TierPill />
      </div>

      {/* One scroll area, so the admin block never squeezes the primary nav on short screens. */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <nav className="px-3.5 py-3" aria-label="Primary">
            <ul className="space-y-0.5">
              {NAV_ITEMS.map(({ label, path, icon: Icon }) => (
                  <li key={path}>
                    <NavLink
                      to={path}
                      onClick={onNavigate}
                      onMouseEnter={() => prefetchRoute(path)}
                      onFocus={() => prefetchRoute(path)}
                      className={({ isActive }) =>
                        cn(
                          'group flex h-[46px] items-center gap-3 rounded-pier px-3 text-[15px] transition-colors duration-150',
                          isActive
                            ? 'bg-card font-medium text-ink shadow-nav'
                            : 'text-slate hover:bg-ink/[0.035] hover:text-ink'
                        )
                      }
                    >
                      <Icon aria-hidden className="h-5 w-5 shrink-0 stroke-[1.6]" />
                      <span className="flex-1">{label}</span>
                    </NavLink>
                  </li>
              ))}
            </ul>
        </nav>

        <AdminToolsNav onNavigate={onNavigate} />
      </div>

      <div className="px-3.5 pb-2.5">
        <OrientationWidget onNavigate={onNavigate} />
      </div>

      <div className="px-3.5">
        <button
          ref={feedbackRef}
          type="button"
          onClick={onFeedback}
          aria-haspopup="dialog"
          className="pressable flex h-[46px] w-full items-center gap-3 rounded-pier px-3 text-left text-[15px] text-slate hover:bg-ink/[0.035] hover:text-ink"
        >
          <MessageSquare aria-hidden className="h-5 w-5 shrink-0 stroke-[1.6]" />
          Share feedback
        </button>
      </div>
      <div className="mx-3.5 mt-2 border-t border-border py-2.5">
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

/** The four main pages, in thumb reach on phones and tablets. */
function MobileTabBar() {
  return (
    <nav
      aria-label="Main pages"
      className="mobile-tab-bar fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 mx-auto grid max-w-md grid-cols-4 rounded-pier-lg bg-card/90 p-1.5 shadow-tabs backdrop-blur-xl backdrop-saturate-150"
    >
      {NAV_ITEMS.map(({ path, label, shortLabel, icon: Icon }) => (
        <NavLink
          key={path}
          to={path}
          aria-label={label}
          className={({ isActive }) =>
            cn(
              'pressable flex flex-col items-center gap-1 rounded-pier-md pb-2 pt-[9px] text-[11.5px] leading-tight',
              isActive ? 'bg-ink/[0.06] font-medium text-ink' : 'text-slate'
            )
          }
        >
          <Icon aria-hidden className="h-[21px] w-[21px] stroke-[1.6]" />
          {shortLabel}
        </NavLink>
      ))}
    </nav>
  );
}

export function CapitalMarketsSidebar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  // Held here, not in the drawer: the drawer unmounts as the form opens.
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const feedbackRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const { user } = useAuth();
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
      <aside className="hidden h-full w-[248px] flex-shrink-0 lg:flex">
        <SidebarContent
          onFeedback={openFeedback}
          feedbackRef={feedbackRef}
        />
      </aside>

      <div className="lg:hidden">
        <div className="fixed left-0 right-0 top-[var(--site-banner-h,0px)] z-30 flex h-14 items-center justify-between bg-parchment/90 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] backdrop-blur-xl">
          <Wordmark className="h-[18px]" />
          <div className="flex items-center gap-2.5">
            <TierPill />
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              className="pressable -mr-1 flex h-11 w-11 items-center justify-center rounded-full"
              aria-label="Open menu"
              aria-haspopup="dialog"
              aria-expanded={mobileOpen}
            >
              <Avatar initials={getInitials(getDisplayName(user), user?.email) || 'P'} />
            </button>
          </div>
        </div>

        <MobileTabBar />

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
