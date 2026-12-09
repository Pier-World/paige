/**
 * Internal tools that admins reach from the side nav.
 *
 * To add a tool, append one entry to ADMIN_TOOLS. A `route` tool must live
 * under /admin/ and its <Route> in App.tsx must be wrapped in <AdminRoute>;
 * an `external` tool opens in a new tab. Nothing here is shown to members:
 * `adminToolsFor` returns an empty list for anyone whose members.role is not
 * 'admin', and every /admin/* route checks the same role.
 */

export type AdminToolIcon = 'applications' | 'venture' | 'atlas' | 'radar' | 'deals' | 'new-member';

type AdminToolBase = {
  id: string;
  label: string;
  /** One line shown under the label in the menu. */
  description: string;
  icon: AdminToolIcon;
};

export type AdminTool =
  | (AdminToolBase & { kind: 'route'; path: `/admin/${string}` })
  | (AdminToolBase & { kind: 'external'; url: `https://${string}` });

export const ADMIN_PATH_PREFIX = '/admin/';

export const ADMIN_TOOLS: readonly AdminTool[] = [
  {
    id: 'applications',
    label: 'Applications',
    description: 'Membership application CRM',
    icon: 'applications',
    kind: 'route',
    path: '/admin/applications',
  },
  {
    id: 'venture-terminal',
    label: 'Venture Terminal',
    description: 'Map of active venture managers',
    icon: 'venture',
    kind: 'route',
    path: '/admin/venture',
  },
  {
    id: 'network-atlas',
    label: 'Network Atlas',
    description: 'Match our contacts to a fund',
    icon: 'atlas',
    kind: 'external',
    url: 'https://claude.ai/artifact/Htwbuv6xAvnPuvAAfgYfve',
  },
  {
    id: 'fund-radar',
    label: 'Fund Radar',
    description: 'New funds as they launch',
    icon: 'radar',
    kind: 'route',
    path: '/admin/fund-radar',
  },
  {
    id: 'deal-publishing',
    label: 'Deal publishing',
    description: 'Publish and edit Deal Flow',
    icon: 'deals',
    kind: 'route',
    path: '/admin/deals',
  },
  {
    id: 'new-member',
    label: 'Add a member',
    description: 'Create a pier.vip account by hand',
    icon: 'new-member',
    kind: 'route',
    path: '/admin/members/new',
  },
];

/** True only for a loaded member whose role is exactly 'admin'. */
export function isAdmin(user: { role?: string | null } | null | undefined): boolean {
  return user?.role === 'admin';
}

/** The tools a person may see: all of them for admins, none for anyone else. */
export function adminToolsFor(
  user: { role?: string | null } | null | undefined,
  tools: readonly AdminTool[] = ADMIN_TOOLS
): readonly AdminTool[] {
  return isAdmin(user) ? tools : [];
}

export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith(ADMIN_PATH_PREFIX);
}

export function adminToolHref(tool: AdminTool): string {
  return tool.kind === 'route' ? tool.path : tool.url;
}

/** Problems with a tool list (duplicate ids or links, routes outside /admin/). Empty means valid. */
export function adminToolProblems(tools: readonly AdminTool[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const hrefs = new Set<string>();
  for (const tool of tools) {
    if (ids.has(tool.id)) problems.push(`duplicate id: ${tool.id}`);
    ids.add(tool.id);
    const href = adminToolHref(tool);
    if (hrefs.has(href)) problems.push(`duplicate link: ${href}`);
    hrefs.add(href);
    if (tool.kind === 'route' && !tool.path.startsWith(ADMIN_PATH_PREFIX)) {
      problems.push(`route outside ${ADMIN_PATH_PREFIX}: ${tool.path}`);
    }
    if (tool.kind === 'external' && !/^https:\/\/[^/\s]+/.test(tool.url)) {
      problems.push(`external link must be https: ${tool.url}`);
    }
    if (!tool.label.trim()) problems.push(`missing label: ${tool.id}`);
  }
  return problems;
}
