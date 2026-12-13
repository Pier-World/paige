import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, Check, Copy, Search, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { supabase } from '../../lib/supabase';
import {
  addNote,
  getPreReadScore,
  listApplications,
  listPlatformMembers,
  listEvents,
  listTeam,
  previewInvite,
  recordFirstCall,
  recordPreReadCheck,
  sendInvite,
  setDeclineReason,
  updateTracker,
  type ApplicationEvent,
  type InvitePreview,
  type InviteResult,
  type MembershipApplication,
  type PlatformMember,
  type PreReadScore,
  type TeamMember,
} from '../../lib/api/membershipApplications';
import {
  DECLINE_REASONS,
  FIRST_CALLS,
  agreement,
  declineReasonLabel,
  firstCallLabel,
  fitScore,
  needsFirstCall,
  scoreRevealed,
  type FirstCall,
} from '../../lib/applicationReview';
import {
  ACTIVITY_LABEL,
  activityBucket,
  isTeamAccount,
  relativeDays,
  sortByActivity,
  summarize,
  type ActivityBucket,
} from '../../lib/activeMembers';
import {
  CHECK_SIZES,
  FUND_NUMBERS,
  FUND_SIZES,
  FUND_STRATEGIES,
  HEARD_FROM,
  INTERESTS,
  INVESTOR_ROLES,
  LP_TYPES,
  OPEN_REVIEW_STATUSES,
  OVERDUE_DAYS,
  STATUSES,
  daysSince,
  isGpSide,
  isLpSide,
  isOverdue,
  labelFor,
} from '../../lib/membershipApplicationOptions';

type View = 'open' | 'all' | string;

const inputClass =
  'w-full rounded-[4px] border border-border bg-surface px-3 py-2 text-[13px] text-ink outline-none transition-colors focus:border-ink/40';
const labelClass = 'mb-1 block text-[11px] font-medium uppercase tracking-[0.08em] text-slate';

const STATUS_TONE: Record<string, string> = {
  new: 'bg-ink text-paper',
  reviewing: 'bg-ink/10 text-ink',
  call: 'bg-ledger/15 text-ledger',
  approved: 'bg-ledger text-paper',
  invited: 'bg-ledger/10 text-ledger',
  declined: 'bg-danger/10 text-danger',
  on_hold: 'bg-slate/15 text-slate',
};

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function roleLine(a: MembershipApplication): string {
  const parts: string[] = [];
  if (isLpSide(a.investor_role)) parts.push(`LP · ${labelFor(LP_TYPES, a.lp_type)}`);
  if (isGpSide(a.investor_role)) parts.push(`GP · ${labelFor(FUND_NUMBERS, a.fund_number)}`);
  if (a.investor_role === 'other') parts.push('Founder / operator');
  return parts.join(' + ') || '—';
}

function otherEmails(a: MembershipApplication): string[] {
  const raw = a.answers?.other_emails;
  return Array.isArray(raw) ? raw.filter((e): e is string => typeof e === 'string') : [];
}

function displayName(a: MembershipApplication): string {
  return [a.first_name, a.last_name].filter(Boolean).join(' ').trim() || a.email;
}

function matches(a: MembershipApplication, q: string): boolean {
  if (!q) return true;
  const hay = [a.first_name, a.last_name, a.email, ...otherEmails(a), a.firm, a.title, a.city, a.referrer_name, ...(a.tags ?? [])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w));
}

export default function ApplicationsAdmin() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [me, setMe] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [apps, setApps] = useState<MembershipApplication[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('open');
  const [search, setSearch] = useState('');
  const [owner, setOwner] = useState<'any' | 'mine' | 'none' | string>('any');
  const [members, setMembers] = useState<PlatformMember[] | null>(null);
  const [membersError, setMembersError] = useState('');
  const activeView = view === 'active';
  const selectedId = params.get('id');

  useEffect(() => {
    async function checkAdmin() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        navigate('/login');
        return;
      }
      const { data: member } = await supabase.from('members').select('role').eq('id', user.id).maybeSingle();
      if (member?.role !== 'admin') {
        navigate('/dashboard');
        return;
      }
      setMe(user.id);
      setCheckingAuth(false);
    }
    checkAdmin();
  }, [navigate]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rows, people] = await Promise.all([listApplications(), listTeam()]);
      setApps(rows);
      setTeam(people);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load applications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (me) reload();
  }, [me, reload]);

  // Accounts load once, the first time the Active members tab is opened.
  useEffect(() => {
    if (!me || !activeView || members !== null) return;
    listPlatformMembers()
      .then((rows) => setMembers(sortByActivity(rows.filter((m) => !isTeamAccount(m)))))
      .catch((err) => {
        setMembers([]);
        setMembersError(err instanceof Error ? err.message : 'Unable to load member accounts.');
      });
  }, [me, activeView, members]);

  const memberStats = useMemo(() => (members ? summarize(members) : null), [members]);

  const replace = (row: MembershipApplication) => setApps((list) => list.map((a) => (a.id === row.id ? row : a)));

  const counts = useMemo(() => {
    const c: Record<string, number> = { open: 0, all: apps.length };
    for (const a of apps) {
      c[a.status] = (c[a.status] ?? 0) + 1;
      if (OPEN_REVIEW_STATUSES.includes(a.status)) c.open += 1;
    }
    return c;
  }, [apps]);

  const stats = useMemo(() => {
    const now = Date.now();
    return {
      open: counts.open,
      week: apps.filter((a) => daysSince(a.created_at, now) < 7).length,
      overdue: apps.filter((a) => isOverdue(a.status, a.created_at, now)).length,
      invited: apps.filter((a) => a.invited_at && daysSince(a.invited_at, now) < 30).length,
    };
  }, [apps, counts.open]);

  const shown = useMemo(
    () =>
      apps.filter((a) => {
        // A search looks across every status, so nobody seems missing just because
        // they sit in Invited, Declined or On hold while the Open view is selected.
        const searching = search.trim() !== '';
        if (!searching && view === 'open' && !OPEN_REVIEW_STATUSES.includes(a.status)) return false;
        if (!searching && view !== 'open' && view !== 'all' && a.status !== view) return false;
        if (owner === 'mine' && a.owner_id !== me) return false;
        if (owner === 'none' && a.owner_id) return false;
        if (!['any', 'mine', 'none'].includes(owner) && a.owner_id !== owner) return false;
        return matches(a, search.trim());
      }),
    [apps, view, owner, me, search],
  );

  const selected = apps.find((a) => a.id === selectedId) ?? null;
  const select = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('id', id);
    else next.delete('id');
    setParams(next, { replace: true });
  };

  const teamName = (id: string | null) => (id ? team.find((t) => t.id === id)?.name ?? 'Former admin' : 'Unassigned');

  async function patch(a: MembershipApplication, change: Parameters<typeof updateTracker>[1]) {
    const before = a;
    replace({ ...a, ...change });
    try {
      replace(await updateTracker(a.id, change));
    } catch (err) {
      replace(before);
      setError(err instanceof Error ? err.message : 'Could not save that change.');
    }
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-parchment px-6 py-12">
        <p className="text-[14px] text-slate">Checking admin permissions...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-parchment px-6 py-8 sm:px-10 lg:px-14">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-6 border-b border-border pb-6 motion-safe:animate-radar-rise">
        <div>
          <p className="eyebrow mb-2">Admin · Membership</p>
          <h1 className="font-display text-[42px] leading-none text-ink">Applications.</h1>
          <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-slate">
            Everyone who applies on joinpier.com. Statuses, owners and notes are for the team only: changing them sends
            nothing. The only step that reaches the applicant is <span className="text-ink">Send pier.vip invite</span>.
          </p>
        </div>
        <Button variant="secondary" onClick={() => navigate('/dashboard')}>
          Back to dashboard
        </Button>
      </header>

      <section className="mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-[4px] border border-border bg-border lg:grid-cols-4">
        {(activeView
          ? [
              { label: 'Accounts on pier.vip', value: memberStats?.accounts ?? '—' },
              {
                label: 'Activated',
                value: memberStats
                  ? `${memberStats.activated} · ${memberStats.accounts ? Math.round((memberStats.activated / memberStats.accounts) * 100) : 0}%`
                  : '—',
              },
              { label: 'Active · 30 days', value: memberStats?.active30 ?? '—' },
              { label: 'Never signed in', value: memberStats?.never ?? '—' },
            ]
          : [
              { label: 'Awaiting a decision', value: stats.open },
              { label: 'Applied · 7 days', value: stats.week },
              { label: `Past ${OVERDUE_DAYS} days`, value: stats.overdue, alert: stats.overdue > 0 },
              { label: 'Invited · 30 days', value: stats.invited },
            ]
        ).map((s: { label: string; value: string | number; alert?: boolean }, i) => (
          <div key={s.label} className="bg-surface px-5 py-4 motion-safe:animate-radar-rise" style={{ animationDelay: `${80 + i * 70}ms` }}>
            <p className="eyebrow mb-1">{s.label}</p>
            <p className={`font-mono-data text-[24px] ${s.alert ? 'text-danger' : 'text-ink'}`}>{loading && !activeView ? '—' : s.value}</p>
          </div>
        ))}
      </section>

      <nav className="mb-5 flex flex-wrap gap-x-6 gap-y-2 border-b border-border" aria-label="Application status">
        {[{ value: 'open', label: 'Open' }, ...STATUSES, { value: 'all', label: 'All' }].map((s) => (
          <button
            key={s.value}
            type="button"
            onClick={() => setView(s.value)}
            className={`-mb-px border-b pb-3 text-[13px] tracking-[0.02em] transition-colors ${
              view === s.value ? 'border-ink font-medium text-ink' : 'border-transparent text-slate hover:text-ink'
            }`}
          >
            {s.label}
            <span className="ml-1.5 font-mono-data text-[11px] text-slate">{counts[s.value] ?? 0}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setView('active')}
          className={`-mb-px ml-auto border-b pb-3 text-[13px] tracking-[0.02em] transition-colors ${
            activeView ? 'border-ink font-medium text-ink' : 'border-transparent text-slate hover:text-ink'
          }`}
        >
          Active members
          {members ? <span className="ml-1.5 font-mono-data text-[11px] text-slate">{members.length}</span> : null}
        </button>
      </nav>

      <div className="mb-5 grid gap-4 sm:grid-cols-[minmax(260px,2fr)_minmax(180px,1fr)]">
        <label className="relative block">
          <span className={labelClass}>Search</span>
          <Search size={14} className="pointer-events-none absolute left-3 top-[31px] text-slate" aria-hidden />
          <input
            className={`${inputClass} pl-8`}
            placeholder={activeView ? 'Name or email' : 'Searches every status: name, email, firm, city, tag'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className={activeView ? 'invisible' : ''} aria-hidden={activeView}>
          <span className={labelClass}>Owner</span>
          <select className={inputClass} value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="any">Anyone</option>
            <option value="mine">Mine</option>
            <option value="none">Unassigned</option>
            {team.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? (
        <p className="mb-4 rounded-[4px] border border-danger/30 bg-danger/5 px-4 py-3 text-[13px] text-danger">{error}</p>
      ) : null}

      {activeView ? (
        <ActiveMembersTable members={members} error={membersError} search={search.trim()} onOpen={(id) => select(id)} />
      ) : (
      <div className="overflow-x-auto rounded-[4px] border border-border bg-surface">
        <table className="w-full min-w-[920px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] uppercase tracking-[0.08em] text-slate">
              <th className="px-4 py-3 font-medium">Applicant</th>
              <th className="px-4 py-3 font-medium">Investor</th>
              <th className="px-4 py-3 font-medium">City</th>
              <th className="px-4 py-3 font-medium">Applied</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Owner</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((a) => {
              const days = daysSince(a.created_at);
              const late = isOverdue(a.status, a.created_at);
              return (
                <tr
                  key={a.id}
                  onClick={() => select(a.id)}
                  className={`cursor-pointer border-b border-border/70 transition-colors last:border-0 hover:bg-ink/[0.025] ${
                    selectedId === a.id ? 'bg-ink/[0.04]' : ''
                  }`}
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">
                      {displayName(a)}
                      {a.tags?.includes('existing_member') ? (
                        <span className="ml-2 rounded-full bg-gilt/15 px-2 py-0.5 text-[10px] uppercase tracking-[0.06em] text-ink">
                          Member
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[12px] text-slate">{[a.title, a.firm].filter(Boolean).join(', ') || a.email}</p>
                  </td>
                  <td className="px-4 py-3 text-ink">{roleLine(a)}</td>
                  <td className="px-4 py-3 text-slate">{a.city ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`font-mono-data ${late ? 'text-danger' : 'text-slate'}`} title={fmtDate(a.created_at)}>
                      {days === 0 ? 'Today' : `${days}d`}
                    </span>
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <select
                      aria-label={`Status for ${a.first_name} ${a.last_name}`}
                      className={`rounded-full border-0 px-3 py-1 text-[12px] font-medium outline-none ${STATUS_TONE[a.status] ?? ''}`}
                      value={a.status}
                      onChange={(e) => patch(a, { status: e.target.value })}
                    >
                      {STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <select
                      aria-label={`Owner for ${a.first_name} ${a.last_name}`}
                      className="max-w-[160px] rounded-[4px] border border-transparent bg-transparent px-1 py-1 text-[12px] text-slate outline-none hover:border-border"
                      value={a.owner_id ?? ''}
                      onChange={(e) => patch(a, { owner_id: e.target.value || null })}
                    >
                      <option value="">Unassigned</option>
                      {team.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-[13px] text-slate">
            {apps.length === 0 ? 'No applications yet.' : 'Nothing matches these filters.'}
          </p>
        ) : null}
        {loading ? <p className="px-4 py-10 text-center text-[13px] text-slate">Loading…</p> : null}
      </div>
      )}

      {selected ? (
        <ApplicationDrawer
          key={selected.id}
          app={selected}
          team={team}
          teamName={teamName}
          onClose={() => select(null)}
          onPatch={(change) => patch(selected, change)}
          onUpdated={replace}
          onError={setError}
          onInvited={() => reload()}
        />
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[132px_1fr] gap-3 py-1.5">
      <dt className="text-[12px] text-slate">{label}</dt>
      <dd className="text-[13px] text-ink">{children || '—'}</dd>
    </div>
  );
}

function eventLine(e: ApplicationEvent, teamName: (id: string | null) => string): string {
  const who = e.actor_id ? teamName(e.actor_id) : null;
  switch (e.kind) {
    case 'submitted':
      return e.body ?? 'Applied on joinpier.com';
    case 'status':
      return `${who ?? 'Someone'} moved it from ${labelFor(STATUSES, e.from_value)} to ${labelFor(STATUSES, e.to_value)}`;
    case 'owner':
      return `${who ?? 'Someone'} set the owner to ${teamName(e.to_value)}`;
    case 'receipt_email':
      return e.to_value === 'sent' ? 'Receipt email sent' : `Receipt email ${e.to_value}`;
    case 'invite':
      return `${who ?? 'Someone'}: ${e.body ?? 'Invite sent'}${e.to_value && e.to_value !== 'sent' ? ` (email ${e.to_value.replace('_', ' ')})` : ''}`;
    case 'pre_read':
      return 'Pre-read updated';
    case 'first_call':
      return `${who ?? 'Someone'} made a first call: ${firstCallLabel(e.to_value)}`;
    case 'pre_read_check':
      return `${who ?? 'Someone'} marked the pre-read ${e.to_value === 'accurate' ? 'accurate' : 'wrong'}${e.body ? `: ${e.body}` : ''}`;
    case 'decline_reason':
      return `${who ?? 'Someone'} set the decline reason: ${declineReasonLabel(e.to_value)}`;
    case 'import':
      return e.body ?? 'Imported from Memberstack';
    default:
      return e.body ?? e.kind;
  }
}

function ApplicationDrawer({
  app,
  team,
  teamName,
  onClose,
  onPatch,
  onUpdated,
  onError,
  onInvited,
}: {
  app: MembershipApplication;
  team: TeamMember[];
  teamName: (id: string | null) => string;
  onClose: () => void;
  onPatch: (change: Partial<Pick<MembershipApplication, 'status' | 'owner_id' | 'tags'>>) => void;
  onUpdated: (row: MembershipApplication) => void;
  onError: (message: string) => void;
  onInvited: () => void;
}) {
  const [events, setEvents] = useState<ApplicationEvent[]>([]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [inviting, setInviting] = useState(false);

  const loadEvents = useCallback(() => {
    listEvents(app.id)
      .then(setEvents)
      .catch(() => setEvents([]));
  }, [app.id]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents, app.updated_at]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !inviting && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, inviting]);

  async function submitNote() {
    if (!note.trim()) return;
    setSaving(true);
    setNoteError('');
    try {
      const row = await addNote(app.id, note.trim());
      setEvents((list) => [...list, row]);
      setNote('');
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Could not save the note.');
    } finally {
      setSaving(false);
    }
  }

  const addTag = () => {
    const t = tagDraft.trim().toLowerCase().replace(/\s+/g, '_');
    if (t && !app.tags.includes(t)) onPatch({ tags: [...app.tags, t] });
    setTagDraft('');
  };

  const pre = app.pre_read;
  const late = isOverdue(app.status, app.created_at);

  async function review(run: () => Promise<MembershipApplication>) {
    try {
      onUpdated(await run());
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save that.');
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-ink/20" onClick={onClose} aria-hidden />
      <aside
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[620px] flex-col border-l border-border bg-parchment shadow-modal motion-safe:animate-drawer-in"
        role="dialog"
        aria-label={`${app.first_name} ${app.last_name}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-7 pb-5 pt-6">
          <div>
            <p className="eyebrow mb-2">
              Applied {fmtDate(app.created_at)} ·{' '}
              <span className={late ? 'text-danger' : ''}>
                {daysSince(app.created_at) === 0 ? 'today' : daysSince(app.created_at) === 1 ? '1 day ago' : `${daysSince(app.created_at)} days ago`}
              </span>
            </p>
            <h2 className="font-display text-[34px] leading-none text-ink">
              {displayName(app)}
            </h2>
            <p className="mt-2 text-[13px] text-slate">{[app.title, app.firm, app.city].filter(Boolean).join(' · ')}</p>
            <div className="mt-3 flex flex-wrap gap-3 text-[13px]">
              <a className="text-ink underline decoration-border underline-offset-4 hover:decoration-ink" href={`mailto:${app.email}`}>
                {app.email}
              </a>
              {app.linkedin_url ? (
                <a
                  className="inline-flex items-center gap-1 text-ink underline decoration-border underline-offset-4 hover:decoration-ink"
                  href={app.linkedin_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  LinkedIn <ArrowUpRight size={12} aria-hidden />
                </a>
              ) : null}
              {app.phone ? <span className="text-slate">{app.phone}</span> : null}
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-slate hover:bg-ink/5 hover:text-ink" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-7 py-6">
          <div className="mb-6 grid grid-cols-2 gap-4">
            <label>
              <span className={labelClass}>Status</span>
              <select className={inputClass} value={app.status} onChange={(e) => onPatch({ status: e.target.value })}>
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={labelClass}>Owner</span>
              <select className={inputClass} value={app.owner_id ?? ''} onChange={(e) => onPatch({ owner_id: e.target.value || null })}>
                <option value="">Unassigned</option>
                {team.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {app.status === 'declined' ? (
            <label className="mb-6 block">
              <span className={labelClass}>Decline reason</span>
              <select
                className={`${inputClass} ${app.decline_reason ? '' : 'border-danger/50'}`}
                value={app.decline_reason ?? ''}
                onChange={(e) => e.target.value && review(() => setDeclineReason(app.id, e.target.value))}
              >
                <option value="" disabled>
                  Pick a reason (needed for the scorecard)
                </option>
                {DECLINE_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <div className="mb-7">
            <span className={labelClass}>Tags</span>
            <div className="flex flex-wrap items-center gap-2">
              {app.tags.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] px-2.5 py-1 text-[12px] text-ink">
                  {t.replace(/_/g, ' ')}
                  <button
                    type="button"
                    className="text-slate hover:text-ink"
                    aria-label={`Remove ${t}`}
                    onClick={() => onPatch({ tags: app.tags.filter((x) => x !== t) })}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              <input
                className="min-w-[120px] flex-1 border-0 border-b border-transparent bg-transparent py-1 text-[12px] text-ink outline-none placeholder:text-slate focus:border-border"
                placeholder="Add a tag"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag();
                  }
                }}
                onBlur={addTag}
              />
            </div>
          </div>

          <FirstCallPanel
            app={app}
            teamName={teamName}
            onCall={(call) => review(() => recordFirstCall(app.id, call))}
          />

          {pre ? (
            <section className="mb-7 rounded-[4px] border border-border bg-surface px-5 py-4">
              <p className="eyebrow mb-2">Pre-read · {app.pre_read_at ? fmtDate(app.pre_read_at) : ''}</p>
              {pre.summary ? <p className="mb-2 text-[13px] leading-relaxed text-ink">{pre.summary}</p> : null}
              <dl>
                {pre.fit ? <Field label="Fit">{pre.fit}</Field> : null}
                {pre.linkedin ? <Field label="LinkedIn">{pre.linkedin}</Field> : null}
                {pre.referrer ? <Field label="Referrer">{pre.referrer}</Field> : null}
                {pre.crm_match ? <Field label="CRM">{pre.crm_match}</Field> : null}
              </dl>
              {pre.flags?.length ? <p className="mt-2 text-[12px] text-danger">{pre.flags.join(' · ')}</p> : null}
              {pre.sources?.length ? (
                <p className="mt-2 flex flex-wrap gap-3 text-[12px]">
                  {pre.sources.map((s) => (
                    <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="text-slate underline underline-offset-4 hover:text-ink">
                      {s.label}
                    </a>
                  ))}
                </p>
              ) : null}
              <PreReadCheck app={app} onCheck={(ok, note) => review(() => recordPreReadCheck(app.id, ok, note))} />
            </section>
          ) : null}

          <section className="mb-7">
            <p className="eyebrow mb-2">What they do</p>
            <dl>
              <Field label="Role">{labelFor(INVESTOR_ROLES, app.investor_role)}</Field>
              {isLpSide(app.investor_role) ? (
                <>
                  <Field label="LP type">{labelFor(LP_TYPES, app.lp_type)}</Field>
                  <Field label="Typical check">{labelFor(CHECK_SIZES, app.check_size)}</Field>
                </>
              ) : null}
              {isGpSide(app.investor_role) ? (
                <>
                  <Field label="Fund">{labelFor(FUND_NUMBERS, app.fund_number)}</Field>
                  <Field label="Strategy">{labelFor(FUND_STRATEGIES, app.fund_strategy)}</Field>
                  <Field label="Target size">{labelFor(FUND_SIZES, app.fund_target_size)}</Field>
                  <Field label="Raising now">{app.raising_now == null ? '' : app.raising_now ? 'Yes' : 'No'}</Field>
                </>
              ) : null}
              <Field label="Interested in">{app.interests.map((i) => labelFor(INTERESTS, i)).join(', ')}</Field>
            </dl>
          </section>

          {app.goals ? (
            <section className="mb-7">
              <p className="eyebrow mb-2">What they want from Pier</p>
              <p className="whitespace-pre-line text-[14px] leading-relaxed text-ink">{app.goals}</p>
            </section>
          ) : null}

          <section className="mb-7">
            <p className="eyebrow mb-2">How they found Pier</p>
            <dl>
              <Field label="Heard from">{labelFor(HEARD_FROM, app.heard_from)}</Field>
              <Field label="Referred by">{app.referrer_name}</Field>
              {Object.entries(app.attribution ?? {}).map(([k, v]) => (
                <Field key={k} label={k.replace(/_/g, ' ')}>
                  {v}
                </Field>
              ))}
              <Field label="Receipt email">{app.receipt_email_status?.replace('_', ' ')}</Field>
            </dl>
          </section>

          <section>
            <p className="eyebrow mb-3">History and notes</p>
            <ol className="relative mb-4 border-l border-border pl-5">
              {events.map((e) => (
                <li key={e.id} className="relative mb-4 last:mb-0">
                  <span
                    className={`absolute -left-[25px] top-[5px] h-[9px] w-[9px] rounded-full border-2 border-parchment ${
                      e.kind === 'note' ? 'bg-gilt' : e.kind === 'invite' ? 'bg-ledger' : 'bg-slate/60'
                    }`}
                    aria-hidden
                  />
                  <p className="text-[11px] text-slate">
                    {fmtDateTime(e.created_at)}
                    {e.kind === 'note' ? ` · ${teamName(e.actor_id)}` : ''}
                  </p>
                  <p className={`text-[13px] leading-relaxed ${e.kind === 'note' ? 'whitespace-pre-line text-ink' : 'text-slate'}`}>
                    {e.kind === 'note' ? e.body : eventLine(e, teamName)}
                  </p>
                </li>
              ))}
            </ol>
            <textarea
              className={`${inputClass} min-h-[84px] resize-y`}
              placeholder="Add a note for the team (call notes, who knows them, next step)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submitNote();
              }}
            />
            {noteError ? <p className="mt-1 text-[12px] text-danger">{noteError}</p> : null}
            <div className="mt-2 flex justify-end">
              <Button variant="secondary" onClick={submitNote} disabled={saving || !note.trim()}>
                {saving ? 'Saving…' : 'Add note'}
              </Button>
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-border bg-surface px-7 py-4">
          <p className="text-[12px] leading-snug text-slate">
            {app.member_id
              ? `Invited ${fmtDate(app.invited_at)} by ${teamName(app.invited_by)}.`
              : 'Creates their pier.vip account and emails the welcome link.'}
          </p>
          <Button onClick={() => setInviting(true)} disabled={app.status === 'declined'}>
            {app.member_id ? 'Send a fresh link' : 'Send pier.vip invite'}
          </Button>
        </div>
      </aside>

      {inviting ? (
        <InviteDialog
          app={app}
          onClose={() => setInviting(false)}
          onDone={() => {
            loadEvents();
            onInvited();
          }}
        />
      ) : null}
    </>
  );
}

function InviteDialog({ app, onClose, onDone }: { app: MembershipApplication; onClose: () => void; onDone: () => void }) {
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [result, setResult] = useState<InviteResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    previewInvite(app.id)
      .then(setPreview)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load the invite.'));
  }, [app.id]);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const res = await sendInvite(app.id);
      setResult(res);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The invite failed.');
    } finally {
      setBusy(false);
    }
  }

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 px-4" role="dialog" aria-modal aria-label="Send pier.vip invite">
      <div className="w-full max-w-[560px] rounded-[6px] border border-border bg-parchment shadow-modal">
        <div className="border-b border-border px-6 py-5">
          <p className="eyebrow mb-1">{result ? 'Done' : 'Check before sending'}</p>
          <h3 className="font-display text-[28px] leading-none text-ink">
            {result ? (result.already_member ? 'Already a member' : 'Invite created') : `Invite ${app.first_name}?`}
          </h3>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-6 py-5 text-[13px] text-ink">
          {error ? <p className="mb-3 rounded-[4px] bg-danger/5 px-3 py-2 text-danger">{error}</p> : null}

          {!result && !preview && !error ? <p className="text-slate">Loading the email…</p> : null}

          {!result && preview ? (
            preview.blocker ? (
              <p className="text-danger">{preview.blocker}</p>
            ) : preview.already_member ? (
              <p>
                {app.email} already has a pier.vip account. Confirming links this application to it and marks it invited. No
                email goes out.
              </p>
            ) : (
              <>
                <p className="mb-3 text-slate">
                  {preview.resend
                    ? 'They were invited before. This makes a new 14-day link and emails it.'
                    : 'This creates their pier.vip account (Standard), fills in what they told us, and emails a 14-day welcome link.'}
                  {!preview.email_configured
                    ? " Email from hello@joinpier.com isn't set up yet, so you'll get the link to send yourself."
                    : ''}
                </p>
                <div className="rounded-[4px] border border-border bg-surface px-4 py-3">
                  <p className="text-[12px] text-slate">To: {preview.to}</p>
                  <p className="mb-2 text-[12px] text-slate">Subject: {preview.subject}</p>
                  <p className="whitespace-pre-line leading-relaxed">{preview.text}</p>
                </div>
              </>
            )
          ) : null}

          {result ? (
            result.already_member ? (
              <p>Linked to their existing account. Nothing was sent.</p>
            ) : (
              <>
                <p className="mb-3">
                  {result.email_status === 'sent'
                    ? `Emailed ${app.email} from hello@joinpier.com.`
                    : result.email_status === 'failed'
                      ? 'The account is ready but the email failed. Send them this link yourself:'
                      : 'The account is ready. Send them this link yourself (it works for 14 days):'}
                </p>
                {result.welcome_url && result.email_status !== 'sent' ? (
                  <div className="flex items-center gap-2 rounded-[4px] border border-border bg-surface px-3 py-2">
                    <code className="flex-1 break-all text-[12px]">{result.welcome_url}</code>
                    <button
                      type="button"
                      onClick={() => copy(result.welcome_url!)}
                      className="rounded-full p-2 text-slate hover:bg-ink/5 hover:text-ink"
                      aria-label="Copy link"
                    >
                      {copied ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  </div>
                ) : null}
              </>
            )
          ) : null}
        </div>

        <div className="flex justify-end gap-3 border-t border-border px-6 py-4">
          {result ? (
            <Button onClick={onClose}>Close</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={confirm} disabled={busy || !preview || Boolean(preview.blocker)}>
                {busy ? 'Working…' : preview?.already_member ? 'Link account' : 'Send invite'}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const CALL_TONE: Record<FirstCall, string> = {
  invite: 'border-ledger/40 text-ledger hover:bg-ledger/10',
  hold: 'border-border text-ink hover:bg-ink/5',
  decline: 'border-danger/30 text-danger hover:bg-danger/5',
};

/**
 * "Call first, then reveal." The reviewer records their own call before the pre-read score is
 * shown, so the score can be graded against an independent judgment. The call is locked once saved
 * and never changes the status.
 */
function FirstCallPanel({
  app,
  teamName,
  onCall,
}: {
  app: MembershipApplication;
  teamName: (id: string | null) => string;
  onCall: (call: FirstCall) => Promise<void>;
}) {
  const [busy, setBusy] = useState<FirstCall | null>(null);
  const [score, setScore] = useState<PreReadScore | null | undefined>(undefined);
  const revealed = scoreRevealed(app);

  useEffect(() => {
    if (!revealed) return;
    let live = true;
    getPreReadScore(app.id)
      .then((s) => live && setScore(s))
      .catch(() => live && setScore(null));
    return () => {
      live = false;
    };
  }, [app.id, revealed]);

  if (needsFirstCall(app)) {
    return (
      <section className="mb-7 rounded-[4px] border border-ink/25 bg-surface px-5 py-4" aria-label="Your first call">
        <p className="eyebrow mb-1">Your first call</p>
        <p className="mb-3 text-[13px] leading-relaxed text-slate">
          Make your own call before you see the pre-read score. It is saved once, changes nothing about the status, and is how
          we check whether the score is any good.
        </p>
        <div className="flex flex-wrap gap-2">
          {FIRST_CALLS.map((c) => (
            <button
              key={c.value}
              type="button"
              disabled={busy !== null}
              onClick={async () => {
                setBusy(c.value);
                await onCall(c.value);
                setBusy(null);
              }}
              className={`rounded-full border px-4 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-50 ${CALL_TONE[c.value]}`}
            >
              {busy === c.value ? 'Saving…' : c.label}
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (!revealed) return null;

  const value = fitScore(score?.score);
  const agree = agreement(app.review_call, score?.predicted_label);
  return (
    <section className="mb-7 rounded-[4px] border border-border bg-surface px-5 py-4" aria-label="Pre-read score">
      <p className="eyebrow mb-2">
        Your first call · {firstCallLabel(app.review_call)} · {teamName(app.review_call_by)}
        {app.review_call_at ? `, ${fmtDate(app.review_call_at)}` : ''}
      </p>
      {score === undefined ? (
        <p className="text-[13px] text-slate">Loading the score…</p>
      ) : score === null ? (
        <p className="text-[13px] text-slate">No pre-read score for this application yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="font-mono-data text-[26px] leading-none text-ink">
              {value ?? '—'}
              <span className="text-[13px] text-slate"> / 5</span>
            </p>
            <p className="text-[13px] text-ink">
              Pre-read predicts <span className="font-medium">{firstCallLabel(score.predicted_label) || '—'}</span>
              {score.confidence ? <span className="text-slate"> · {score.confidence} confidence</span> : null}
            </p>
            {agree !== 'unknown' ? (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-[0.06em] ${
                  agree === 'agree' ? 'bg-ledger/10 text-ledger' : 'bg-gilt/20 text-ink'
                }`}
              >
                {agree === 'agree' ? 'Matches your call' : 'Differs from your call'}
              </span>
            ) : null}
          </div>
          {score.reasoning ? <p className="mt-2 text-[13px] leading-relaxed text-slate">{score.reasoning}</p> : null}
          <p className="mt-2 font-mono-data text-[11px] text-slate">{score.version}</p>
        </>
      )}
    </section>
  );
}

/** One tap: was the pre-read right? A "wrong" mark asks for a short note on what was off. */
function PreReadCheck({ app, onCheck }: { app: MembershipApplication; onCheck: (accurate: boolean, note?: string) => Promise<void> }) {
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState(app.pre_read_check_note ?? '');
  const [busy, setBusy] = useState(false);

  const save = async (accurate: boolean, text?: string) => {
    setBusy(true);
    await onCheck(accurate, text);
    setBusy(false);
    setWriting(false);
  };

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-[12px] transition-colors disabled:opacity-50 ${
      active ? 'border-ink bg-ink text-paper' : 'border-border text-slate hover:border-ink/40 hover:text-ink'
    }`;

  return (
    <div className="mt-4 border-t border-border pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[12px] text-slate">Was this pre-read right?</span>
        <button type="button" disabled={busy} className={chip(app.pre_read_check === 'accurate')} onClick={() => save(true)}>
          Accurate
        </button>
        <button
          type="button"
          disabled={busy}
          className={chip(app.pre_read_check === 'wrong' || writing)}
          onClick={() => setWriting(true)}
        >
          Something's wrong
        </button>
      </div>
      {app.pre_read_check === 'wrong' && app.pre_read_check_note && !writing ? (
        <p className="mt-2 text-[12px] text-slate">{app.pre_read_check_note}</p>
      ) : null}
      {writing ? (
        <div className="mt-2 flex gap-2">
          <input
            className={inputClass}
            placeholder="What was off? (wrong person, firm not found, missed a flag…)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save(false, note)}
            autoFocus
          />
          <Button variant="secondary" onClick={() => save(false, note)} disabled={busy}>
            Save
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const BUCKET_TONE: Record<ActivityBucket, string> = {
  week: 'bg-ledger text-paper',
  month: 'bg-ledger/15 text-ledger',
  quarter: 'bg-ink/10 text-ink',
  older: 'bg-slate/15 text-slate',
  never: 'bg-danger/10 text-danger',
};

/**
 * Everyone with a pier.vip account (not the same as Approved: approved people may not have an
 * account yet), whether they've activated it, and when they were last active.
 */
function ActiveMembersTable({
  members,
  error,
  search,
  onOpen,
}: {
  members: PlatformMember[] | null;
  error: string;
  search: string;
  onOpen: (applicationId: string) => void;
}) {
  const shown = useMemo(() => {
    if (!members) return [];
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return members.filter((m) => {
      const hay = [m.first_name, m.last_name, m.email].filter(Boolean).join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [members, search]);

  return (
    <div className="overflow-x-auto rounded-[4px] border border-border bg-surface">
      {error ? <p className="border-b border-danger/30 bg-danger/5 px-4 py-3 text-[13px] text-danger">{error}</p> : null}
      <table className="w-full min-w-[920px] text-left text-[13px]">
        <thead>
          <tr className="border-b border-border text-[11px] uppercase tracking-[0.08em] text-slate">
            <th className="px-4 py-3 font-medium">Member</th>
            <th className="px-4 py-3 font-medium">Level</th>
            <th className="px-4 py-3 font-medium">Account since</th>
            <th className="px-4 py-3 font-medium">Activated</th>
            <th className="px-4 py-3 font-medium">Last active</th>
            <th className="px-4 py-3 font-medium">Onboarding</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((m) => {
            const bucket = activityBucket(m);
            const name = [m.first_name, m.last_name].filter(Boolean).join(' ').trim() || m.email;
            return (
              <tr
                key={m.member_id}
                onClick={() => m.application_id && onOpen(m.application_id)}
                className={`border-b border-border/70 transition-colors last:border-0 ${
                  m.application_id ? 'cursor-pointer hover:bg-ink/[0.025]' : ''
                }`}
                title={m.application_id ? 'Open their application' : 'No application on file'}
              >
                <td className="px-4 py-3">
                  <p className="font-medium text-ink">{name}</p>
                  <p className="text-[12px] text-slate">{m.email}</p>
                </td>
                <td className="px-4 py-3 text-ink">{m.membership_level ?? '—'}</td>
                <td className="px-4 py-3 font-mono-data text-slate">{fmtDate(m.account_created_at)}</td>
                <td className="px-4 py-3">{m.activated ? <span className="text-ink">Yes</span> : <span className="text-slate">Not yet</span>}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${BUCKET_TONE[bucket]}`}>{ACTIVITY_LABEL[bucket]}</span>
                  {m.last_active_at ? (
                    <span className="ml-2 font-mono-data text-[12px] text-slate" title={new Date(m.last_active_at).toLocaleString()}>
                      {relativeDays(m.last_active_at)}
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 text-slate">{m.onboarding_completed ? 'Done' : m.activated ? 'Started' : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {members === null ? <p className="px-4 py-10 text-center text-[13px] text-slate">Loading accounts…</p> : null}
      {members !== null && shown.length === 0 && !error ? (
        <p className="px-4 py-10 text-center text-[13px] text-slate">{members.length ? 'Nobody matches that search.' : 'No accounts yet.'}</p>
      ) : null}
      <p className="border-t border-border px-4 py-3 text-[12px] text-slate">
        Everyone with a pier.vip account, team excluded. Activated means they have signed in at least once. Last active is their
        latest sign-in or session refresh.
      </p>
    </div>
  );
}
