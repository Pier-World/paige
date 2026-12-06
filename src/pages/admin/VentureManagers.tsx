import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import {
  FIRM_PAGE_SIZE,
  OUTSIDE_LISTS,
  VENTURE_SOURCE_LABELS,
  formatFundSize,
  getVentureFirmDetail,
  getVentureUniverseCounts,
  listVentureFirms,
  type VentureFirm,
  type VentureFirmFilters,
  type VentureFirmWithProof,
} from '../../lib/api/fundRadar';
import { summarizeProof, titleCase } from '../../lib/ventureTerminal';
import { ProofList, ProofMark, RaiseTiming, useNarrow } from './VentureProof';
import { fmtMonth, raiseStatus, timingTag } from '../../lib/ventureTerminal';

type Counts = Awaited<ReturnType<typeof getVentureUniverseCounts>>;
type Detail = Awaited<ReturnType<typeof getVentureFirmDetail>>;

const DEFAULT_FILTERS: VentureFirmFilters = { search: '', source: null, proof: null, geography: null, sort: 'recent', activeOnly: false };
const PROOF_FILTERS: { value: VentureFirmFilters['proof']; label: string }[] = [
  { value: null, label: 'Everyone' },
  { value: 'published', label: 'News or posts' },
  { value: 'any', label: 'Any public trace' },
];

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '—';
const firmPlace = (f: Pick<VentureFirm, 'hq_city' | 'hq_state' | 'hq_country'>) =>
  [f.hq_city ? titleCase(f.hq_city) : null, f.hq_country === 'United States' ? f.hq_state : f.hq_country].filter(Boolean).join(', ') || '—';

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Every venture manager we know of, merged from our fund tracking and outside lists, with the public proof behind each. */
export default function VentureManagers() {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [filters, setFilters] = useState<VentureFirmFilters>(DEFAULT_FILTERS);
  const debounced = useDebounced(filters);
  const [rows, setRows] = useState<VentureFirmWithProof[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<VentureFirm | null>(null);
  const narrow = useNarrow();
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
    <div className="pb-6">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-6 border-y border-[var(--vt-line)] py-6 md:grid-cols-4 md:gap-x-8 md:py-8">
        <Big i={0} label="Venture managers known" value={counts?.total} />
        <Big i={1} label="With news or posts" value={counts?.published} accent />
        <Big i={2} label="Any public trace" value={counts?.anyProof} />
        <Big i={3} label="Funds tracked since 2008" value={counts?.funds} />
      </dl>

      <div className="flex flex-col gap-3 py-5 md:flex-row md:flex-wrap md:items-center md:gap-x-6">
        <ChipGroup label="Proof">
          {PROOF_FILTERS.map((p) => (
            <button key={p.label} className="vt-chip" aria-pressed={filters.proof === p.value} onClick={() => set('proof', p.value)}>
              {p.label}
            </button>
          ))}
        </ChipGroup>
        <ChipGroup label="Status">
          <button className="vt-chip" aria-pressed={!filters.activeOnly} onClick={() => set('activeOnly', false)}>
            Everyone
          </button>
          <button className="vt-chip" aria-pressed={filters.activeOnly} onClick={() => set('activeOnly', true)}>
            Active only
          </button>
        </ChipGroup>
        <ChipGroup label="Listed on">
          {OUTSIDE_LISTS.map((s) => (
            <button key={s} className="vt-chip" aria-pressed={filters.source === s} onClick={() => set('source', filters.source === s ? null : s)}>
              {VENTURE_SOURCE_LABELS[s]}
              {counts && <span className="ml-1.5 opacity-60">{counts.bySource[s].toLocaleString()}</span>}
            </button>
          ))}
        </ChipGroup>
      </div>

      <div className="flex flex-wrap items-center gap-3 pb-4">
        <label className="relative w-full md:w-auto md:min-w-[240px] md:max-w-[360px] md:flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--vt-mute)]" />
          <input
            className="vt-input w-full"
            style={{ paddingLeft: 34 }}
            placeholder="Search manager, fund or city"
            value={filters.search}
            onChange={(e) => set('search', e.target.value)}
          />
        </label>
        <select className="vt-select flex-1 md:flex-none" aria-label="Geography" value={filters.geography ?? ''} onChange={(e) => set('geography', (e.target.value || null) as VentureFirmFilters['geography'])}>
          <option value="">Anywhere</option>
          <option value="us">United States</option>
          <option value="international">Outside the US</option>
        </select>
        <select className="vt-select flex-1 md:flex-none" aria-label="Sort" value={filters.sort} onChange={(e) => set('sort', e.target.value as VentureFirmFilters['sort'])}>
          <option value="recent">Latest raise first</option>
          <option value="next">Next raise soonest</option>
          <option value="funds">Most funds first</option>
          <option value="name">A to Z</option>
        </select>
        <span className="vt-label w-full md:ml-auto md:w-auto">{total.toLocaleString()} managers</span>
      </div>

      {error && <p className="py-10 text-[14px] text-[var(--vt-ember)]">{error}</p>}

      {narrow ? (
        <ul className="divide-y divide-[var(--vt-line)] border-t border-[var(--vt-line)]">
          {rows.map((f) => (
            <li key={f.firm_key}>
              <button className="vt-rowcard" onClick={() => setSelected(f)}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-medium">{titleCase(f.name)}</div>
                    <div className="mt-0.5 truncate text-[12px] text-[var(--vt-mute)]">
                      {[firmPlace(f), f.fund_count ? `${f.fund_count} ${f.fund_count === 1 ? 'fund' : 'funds'}` : null, f.last_raise_on ? `last raised ${fmtMonth(f.last_raise_on)}` : null].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <span className="vt-num shrink-0 text-[22px] leading-none">{formatFundSize(f.latest_fund_size_usd)}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {timingTag(f) && (
                    <span className="vt-timing" data-status={raiseStatus(f)}>
                      {timingTag(f)}
                    </span>
                  )}
                  <ProofMark summary={summarizeProof(f.proof ?? [])} />
                </div>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="vt-scroll overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--vt-line-2)]">
                {['Manager', 'Location', 'Funds', 'Latest fund', 'Size', 'Last raise', 'Next raise', 'Proof'].map((h) => (
                  <th key={h} className="vt-label whitespace-nowrap py-3 pr-4 font-normal">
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
                  <td className="whitespace-nowrap py-3 pr-4 font-[var(--vt-mono)] text-[12px] text-[var(--vt-ink-2)]">{fmtMonth(f.last_raise_on)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">
                    {timingTag(f) ? (
                      <span className="vt-timing" data-status={raiseStatus(f)}>
                        {timingTag(f)}
                      </span>
                    ) : (
                      <span className="text-[var(--vt-mute)]">—</span>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    {ProofMark({ summary: summarizeProof(f.proof ?? []) }) ?? <span className="text-[var(--vt-mute)]">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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

function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="vt-label w-[72px] shrink-0 md:w-auto">{label}</span>
      <div className="vt-scroll -mr-6 flex gap-2 overflow-x-auto pr-6 md:mr-0 md:flex-wrap md:overflow-visible md:pr-0">{children}</div>
    </div>
  );
}

function Big({ i, label, value, accent }: { i: number; label: string; value: number | undefined; accent?: boolean }) {
  return (
    <div className="vt-reveal" style={{ '--i': i } as CSSProperties}>
      <dt className="vt-label">{label}</dt>
      <dd className="vt-num mt-2 text-[40px] leading-none md:text-[48px]" style={accent ? { color: 'var(--vt-ember)' } : undefined}>
        {value == null ? '—' : value.toLocaleString()}
      </dd>
    </div>
  );
}

type DrawerFirm = Pick<VentureFirm, 'firm_key' | 'name'> & Partial<VentureFirm>;

export function FirmDrawer({ firm: summary, onClose }: { firm: DrawerFirm; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  useEffect(() => {
    getVentureFirmDetail(summary.firm_key).then(setDetail).catch(() => setDetail({ firm: null, sources: [], funds: [], evidence: [] }));
  }, [summary.firm_key]);
  const firm = { stages: [], sectors: [], partners: [], raise_dates: [], ...summary, ...(detail?.firm ?? {}) } as VentureFirm;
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
    ['Latest size', firm.latest_fund_size_usd ? formatFundSize(firm.latest_fund_size_usd) : firm.latest_fund_open_ended ? 'Open-ended' : '—'],
    ['Raised so far', firm.latest_fund_amount_sold_usd ? formatFundSize(firm.latest_fund_amount_sold_usd) : '—'],
    ['Funds tracked', firm.fund_count ?? 'None yet'],
    ['Stages', firm.stages.join(', ') || '—'],
    ['Check size', firm.check_min_usd || firm.check_max_usd ? `${formatFundSize(firm.check_min_usd)} to ${formatFundSize(firm.check_max_usd)}` : '—'],
    ['Lead or follow', firm.lead_follow ?? '—'],
    ['GP structure', firm.solo_gp == null ? '—' : firm.solo_gp ? 'Solo GP' : 'Multi GP'],
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={firm.name}>
      <button className="absolute inset-0 bg-black/55" aria-label="Close" onClick={onClose} />
      <aside className="vt-drawer vt-scroll relative h-full w-full max-w-[560px] overflow-y-auto border-l border-[var(--vt-line-2)] bg-[var(--vt-bg-raise)] px-5 pb-10 sm:px-8">
        <div className="vt-drawer-head flex items-center justify-between gap-4">
          <span className="vt-label">Venture manager</span>
          <button onClick={onClose} className="vt-close" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <h2 className="vt-display mt-3 text-[36px] uppercase leading-[0.92] sm:text-[44px]">{titleCase(firm.name)}</h2>
        {firm.about && <p className="vt-serif mt-4 text-[19px] leading-snug text-[var(--vt-ink-2)]">{firm.about}</p>}

        <div className="mt-5 flex flex-wrap gap-2">
          {firm.website && (
            <a href={firm.website} target="_blank" rel="noreferrer" className="vt-chip inline-flex items-center gap-1">
              Website <ArrowUpRight size={12} />
            </a>
          )}
        </div>

        <RaiseTiming firm={firm} />

        <ProofList evidence={detail ? detail.evidence : null} searchFor={titleCase(firm.name)} />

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
          <h3 className="vt-label">Fund history</h3>
          {!detail && <p className="vt-label mt-3">Loading</p>}
          {detail && detail.funds.length === 0 && <p className="mt-2 text-[13px] text-[var(--vt-mute)]">No funds tracked for this manager yet.</p>}
          <ol className="mt-3 border-l border-[var(--vt-line-2)]">
            {detail?.funds.map((f) => (
              <li key={f.cik} className="relative py-2 pl-4">
                <span className="absolute -left-[3px] top-[14px] h-[5px] w-[5px] rounded-full bg-[var(--vt-ink-2)]" />
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13.5px]">{titleCase(f.name)}</span>
                  <span className="vt-num shrink-0 text-[17px]">{f.offering_indefinite ? 'Open' : formatFundSize(f.offering_amount)}</span>
                </div>
                <div className="text-[11.5px] text-[var(--vt-mute)]">
                  First seen {fmtDate(f.first_filed_on)}
                  {f.amount_sold ? ` · ${formatFundSize(f.amount_sold)} raised` : ''}
                  {f.total_investors ? ` · ${f.total_investors} investors` : ''}
                  {f.vehicle_role && f.vehicle_role !== 'main' ? ` · ${f.vehicle_role.replace('_', '-')}` : ''}
                </div>
              </li>
            ))}
          </ol>
        </section>

        {detail && detail.sources.length > 0 && (
          <section className="mt-9">
            <h3 className="vt-label">Also listed on</h3>
            <ul className="mt-3 space-y-2">
              {detail.sources.map((s) => (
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
        )}
      </aside>
    </div>
  );
}
