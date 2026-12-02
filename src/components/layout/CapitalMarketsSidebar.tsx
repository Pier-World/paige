import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Building2,
  Calendar,
  LayoutDashboard,
  Menu,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isPierPlus, membershipBadgeLabel } from '../../lib/membership';
import { cn } from '../../lib/utils';
import type { User as PierUser } from '../../types';
import { AccountMenu } from './AccountMenu';

const navItems = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, pierPlusOnly: false },
  { label: 'Deal Flow', path: '/deals', icon: TrendingUp, pierPlusOnly: false },
  { label: 'Events', path: '/events', icon: Calendar, pierPlusOnly: false },
  { label: 'Partners', path: '/partners', icon: Building2, pierPlusOnly: false },
];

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

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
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
    <div className="flex h-full flex-col border-r border-border bg-paper">
      <div className="border-b border-border px-5 pb-5 pt-6">
        <BrandLockup onNavigate={onNavigate} />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-6" aria-label="Primary">
        <ul className="space-y-0.5">
          {navItems.map(({ label, path, icon: Icon, pierPlusOnly }) => {
            const locked = pierPlusOnly && !pierPlus;
            return (
              <li key={path}>
                <NavLink
                  to={path}
                  onClick={onNavigate}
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
                      {isActive ? (
                        <span
                          aria-hidden
                          className="absolute left-0 top-2.5 bottom-2.5 w-px bg-gilt"
                        />
                      ) : null}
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
      </nav>

      <div className="border-t border-border px-3 py-4">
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
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <>
      <aside className="hidden h-screen w-[252px] flex-shrink-0 lg:flex">
        <SidebarContent />
      </aside>

      <div className="lg:hidden">
        <div className="fixed left-0 right-0 top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-paper px-4">
          <BrandLockup compact />
          <button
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
          <div className="fixed inset-0 z-40 bg-ink/40" onClick={() => setMobileOpen(false)}>
            <aside
              className="h-full w-[280px] max-w-[85vw]"
              onClick={(event) => event.stopPropagation()}
            >
              <SidebarContent onNavigate={() => setMobileOpen(false)} />
            </aside>
          </div>
        ) : null}
      </div>
    </>
  );
}
