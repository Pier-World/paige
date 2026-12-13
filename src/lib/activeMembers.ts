// Active members tab: everyone with a pier.vip account, whether they've activated it, and when
// they were last active. Data comes from the admin-only admin_list_platform_members() RPC.

export interface TeamMember {
  id: string;
  name: string;
}

export interface PlatformMember {
  member_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  role: string | null;
  membership_level: string | null;
  account_created_at: string | null;
  onboarding_completed: boolean;
  activated: boolean;
  last_sign_in_at: string | null;
  last_active_at: string | null;
  application_id: string | null;
  application_status: string | null;
  invited_at: string | null;
}

/** Owners: admins plus @joinpier.com accounts, without test aliases like name+test@. */
export function teamFromMembers(
  rows: {
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
  }[],
): TeamMember[] {
  return rows
    .filter((m) => !(m.email ?? "").split("@")[0].includes("+"))
    .map((m) => ({
      id: m.id,
      name:
        [m.first_name, m.last_name].filter(Boolean).join(" ") ||
        m.email ||
        "Team member",
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Pier's own team accounts are left out of the member list and its counts. */
export function isTeamAccount(
  m: Pick<PlatformMember, "email" | "role">,
): boolean {
  return m.role === "admin" || /@joinpier\.com$/i.test(m.email ?? "");
}

export type ActivityBucket = "week" | "month" | "quarter" | "older" | "never";

const DAY = 86_400_000;

export function activityBucket(
  m: Pick<PlatformMember, "activated" | "last_active_at">,
  now = Date.now(),
): ActivityBucket {
  if (!m.activated || !m.last_active_at) return "never";
  const days = (now - new Date(m.last_active_at).getTime()) / DAY;
  if (days <= 7) return "week";
  if (days <= 30) return "month";
  if (days <= 90) return "quarter";
  return "older";
}

export const ACTIVITY_LABEL: Record<ActivityBucket, string> = {
  week: "Active this week",
  month: "Active this month",
  quarter: "Active in 90 days",
  older: "Quiet 90+ days",
  never: "Never signed in",
};

export interface ActiveSummary {
  accounts: number;
  activated: number;
  active30: number;
  never: number;
}

export function summarize(
  members: PlatformMember[],
  now = Date.now(),
): ActiveSummary {
  let activated = 0;
  let active30 = 0;
  for (const m of members) {
    if (m.activated) activated += 1;
    const b = activityBucket(m, now);
    if (b === "week" || b === "month") active30 += 1;
  }
  return {
    accounts: members.length,
    activated,
    active30,
    never: members.length - activated,
  };
}

/** Most recently active first; people who never signed in last, newest accounts first among them. */
export function sortByActivity(members: PlatformMember[]): PlatformMember[] {
  const t = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);
  return [...members].sort((a, b) => {
    if (a.activated !== b.activated) return a.activated ? -1 : 1;
    if (a.activated) return t(b.last_active_at) - t(a.last_active_at);
    return t(b.account_created_at) - t(a.account_created_at);
  });
}

export function relativeDays(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const days = Math.floor((now - new Date(iso).getTime()) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  const months = Math.round(days / 30);
  return `${months} months ago`;
}
