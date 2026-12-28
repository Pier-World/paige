import { useState } from 'react';
import { Link } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ExternalLink, X } from 'lucide-react';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import type { CapitalPartner } from '../../lib/api/capitalMarkets';
import { EASE_ENTER, EASE_OUT, MOTION } from '../../lib/motion';
import { partnerAccessLabel } from '../../lib/partnerAccess';
import { cn, formatPartnerLocation } from '../../lib/utils';
import { partnerCategoryLabels } from '../../pages/capital-markets/mockData';
import { FadeImage } from '../motion/FadeImage';
import { buttonClass } from '../ui/buttonClass';

function displayWebsite(website: string) {
  return website.replace(/^https?:\/\//, '').replace(/\/$/, '') || 'Website';
}

function locationLine(partner: CapitalPartner) {
  return [partnerCategoryLabels[partner.category], formatPartnerLocation(partner.location)]
    .filter(Boolean)
    .join(' in ');
}

function summaryLine(partner: CapitalPartner) {
  return partner.benefit.trim() || partner.description.trim();
}

function showVisitLink(partner: CapitalPartner) {
  return partner.website && partner.website !== partner.ctaHref;
}

/** Benefit photo. Without one, the kind of benefit on a sage panel holds the space. */
function PartnerCover({ partner, className }: { partner: CapitalPartner; className: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return (
    <div className={cn('relative w-full shrink-0 overflow-hidden bg-sage-wash', className)}>
      {partner.imageUrl && failedSrc !== partner.imageUrl ? (
        <FadeImage
          src={partner.imageUrl}
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailedSrc(partner.imageUrl)}
        />
      ) : (
        <p
          aria-hidden
          className="absolute inset-x-5 bottom-4 font-display text-[32px] leading-none text-sage-deep"
        >
          {partnerCategoryLabels[partner.category]}
        </p>
      )}
    </div>
  );
}

function PierPlusMark() {
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full bg-sage-wash px-2.5 py-1 text-[12.5px] font-medium leading-none text-sage-deep"
      title="Included with Pier+"
    >
      Pier+
    </span>
  );
}

function RedeemLink({ partner, variant }: { partner: CapitalPartner; variant: 'primary' | 'outline' }) {
  return (
    <a
      href={partner.ctaHref}
      target={partner.ctaExternal ? '_blank' : undefined}
      rel={partner.ctaExternal ? 'noreferrer' : undefined}
      onClick={() =>
        captureAnalytics(ANALYTICS_EVENTS.partnerCtaClicked, {
          partner_id: partner.id,
          category: partner.category,
        })
      }
      className={cn(buttonClass({ variant }), 'relative')}
    >
      {partner.ctaLabel}
      {partner.ctaExternal ? <ExternalLink aria-hidden className="h-3.5 w-3.5 opacity-70" /> : null}
      <span className="sr-only">
        {partner.name}
        {partner.ctaExternal ? ' (opens in a new tab)' : ''}
      </span>
    </a>
  );
}

/** A benefit as a photo card. The name opens the details; its hit area covers the card. */
export function PartnerCard({
  partner,
  onSelect,
}: {
  partner: CapitalPartner;
  onSelect: (partner: CapitalPartner) => void;
}) {
  const offer = summaryLine(partner);

  return (
    <article className="relative flex min-w-0 flex-col rounded-pier-lg border border-border bg-card p-2.5 transition-colors duration-150 hover:border-ink/20">
      <PartnerCover partner={partner} className="aspect-[16/10] rounded-pier-md" />
      <div className="flex flex-1 flex-col items-start gap-2 px-3 pb-3 pt-[18px]">
        <div className="flex w-full items-center justify-between gap-3">
          <p className="text-[13.5px] leading-snug text-slate">{locationLine(partner) || 'Member benefit'}</p>
          {partnerAccessLabel(partner.minimumLevel) ? <PierPlusMark /> : null}
        </div>
        <h2 className="max-w-full break-words font-display text-[24px] leading-[1.08] text-ink">
          <button
            type="button"
            onClick={() => onSelect(partner)}
            className="text-left after:absolute after:inset-0 after:rounded-pier-lg"
          >
            {partner.name}
          </button>
        </h2>
        {offer ? <p className="line-clamp-3 text-[15px] leading-normal text-body">{offer}</p> : null}
        <div className="mt-auto pt-3">
          <RedeemLink partner={partner} variant="outline" />
        </div>
      </div>
    </article>
  );
}

/** Small benefit preview for the dashboard. */
export function BenefitTile({ partner }: { partner: CapitalPartner }) {
  return (
    <Link to="/partners" className="group block">
      <PartnerCover partner={partner} className="mb-3.5 aspect-square rounded-[20px]" />
      <span className="block break-words text-[16px] font-medium leading-snug text-ink underline-offset-4 group-hover:underline">
        {partner.name}
      </span>
      <span className="text-[13.5px] text-slate">{locationLine(partner)}</span>
    </Link>
  );
}

type PartnerDetailModalProps = {
  partner: CapitalPartner | null;
  onClose: () => void;
};

export function PartnerDetailModal({ partner, onClose }: PartnerDetailModalProps) {
  const reduce = useReducedMotion();
  const accessLabel = partner ? partnerAccessLabel(partner.minimumLevel) : null;
  const meta = partner ? locationLine(partner) : '';
  const description = partner?.description.trim() ?? '';
  const benefits = partner?.benefits.map((benefit) => benefit.trim()).filter(Boolean) ?? [];
  const showOverview =
    Boolean(description) && !(benefits.length === 1 && benefits[0] === description);
  const tagline = partner?.tagline.trim() ?? '';
  const showTagline =
    Boolean(tagline) && tagline !== description && tagline !== partner?.benefit.trim();

  return createPortal(
    <AnimatePresence>
      {partner ? (
        <motion.div
          key={partner.id}
          className="fixed inset-0 z-50 flex overflow-y-auto bg-ink/70 px-4 py-8 backdrop-blur-sm"
          onClick={onClose}
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: reduce ? 0 : MOTION.overlay,
            ease: EASE_OUT,
            exit: { duration: reduce ? 0 : MOTION.overlayExit },
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="partner-detail-title"
            className="m-auto w-full max-w-3xl overflow-hidden rounded-pier-lg border border-border bg-card shadow-modal"
            onClick={(event) => event.stopPropagation()}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{
              duration: reduce ? 0 : MOTION.overlay,
              ease: EASE_ENTER,
              exit: { duration: reduce ? 0 : MOTION.overlayExit, ease: EASE_OUT },
            }}
          >
            {partner.imageUrl ? <PartnerCover partner={partner} className="aspect-[16/7]" /> : null}

            <div className="p-6 sm:p-8">
              <div className="mb-6">
                <div className="flex items-center justify-between gap-4">
                  <p className="eyebrow">{meta || 'Member benefit'}</p>
                  <div className="flex shrink-0 items-center gap-3">
                    {accessLabel ? <PierPlusMark /> : null}
                    <button
                      type="button"
                      onClick={onClose}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-slate hover:border-ink/30 hover:text-ink"
                      aria-label="Close benefit details"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <h2
                  id="partner-detail-title"
                  className="mt-3 max-w-xl font-display text-[36px] leading-[0.95] tracking-[-0.02em] text-ink"
                >
                  {partner.name}
                </h2>
              </div>

              <div className="grid gap-8 lg:grid-cols-[1fr_240px]">
                <div className="space-y-6">
                  {showOverview ? (
                    <p className="text-[15px] leading-relaxed text-ink">{description}</p>
                  ) : null}

                  {showTagline ? (
                    <p className="text-[14px] leading-relaxed text-slate">{tagline}</p>
                  ) : null}

                  {benefits.length > 0 ? (
                    <section>
                      <p className="eyebrow mb-3">Included</p>
                      <ul className="border-y border-border">
                        {benefits.map((benefit) => (
                          <li
                            key={benefit}
                            className="border-b border-border py-3 text-[14px] leading-relaxed text-ink last:border-b-0"
                          >
                            {benefit}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null}
                </div>

                <aside className="h-fit rounded-pier-md bg-sage-wash p-5">
                  <p className="eyebrow mb-2">How to redeem</p>
                  <p className="text-[13px] leading-relaxed text-slate">
                    {partner.redemptionInstructions || 'Contact the Pier team to redeem this benefit.'}
                  </p>
                  {partner.website ? (
                    <p className="mt-3 text-[12px] text-ink">{displayWebsite(partner.website)}</p>
                  ) : null}
                  <div className="mt-4 flex flex-col items-stretch gap-2">
                    <RedeemLink partner={partner} variant="primary" />
                    {showVisitLink(partner) ? (
                      <a
                        href={partner.website}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 items-center justify-center gap-1.5 text-[14px] text-slate underline-offset-4 hover:text-ink hover:underline"
                      >
                        Visit site
                        <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                      </a>
                    ) : null}
                  </div>
                </aside>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
