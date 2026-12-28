import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { PROFILE_SECTIONS } from '../../lib/profileSections';
import { LAYOUT_SPRING } from '../../lib/motion';
import { cn } from '../../lib/utils';

/**
 * Profile tabs. The active pill is one shared element that glides between
 * tabs, so a tab change reads as moving within the page, not loading a new one.
 */
export function ProfileSettingsNav() {
  const reduce = useReducedMotion();
  const listRef = useRef<HTMLUListElement>(null);
  const { pathname } = useLocation();

  // On narrow screens the tabs scroll sideways; keep the active one in view.
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !active || list.scrollWidth <= list.clientWidth) return;
    const left = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
    list.scrollTo({ left: Math.max(0, left), behavior: reduce ? 'auto' : 'smooth' });
  }, [pathname, reduce]);

  return (
    <nav aria-label="Profile sections" className="min-w-0 lg:sticky lg:top-8">
      <LayoutGroup id="profile-settings-nav">
        <ul ref={listRef} className="no-scrollbar relative flex gap-1 overflow-x-auto pb-1 lg:block lg:space-y-0.5 lg:overflow-visible lg:pb-0">
          {PROFILE_SECTIONS.map((section) => (
            <li key={section.id} className="shrink-0">
              <NavLink
                to={section.path}
                end
                className={({ isActive }) =>
                  cn(
                    'relative block whitespace-nowrap rounded-full px-4 py-2.5 text-[14px] leading-tight transition-colors duration-200',
                    isActive ? 'text-parchment' : 'text-slate hover:bg-ink/[0.035] hover:text-ink'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <motion.span
                        aria-hidden
                        layoutId={reduce ? undefined : 'profile-nav-active'}
                        className="absolute inset-0 rounded-full bg-ink"
                        transition={LAYOUT_SPRING}
                      />
                    ) : null}
                    <span className="relative">{section.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </LayoutGroup>
    </nav>
  );
}
