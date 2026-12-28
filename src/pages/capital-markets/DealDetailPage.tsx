import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Download, ExternalLink } from 'lucide-react';
import { BlurredTerm } from '../../components/capital-markets/BlurredTerm';
import { DealName, DealPhoto, ProgressBar } from '../../components/capital-markets/DealParts';
import { PierPlusAccessPanel } from '../../components/capital-markets/PierPlusAccessPanel';
import { Badge } from '../../components/ui/Badge';
import { buttonClass } from '../../components/ui/buttonClass';
import { useAuth } from '../../context/AuthContext';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import { getCapitalDealDocumentUrl, getCapitalDealBySlugOrId, getCapitalDealPreview, type CapitalDeal, type CapitalDealDocument } from '../../lib/api/capitalMarkets';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from '../../lib/async';
import { dataRoomMailto, opportunityInquiryMailto } from '../../lib/conciergeMailto';
import { isPierPlus } from '../../lib/membership';
import { useCapitalLoad } from '../../lib/useCapitalLoad';
import { cn, formatCurrency, formatDealReturn, hasPublicDealAmount, hasPublicDealReturn } from '../../lib/utils';
import { dealKind, descriptionParagraphs } from '../../lib/capitalDeals';
import { dealProgress, formatCloseDate } from '../../lib/dealFacts';
import { dealStatusLabels } from './mockData';
import { ErrorState, LoadingState } from './PageStates';

type MetricRow = { label: string; value?: string; locked?: boolean };

function lockedMetric(show: boolean | undefined, label: string): MetricRow | null {
  return show ? { label, locked: true } : null;
}

function BackToDeals() {
  return (
    <Link
      to="/deals"
      className="mb-3 inline-flex min-h-10 items-center gap-2 text-[14px] text-slate transition-colors duration-150 hover:text-ink"
    >
      <ArrowLeft aria-hidden className="h-4 w-4 stroke-[1.6]" />
      Deal Flow
    </Link>
  );
}

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 font-display text-[23px] leading-tight text-ink sm:text-[25px]">{title}</h2>
      {children}
    </section>
  );
}

export default function DealDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const pierPlus = isPierPlus(user);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [openingDocumentId, setOpeningDocumentId] = useState<string | null>(null);
  const [dataRoomStarted, setDataRoomStarted] = useState(false);
  const loaded = useCapitalLoad(
    id ? `deal:${id}:${pierPlus ? 'plus' : 'preview'}` : 'deal:missing',
    async () => {
      if (!id) return { deal: null as CapitalDeal | null };
      const deal = await withTimeout(
        pierPlus ? getCapitalDealBySlugOrId(id) : getCapitalDealPreview(id),
        CAPITAL_SUPABASE_TIMEOUT_MS,
        'capital deal'
      );
      return { deal };
    },
    'Unable to load capital deal.'
  );
  const deal = loaded.data?.deal ?? null;
  const loading = loaded.loading;
  const error = loaded.error;

  useEffect(() => {
    if (!deal) return;
    captureAnalytics(ANALYTICS_EVENTS.dealViewed, {
      deal_id: deal.databaseId,
      deal_type: deal.type,
      status: deal.status,
      preview: deal.termsLocked === true,
    });
  }, [deal]);

  if (loading) {
    return (
      <div className="page-frame">
        <BackToDeals />
        <LoadingState label="Loading opportunity" variant="detail" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-frame">
        <BackToDeals />
        <ErrorState message={error} onRetry={loaded.reload} />
      </div>
    );
  }

  if (!deal) {
    return (
      <div className="page-frame">
        <BackToDeals />
        <h1 className="page-title">This opportunity is unavailable.</h1>
        <p className="mt-2.5 text-[15px] text-body">It may have closed or been taken down.</p>
      </div>
    );
  }

  const loadedDeal = deal;
  const isFund = loadedDeal.type === 'fund';
  const returnValue = formatDealReturn(
    loadedDeal.returnMetricType,
    loadedDeal.targetIrr,
    loadedDeal.moicTarget,
    loadedDeal.returnDisplay
  );

  async function handleOpenDocument(document: CapitalDealDocument) {
    setOpeningDocumentId(document.id);
    setRequestError(null);

    try {
      const url = await getCapitalDealDocumentUrl(document);
      captureAnalytics(ANALYTICS_EVENTS.dealDocumentOpened, {
        deal_id: loadedDeal.databaseId,
        document_id: document.id,
        document_type: document.type,
        access_level: document.accessLevel,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'Unable to open this document.');
    } finally {
      setOpeningDocumentId(null);
    }
  }

  const preview = deal.termsLocked === true;
  const hints = deal.termHints;
  const progress = preview ? null : dealProgress(deal);
  const metricRows: MetricRow[] = preview
    ? [
        lockedMetric(hints?.target, 'Target'),
        lockedMetric(hints?.minCommitment, 'Minimum'),
        lockedMetric(hints?.return, 'Return'),
        lockedMetric(hints?.moic, 'Target MOIC'),
        lockedMetric(hints?.closeDate, 'Close date'),
        lockedMetric(hints?.vintage, 'Vintage'),
        deal.geography ? { label: 'Geography', value: deal.geography } : null,
        lockedMetric(hints?.holdingPeriod, 'Holding period'),
        lockedMetric(hints?.liquidity, 'Liquidity'),
      ].filter((row): row is MetricRow => row !== null)
    : [
        ...(hasPublicDealAmount(deal.minCommitment)
          ? [{ label: 'Minimum', value: formatCurrency(deal.minCommitment, deal.currencyCode, true) }]
          : []),
        ...(!progress && hasPublicDealAmount(deal.targetSize)
          ? [{ label: 'Target', value: formatCurrency(deal.targetSize, deal.currencyCode, true) }]
          : []),
        ...(hasPublicDealReturn(deal.returnMetricType, deal.targetIrr, deal.moicTarget, deal.returnDisplay)
          ? [{ label: 'Return', value: returnValue }]
          : []),
        ...(deal.returnMetricType === 'irr' && deal.moicTarget > 0
          ? [{ label: 'Target MOIC', value: `${deal.moicTarget}x` }]
          : []),
        ...(deal.closeDate ? [{ label: 'Close date', value: formatCloseDate(deal.closeDate, 'long') }] : []),
        ...(deal.vintage > 0 ? [{ label: 'Vintage', value: deal.vintage.toString() }] : []),
        ...(deal.geography ? [{ label: 'Geography', value: deal.geography }] : []),
        ...(deal.holdingPeriodYears
          ? [{ label: 'Holding period', value: `~${deal.holdingPeriodYears} years` }]
          : []),
        ...(deal.liquidityNote ? [{ label: 'Liquidity', value: deal.liquidityNote }] : []),
      ];

  return (
    <div className="page-frame">
      <BackToDeals />

      <DealPhoto deal={deal} sizes="(min-width: 1024px) 1180px, 100vw" loading="eager" className="h-[200px] rounded-pier-lg sm:h-[300px] sm:rounded-pier-xl" />

      <div className="mt-6 grid min-w-0 items-start gap-8 sm:mt-9 xl:grid-cols-[minmax(0,1fr)_356px] xl:gap-14">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            <Badge variant={deal.status}>{dealStatusLabels[deal.status]}</Badge>
            <Badge variant="muted">{dealKind(deal)}</Badge>
          </div>
          <h1 className="page-title mb-3 mt-5 max-w-[18ch] break-words">
            <DealName name={deal.name} />
          </h1>
          {deal.manager ? <p className="break-words text-[16px] text-slate">{deal.manager}</p> : null}

          <div className="mt-6 max-w-[64ch] space-y-4">
            {descriptionParagraphs(deal.description).map((paragraph, index) => (
              <p key={index} className="break-words text-[16px] leading-[1.62] text-body">
                {paragraph}
              </p>
            ))}
          </div>

          {deal.whyPierSelected ? (
            <section className="mt-8 rounded-pier-lg bg-sage-wash p-6 sm:px-[30px] sm:py-7">
              <h2 className="mb-3 font-display text-[23px] leading-tight text-ink sm:text-[25px]">
                Why Pier selected this
              </h2>
              <p className="max-w-[64ch] break-words text-[15px] leading-[1.6] text-body">{deal.whyPierSelected}</p>
            </section>
          ) : null}

          {deal.sectors.length > 0 ? (
            <DetailSection title="Focus sectors">
              <ul className="flex flex-wrap gap-2">
                {deal.sectors.map((sector) => (
                  <li key={sector} className="rounded-full border border-border bg-card px-3.5 py-1.5 text-[14px] text-body">
                    {sector}
                  </li>
                ))}
              </ul>
            </DetailSection>
          ) : null}

          {!preview && deal.documents.length > 0 ? (
            <DetailSection title="Documents">
              <ul className="overflow-hidden rounded-pier-lg border border-border bg-card">
                {deal.documents.map((document) => (
                  <li key={document.id} className="border-b border-border last:border-b-0">
                    <button
                      type="button"
                      disabled={openingDocumentId !== null}
                      onClick={() => handleOpenDocument(document)}
                      className="group flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors duration-150 hover:bg-paper disabled:opacity-60"
                    >
                      <span className="min-w-0">
                        <span className="block break-words text-[15px] font-medium text-ink">{document.label}</span>
                        <span className="block text-[13.5px] text-slate">
                          {[document.type, document.externalUrl ? 'External link' : document.size]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      </span>
                      {openingDocumentId === document.id ? (
                        <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-sage-deep border-t-transparent" />
                      ) : document.externalUrl ? (
                        <ExternalLink aria-hidden className="h-4 w-4 shrink-0 stroke-[1.6] text-slate group-hover:text-ink" />
                      ) : (
                        <Download aria-hidden className="h-4 w-4 shrink-0 stroke-[1.6] text-slate group-hover:text-ink" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              {requestError ? (
                <p role="alert" className="mt-3 text-[13.5px] text-danger">
                  {requestError}
                </p>
              ) : null}
            </DetailSection>
          ) : null}

          {!preview && deal.contacts.length > 0 ? (
            <DetailSection title="Key contacts">
              <ul className="grid gap-3 md:grid-cols-2">
                {deal.contacts.map((contact) => (
                  <li key={`${contact.email}-${contact.name}`} className="rounded-pier-lg border border-border bg-card p-5">
                    <p className="text-[15px] font-medium text-ink">{contact.name || 'Deal contact'}</p>
                    <p className="text-[14px] text-slate">{contact.role || 'Capital markets'}</p>
                    <p className="mt-2 break-words text-[14px] text-body">{contact.email || 'Contact Pier'}</p>
                  </li>
                ))}
              </ul>
            </DetailSection>
          ) : null}

          {!preview && (deal.eligibleInvestorRequirements || deal.disclaimer) ? (
            <div className="mt-8 grid gap-5 border-t border-border pt-6 text-[14px] leading-relaxed text-slate sm:grid-cols-2 sm:gap-7">
              {deal.eligibleInvestorRequirements ? (
                <section>
                  <h2 className="mb-1.5 text-[15px] font-medium text-ink">Eligibility</h2>
                  <p>{deal.eligibleInvestorRequirements}</p>
                </section>
              ) : null}
              {deal.disclaimer ? (
                <section>
                  <h2 className="mb-1.5 text-[15px] font-medium text-ink">Important note</h2>
                  <p>{deal.disclaimer}</p>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>

        <aside
          aria-label="Terms"
          className="min-w-0 rounded-pier-lg border border-border bg-card p-6 font-mono-data shadow-raised sm:rounded-pier-xl sm:p-7 xl:sticky xl:top-6"
        >
          {progress ? (
            <>
              <p className="font-display text-[42px] leading-none text-ink">{progress.raised}</p>
              <p className="mt-2 flex justify-between gap-4 text-[14.5px] text-slate">
                <span>raised of {progress.target} target</span>
                <span>{progress.percentLabel}</span>
              </p>
              <ProgressBar percent={progress.percent} className="mt-4" />
            </>
          ) : (
            <h2 className="font-display text-[26px] leading-tight text-ink">Terms</h2>
          )}
          {metricRows.length > 0 ? (
            <dl className="mt-5 border-t border-border pt-2">
              {metricRows.map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-5 py-2.5 text-[14.5px] leading-snug">
                  <dt className="shrink-0 text-slate">{row.label}</dt>
                  <dd className="min-w-0 break-words text-right font-medium text-ink">
                    {row.locked ? <BlurredTerm /> : row.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className={cn('mt-5', metricRows.length > 0 && 'border-t border-border pt-5')}>
            {preview ? (
              <PierPlusAccessPanel
                subject={isFund ? 'fund' : 'opportunity'}
                inquiryHref={opportunityInquiryMailto(deal.name)}
              />
            ) : dataRoomStarted ? (
              <p
                role="status"
                className="flex min-h-[50px] w-full items-center justify-center rounded-full bg-sage-wash px-5 text-[15px] font-medium text-sage-deep"
              >
                Data room request started
              </p>
            ) : (
              <a
                href={dataRoomMailto(deal.name)}
                onClick={() => {
                  captureAnalytics(ANALYTICS_EVENTS.dealDataRoomRequested, {
                    deal_id: deal.databaseId,
                    deal_type: deal.type,
                  });
                  setDataRoomStarted(true);
                }}
                className={cn(buttonClass({ size: 'lg' }), 'w-full')}
              >
                Request data room
                <ArrowRight aria-hidden className="h-4 w-4 stroke-[1.6]" />
              </a>
            )}
            {!preview ? (
              <p className="mt-3 text-center text-[13px] text-slate">
                {dataRoomStarted ? 'Send the email that opened to finish.' : 'The Pier team replies by email.'}
              </p>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
