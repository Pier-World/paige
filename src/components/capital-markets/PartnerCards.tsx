import type { KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ExternalLink, X } from 'lucide-react';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import type { CapitalPartner } from '../../lib/api/capitalMarkets';
import { EASE_ENTER, EASE_HOUSE, MOTION } from '../../lib/motion';
import { partnerAccessLabel } from '../../lib/partnerAccess';
import { cn, formatPartnerLocation } from '../../lib/utils';
import { partnerCategoryLabels } from '../../pages/capital-markets/mockData';
import { FadeImage } from '../motion/FadeImage';

function displayWebsite(website: string) {
  return website.replace(/^https?:\/\//, '').replace(/\/$/, '') || 'Website';
}

function locationLine(partner: CapitalPartner) {
  return [partnerCategoryLabels[partner.category], formatPartnerLocation(partner.location)]
    .filter(Boolean)
    .join(' · ');
}

function summaryLine(partner: CapitalPartner) {
  return partner.benefit.trim() || partner.description.trim();
}

function benefitLine(partner: CapitalPartner) {
  return partner.benefit.trim();
}

function showVisitLink(partner: CapitalPartner) {
  return partner.website && partner.website !== partner.ctaHref;
}

function handleCardKeyDown(event: KeyboardEvent, partner: CapitalPartner, onSelect: (partner: CapitalPartner) => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    onSelect(partner);
  }
}

function trackPartnerCta(event: { stopPropagation(): void }, partner: CapitalPartner) {
  event.stopPropagation();
  captureAnalytics(ANALYTICS_EVENTS.partnerCtaClicked, {
    partner_id: partner.id,
    category: partner.category,
  });
}

function PartnerCover({ src, ratioClass }: { src: string; ratioClass: string }) {
  return (
    <div className={cn('relative w-full shrink-0 overflow-hidden bg-paper', ratioClass)}>
      {src ? <FadeImage src={src} alt="" className="img-partner" loading="lazy" /> : null}
    </div>
  );
}

function PierPlusMark() {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink"
      title="Pier+ privilege"
    >
      <span className="h-px w-2.5 bg-gilt" aria-hidden />
      Pier+
    </span>
  );
}

function PartnerActions({
  partner,
  stacked = false,
  emphasis = 'solid',
}: {
  partner: CapitalPartner;
  stacked?: boolean;
  emphasis?: 'solid' | 'text';
}) {
  const visit = showVisitLink(partner) ? (
    <a
      href={partner.website}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => event.stopPropagation()}
      className={cn(
        'inline-flex items-center justify-center gap-1 text-[12px] text-slate underline-offset-4 hover:text-ink hover:underline',
        stacked && 'h-9'
      )}
    >
      Visit site
      <ExternalLink className="h-3 w-3" />
    </a>
  ) : null;

  const primary =
    emphasis === 'text' ? (
      <a
        href={partner.ctaHref}
        target={partner.ctaExternal ? '_blank' : undefined}
        rel={partner.ctaExternal ? 'noreferrer' : undefined}
        onClick={(event) => trackPartnerCta(event, partner)}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-ink underline-offset-4 hover:underline',
          stacked && 'h-9'
        )}
      >
        {partner.ctaLabel}
        {partner.ctaExternal ? <ExternalLink className="h-3.5 w-3.5 opacity-70" /> : <span aria-hidden>→</span>}
      </a>
    ) : (
      <a
        href={partner.ctaHref}
        target={partner.ctaExternal ? '_blank' : undefined}
        rel={partner.ctaExternal ? 'noreferrer' : undefined}
        onClick={(event) => trackPartnerCta(event, partner)}
        className={cn(
          'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-pier border border-ink bg-ink px-3.5 text-[12px] text-parchment hover:bg-ink/90',
          stacked && 'h-9 w-full'
        )}
      >
        {partner.ctaLabel}
        {partner.ctaExternal ? <ExternalLink className="h-3 w-3" /> : null}
      </a>
    );

  return (
    <div className={cn('flex items-center gap-4', stacked && 'flex-col items-stretch gap-2')}>
      {stacked ? (
        <>
          {primary}
          {visit}
        </>
      ) : (
        <>
          {visit}
          {primary}
        </>
      )}
    </div>
  );
}

type PartnerSelectProps = {
  partner: CapitalPartner;
  onSelect: (partner: CapitalPartner) => void;
};

function SelectableSurface({
  partner,
  onSelect,
  className,
  children,
}: PartnerSelectProps & { className: string; children: ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(partner)}
      onKeyDown={(event) => handleCardKeyDown(event, partner, onSelect)}
      className={className}
    >
      {children}
    </div>
  );
}

export function FeaturedPartnerCard({ partner, onSelect }: PartnerSelectProps) {
  const accessLabel = partnerAccessLabel(partner.minimumLevel);
  const benefit = benefitLine(partner);
  const offer = summaryLine(partner);
  const meta = locationLine(partner);

  return (
    <SelectableSurface
      partner={partner}
      onSelect={onSelect}
      className="flex h-full w-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-pier border border-border/80 bg-card transition-colors hover:border-ink/25 focus:border-ink/40 focus:outline-none"
    >
      <PartnerCover src={partner.imageUrl} ratioClass="aspect-[3/2]" />
      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="eyebrow">{meta || 'Member benefit'}</p>
          {accessLabel ? <PierPlusMark /> : null}
        </div>
        <h2 className="font-display text-[22px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[24px]">
          {partner.name}
        </h2>
        {benefit ? (
          <>
            <p className="text-[14px] leading-snug text-ink">{benefit}</p>
            {partner.description.trim() && partner.description.trim() !== benefit ? (
              <p className="line-clamp-2 text-[13px] leading-snug text-slate">
                {partner.description}
              </p>
            ) : null}
          </>
        ) : offer ? (
          <p className="line-clamp-3 text-[14px] leading-snug text-slate">{offer}</p>
        ) : null}
        <div className="mt-auto flex justify-end border-t border-border/70 pt-3">
          <PartnerActions partner={partner} emphasis="text" />
        </div>
      </div>
    </SelectableSurface>
  );
}

export function PartnerListRow({ partner, onSelect }: PartnerSelectProps) {
  const accessLabel = partnerAccessLabel(partner.minimumLevel);
  const benefit = benefitLine(partner);
  const offer = summaryLine(partner);
  const meta = locationLine(partner);

  return (
    <SelectableSurface
      partner={partner}
      onSelect={onSelect}
      className="flex w-full min-w-0 cursor-pointer flex-col gap-3 border-b border-border py-4 transition-colors hover:bg-paper/40 focus:bg-paper/50 focus:outline-none sm:flex-row sm:items-center sm:gap-5"
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        {partner.imageUrl ? (
          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-pier bg-paper">
            <img src={partner.imageUrl} alt="" className="img-partner" loading="lazy" />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="font-display text-[20px] leading-none tracking-[-0.02em] text-ink sm:text-[22px]">
            {partner.name}
          </p>
          {meta || accessLabel ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              {meta ? <p className="text-[12px] text-slate">{meta}</p> : null}
              {accessLabel ? <PierPlusMark /> : null}
            </div>
          ) : null}
          {benefit || offer ? (
            <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-ink sm:line-clamp-1">
              {benefit || offer}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:shrink-0 sm:flex-nowrap">
        <PartnerActions partner={partner} emphasis="text" />
      </div>
    </SelectableSurface>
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
          className="fixed inset-0 z-50 overflow-y-auto bg-ink/70 px-4 py-8 backdrop-blur-sm"
          onClick={onClose}
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: reduce ? 0 : MOTION.overlay,
            ease: EASE_HOUSE,
            exit: { duration: reduce ? 0 : MOTION.overlayExit },
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="partner-detail-title"
            className="mx-auto w-full max-w-3xl overflow-hidden rounded-pier-md border border-border bg-card shadow-modal"
            onClick={(event) => event.stopPropagation()}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{
              duration: reduce ? 0 : MOTION.overlay,
              ease: EASE_ENTER,
              exit: { duration: reduce ? 0 : MOTION.overlayExit, ease: EASE_HOUSE },
            }}
          >
            {partner.imageUrl ? <PartnerCover src={partner.imageUrl} ratioClass="aspect-[16/7]" /> : null}

            <div className="p-6 sm:p-8">
              <div className="mb-6">
                <div className="flex items-center justify-between gap-4">
                  <p className="eyebrow">{meta || 'Member benefit'}</p>
                  <div className="flex shrink-0 items-center gap-3">
                    {accessLabel ? <PierPlusMark /> : null}
                    <button
                      type="button"
                      onClick={onClose}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-slate hover:border-ink/30 hover:text-ink"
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

                <aside className="h-fit rounded-[4px] border border-border bg-parchment p-4">
                  <p className="eyebrow mb-2">How to redeem</p>
                  <p className="text-[13px] leading-relaxed text-slate">
                    {partner.redemptionInstructions || 'Contact the Pier team to redeem this benefit.'}
                  </p>
                  {partner.website ? (
                    <p className="mt-3 text-[12px] text-ink">{displayWebsite(partner.website)}</p>
                  ) : null}
                  <div className="mt-4">
                    <PartnerActions partner={partner} stacked />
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
