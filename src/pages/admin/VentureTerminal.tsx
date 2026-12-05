import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Search, X } from 'lucide-react';
import './VentureTerminal.css';
import VentureManagers from './VentureManagers';
import { formatFundSize, listVenturePrograms, secIssuerUrl, type VentureProgramRow } from '../../lib/api/fundRadar';
import { useAdminGate } from '../../lib/useAdminGate';
import {
  EMPTY_FILTERS,
  FOCUS_LABELS,
  FOCUS_RULES,
  REGIONS,
  SIZE_BANDS,
  VINTAGES,
  applyFilters,
  buildMatrix,
  cellKey,
  countBy,
  sortNewest,
  summarize,
  titleCase,
  toVentureFund,
  weeklyCounts,
  type Focus,
  type Region,
  type SizeBand,
  type VentureFilters,
  type VentureFund as VentureFundOf,
  type Vintage,
} from '../../lib/ventureTerminal';

type Tab = 'map' | 'directory' | 'pulse' | 'managers';
type VentureFund = VentureFundOf<VentureProgramRow>;

const CARDS_PER_CELL = 3;
const DIRECTORY_STEP = 120;
const WINDOWS: { label: string; value: number | null }[] = [
  { label: '30D', value: 30 },
  { label: '90D', value: 90 },
  { label: 'All', value: null },
];

const VINTAGE_LABEL = Object.fromEntries(VINTAGES.map((v) => [v.key, v.label])) as Record<Vintage, string>;
const REGION_LABEL = Object.fromEntries(REGIONS.map((r) => [r.key, r.label])) as Record<Region, string>;
const BAND_LABEL = Object.fromEntries(SIZE_BANDS.map((b) => [b.key, b.label])) as Record<SizeBand, string>;

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—';
const fmtDateLong = (iso: string | null) =>
  iso
    ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : '—';

/** Fund names on Form D carry legal suffixes the map has no room for. */
const shortName = (name: string) =>
  titleCase(name)
    .replace(/,?\s+(L\.?\s?P\.?|LLC|Ltd\.?|LLP|SCSp|SCA|S\.?C\.?A\.?|Inc\.?)\s*$/i, '')
    .replace(/,\s*$/, '');

const place = (f: VentureFund) => {
  const city = f.city ? titleCase(f.city) : null;
  const where = f.region === 'international' ? f.state_or_country_description : f.state_or_country;
  return [city, where].filter(Boolean).join(', ') || '—';
};

function bigMoney(n: number): { value: string; unit: string } {
  if (n >= 1e9) return { value: (n / 1e9).toFixed(n >= 1e11 ? 0 : 1), unit: 'B' };
  if (n >= 1e6) return { value: Math.round(n / 1e6).toString(), unit: 'M' };
  return { value: Math.round(n).toLocaleString(), unit: '' };
}

export default function VentureTerminal() {
  const authorized = useAdminGate();
  const [all, setAll] = useState<VentureFund[] | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('map');
  const [filters, setFilters] = useState<VentureFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<VentureFund | null>(null);
  const [directoryLimit, setDirectoryLimit] = useState(DIRECTORY_STEP);

  useEffect(() => {
    if (!authorized) return;
    listVenturePrograms()
      .then((rows) => setAll(rows.map(toVentureFund)))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load venture funds.'));
  }, [authorized]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const visible = useMemo(() => (all ? applyFilters(all, filters) : []), [all, filters]);
  const stats = useMemo(() => summarize(visible), [visible]);
  const matrix = useMemo(() => buildMatrix(visible), [visible]);
  const directory = useMemo(() => sortNewest(visible), [visible]);

  const set = <K extends keyof VentureFilters>(key: K, value: VentureFilters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setDirectoryLimit(DIRECTORY_STEP);
  };
  const openCell = (v: Vintage, r: Region) => {
    setFilters((f) => ({ ...f, vintages: [v], regions: [r] }));
    setDirectoryLimit(DIRECTORY_STEP);
    setTab('directory');
  };
  const scoped = filters.vintages.length > 0 || filters.regions.length > 0 || filters.sizeBands.length > 0 || filters.focus !== null;

  if (!authorized) {
    return (
      <div className="vt flex items-center justify-center">
        <p className="vt-label">Checking access</p>
      </div>
    );
  }

  return (
    <div className="vt">
      <div className="mx-auto max-w-[1480px] px-6 pb-24 pt-6 md:px-10">
        {/* Masthead */}
        <header className="flex items-center justify-between border-b border-[var(--vt-line)] pb-4">
          <div className="flex items-center gap-3">
            <span className="vt-label" style={{ color: 'var(--vt-ink)' }}>
              Pier
            </span>
            <span className="h-3 w-px bg-[var(--vt-line-2)]" />
            <span className="vt-label">Venture Terminal</span>
            <span className="vt-pill ml-2" style={{ color: 'var(--vt-ember)', borderColor: 'var(--vt-ember-dim)' }}>
              Internal
            </span>
          </div>
          <div className="flex items-center gap-5">
            <span className="vt-label hidden md:inline">Source: SEC Form D, checked hourly</span>
            <Link to="/admin/fund-radar" className="vt-label inline-flex items-center gap-1 hover:text-[var(--vt-ink)]">
              All funds in Fund Radar <ArrowUpRight size={12} />
            </Link>
          </div>
        </header>

        {/* Hero */}
        <section className="grid gap-10 pb-10 pt-12 lg:grid-cols-[1.05fr_1fr] lg:items-end">
          <div className="vt-reveal" style={{ '--i': 0 } as CSSProperties}>
            <h1 className="vt-display text-[64px] uppercase md:text-[104px]">
              Funds in
              <br />
              <span className="vt-serif normal-case text-[var(--vt-ember)]" style={{ fontSize: '0.96em', letterSpacing: '-0.02em' }}>
                formation
              </span>
            </h1>
            <p className="mt-6 max-w-[520px] text-[15px] leading-relaxed text-[var(--vt-ink-2)]">
              Every venture fund our radar has picked up, mapped by vintage and region. Deal-by-deal SPVs, feeder wrappers
              and non-venture funds stay in the database and out of this view.
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3">
            <Stat i={1} label="Venture funds" value={stats.funds.toLocaleString()} loading={!all} />
            <Stat i={2} label="Managers raising" value={stats.managers.toLocaleString()} loading={!all} />
            <Stat i={3} label="Target capital" {...money(stats.targetCapital)} loading={!all} />
            <Stat i={4} label="Debut funds" value={stats.debuts.toLocaleString()} accent loading={!all} />
            <Stat i={5} label="Raised so far" {...money(stats.sold)} loading={!all} />
            <Stat i={6} label="Filed, last 30 days" value={stats.last30.toLocaleString()} loading={!all} />
          </dl>
        </section>

        {/* Tabs + filters */}
        <nav className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--vt-line)]">
          <div className="flex gap-8" role="tablist">
            {(['map', 'directory', 'pulse', 'managers'] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className="vt-tab" onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
          <div className={`flex items-center gap-2 pb-3 ${tab === 'managers' ? 'invisible' : ''}`}>
            <span className="vt-label mr-1">First filed</span>
            {WINDOWS.map((w) => (
              <button key={w.label} className="vt-chip" aria-pressed={filters.sinceDays === w.value} onClick={() => set('sinceDays', w.value)}>
                {w.label}
              </button>
            ))}
          </div>
        </nav>

        <div className={`flex flex-wrap items-center gap-3 py-4 ${tab === 'managers' ? 'hidden' : ''}`}>
          <label className="relative min-w-[240px] flex-1 md:max-w-[360px]">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--vt-mute)]" />
            <input
              className="vt-input w-full"
              style={{ paddingLeft: 34 }}
              placeholder="Search fund, manager or city"
              value={filters.search}
              onChange={(e) => set('search', e.target.value)}
            />
          </label>
          <select
            className="vt-select"
            aria-label="Fund size"
            value={filters.sizeBands[0] ?? ''}
            onChange={(e) => set('sizeBands', e.target.value ? [e.target.value as SizeBand] : [])}
          >
            <option value="">Any size</option>
            {SIZE_BANDS.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
          </select>
          <select
            className="vt-select"
            aria-label="Focus"
            value={filters.focus ?? ''}
            onChange={(e) => set('focus', (e.target.value || null) as Focus | 'unknown' | null)}
          >
            <option value="">Any focus</option>
            {FOCUS_RULES.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
            <option value="unknown">Not stated in name</option>
          </select>
          <select
            className="vt-select"
            aria-label="Region"
            value={filters.regions.length === 1 ? filters.regions[0] : ''}
            onChange={(e) => set('regions', e.target.value ? [e.target.value as Region] : [])}
          >
            <option value="">All regions</option>
            {REGIONS.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
          <select
            className="vt-select"
            aria-label="Vintage"
            value={filters.vintages.length === 1 ? filters.vintages[0] : ''}
            onChange={(e) => set('vintages', e.target.value ? [e.target.value as Vintage] : [])}
          >
            <option value="">Every vintage</option>
            {VINTAGES.map((v) => (
              <option key={v.key} value={v.key}>
                {v.label}
              </option>
            ))}
          </select>
          <button className="vt-chip" aria-pressed={!filters.newRaisesOnly} onClick={() => set('newRaisesOnly', !filters.newRaisesOnly)}>
            Include amendments
          </button>
          {(scoped || filters.search) && (
            <button
              className="vt-label inline-flex items-center gap-1 hover:text-[var(--vt-ink)]"
              onClick={() => {
                setFilters((f) => ({ ...EMPTY_FILTERS, sinceDays: f.sinceDays, newRaisesOnly: f.newRaisesOnly }));
                setDirectoryLimit(DIRECTORY_STEP);
              }}
            >
              <X size={12} /> Clear
            </button>
          )}
          <span className="vt-label ml-auto flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="vt-dot" /> Debut
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="vt-dot" data-kind="repeat" /> Repeat manager
            </span>
          </span>
        </div>

        {error && <p className="py-10 text-[14px] text-[var(--vt-ember)]">{error}</p>}
        {!all && !error && tab !== 'managers' && <p className="vt-label py-16">Loading the venture universe</p>}

        {all && tab === 'map' && <MapView matrix={matrix} onOpen={setSelected} onCell={openCell} total={visible.length} />}
        {all && tab === 'directory' && (
          <DirectoryView
            rows={directory}
            limit={directoryLimit}
            onMore={() => setDirectoryLimit((n) => n + DIRECTORY_STEP)}
            onOpen={setSelected}
          />
        )}
        {all && tab === 'pulse' && <PulseView funds={visible} />}
        {tab === 'managers' && <VentureManagers />}
      </div>

      {selected && <FundDrawer fund={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function money(n: number) {
  const { value, unit } = bigMoney(n);
  return { value: `$${value}`, unit };
}

function Stat({ i, label, value, unit, accent, loading }: { i: number; label: string; value: string; unit?: string; accent?: boolean; loading: boolean }) {
  return (
    <div className="vt-reveal border-t border-[var(--vt-line-2)] pt-3" style={{ '--i': i } as CSSProperties}>
      <dt className="vt-label">{label}</dt>
      <dd className="vt-num mt-2 text-[52px] leading-none md:text-[64px]" style={accent ? { color: 'var(--vt-ember)' } : undefined}>
        {loading ? '—' : value}
        {!loading && unit && <span className="ml-0.5 text-[0.5em] text-[var(--vt-mute)]">{unit}</span>}
      </dd>
    </div>
  );
}

/* ------------------------------------------------------------------ Map */

function MapView({
  matrix,
  total,
  onOpen,
  onCell,
}: {
  matrix: Map<string, VentureFund[]>;
  total: number;
  onOpen: (f: VentureFund) => void;
  onCell: (v: Vintage, r: Region) => void;
}) {
  const colTotals = REGIONS.map((r) => VINTAGES.reduce((n, v) => n + (matrix.get(cellKey(v.key, r.key))?.length ?? 0), 0));
  const regions = REGIONS.filter((_, idx) => colTotals[idx] > 0);
  if (!total) return <Empty />;
  const columns = `128px repeat(${regions.length}, minmax(170px, 1fr))`;

  return (
    <div className="vt-scroll overflow-x-auto pb-4">
      <div style={{ display: 'grid', gridTemplateColumns: columns, minWidth: 128 + regions.length * 170 }}>
        <div className="border-b border-[var(--vt-line-2)] pb-3" />
        {regions.map((r) => (
          <div key={r.key} className="border-b border-l border-[var(--vt-line-2)] px-3 pb-3">
            <div className="vt-label" style={{ color: 'var(--vt-ink-2)' }}>
              {r.label}
            </div>
            <div className="vt-num mt-1 text-[28px] leading-none">{colTotals[REGIONS.indexOf(r)]}</div>
          </div>
        ))}

        {VINTAGES.map((v, rowIdx) => {
          const rowTotal = regions.reduce((n, r) => n + (matrix.get(cellKey(v.key, r.key))?.length ?? 0), 0);
          return (
            <Row key={v.key}>
              <div className="border-b border-[var(--vt-line)] py-4 pr-4" title={v.hint}>
                <div className="vt-display text-[34px] uppercase">{v.label}</div>
                <div className="vt-label mt-2">{rowTotal} funds</div>
              </div>
              {regions.map((r, colIdx) => {
                const list = matrix.get(cellKey(v.key, r.key)) ?? [];
                const more = list.length - CARDS_PER_CELL;
                return (
                  <div
                    key={r.key}
                    className="vt-reveal flex flex-col gap-2 border-b border-l border-[var(--vt-line)] p-2.5"
                    style={{ '--i': rowIdx * 2 + colIdx } as CSSProperties}
                  >
                    {list.slice(0, CARDS_PER_CELL).map((f) => (
                      <FundCard key={f.program_key} fund={f} onOpen={onOpen} />
                    ))}
                    {more > 0 && (
                      <button className="vt-label mt-0.5 self-start px-1 py-1 hover:text-[var(--vt-ink)]" onClick={() => onCell(v.key, r.key)}>
                        +{more} more
                      </button>
                    )}
                    {list.length === 0 && <span className="vt-label px-1 py-2 opacity-40">None</span>}
                  </div>
                );
              })}
            </Row>
          );
        })}
      </div>
    </div>
  );
}

const Row = ({ children }: { children: ReactNode }) => <div style={{ display: 'contents' }}>{children}</div>;

function FundCard({ fund, onOpen }: { fund: VentureFund; onOpen: (f: VentureFund) => void }) {
  return (
    <button className="vt-card" data-debut={fund.debut} onClick={() => onOpen(fund)}>
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-[13.5px] font-medium leading-snug text-[var(--vt-ink)]">{shortName(fund.name)}</span>
        <span className="vt-dot mt-1.5 shrink-0" data-kind={fund.debut ? 'debut' : 'repeat'} />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="vt-num text-[20px] leading-none">{fund.target ? formatFundSize(fund.target) : 'Open'}</span>
        <span className="truncate text-[11.5px] text-[var(--vt-mute)]">{fund.city ? titleCase(fund.city) : '—'}</span>
      </div>
      {fund.focus && (
        <div className="mt-2">
          <span className="vt-pill">{FOCUS_LABELS[fund.focus]}</span>
        </div>
      )}
    </button>
  );
}

/* ------------------------------------------------------------------ Directory */

function DirectoryView({
  rows,
  limit,
  onMore,
  onOpen,
}: {
  rows: VentureFund[];
  limit: number;
  onMore: () => void;
  onOpen: (f: VentureFund) => void;
}) {
  if (!rows.length) return <Empty />;
  return (
    <div>
      <div className="vt-scroll overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[var(--vt-line-2)]">
              {['Fund', 'Vintage', 'Target', 'Raised', 'Investors', 'Location', 'Focus', 'First filed', ''].map((h) => (
                <th key={h} className="vt-label py-3 pr-4 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((f) => {
              const pct = f.target && f.amount_sold ? Math.min(1, Number(f.amount_sold) / f.target) : null;
              return (
                <tr key={f.program_key} className="vt-row" onClick={() => onOpen(f)}>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <span className="vt-dot shrink-0" data-kind={f.debut ? 'debut' : 'repeat'} />
                      <div>
                        <div className="text-[14px] font-medium">{shortName(f.name)}</div>
                        {f.manager_firm && <div className="text-[12px] text-[var(--vt-mute)]">{titleCase(f.manager_firm)}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-[13px] text-[var(--vt-ink-2)]">{VINTAGE_LABEL[f.vintage]}</td>
                  <td className="vt-num py-3 pr-4 text-[20px]">{f.target ? formatFundSize(f.target) : <span className="text-[var(--vt-mute)]">Open</span>}</td>
                  <td className="py-3 pr-4">
                    <div className="vt-num text-[17px] text-[var(--vt-ink-2)]">{f.amount_sold ? formatFundSize(f.amount_sold) : '—'}</div>
                    {pct != null && (
                      <div className="mt-1 h-[2px] w-16 bg-[var(--vt-line-2)]">
                        <div className="h-full bg-[var(--vt-ink-2)]" style={{ width: `${pct * 100}%` }} />
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-[13px] text-[var(--vt-ink-2)]">{f.total_investors ?? '—'}</td>
                  <td className="py-3 pr-4 text-[13px] text-[var(--vt-ink-2)]">{place(f)}</td>
                  <td className="py-3 pr-4">{f.focus ? <span className="vt-pill">{FOCUS_LABELS[f.focus]}</span> : <span className="text-[var(--vt-mute)]">—</span>}</td>
                  <td className="py-3 pr-4 font-[var(--vt-mono)] text-[12px] text-[var(--vt-ink-2)]">{fmtDate(f.first_filed_on)}</td>
                  <td className="py-3 text-right">
                    <a
                      href={secIssuerUrl(f.lead_cik)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="vt-label inline-flex items-center gap-1 hover:text-[var(--vt-ink)]"
                    >
                      SEC <ArrowUpRight size={11} />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between py-5">
        <span className="vt-label">
          Showing {Math.min(limit, rows.length).toLocaleString()} of {rows.length.toLocaleString()}
        </span>
        {limit < rows.length && (
          <button className="vt-chip" onClick={onMore}>
            Show more
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Pulse */

function PulseView({ funds }: { funds: VentureFund[] }) {
  const weeks = useMemo(() => weeklyCounts(funds), [funds]);
  const byRegion = useMemo(() => countBy(funds, (f) => f.region), [funds]);
  const byBand = useMemo(() => countBy(funds, (f) => f.sizeBand), [funds]);
  const byFocus = useMemo(() => countBy(funds, (f) => f.focus), [funds]);
  const byVintage = useMemo(() => countBy(funds, (f) => f.vintage), [funds]);
  const focusTagged = [...byFocus.values()].reduce((a, b) => a + b, 0);
  if (!funds.length) return <Empty />;

  return (
    <div className="grid gap-x-12 gap-y-14 py-6 lg:grid-cols-2">
      <section className="lg:col-span-2">
        <ChartHead title="New venture funds per week" note="By the week of the first Form D filing. The ember share is debut funds." />
        <WeeklyBars weeks={weeks} />
      </section>
      <section>
        <ChartHead title="Where they are" note="Form D principal place of business." />
        <HBars rows={REGIONS.map((r) => ({ label: r.label, value: byRegion.get(r.key) ?? 0 }))} total={funds.length} />
      </section>
      <section>
        <ChartHead title="Which fund" note="Fund I includes unnumbered funds with no earlier fund on EDGAR." />
        <HBars rows={VINTAGES.map((v) => ({ label: v.label, value: byVintage.get(v.key) ?? 0 }))} total={funds.length} />
      </section>
      <section>
        <ChartHead title="How big" note="Form D target. Open-ended offerings have no stated target." />
        <HBars rows={SIZE_BANDS.map((b) => ({ label: BAND_LABEL[b.key], value: byBand.get(b.key) ?? 0 }))} total={funds.length} />
      </section>
      <section>
        <ChartHead
          title="Stated focus"
          note={`Read from fund names only, so it covers ${focusTagged} of ${funds.length} funds (${Math.round((focusTagged / funds.length) * 100)}%). Manager calls and the SOTM survey will fill the rest.`}
        />
        <HBars
          rows={FOCUS_RULES.map((r) => ({ label: r.label, value: byFocus.get(r.key) ?? 0 })).sort((a, b) => b.value - a.value)}
          total={focusTagged}
        />
      </section>
    </div>
  );
}

function ChartHead({ title, note }: { title: string; note: string }) {
  return (
    <header className="mb-5 border-t border-[var(--vt-line-2)] pt-3">
      <h2 className="vt-display text-[30px] uppercase">{title}</h2>
      <p className="mt-2 max-w-[560px] text-[13px] leading-relaxed text-[var(--vt-mute)]">{note}</p>
    </header>
  );
}

function WeeklyBars({ weeks }: { weeks: { week: string; total: number; debuts: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...weeks.map((w) => w.total));
  const height = 200;
  return (
    <div className="relative">
      <div className="flex items-end gap-[2px]" style={{ height }} onMouseLeave={() => setHover(null)}>
        {weeks.map((w, idx) => {
          const h = (w.total / max) * (height - 28);
          const dh = w.total ? (w.debuts / w.total) * h : 0;
          return (
            <div
              key={w.week}
              className="relative flex h-full flex-1 cursor-default flex-col justify-end"
              onMouseEnter={() => setHover(idx)}
              aria-label={`Week of ${fmtDateLong(w.week)}: ${w.total} funds, ${w.debuts} debut`}
            >
              {hover === idx && (
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap border border-[var(--vt-line-2)] bg-[var(--vt-bg-raise)] px-2.5 py-1.5 text-[12px]">
                  <div className="vt-label">Week of {fmtDate(w.week)}</div>
                  <div className="mt-0.5">
                    <span className="vt-num text-[18px]">{w.total}</span> funds ·{' '}
                    <span className="text-[var(--vt-ember)]">{w.debuts} debut</span>
                  </div>
                </div>
              )}
              <div
                className="w-full overflow-hidden rounded-t-[4px] transition-opacity"
                style={{ height: Math.max(h, w.total ? 2 : 0), opacity: hover == null || hover === idx ? 1 : 0.45 }}
              >
                <div className="w-full bg-[var(--vt-ink-2)]" style={{ height: h - dh - (dh > 0 ? 2 : 0) }} />
                {dh > 0 && <div className="mt-[2px] w-full bg-[var(--vt-ember)]" style={{ height: dh }} />}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between border-t border-[var(--vt-line-2)] pt-2">
        <span className="vt-label">{weeks[0] ? fmtDateLong(weeks[0].week) : ''}</span>
        <span className="vt-label">{weeks.at(-1) ? fmtDateLong(weeks.at(-1)!.week) : ''}</span>
      </div>
    </div>
  );
}

function HBars({ rows, total }: { rows: { label: string; value: number }[]; total: number }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="group grid grid-cols-[150px_1fr_64px] items-center gap-3" title={`${r.label}: ${r.value}`}>
          <span className="truncate text-[13px] text-[var(--vt-ink-2)] group-hover:text-[var(--vt-ink)]">{r.label}</span>
          <span className="h-[10px] bg-[rgba(236,232,222,0.05)]">
            <span
              className="block h-full rounded-r-[4px] bg-[var(--vt-ink-2)] transition-colors group-hover:bg-[var(--vt-ink)]"
              style={{ width: `${(r.value / max) * 100}%` }}
            />
          </span>
          <span className="text-right">
            <span className="vt-num text-[18px]">{r.value}</span>
            <span className="ml-1.5 text-[11px] text-[var(--vt-mute)]">{total ? Math.round((r.value / total) * 100) : 0}%</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ Drawer */

function FundDrawer({ fund, onClose }: { fund: VentureFund; onClose: () => void }) {
  const facts: [string, ReactNode][] = [
    ['Vintage', VINTAGE_LABEL[fund.vintage]],
    ['Target', fund.target ? formatFundSize(fund.target) : 'Open-ended'],
    ['Raised so far', formatFundSize(fund.amount_sold)],
    ['Investors', fund.total_investors ?? '—'],
    ['Minimum check', formatFundSize(fund.minimum_investment)],
    ['Size band', BAND_LABEL[fund.sizeBand]],
    ['Region', REGION_LABEL[fund.region]],
    ['Location', place(fund)],
    ['First filed', fmtDateLong(fund.first_filed_on)],
    ['Latest filing', fmtDateLong(fund.latest_filed_on)],
    ['Earlier funds found', fund.prior_fund_count ?? 'Not checked yet'],
    ['Stated focus', fund.focus ? FOCUS_LABELS[fund.focus] : 'Not in the name'],
  ];
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={fund.name}>
      <button className="absolute inset-0 bg-black/55" aria-label="Close" onClick={onClose} />
      <aside className="vt-drawer vt-scroll relative h-full w-full max-w-[520px] overflow-y-auto border-l border-[var(--vt-line-2)] bg-[var(--vt-bg-raise)] px-8 py-7">
        <div className="flex items-start justify-between gap-4">
          <span className="vt-label inline-flex items-center gap-2">
            <span className="vt-dot" data-kind={fund.debut ? 'debut' : 'repeat'} />
            {fund.debut ? 'Debut fund' : 'Repeat manager'}
          </span>
          <button onClick={onClose} className="text-[var(--vt-mute)] hover:text-[var(--vt-ink)]" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <h2 className="vt-display mt-5 text-[44px] uppercase leading-[0.92]">{shortName(fund.name)}</h2>
        {fund.manager_firm && <p className="vt-serif mt-3 text-[22px] text-[var(--vt-ink-2)]">{titleCase(fund.manager_firm)}</p>}

        <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5">
          {facts.map(([k, v]) => (
            <div key={k} className="border-t border-[var(--vt-line)] pt-2">
              <dt className="vt-label">{k}</dt>
              <dd className="mt-1 text-[15px]">{v}</dd>
            </div>
          ))}
        </dl>

        {fund.managers?.length > 0 && (
          <section className="mt-8">
            <h3 className="vt-label">People on the filing</h3>
            <ul className="mt-2 space-y-1 text-[14px] text-[var(--vt-ink-2)]">
              {fund.managers.map((m) => (
                <li key={m}>{titleCase(m)}</li>
              ))}
            </ul>
          </section>
        )}

        {(fund.vehicle_names?.length ?? 0) > 1 && (
          <section className="mt-8">
            <h3 className="vt-label">Vehicles in this raise ({fund.vehicle_names!.length})</h3>
            <ul className="mt-2 space-y-1 text-[13px] text-[var(--vt-ink-2)]">
              {fund.vehicle_names!.map((v) => (
                <li key={v}>{titleCase(v)}</li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-10 flex flex-wrap gap-3">
          <a href={secIssuerUrl(fund.lead_cik)} target="_blank" rel="noreferrer" className="vt-chip inline-flex items-center gap-1">
            Form D filings on EDGAR <ArrowUpRight size={12} />
          </a>
          <Link to="/admin/fund-radar" className="vt-chip inline-flex items-center gap-1">
            Review in Fund Radar <ArrowUpRight size={12} />
          </Link>
        </div>
        <p className="mt-8 text-[12px] leading-relaxed text-[var(--vt-mute)]">
          Public data from SEC Form D. Manager-verified details (thesis, check size, team) will appear here once a manager
          confirms them on a call or in the State of the Markets survey.
        </p>
      </aside>
    </div>
  );
}

function Empty() {
  return (
    <div className="py-24 text-center">
      <p className="vt-display text-[40px] uppercase text-[var(--vt-mute)]">Nothing matches</p>
      <p className="mt-3 text-[14px] text-[var(--vt-mute)]">Widen the window or clear a filter.</p>
    </div>
  );
}
