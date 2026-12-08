import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { supabase } from '../../lib/supabase';
import {
  PAGE_SIZE,
  REVIEW_LABELS,
  STRATEGY_LABELS,
  formatFundSize,
  getProgramDetail,
  getRadarSummary,
  listExcluded,
  listNews,
  listPrograms,
  secIssuerUrl,
  updateProgramReview,
  type FundNews,
  type FundProgram,
  type FundStrategy,
  type ProgramFilters,
  type ReviewStatus,
} from '../../lib/api/fundRadar';

type Tab = 'funds' | 'news' | 'excluded';
type Summary = Awaited<ReturnType<typeof getRadarSummary>>;
type Detail = Awaited<ReturnType<typeof getProgramDetail>>;
type ExcludedRow = Awaited<ReturnType<typeof listExcluded>>['rows'][number];

/** Tracked SPVs carry the company they invest in as a `company:<name>` tag. */
const spvCompany = (tags: string[]) => tags.find((t) => t.startsWith('company:'))?.slice('company:'.length) ?? null;

const STRATEGY_FILTERS: FundStrategy[] = ['venture', 'private_equity', 'credit', 'hedge', 'quant', 'fund_of_funds', 'other'];
const SINCE_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'Last 24 hours', value: 1 },
  { label: 'Last 7 days', value: 7 },
  { label: 'Last 30 days', value: 30 },
  { label: 'Last 90 days', value: 90 },
  { label: 'All time', value: null },
];
const SIZE_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'Any size', value: null },
  { label: '$10M+', value: 10e6 },
  { label: '$50M+', value: 50e6 },
  { label: '$100M+', value: 100e6 },
  { label: '$500M+', value: 500e6 },
  { label: '$1B+', value: 1e9 },
];
const EVENT_LABELS: Record<FundNews['event_type'], string> = {
  final_close: 'Final close',
  first_close: 'First close',
  launch: 'Launch',
  raise: 'Raising',
  other: 'Mention',
};

const defaultFilters: ProgramFilters = {
  search: '',
  strategies: [],
  sinceDays: 30,
  minSize: null,
  location: '',
  review: 'open',
  firstTimeOnly: false,
  newRaisesOnly: true,
  sort: 'newest',
};

const inputClass =
  'w-full rounded-[4px] border border-border bg-surface px-3 py-2 text-[13px] text-ink outline-none transition-colors focus:border-ink/40';
const labelClass = 'mb-1 block text-[11px] font-medium uppercase tracking-[0.08em] text-slate';

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

function relativeTime(iso: string | null | undefined) {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

function sizeCell(p: { offering_amount: number | null; offering_indefinite: boolean; amount_sold: number | null }) {
  const target = p.offering_indefinite ? 'Open-ended' : formatFundSize(p.offering_amount);
  const sold = p.amount_sold ? formatFundSize(p.amount_sold) : null;
  return { target, sold };
}

function toRoman(n: number) {
  const map: [number, string][] = [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, r] of map) while (n >= v) { out += r; n -= v; }
  return out;
}

const place = (city: string | null, state: string | null) => [city, state].filter(Boolean).join(', ') || '—';

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function FundRadarAdmin() {
  const navigate = useNavigate();
  const [authorized, setAuthorized] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [tab, setTab] = useState<Tab>('funds');
  const [filters, setFilters] = useState<ProgramFilters>(defaultFilters);
  const debouncedFilters = useDebounced(filters);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [programs, setPrograms] = useState<FundProgram[]>([]);
  const [news, setNews] = useState<FundNews[]>([]);
  const [excluded, setExcluded] = useState<ExcludedRow[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<FundProgram | null>(null);
  const requestId = useRef(0);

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
      setAuthorized(true);
      setCheckingAuth(false);
    }
    checkAdmin();
  }, [navigate]);

  useEffect(() => {
    if (authorized) getRadarSummary().then(setSummary).catch(() => setSummary(null));
  }, [authorized]);

  const load = useCallback(
    async (nextPage: number) => {
      const id = ++requestId.current;
      setLoading(true);
      setError('');
      try {
        if (tab === 'funds') {
          const res = await listPrograms(debouncedFilters, nextPage);
          if (id !== requestId.current) return;
          setPrograms((prev) => (nextPage === 0 ? res.rows : [...prev, ...res.rows]));
          setCount(res.count);
        } else if (tab === 'news') {
          const res = await listNews(debouncedFilters.search, debouncedFilters.sinceDays, nextPage);
          if (id !== requestId.current) return;
          setNews((prev) => (nextPage === 0 ? res.rows : [...prev, ...res.rows]));
          setCount(res.count);
        } else {
          const res = await listExcluded(debouncedFilters.search, debouncedFilters.sinceDays, nextPage);
          if (id !== requestId.current) return;
          setExcluded((prev) => (nextPage === 0 ? res.rows : [...prev, ...res.rows]));
          setCount(res.count);
        }
        setPage(nextPage);
      } catch (err) {
        if (id === requestId.current) setError(err instanceof Error ? err.message : 'Unable to load Fund Radar.');
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [tab, debouncedFilters],
  );

  useEffect(() => {
    if (authorized) load(0);
  }, [authorized, load]);

  const set = <K extends keyof ProgramFilters>(key: K, value: ProgramFilters[K]) => setFilters((f) => ({ ...f, [key]: value }));
  const toggleStrategy = (s: FundStrategy) =>
    set('strategies', filters.strategies.includes(s) ? filters.strategies.filter((x) => x !== s) : [...filters.strategies, s]);

  const shown = tab === 'funds' ? programs.length : tab === 'news' ? news.length : excluded.length;
  const runHealthy = summary?.lastRun && summary.lastRun.status !== 'error' && Date.now() - new Date(summary.lastRun.started_at).getTime() < 2.5 * 3_600_000;

  if (checkingAuth || !authorized) {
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
          <p className="eyebrow mb-2">Admin · Intelligence</p>
          <h1 className="font-display text-[42px] leading-none text-ink">Fund Radar.</h1>
          <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-slate">
            Every new private fund filing with the SEC (Form D) and every public fund announcement, swept hourly. Venture, private
            equity, credit, hedge and quant funds; SPVs and real estate syndications are set aside.
          </p>
        </div>
        <div className="flex flex-col items-end gap-3">
          <p className="flex items-center gap-2 text-[12px] text-slate">
            <span className={`inline-block h-[7px] w-[7px] rounded-full ${runHealthy ? 'bg-ledger' : 'bg-danger'}`} aria-hidden />
            {summary?.lastRun
              ? `Last sweep ${relativeTime(summary.lastRun.started_at)} · ${summary.lastRun.filings_discovered} filings checked${
                  summary.lastRun.backlog ? ` · ${summary.lastRun.backlog} queued` : ''
                }`
              : 'No sweeps yet'}
          </p>
          <Button variant="secondary" onClick={() => navigate('/dashboard')}>
            Back to dashboard
          </Button>
        </div>
      </header>

      <section className="mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-[4px] border border-border bg-border lg:grid-cols-4">
        {[
          { label: 'New funds · 7 days', value: summary ? String(summary.newThisWeek) : '—' },
          { label: 'Targeted · 30 days', value: summary ? formatFundSize(summary.targetThisMonth) : '—' },
          { label: 'Possible first funds · 30 days', value: summary ? String(summary.firstTimeThisMonth) : '—' },
          { label: 'Announcements · 7 days', value: summary ? String(summary.newsThisWeek) : '—' },
        ].map((s, i) => (
          <div
            key={s.label}
            className="bg-surface px-5 py-4 motion-safe:animate-radar-rise"
            style={{ animationDelay: `${80 + i * 70}ms` }}
          >
            <p className="eyebrow mb-1">{s.label}</p>
            <p className="font-mono-data text-[24px] text-ink">{s.value}</p>
          </div>
        ))}
      </section>

      <nav className="mb-5 flex gap-6 border-b border-border" aria-label="Fund Radar sections">
        {(
          [
            ['funds', 'Funds raising'],
            ['news', 'Announcements'],
            ['excluded', 'Set aside'],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              setSelected(null);
            }}
            className={`-mb-px border-b pb-3 text-[13px] tracking-[0.02em] transition-colors ${
              tab === key ? 'border-ink font-medium text-ink' : 'border-transparent text-slate hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="mb-5 grid gap-4 lg:grid-cols-[minmax(260px,1.4fr)_repeat(4,minmax(140px,1fr))]">
        <label className="relative block">
          <span className={labelClass}>Search</span>
          <Search size={14} className="pointer-events-none absolute left-3 top-[31px] text-slate" aria-hidden />
          <input
            className={`${inputClass} pl-8`}
            placeholder={tab === 'news' ? 'Headline or firm' : 'Fund, firm, manager or city'}
            value={filters.search}
            onChange={(e) => set('search', e.target.value)}
          />
        </label>
        <label>
          <span className={labelClass}>Filed</span>
          <select
            className={inputClass}
            value={filters.sinceDays ?? ''}
            onChange={(e) => set('sinceDays', e.target.value ? Number(e.target.value) : null)}
          >
            {SINCE_OPTIONS.map((o) => (
              <option key={o.label} value={o.value ?? ''}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {tab === 'funds' ? (
          <>
            <label>
              <span className={labelClass}>Size</span>
              <select
                className={inputClass}
                value={filters.minSize ?? ''}
                onChange={(e) => set('minSize', e.target.value ? Number(e.target.value) : null)}
              >
                {SIZE_OPTIONS.map((o) => (
                  <option key={o.label} value={o.value ?? ''}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={labelClass}>Location</span>
              <input className={inputClass} placeholder="City or state" value={filters.location} onChange={(e) => set('location', e.target.value)} />
            </label>
            <label>
              <span className={labelClass}>Review</span>
              <select className={inputClass} value={filters.review} onChange={(e) => set('review', e.target.value as ProgramFilters['review'])}>
                <option value="open">Open (not passed)</option>
                <option value="all">All</option>
                {(Object.keys(REVIEW_LABELS) as ReviewStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {REVIEW_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
      </div>

      {tab === 'funds' ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div role="group" aria-label="Strategy" className="flex flex-wrap gap-1">
            <button type="button" className={`chip ${filters.strategies.length === 0 ? 'chip-active' : ''}`} onClick={() => set('strategies', [])}>
              All strategies
            </button>
            {STRATEGY_FILTERS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={filters.strategies.includes(s)}
                className={`chip ${filters.strategies.includes(s) ? 'chip-active' : ''}`}
                onClick={() => toggleStrategy(s)}
              >
                {STRATEGY_LABELS[s]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-5 text-[12px] text-slate">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" className="accent-ink" checked={filters.newRaisesOnly} onChange={(e) => set('newRaisesOnly', e.target.checked)} />
              New raises only
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" className="accent-ink" checked={filters.firstTimeOnly} onChange={(e) => set('firstTimeOnly', e.target.checked)} />
              Possible first funds
            </label>
            <label className="flex items-center gap-2">
              Sort
              <select
                className="rounded-[4px] border border-border bg-surface px-2 py-1 text-[12px] text-ink"
                value={filters.sort}
                onChange={(e) => set('sort', e.target.value as ProgramFilters['sort'])}
              >
                <option value="newest">Newest filing</option>
                <option value="largest">Largest target</option>
                <option value="priority">Radar priority</option>
              </select>
            </label>
          </div>
        </div>
      ) : null}

      {error ? <div className="mb-4 rounded-[4px] border border-danger/30 bg-danger/10 p-3 text-[13px] text-danger">{error}</div> : null}

      <p className="mb-2 text-[12px] text-slate">
        {loading && shown === 0 ? 'Loading…' : `${count.toLocaleString()} ${tab === 'news' ? 'announcements' : tab === 'funds' ? 'fund programs' : 'vehicles'}`}
      </p>

      <div className="overflow-x-auto rounded-[4px] border border-border bg-surface">
        {tab === 'funds' ? (
          <FundsTable rows={programs} onSelect={setSelected} selectedKey={selected?.program_key ?? null} />
        ) : tab === 'news' ? (
          <NewsTable rows={news} />
        ) : (
          <ExcludedTable rows={excluded} />
        )}
        {!loading && shown === 0 ? (
          <p className="px-5 py-10 text-center text-[13px] text-slate">
            {summary?.lastRun ? 'Nothing matches these filters.' : 'The first sweep has not run yet. Funds will appear here after it does.'}
          </p>
        ) : null}
      </div>

      {shown < count ? (
        <div className="mt-5 flex justify-center">
          <Button variant="secondary" disabled={loading} onClick={() => load(page + 1)}>
            {loading ? 'Loading…' : `Show ${Math.min(PAGE_SIZE, count - shown)} more`}
          </Button>
        </div>
      ) : null}

      {selected ? (
        <ProgramDrawer
          program={selected}
          onClose={() => setSelected(null)}
          onReviewSaved={(status, notes) => {
            setPrograms((rows) => rows.map((r) => (r.program_key === selected.program_key ? { ...r, review_status: status, review_notes: notes } : r)));
          }}
        />
      ) : null}
    </div>
  );
}

const th = 'whitespace-nowrap px-4 py-3 text-left text-[11px] font-medium uppercase tracking-[0.08em] text-slate';
const td = 'px-4 py-3 align-top text-[13px] text-ink';

function FundsTable({ rows, onSelect, selectedKey }: { rows: FundProgram[]; onSelect: (p: FundProgram) => void; selectedKey: string | null }) {
  if (!rows.length) return null;
  return (
    <table className="w-full min-w-[980px] border-collapse">
      <thead className="border-b border-border bg-paper/60">
        <tr>
          <th className={th}>Filed</th>
          <th className={th}>Fund</th>
          <th className={th}>Strategy</th>
          <th className={`${th} text-right`}>Target</th>
          <th className={`${th} text-right`}>Raised</th>
          <th className={th}>Location</th>
          <th className={th}>People</th>
          <th className={th}>Review</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const size = sizeCell(p);
          return (
            <tr
              key={p.program_key}
              tabIndex={0}
              onClick={() => onSelect(p)}
              onKeyDown={(e) => (e.key === 'Enter' ? onSelect(p) : undefined)}
              className={`cursor-pointer border-b border-border/70 transition-colors last:border-0 hover:bg-paper/50 focus:bg-paper/60 focus:outline-none ${
                selectedKey === p.program_key ? 'bg-paper/70' : ''
              }`}
            >
              <td className={`${td} whitespace-nowrap font-mono-data text-[12px] text-slate`}>{fmtDate(p.first_filed_on)}</td>
              <td className={td}>
                <p className="font-medium leading-snug">{p.name}</p>
                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate">
                  {p.manager_firm ? <span>{p.manager_firm}</span> : null}
                  {p.vehicle_count > 1 ? <span>{p.vehicle_count} vehicles</span> : null}
                  {p.tags.includes('possible_first_fund') ? <span className="text-olive">Possible first fund</span> : null}
                  {p.tags.includes('pre_first_close') ? <span>Pre first sale</span> : null}
                  {spvCompany(p.tags) ? <span className="text-ink">SPV into {spvCompany(p.tags)}</span> : null}
                  {p.tags.includes('access_wrapper') ? <span>Feeder into another manager's fund</span> : null}
                  {!p.is_new_raise ? <span>Amendment</span> : null}
                </p>
              </td>
              <td className={`${td} whitespace-nowrap`}>{STRATEGY_LABELS[p.strategy]}</td>
              <td className={`${td} whitespace-nowrap text-right font-mono-data`}>{size.target}</td>
              <td className={`${td} whitespace-nowrap text-right font-mono-data text-slate`}>{size.sold ?? '—'}</td>
              <td className={`${td} whitespace-nowrap`}>{place(p.city, p.state_or_country)}</td>
              <td className={`${td} max-w-[220px] text-[12px] text-slate`}>{p.managers.slice(0, 3).join(', ') || '—'}</td>
              <td className={`${td} whitespace-nowrap text-[12px]`}>{REVIEW_LABELS[p.review_status]}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function NewsTable({ rows }: { rows: FundNews[] }) {
  if (!rows.length) return null;
  return (
    <table className="w-full min-w-[760px] border-collapse">
      <thead className="border-b border-border bg-paper/60">
        <tr>
          <th className={th}>Published</th>
          <th className={th}>Headline</th>
          <th className={th}>Type</th>
          <th className={`${th} text-right`}>Size</th>
          <th className={th}>Source</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((n) => (
          <tr key={n.id} className="border-b border-border/70 last:border-0 hover:bg-paper/50">
            <td className={`${td} whitespace-nowrap font-mono-data text-[12px] text-slate`}>{fmtDate(n.published_at ?? n.created_at)}</td>
            <td className={td}>
              <a href={n.url} target="_blank" rel="noreferrer" className="group inline-flex items-start gap-1 hover:underline">
                {n.title}
                <ArrowUpRight size={13} className="mt-[3px] shrink-0 text-slate group-hover:text-ink" aria-hidden />
              </a>
              {n.fund_id ? <p className="mt-1 text-[11px] text-olive">Matched to a Form D filing</p> : null}
            </td>
            <td className={`${td} whitespace-nowrap text-[12px]`}>{EVENT_LABELS[n.event_type]}</td>
            <td className={`${td} whitespace-nowrap text-right font-mono-data`}>{n.amount_usd ? formatFundSize(n.amount_usd) : '—'}</td>
            <td className={`${td} whitespace-nowrap text-[12px] text-slate`}>{n.source}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ExcludedTable({ rows }: { rows: ExcludedRow[] }) {
  if (!rows.length) return null;
  return (
    <table className="w-full min-w-[760px] border-collapse">
      <thead className="border-b border-border bg-paper/60">
        <tr>
          <th className={th}>Filed</th>
          <th className={th}>Vehicle</th>
          <th className={th}>Why it was set aside</th>
          <th className={`${th} text-right`}>Target</th>
          <th className={th}>Location</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-b border-border/70 last:border-0">
            <td className={`${td} whitespace-nowrap font-mono-data text-[12px] text-slate`}>{fmtDate(r.latest_filed_on)}</td>
            <td className={td}>
              <a href={secIssuerUrl(r.cik)} target="_blank" rel="noreferrer" className="hover:underline">
                {r.name}
              </a>
            </td>
            <td className={`${td} text-[12px] text-slate`}>{r.exclusion_reason}</td>
            <td className={`${td} whitespace-nowrap text-right font-mono-data`}>{sizeCell({ ...r, amount_sold: null }).target}</td>
            <td className={`${td} whitespace-nowrap`}>{place(r.city, r.state_or_country)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-[0.08em] text-slate">{label}</dt>
      <dd className="mt-1 text-[13px] text-ink">{children || '—'}</dd>
    </div>
  );
}

function ProgramDrawer({
  program,
  onClose,
  onReviewSaved,
}: {
  program: FundProgram;
  onClose: () => void;
  onReviewSaved: (status: ReviewStatus, notes: string | null) => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<ReviewStatus>(program.review_status);
  const [notes, setNotes] = useState(program.review_notes ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setDetail(null);
    setStatus(program.review_status);
    setNotes(program.review_notes ?? '');
    getProgramDetail(program.program_key)
      .then(setDetail)
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load fund.'));
  }, [program]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const lead = detail?.vehicles.find((v) => v.id === program.lead_fund_id) ?? detail?.vehicles[0];
  const people = useMemo(() => {
    const map = new Map<string, { name: string; isEntity: boolean; roles: Set<string>; note: string | null; where: string }>();
    for (const v of detail?.vehicles ?? []) {
      for (const p of v.related_persons ?? []) {
        const cur = map.get(p.name) ?? { name: p.name, isEntity: p.isEntity, roles: new Set<string>(), note: p.clarification, where: place(p.city, p.state) };
        p.relationships.forEach((r) => cur.roles.add(r));
        map.set(p.name, cur);
      }
    }
    return [...map.values()].sort((a, b) => Number(a.isEntity) - Number(b.isEntity));
  }, [detail]);
  const agents = useMemo(() => {
    const map = new Map<string, { name: string; crd: string | null; states: Set<string> }>();
    for (const v of detail?.vehicles ?? [])
      for (const r of v.sales_recipients ?? []) {
        const cur = map.get(r.name) ?? { name: r.name, crd: r.crd, states: new Set<string>() };
        r.states.forEach((s) => cur.states.add(s));
        map.set(r.name, cur);
      }
    return [...map.values()];
  }, [detail]);

  async function save() {
    setSaving(true);
    setSaved(false);
    try {
      await updateProgramReview(program.program_key, status, notes);
      onReviewSaved(status, notes.trim() || null);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save review.');
    } finally {
      setSaving(false);
    }
  }

  const size = sizeCell(program);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={program.name}>
      <button type="button" className="absolute inset-0 bg-ink/25 motion-safe:animate-fade-in" aria-label="Close" onClick={onClose} />
      <aside className="relative h-full w-full max-w-[640px] overflow-y-auto border-l border-border bg-parchment px-8 py-8 shadow-2xl motion-safe:animate-drawer-in">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow mb-2">
              {STRATEGY_LABELS[program.strategy]}
              {program.form_d_fund_type ? ` · Form D: ${program.form_d_fund_type}` : ''}
            </p>
            <h2 className="font-display text-[32px] leading-[1.05] text-ink">{program.name}</h2>
            {program.manager_firm ? <p className="mt-2 text-[13px] text-slate">{program.manager_firm}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="rounded-[4px] p-1 text-slate hover:text-ink" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <dl className="mb-8 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-border py-5 sm:grid-cols-3">
          <Field label="Target">{size.target}</Field>
          <Field label="Raised so far">{size.sold ?? '—'}</Field>
          <Field label="Investors">{program.total_investors ?? '—'}</Field>
          <Field label="First filed">{fmtDate(program.first_filed_on)}</Field>
          <Field label="Latest filing">{fmtDate(program.latest_filed_on)}</Field>
          <Field label="First sale">{lead?.first_sale_yet_to_occur ? 'Yet to occur' : fmtDate(program.date_of_first_sale)}</Field>
          <Field label="Minimum">{formatFundSize(program.minimum_investment)}</Field>
          <Field label="Location">{place(program.city, program.state_or_country_description ?? program.state_or_country)}</Field>
          <Field label="Fund number">{program.fund_number ? `Fund ${toRoman(program.fund_number)}` : '—'}</Field>
          <Field label="Other funds on EDGAR">
            {program.prior_fund_count === null ? '—' : program.prior_fund_count === 0 ? 'None found' : program.prior_fund_count}
          </Field>
          <Field label="Entity">{[lead?.entity_type, lead?.jurisdiction].filter(Boolean).join(' · ')}</Field>
          <Field label="Formed">{lead?.year_of_inc ?? '—'}</Field>
        </dl>

        {error ? <p className="mb-4 text-[13px] text-danger">{error}</p> : null}
        {!detail && !error ? <p className="text-[13px] text-slate">Loading filings…</p> : null}

        {detail ? (
          <>
            <Section title="People and GP entities">
              {people.length ? (
                <ul className="divide-y divide-border/70">
                  {people.map((p) => (
                    <li key={p.name} className="flex justify-between gap-4 py-2 text-[13px]">
                      <span className={p.isEntity ? 'text-slate' : 'text-ink'}>{p.name}</span>
                      <span className="text-right text-[12px] text-slate">
                        {[...p.roles].join(', ')}
                        {p.note ? <span className="block text-[11px]">{p.note}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-slate">None listed.</p>
              )}
            </Section>

            {detail.vehicles.length > 1 ? (
              <Section title={`Vehicles (${detail.vehicles.length})`}>
                <ul className="divide-y divide-border/70">
                  {detail.vehicles.map((v) => (
                    <li key={v.id} className="flex justify-between gap-4 py-2 text-[13px]">
                      <a href={secIssuerUrl(v.cik)} target="_blank" rel="noreferrer" className="hover:underline">
                        {v.name}
                      </a>
                      <span className="whitespace-nowrap font-mono-data text-[12px] text-slate">
                        {v.vehicle_role.replace('_', ' ')} · {v.offering_indefinite ? 'open-ended' : formatFundSize(v.offering_amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}

            {agents.length ? (
              <Section title="Placement agents">
                <ul className="space-y-1 text-[13px]">
                  {agents.map((a) => (
                    <li key={a.name}>
                      {a.name}
                      {a.crd ? <span className="text-slate"> · CRD {a.crd}</span> : null}
                      {a.states.size ? <span className="text-[12px] text-slate"> · {[...a.states].slice(0, 8).join(', ')}</span> : null}
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}

            {detail.news.length ? (
              <Section title="In the news">
                <ul className="space-y-2 text-[13px]">
                  {detail.news.map((n) => (
                    <li key={n.id}>
                      <a href={n.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {n.title}
                      </a>
                      <span className="text-[12px] text-slate"> · {n.source}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}

            <Section title="Filings">
              <ul className="divide-y divide-border/70">
                {detail.filings.map((f) => (
                  <li key={f.accession} className="flex items-center justify-between gap-4 py-2 text-[13px]">
                    <span className="font-mono-data text-[12px] text-slate">{fmtDate(f.filed_on)}</span>
                    <span className="flex-1">{f.is_amendment ? 'Form D/A (amendment)' : 'Form D (new offering)'}</span>
                    <span className="font-mono-data text-[12px] text-slate">{formatFundSize(f.amount_sold)} sold</span>
                    <a href={f.index_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] hover:underline">
                      SEC <ArrowUpRight size={12} aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
              {lead ? (
                <p className="mt-2 text-[12px] text-slate">
                  {[lead.street, lead.city, lead.state_or_country, lead.zip].filter(Boolean).join(', ')}
                  {lead.phone ? ` · ${lead.phone}` : ''}
                  {lead.exemptions?.length ? ` · Exemptions ${lead.exemptions.join(', ')}` : ''}
                </p>
              ) : null}
            </Section>
          </>
        ) : null}

        <Section title="Pier review">
          <div className="grid gap-3">
            <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as ReviewStatus)}>
              {(Object.keys(REVIEW_LABELS) as ReviewStatus[]).map((k) => (
                <option key={k} value={k}>
                  {REVIEW_LABELS[k]}
                </option>
              ))}
            </select>
            <textarea
              className={`${inputClass} min-h-[90px]`}
              placeholder="Notes for the team (intro paths, fit, next step)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <div className="flex items-center gap-3">
              <Button size="sm" onClick={save} disabled={saving}>
                {saving ? 'Saving…' : 'Save review'}
              </Button>
              {saved ? <span className="text-[12px] text-ledger">Saved</span> : null}
            </div>
          </div>
        </Section>
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-7">
      <h3 className="mb-2 text-[11px] font-medium uppercase tracking-[0.1em] text-slate">{title}</h3>
      {children}
    </section>
  );
}
