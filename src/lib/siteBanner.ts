/**
 * Site-wide announcement banner pinned above every member page.
 *
 * To turn the banner off, set `enabled: false` on ACTIVE_SITE_BANNER (or set
 * ACTIVE_SITE_BANNER to null). To run a different campaign later, add a new
 * SiteBannerConfig and point ACTIVE_SITE_BANNER at it; the component reads
 * nothing else.
 */

export type SiteBannerConfig = {
  /** Master switch. false hides the banner everywhere. */
  enabled: boolean;
  /** Stable id, used for analytics. */
  id: string;
  /** What it is about, e.g. "State of the Markets 2027". */
  label: string;
  /** One short line after the label. Hidden on phones, where the label and the action fit alone. */
  message: string;
  /** The action at the end of the line. */
  ctaLabel: string;
  /** Where the whole banner links to. Opens in a new tab. */
  href: string;
  /**
   * Optional ISO time after which the banner hides itself. Leave undefined to
   * run until `enabled` is switched off.
   */
  endsAt?: string;
};

export const SOTM_SURVEY_BANNER: SiteBannerConfig = {
  enabled: true,
  id: 'sotm-survey-2027',
  label: 'State of the Markets 2027',
  message: 'Survey open until December 31',
  ctaLabel: 'Take the survey',
  href: 'https://joinpier.typeform.com/sotm-survey',
  // End of Dec 31 in Pacific time.
  endsAt: '2027-01-01T08:00:00Z',
};

export const ACTIVE_SITE_BANNER: SiteBannerConfig | null = SOTM_SURVEY_BANNER;

function endTime(config: SiteBannerConfig): number | null {
  if (!config.endsAt) return null;
  const time = Date.parse(config.endsAt);
  return Number.isNaN(time) ? null : time;
}

/** Whether a banner should render at the given moment. */
export function isBannerLive(config: SiteBannerConfig | null, now: Date = new Date()): config is SiteBannerConfig {
  if (!config || !config.enabled) return false;
  if (!config.href || !config.label) return false;
  const end = endTime(config);
  return end === null || now.getTime() < end;
}
