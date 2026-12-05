import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { formatFundSize, getEvidenceForFirms, getFirmKeysForFunds, proofSearchLinks } from '../../lib/api/fundRadar';
import {
  EVIDENCE_EVENT_LABELS,
  EVIDENCE_LABELS,
  PUBLISHED_KINDS,
  sortEvidence,
  summarizeProof,
  type ProofSummary,
  type VentureEvidence,
} from '../../lib/ventureTerminal';

export type FundProof = { firmKey: string | null; evidence: VentureEvidence[] };

/** Proof for every fund on screen, keyed by the fund's CIK. Loads once per set of funds. */
export function useFundProof(ciks: string[] | null): Map<string, FundProof> | null {
  const [proof, setProof] = useState<Map<string, FundProof> | null>(null);
  const key = ciks ? ciks.join(',') : null;
  useEffect(() => {
    if (!ciks) return;
    let cancelled = false;
    (async () => {
      const firmByCik = await getFirmKeysForFunds(ciks);
      const byFirm = await getEvidenceForFirms([...firmByCik.values()]);
      if (cancelled) return;
      setProof(
        new Map(
          ciks.map((cik) => {
            const firmKey = firmByCik.get(cik) ?? null;
            return [cik, { firmKey, evidence: sortEvidence(firmKey ? byFirm.get(firmKey) ?? [] : []) }];
          }),
        ),
      );
    })().catch(() => !cancelled && setProof(new Map()));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the joined key stands in for the array
  }, [key]);
  return proof;
}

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
