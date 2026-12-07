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
  /** Short name shown on the left tab, e.g. "State of the Markets". */
  label: string;
  /** Phrases that scroll across the banner, in order. */
  messages: string[];
  /** Call to action shown at the right edge. */
  ctaLabel: string;
  /** Shorter call to action for phones. Falls back to ctaLabel. */
  ctaShortLabel?: string;
  /** Where the whole banner links to. Opens in a new tab. */
  href: string;
  /**
   * Optional ISO time after which the banner hides itself and a
   * "N days left" phrase counts down to. Leave undefined to run until
   * `enabled` is switched off.
   */
  endsAt?: string;
};

export const SOTM_SURVEY_BANNER: SiteBannerConfig = {
  enabled: true,
  id: 'sotm-survey-2027',
  label: 'State of the Markets',
  messages: [
    'The annual GP and LP survey is open',
    'Respondents read the report before anyone else',
    'Your answers shape the 2027 report',
    'Responses close December 31',
  ],
  ctaLabel: 'Take the survey',
  ctaShortLabel: 'Survey',
  href: 'https://joinpier.typeform.com/sotm-survey',
  // End of Dec 31 in Pacific time.
  endsAt: '2027-01-01T08:00:00Z',
};

export const ACTIVE_SITE_BANNER: SiteBannerConfig | null = SOTM_SURVEY_BANNER;

const DAY_MS = 24 * 60 * 60 * 1000;

function endTime(config: SiteBannerConfig): number | null {
  if (!config.endsAt) return null;
  const time = Date.parse(config.endsAt);
  return Number.isNaN(time) ? null : time;
}

/** Whether a banner should render at the given moment. */
export function isBannerLive(config: SiteBannerConfig | null, now: Date = new Date()): config is SiteBannerConfig {
  if (!config || !config.enabled) return false;
  if (!config.href || config.messages.length === 0) return false;
  const end = endTime(config);
  return end === null || now.getTime() < end;
}

/** Whole days left before the banner ends (rounded up), or null with no end. */
export function daysRemaining(config: SiteBannerConfig, now: Date = new Date()): number | null {
  const end = endTime(config);
  if (end === null) return null;
  return Math.max(0, Math.ceil((end - now.getTime()) / DAY_MS));
}

/** Human phrase for the countdown, or null when there is no end date. */
export function countdownPhrase(config: SiteBannerConfig, now: Date = new Date()): string | null {
  const days = daysRemaining(config, now);
  if (days === null) return null;
  if (days <= 1) return 'Last day to respond';
  return `${days} days left`;
}

/** The phrases that scroll across the banner, countdown first when there is one. */
export function bannerMessages(config: SiteBannerConfig, now: Date = new Date()): string[] {
  const countdown = countdownPhrase(config, now);
  return countdown ? [countdown, ...config.messages] : [...config.messages];
}
