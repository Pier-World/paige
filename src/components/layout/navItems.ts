import { Building2, Calendar, LayoutDashboard, TrendingUp, type LucideIcon } from 'lucide-react';

export type NavSection = 'dashboard' | 'deals' | 'events' | 'partners';

export type NavItem = {
  id: NavSection;
  label: string;
  path: string;
  icon: LucideIcon;
  pierPlusOnly: boolean;
};

/**
 * Single source for primary navigation labels and icons. Page sections that
 * preview another area (e.g. the dashboard's Deal flow and Gatherings blocks)
 * reuse these icons so members build a visual link to the side nav.
 */
export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, pierPlusOnly: false },
  { id: 'deals', label: 'Deal Flow', path: '/deals', icon: TrendingUp, pierPlusOnly: false },
  { id: 'events', label: 'Gatherings', path: '/events', icon: Calendar, pierPlusOnly: false },
  { id: 'partners', label: 'Member Benefits', path: '/partners', icon: Building2, pierPlusOnly: false },
];

export function navItem(id: NavSection): NavItem {
  const item = NAV_ITEMS.find((entry) => entry.id === id);
  if (!item) throw new Error(`Unknown nav section: ${id}`);
  return item;
}
