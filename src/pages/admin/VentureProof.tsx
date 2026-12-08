import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { formatFundSize, proofSearchLinks } from '../../lib/api/fundRadar';
import {
  EVIDENCE_EVENT_LABELS,
  EVIDENCE_LABELS,
  PUBLISHED_KINDS,
  RAISE_BASIS_LABELS,
  RAISE_STATUS_LABELS,
  raiseStatus,
  summarizeProof,
  type ProofSummary,
  type VentureEvidence,
  type VentureFirmTiming,
} from '../../lib/ventureTerminal';

const fmtDay = (iso: string | null) =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null;

/** A compact mark: how many published items back this manager, and whether it has a LinkedIn presence. */
export function ProofMark({ summary, compact, showEmpty }: { summary: ProofSummary | null; compact?: boolean; showEmpty?: boolean }) {
  if (!summary || (!summary.published && !summary.linkedin && !summary.x)) {
    return showEmpty ? <span className="vt-proof" data-level="none">No proof yet</span> : null;
  }
  const level = summary.published ? 'published' : 'profile';
  const title = `${summary.published} news items, press releases or posts${summary.linkedin ? ', on LinkedIn' : ''}${summary.x ? ', on X' : ''}`;
  if (compact) {
    return (
      <span className="vt-proof" data-level={level} title={title}>
        <span className="vt-proof-pip" aria-hidden />
        {summary.published || (summary.linkedin ? 'in' : 'x')}
      </span>
    );
  }
  const parts = [
    summary.published ? `${summary.published} ${summary.published === 1 ? 'mention' : 'mentions'}` : null,
    summary.linkedin ? 'LinkedIn' : null,
    !summary.linkedin && summary.x ? 'X' : null,
  ].filter(Boolean);
  return (
    <span className="vt-proof" data-level={level} title={title}>
      <span className="vt-proof-pip" aria-hidden />
      {parts.join(' · ')}
    </span>
  );
}

/** The proof list in a drawer: published items first, then profile pages, then search links for more. */
export function ProofList({ evidence, fundCik, searchFor }: { evidence: VentureEvidence[] | null; fundCik?: string; searchFor: string }) {
  const links = proofSearchLinks(searchFor);
  const published = (evidence ?? []).filter((e) => PUBLISHED_KINDS.includes(e.kind));
  const profiles = (evidence ?? []).filter((e) => !PUBLISHED_KINDS.includes(e.kind));
  return (
    <section className="mt-9">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="vt-label">Proof</h3>
        {evidence && published.length > 0 && <ProofMark summary={summarizeProof(evidence)} />}
      </div>
      {!evidence && <p className="vt-label mt-3">Loading</p>}
      {evidence && published.length === 0 && (
        <p className="mt-3 text-[13px] leading-relaxed text-[var(--vt-mute)]">
          No news, press release or public post matched to this manager yet. New funds are often announced weeks after
          the raise opens.
        </p>
      )}
      {published.length > 0 && (
        <ol className="mt-3 space-y-2">
          {published.map((e) => (
            <li key={e.url}>
              <a href={e.url} target="_blank" rel="noreferrer" className="vt-proof-item group">
                <div className="flex items-center gap-2">
                  <span className="vt-pill" data-kind={e.kind}>
                    {EVIDENCE_LABELS[e.kind]}
                  </span>
                  {e.event && <span className="vt-pill">{EVIDENCE_EVENT_LABELS[e.event] ?? e.event}</span>}
                  {fundCik && e.fund_cik === fundCik && <span className="vt-pill" style={{ color: 'var(--vt-ember)' }}>This fund</span>}
                  <ArrowUpRight size={13} className="ml-auto shrink-0 text-[var(--vt-mute)] transition-colors group-hover:text-[var(--vt-ink)]" />
                </div>
                <div className="mt-1.5 text-[14px] leading-snug text-[var(--vt-ink)]">{e.title || e.publisher || e.url}</div>
                <div className="mt-1 text-[11.5px] text-[var(--vt-mute)]">
                  {[e.publisher, fmtDay(e.published_on), e.amount_usd ? formatFundSize(e.amount_usd) : null].filter(Boolean).join(' · ')}
                </div>
              </a>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {profiles.map((e) => (
          <a key={e.url} href={e.url} target="_blank" rel="noreferrer" className="vt-chip inline-flex items-center gap-1">
            {EVIDENCE_LABELS[e.kind]} <ArrowUpRight size={12} />
          </a>
        ))}
        <a href={links.news} target="_blank" rel="noreferrer" className="vt-chip vt-chip-quiet inline-flex items-center gap-1">
          Search news <ArrowUpRight size={12} />
        </a>
        <a href={links.linkedin} target="_blank" rel="noreferrer" className="vt-chip vt-chip-quiet inline-flex items-center gap-1">
          Search LinkedIn posts <ArrowUpRight size={12} />
        </a>
      </div>
    </section>
  );
}

/** Narrow screens get stacked layouts instead of wide tables and grids. */
export function useNarrow(maxWidth = 767) {
  const query = `(max-width: ${maxWidth}px)`;
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return narrow;
}

/* ------------------------------------------------------------------ Raise timing */

const fmtDayLong = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

/** Last raise, the raise history as a strip, and the estimated next window with how it was estimated. */
export function RaiseTiming({ firm }: { firm: VentureFirmTiming }) {
  const status = raiseStatus(firm);
  const dates = firm.raise_dates ?? [];
  const first = dates[0] ? Date.parse(dates[0]) : null;
  const end = firm.next_raise_to ? Date.parse(firm.next_raise_to) : dates.length ? Date.parse(dates[dates.length - 1]) : null;
  const span = first != null && end != null && end > first ? end - first : null;
  const at = (iso: string) => (span ? ((Date.parse(iso) - first!) / span) * 100 : 0);
  return (
    <section className="mt-9">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="vt-label">Raise timing</h3>
        <span className="vt-timing" data-status={status}>
          {RAISE_STATUS_LABELS[status]}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4">
        <div className="border-t border-[var(--vt-line)] pt-2">
          <dt className="vt-label">Last raise</dt>
          <dd className="mt-1 text-[15px]">{firm.last_raise_on ? fmtDayLong(firm.last_raise_on) : 'Unknown'}</dd>
        </div>
        <div className="border-t border-[var(--vt-line)] pt-2">
          <dt className="vt-label">Expected next raise</dt>
          <dd className="mt-1 text-[15px]">
            {firm.next_raise_from && firm.next_raise_to ? `${fmtDayLong(firm.next_raise_from)} to ${fmtDayLong(firm.next_raise_to)}` : 'No estimate'}
          </dd>
        </div>
        <div className="border-t border-[var(--vt-line)] pt-2">
          <dt className="vt-label">Raises on record</dt>
          <dd className="mt-1 text-[15px]">{dates.length || '—'}</dd>
        </div>
        <div className="border-t border-[var(--vt-line)] pt-2">
          <dt className="vt-label">Expected gap</dt>
          <dd className="mt-1 text-[15px]">{firm.typical_gap_months ? `${Math.round(Number(firm.typical_gap_months))} months` : '—'}</dd>
        </div>
      </dl>
      {span != null && (
        <div className="vt-cycle mt-5" role="img" aria-label={`Raises: ${dates.join(', ')}; next window ${firm.next_raise_from} to ${firm.next_raise_to}`}>
          {firm.next_raise_from && firm.next_raise_to && (
            <span className="vt-cycle-window" style={{ left: `${at(firm.next_raise_from)}%`, width: `${at(firm.next_raise_to) - at(firm.next_raise_from)}%` }} />
          )}
          {dates.map((d) => (
            <span key={d} className="vt-cycle-raise" style={{ left: `${at(d)}%` }} title={fmtDayLong(d)} />
          ))}
          <span className="vt-cycle-now" style={{ left: `${Math.min(100, Math.max(0, at(new Date().toISOString())))}%` }} title="Today" />
          <div className="vt-cycle-ends">
            <span>{fmtDayLong(dates[0])}</span>
            <span>{firm.next_raise_to ? fmtDayLong(firm.next_raise_to) : ''}</span>
          </div>
        </div>
      )}
      {firm.next_raise_basis && <p className="mt-3 text-[12px] leading-relaxed text-[var(--vt-mute)]">{RAISE_BASIS_LABELS[firm.next_raise_basis]}. About half of past raises landed inside a window like this one.</p>}
    </section>
  );
}
