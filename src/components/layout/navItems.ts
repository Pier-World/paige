import { CalendarDays, Gift, Home, PanelsTopLeft, type LucideIcon } from 'lucide-react';

export type NavSection = 'dashboard' | 'deals' | 'events' | 'partners';

export type NavItem = {
  id: NavSection;
  label: string;
  /** Fits under an icon in the phone tab bar. */
  shortLabel: string;
  path: string;
  icon: LucideIcon;
  pierPlusOnly: boolean;
};

/**
 * Single source for primary navigation labels and icons. Page sections that
 * preview another area (e.g. the dashboard's Deal flow and Gatherings blocks)
 * link through here, so paths and names never drift.
 */
export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', path: '/dashboard', icon: Home, pierPlusOnly: false },
  { id: 'deals', label: 'Deal Flow', shortLabel: 'Deals', path: '/deals', icon: PanelsTopLeft, pierPlusOnly: false },
  { id: 'events', label: 'Gatherings', shortLabel: 'Gatherings', path: '/events', icon: CalendarDays, pierPlusOnly: false },
  { id: 'partners', label: 'Member Benefits', shortLabel: 'Benefits', path: '/partners', icon: Gift, pierPlusOnly: false },
];

export function navItem(id: NavSection): NavItem {
  const item = NAV_ITEMS.find((entry) => entry.id === id);
  if (!item) throw new Error(`Unknown nav section: ${id}`);
  return item;
}
