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
  /** The label on phones, where the action is only an arrow, so it should name the thing to open. */
  shortLabel: string;
  /** The action at the end of the line. */
  ctaLabel: string;
  /** Where the whole banner links to. Opens in a new tab. */
  href: string;
  /**
   * Optional ISO time after which the banner hides itself, and which the day
   * countdown runs to. Leave undefined to run, without a countdown, until
   * `enabled` is switched off.
   */
  endsAt?: string;
};

export const SOTM_SURVEY_BANNER: SiteBannerConfig = {
  enabled: true,
  id: 'sotm-survey-2027',
  label: 'State of the Markets 2027',
  shortLabel: 'State of the Markets survey',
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

/** Pier's mark has three bars, so the countdown lights one for each of the last three days. */
export const COUNTDOWN_BARS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whole days left after today: 0 on the last day, null without an end date. Days turn over at
 * the time of day the banner ends, so an end at midnight Pacific counts Pacific days for everyone.
 */
export function bannerDaysLeft(config: SiteBannerConfig, now: Date = new Date()): number | null {
  const end = endTime(config);
  if (end === null) return null;
  return Math.max(0, Math.ceil((end - now.getTime()) / DAY_MS) - 1);
}

/** The countdown in words, so the bars never carry the meaning alone. */
export function daysLeftLabel(daysLeft: number): string {
  if (daysLeft <= 0) return 'Last day';
  return daysLeft === 1 ? '1 day left' : `${daysLeft} days left`;
}
