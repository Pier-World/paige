import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import {
  FIRM_PAGE_SIZE,
  VENTURE_SOURCE_LABELS,
  formatFundSize,
  getVentureFirmDetail,
  getVentureUniverseCounts,
  listVentureFirms,
  secIssuerUrl,
  type VentureFirm,
  type VentureFirmFilters,
  type VentureSource,
} from '../../lib/api/fundRadar';
import { titleCase } from '../../lib/ventureTerminal';

type Counts = Awaited<ReturnType<typeof getVentureUniverseCounts>>;
type Detail = Awaited<ReturnType<typeof getVentureFirmDetail>>;

const SOURCES = Object.keys(VENTURE_SOURCE_LABELS) as VentureSource[];
const SHORT_SOURCE: Record<VentureSource, string> = {
  sec_form_d: 'SEC',
  emerging_manager_map: 'EMM',
  shai_sheet: 'Shai',
  fundmomentum: 'FM',
  everythingstartups: 'ES',
};
const DEFAULT_FILTERS: VentureFirmFilters = { search: '', source: null, geography: null, sort: 'recent' };

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '—';
const firmPlace = (f: Pick<VentureFirm, 'hq_city' | 'hq_state' | 'hq_country'>) =>
  [f.hq_city ? titleCase(f.hq_city) : null, f.hq_country === 'United States' ? f.hq_state : f.hq_country].filter(Boolean).join(', ') || '—';
const latestYear = (f: VentureFirm) => f.latest_fund_filed_on?.slice(0, 4) ?? (f.latest_fund_vintage ? String(f.latest_fund_vintage) : null);

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Every venture manager we know of, merged from SEC Form D history and outside lists. */
export default function VentureManagers() {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [filters, setFilters] = useState<VentureFirmFilters>(DEFAULT_FILTERS);
  const debounced = useDebounced(filters);
  const [rows, setRows] = useState<VentureFirm[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<VentureFirm | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    getVentureUniverseCounts().then(setCounts).catch(() => setCounts(null));
  }, []);

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    listVentureFirms(debounced, page)
      .then((res) => {
        if (id !== requestId.current) return;
        setRows((prev) => (page === 0 ? res.rows : [...prev, ...res.rows]));
        setTotal(res.count);
      })
      .catch((err) => id === requestId.current && setError(err instanceof Error ? err.message : 'Unable to load managers.'))
      .finally(() => id === requestId.current && setLoading(false));
  }, [debounced, page]);

  const set = <K extends keyof VentureFirmFilters>(key: K, value: VentureFirmFilters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(0);
  };

  return (
    <div className="py-6">
      <dl className="grid grid-cols-2 gap-x-8 gap-y-6 border-b border-[var(--vt-line)] pb-8 md:grid-cols-4">
        <Big i={0} label="Venture managers known" value={counts?.total} />
        <Big i={1} label="US-based" value={counts?.us} />
        <Big i={2} label="Found only outside SEC" value={counts?.outsideSec} accent />
        <Big i={3} label="SEC venture funds since 2008" value={counts?.secFunds} />
      </dl>

      <div className="flex flex-wrap items-center gap-2 py-5">
        <span className="vt-label mr-1">Source</span>
        <button className="vt-chip" aria-pressed={filters.source === null} onClick={() => set('source', null)}>
          All
        </button>
        {SOURCES.map((s) => (
          <button key={s} className="vt-chip" aria-pressed={filters.source === s} onClick={() => set('source', filters.source === s ? null : s)}>
            {VENTURE_SOURCE_LABELS[s]}
            {counts && <span className="ml-1.5 opacity-60">{counts.bySource[s].toLocaleString()}</span>}
          </button>
        ))}
        <button className="vt-chip" aria-pressed={filters.source === 'outside_sec'} onClick={() => set('source', filters.source === 'outside_sec' ? null : 'outside_sec')}>
          Not in SEC filings
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 pb-4">
        <label className="relative min-w-[240px] flex-1 md:max-w-[360px]">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--vt-mute)]" />
          <input
            className="vt-input w-full"
            style={{ paddingLeft: 34 }}
            placeholder="Search manager, fund or city"
            value={filters.search}
            onChange={(e) => set('search', e.target.value)}
          />
        </label>
        <select className="vt-select" aria-label="Geography" value={filters.geography ?? ''} onChange={(e) => set('geography', (e.target.value || null) as VentureFirmFilters['geography'])}>
          <option value="">Anywhere</option>
          <option value="us">United States</option>
          <option value="international">Outside the US</option>
        </select>
        <select className="vt-select" aria-label="Sort" value={filters.sort} onChange={(e) => set('sort', e.target.value as VentureFirmFilters['sort'])}>
          <option value="recent">Most recent fund first</option>
          <option value="funds">Most funds first</option>
          <option value="name">A to Z</option>
        </select>
        <span className="vt-label ml-auto">{total.toLocaleString()} managers</span>
      </div>

      {error && <p className="py-10 text-[14px] text-[var(--vt-ember)]">{error}</p>}

      <div className="vt-scroll overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[var(--vt-line-2)]">
              {['Manager', 'Location', 'Funds on file', 'Latest fund', 'Size', 'Last seen', 'Focus', 'Sources'].map((h) => (
                <th key={h} className="vt-label py-3 pr-4 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.firm_key} className="vt-row" onClick={() => setSelected(f)}>
                <td className="py-3 pr-4">
                  <div className="text-[14px] font-medium">{titleCase(f.name)}</div>
                  {f.website && <div className="truncate text-[12px] text-[var(--vt-mute)]">{f.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</div>}
                </td>
                <td className="py-3 pr-4 text-[13px] text-[var(--vt-ink-2)]">{firmPlace(f)}</td>
                <td className="vt-num py-3 pr-4 text-[20px]">{f.fund_count ?? '—'}</td>
                <td className="max-w-[260px] truncate py-3 pr-4 text-[13px] text-[var(--vt-ink-2)]">{f.latest_fund_name ? titleCase(f.latest_fund_name) : '—'}</td>
                <td className="vt-num py-3 pr-4 text-[18px]">{formatFundSize(f.latest_fund_size_usd)}</td>
                <td className="py-3 pr-4 text-[12px] text-[var(--vt-ink-2)]">{latestYear(f) ?? '—'}</td>
                <td className="py-3 pr-4">
                  <div className="flex max-w-[220px] flex-wrap gap-1">
                    {f.sectors.slice(0, 2).map((s) => (
                      <span key={s} className="vt-pill">
                        {s}
                      </span>
                    ))}
                    {!f.sectors.length && <span className="text-[var(--vt-mute)]">—</span>}
                  </div>
                </td>
                <td className="py-3 pr-4">
                  <div className="flex gap-1">
                    {f.sources.map((s) => (
                      <span key={s} className="vt-pill" title={VENTURE_SOURCE_LABELS[s]} style={s === 'sec_form_d' ? undefined : { color: 'var(--vt-ink)' }}>
                        {SHORT_SOURCE[s] ?? s}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between py-5">
        <span className="vt-label">
          {loading ? 'Loading' : `Showing ${rows.length.toLocaleString()} of ${total.toLocaleString()}`}
        </span>
        {rows.length < total && !loading && (
          <button className="vt-chip" onClick={() => setPage((p) => p + 1)}>
            Show {Math.min(FIRM_PAGE_SIZE, total - rows.length)} more
          </button>
        )}
      </div>

      {selected && <FirmDrawer firm={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function Big({ i, label, value, accent }: { i: number; label: string; value: number | undefined; accent?: boolean }) {
  return (
    <div className="vt-reveal" style={{ '--i': i } as CSSProperties}>
      <dt className="vt-label">{label}</dt>
      <dd className="vt-num mt-2 text-[48px] leading-none" style={accent ? { color: 'var(--vt-ember)' } : undefined}>
        {value == null ? '—' : value.toLocaleString()}
      </dd>
    </div>
  );
}

function FirmDrawer({ firm, onClose }: { firm: VentureFirm; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  useEffect(() => {
    getVentureFirmDetail(firm.firm_key).then(setDetail).catch(() => setDetail({ sources: [], funds: [] }));
  }, [firm.firm_key]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const facts: [string, ReactNode][] = [
    ['Location', firmPlace(firm)],
    ['Founded', firm.founded_year ?? '—'],
    ['AUM', formatFundSize(firm.aum_usd)],
    ['Latest fund', firm.latest_fund_name ? titleCase(firm.latest_fund_name) : '—'],
    ['Latest size', formatFundSize(firm.latest_fund_size_usd)],
    ['Funds on SEC file', firm.fund_count ?? 'None found'],
    ['Stages', firm.stages.join(', ') || '—'],
    ['Check size', firm.check_min_usd || firm.check_max_usd ? `${formatFundSize(firm.check_min_usd)} to ${formatFundSize(firm.check_max_usd)}` : '—'],
    ['Lead or follow', firm.lead_follow ?? '—'],
    ['GP structure', firm.solo_gp == null ? '—' : firm.solo_gp ? 'Solo GP' : 'Multi GP'],
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={firm.name}>
      <button className="absolute inset-0 bg-black/55" aria-label="Close" onClick={onClose} />
      <aside className="vt-drawer vt-scroll relative h-full w-full max-w-[560px] overflow-y-auto border-l border-[var(--vt-line-2)] bg-[var(--vt-bg-raise)] px-8 py-7">
        <div className="flex items-start justify-between gap-4">
          <span className="vt-label">Venture manager</span>
          <button onClick={onClose} className="text-[var(--vt-mute)] hover:text-[var(--vt-ink)]" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <h2 className="vt-display mt-5 text-[44px] uppercase leading-[0.92]">{titleCase(firm.name)}</h2>
        {firm.about && <p className="vt-serif mt-4 text-[19px] leading-snug text-[var(--vt-ink-2)]">{firm.about}</p>}

        <div className="mt-5 flex flex-wrap gap-2">
          {firm.website && (
            <a href={firm.website} target="_blank" rel="noreferrer" className="vt-chip inline-flex items-center gap-1">
              Website <ArrowUpRight size={12} />
            </a>
          )}
          {firm.linkedin_url && (
            <a href={firm.linkedin_url} target="_blank" rel="noreferrer" className="vt-chip inline-flex items-center gap-1">
              LinkedIn <ArrowUpRight size={12} />
            </a>
          )}
        </div>

        <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5">
          {facts.map(([k, v]) => (
            <div key={k} className="border-t border-[var(--vt-line)] pt-2">
              <dt className="vt-label">{k}</dt>
              <dd className="mt-1 text-[15px]">{v}</dd>
            </div>
          ))}
        </dl>

        {(firm.sectors.length > 0 || firm.partners.length > 0) && (
          <section className="mt-8 grid grid-cols-2 gap-6">
            {firm.sectors.length > 0 && (
              <div>
                <h3 className="vt-label">Focus</h3>
                <div className="mt-2 flex flex-wrap gap-1">
                  {firm.sectors.map((s) => (
                    <span key={s} className="vt-pill">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {firm.partners.length > 0 && (
              <div>
                <h3 className="vt-label">Partners</h3>
                <ul className="mt-2 space-y-1 text-[14px] text-[var(--vt-ink-2)]">
                  {firm.partners.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        <section className="mt-9">
          <h3 className="vt-label">Fund history on SEC Form D</h3>
          {!detail && <p className="vt-label mt-3">Loading</p>}
          {detail && detail.funds.length === 0 && <p className="mt-2 text-[13px] text-[var(--vt-mute)]">No Form D filings matched to this manager.</p>}
          <ol className="mt-3 border-l border-[var(--vt-line-2)]">
            {detail?.funds.map((f) => (
              <li key={f.cik} className="relative py-2 pl-4">
                <span className="absolute -left-[3px] top-[14px] h-[5px] w-[5px] rounded-full bg-[var(--vt-ink-2)]" />
                <div className="flex items-baseline justify-between gap-3">
                  <a href={secIssuerUrl(f.cik)} target="_blank" rel="noreferrer" className="text-[13.5px] hover:underline">
                    {titleCase(f.name)}
                  </a>
                  <span className="vt-num shrink-0 text-[17px]">{f.offering_indefinite ? 'Open' : formatFundSize(f.offering_amount)}</span>
                </div>
                <div className="text-[11.5px] text-[var(--vt-mute)]">
                  First filed {fmtDate(f.first_filed_on)}
                  {f.amount_sold ? ` · ${formatFundSize(f.amount_sold)} sold` : ''}
                  {f.total_investors ? ` · ${f.total_investors} investors` : ''}
                  {f.vehicle_role && f.vehicle_role !== 'main' ? ` · ${f.vehicle_role.replace('_', '-')}` : ''}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-9">
          <h3 className="vt-label">Where we found it</h3>
          <ul className="mt-3 space-y-2">
            {firm.sources.includes('sec_form_d') && (
              <li className="text-[13px] text-[var(--vt-ink-2)]">SEC Form D data sets: {firm.sec_ciks.length} issuer{firm.sec_ciks.length === 1 ? '' : 's'}</li>
            )}
            {detail?.sources.map((s) => (
              <li key={`${s.source}|${s.source_key}`} className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="text-[var(--vt-ink-2)]">
                  {VENTURE_SOURCE_LABELS[s.source] ?? s.source}: {s.name}
                </span>
                {s.source_url && (
                  <a href={s.source_url} target="_blank" rel="noreferrer" className="vt-label inline-flex shrink-0 items-center gap-1 hover:text-[var(--vt-ink)]">
                    Open <ArrowUpRight size={11} />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
