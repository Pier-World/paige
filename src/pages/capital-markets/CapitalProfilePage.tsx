import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { AccreditationField } from '../../components/accreditation/AccreditationField';
import { ProfileSettingsNav } from '../../components/capital-markets/ProfileSettingsNav';
import { UpgradePrompt } from '../../components/capital-markets/UpgradePrompt';
import { PageFrame } from '../../components/layout/PageFrame';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { isPierPlus } from '../../lib/membership';
import { resolveFullName } from '../../lib/memberName';
import { ProfileInput } from '../../components/capital-markets/ProfileSectionCard';
import {
  BubbleMultiSelect,
  ChapterPicker,
  CurrencyInput,
} from '../../components/capital-markets/ProfileFields';
import { chapterFor } from '../../lib/chapters';
import { EASE_ENTER, EASE_HOUSE, MOTION } from '../../lib/motion';
import {
  EVENT_INTERESTS,
  INVESTOR_TYPES,
  averageCheckDisplay,
  averageCheckFromLegacy,
  investorTypeLabel,
  joinPreferenceList,
  optionMatcher,
  resolvePreferenceList,
} from '../../lib/profilePreferences';
import {
  canonicalProfileHref,
  profileSectionById,
  type ProfileSectionId,
  isProfileSection,
} from '../../lib/profileSections';
import {
  getMyCapitalMemberProfile,
  updateMyCapitalMemberProfile,
  type CapitalMemberProfile,
  type CapitalMemberRole,
} from '../../lib/api/capitalMarkets';
import { CAPITAL_SUPABASE_TIMEOUT_MS, withTimeout } from '../../lib/async';
import { ErrorState, LoadingState } from './PageStates';

type EventPrefs = {
  preferred_cities?: string;
  formats?: string;
  interests?: string;
  dietary?: string;
  dining?: string;
  travel?: string;
  notes?: string;
};

type ConciergePrefs = {
  dining?: string;
  travel?: string;
};

type MemberPrefs = {
  allow_intro_requests?: boolean;
  share_event_attendance?: boolean;
};

type NotificationPrefs = {
  deal_flow?: string;
  events?: string;
  partners?: string;
};

function channelValue(raw?: string) {
  if (!raw || raw.toLowerCase() === 'off' || raw.toLowerCase() === 'none') return 'Off';
  return 'Email';
}

function parsePrefs<T>(raw: unknown): T {
  if (raw && typeof raw === 'object') return raw as T;
  return {} as T;
}

const matchInterest = optionMatcher(EVENT_INTERESTS);

function FormActions({
  saving,
  saveLabel,
  onSave,
  onDiscard,
}: {
  saving: boolean;
  saveLabel: string;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="mt-8 flex flex-wrap gap-3 border-t border-border/60 pt-6">
      <Button loading={saving} onClick={onSave}>
        {saveLabel}
      </Button>
      <Button variant="secondary" disabled={saving} onClick={onDiscard}>
        Discard
      </Button>
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  children,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={className ? `block ${className}` : 'block'}>
      <span className="eyebrow mb-1 block">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-pier-md border border-border bg-parchment px-3 py-2 text-[14px] text-ink"
      >
        {children}
      </select>
    </label>
  );
}

export default function CapitalProfilePage() {
  const { user, updateProfile } = useAuth();
  const { section: sectionParam } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirectTo = canonicalProfileHref(sectionParam, searchParams, location.hash);
  const section: ProfileSectionId = isProfileSection(sectionParam) ? sectionParam : 'personal';
  const sectionMeta = profileSectionById(section);
  const pierPlus = isPierPlus(user);
  const [capitalProfile, setCapitalProfile] = useState<CapitalMemberProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [saving, setSaving] = useState(false);
  const reduceMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [firm, setFirm] = useState('');
  const [roleLabel, setRoleLabel] = useState('');
  const [primaryCity, setPrimaryCity] = useState('');

  const [capitalRole, setCapitalRole] = useState<CapitalMemberRole | ''>('');
  const [investorType, setInvestorType] = useState('');
  const [bio, setBio] = useState('');
  const [thesis, setThesis] = useState('');
  const [aumDisplay, setAumDisplay] = useState('');
  const [averageCheck, setAverageCheck] = useState<number | null>(null);
  // Free text saved before check size was a number, kept until the member enters an amount.
  const [legacyCheckDisplay, setLegacyCheckDisplay] = useState('');
  const [focusSectors, setFocusSectors] = useState('');

  const [eventPrefs, setEventPrefs] = useState<EventPrefs>({});
  const [memberPrefs, setMemberPrefs] = useState<MemberPrefs>({});
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>({});

  function hydrateFromUser(profile: CapitalMemberProfile | null) {
    if (!user) return;

    setFullName(
      resolveFullName({
        fullName: user.full_name,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
      })
    );
    setPhone(user.phone || '');
    setFirm(profile?.firm || user.preferences?.firm || '');
    setRoleLabel(profile?.title || user.preferences?.role_label || '');
    setPrimaryCity(profile?.location || user.preferences?.primary_city || '');

    if (profile) {
      setCapitalRole(profile.role);
      setBio(profile.bio);
      setThesis(profile.investmentThesis);
      setAumDisplay(profile.aumDisplay);
      const legacyAverage = averageCheckFromLegacy({
        min: profile.checkSizeMin,
        max: profile.checkSizeMax,
        display: profile.checkSizeDisplay,
      });
      setAverageCheck(legacyAverage);
      setLegacyCheckDisplay(legacyAverage === null ? profile.checkSizeDisplay : '');
      setFocusSectors(profile.focusSectors.join(', '));
    } else if (user.preferences?.capital_role === 'gp' || user.preferences?.capital_role === 'lp') {
      setCapitalRole(user.preferences.capital_role);
    }

    setInvestorType(investorTypeLabel(user.preferences?.investor_type));
    const storedEventPrefs = parsePrefs<EventPrefs>(user.preferences?.event_preferences);
    const storedConciergePrefs = parsePrefs<ConciergePrefs>(user.preferences?.concierge_preferences);
    setEventPrefs({
      ...storedEventPrefs,
      dining: storedEventPrefs.dining || storedConciergePrefs.dining,
      travel: storedEventPrefs.travel || storedConciergePrefs.travel,
    });
    const storedMemberPrefs = parsePrefs<MemberPrefs>(user.preferences?.member_preferences);
    setMemberPrefs({
      allow_intro_requests: storedMemberPrefs.allow_intro_requests ?? false,
      share_event_attendance: storedMemberPrefs.share_event_attendance ?? false,
    });
    setNotificationPrefs(parsePrefs<NotificationPrefs>(user.preferences?.notification_preferences));
  }

  useEffect(() => {
    let ignore = false;

    async function load() {
      if (!user?.id) {
        setLoading(false);
        return;
      }

      if (!pierPlus) {
        hydrateFromUser(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const profile = await withTimeout(
          getMyCapitalMemberProfile(user.id),
          CAPITAL_SUPABASE_TIMEOUT_MS,
          'capital profile'
        );
        if (ignore) return;

        setCapitalProfile(profile);
        hydrateFromUser(profile);
      } catch (err) {
        if (!ignore) setError(err instanceof Error ? err.message : 'Unable to load profile.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    load();

    return () => {
      ignore = true;
    };
  }, [user?.id, pierPlus]);

  useEffect(() => {
    if (loading) return;
    hydrateFromUser(capitalProfile);
    setSaveMessage(null);

    // Tabs keep the page mounted, so keep the reader where they are unless the
    // new panel would open above the fold.
    const panel = panelRef.current;
    const main = panel?.closest('main');
    if (panel && main) {
      const offset = panel.getBoundingClientRect().top - main.getBoundingClientRect().top;
      if (offset < 0) {
        main.scrollBy({ top: offset - 24, behavior: reduceMotion ? 'auto' : 'smooth' });
      }
    }
  }, [section]);

  useEffect(() => {
    if (loading || redirectTo) return;
    const id = window.location.hash.replace(/^#/, '');
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loading, redirectTo, location.hash]);

  if (redirectTo) {
    return <Navigate to={redirectTo} replace />;
  }

  function showSuccess(text: string) {
    setSaveMessage({ type: 'success', text });
  }

  function showError(text: string) {
    setSaveMessage({ type: 'error', text });
  }

  function discard() {
    hydrateFromUser(capitalProfile);
    setSaveMessage(null);
  }

  async function savePersonal() {
    if (!user) return;
    setSaving(true);
    setSaveMessage(null);

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      showError('Full name is required.');
      setSaving(false);
      return;
    }

    const parts = trimmedName.split(/\s+/);
    const first = parts[0] || user.first_name;
    const last = parts.slice(1).join(' ') || user.last_name;

    const { error: profileError } = await updateProfile({
      first_name: first,
      last_name: last,
      full_name: trimmedName,
      phone: phone.trim() || undefined,
      preferences: {
        ...user.preferences,
        primary_city: primaryCity.trim() || undefined,
        firm: firm.trim() || undefined,
        role_label: roleLabel.trim() || undefined,
        capital_role: capitalRole || undefined,
      },
    });

    if (profileError) {
      showError(profileError.message);
      setSaving(false);
      return;
    }

    if (!pierPlus) {
      showSuccess('Profile saved.');
      setSaving(false);
      return;
    }

    try {
      const updated = await updateMyCapitalMemberProfile({
        displayName: trimmedName,
        firm: firm.trim() || 'Independent',
        title: roleLabel.trim() || null,
        location: primaryCity.trim() || null,
        role: capitalRole || 'lp',
      });
      setCapitalProfile(updated);
      showSuccess('Profile saved.');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function saveCapital() {
    if (!user) return;
    setSaving(true);
    setSaveMessage(null);

    try {
      const { error: profileError } = await updateProfile({
        preferences: {
          ...user.preferences,
          capital_role: capitalRole || user.preferences?.capital_role,
          investor_type: investorType.trim() || undefined,
        },
      });

      if (profileError) {
        showError(profileError.message);
        setSaving(false);
        return;
      }

      const updated = await updateMyCapitalMemberProfile({
        displayName: fullName.trim() || user.email,
        firm: firm.trim() || 'Independent',
        role: capitalRole || 'lp',
        bio: bio.trim() || null,
        investmentThesis: thesis.trim() || null,
        aumDisplay: aumDisplay.trim() || null,
        // An average is stored as a one-point range (min = max) so existing
        // range readers and the directory line both stay correct.
        checkSizeDisplay:
          averageCheck !== null ? averageCheckDisplay(averageCheck) : legacyCheckDisplay.trim() || null,
        checkSizeMin: averageCheck ?? capitalProfile?.checkSizeMin ?? null,
        checkSizeMax: averageCheck ?? capitalProfile?.checkSizeMax ?? null,
        currencyCode: 'USD',
        focusSectors: focusSectors
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        location: primaryCity.trim() || null,
        title: roleLabel.trim() || null,
      });
      setCapitalProfile(updated);
      showSuccess('Capital profile saved.');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to save capital profile.');
    } finally {
      setSaving(false);
    }
  }

  async function saveEventPrefs() {
    if (!user) return;
    setSaving(true);
    setSaveMessage(null);

    const { error: profileError } = await updateProfile({
      preferences: {
        ...user.preferences,
        event_preferences: eventPrefs as Record<string, string>,
      },
    });

    if (profileError) {
      showError(profileError.message);
    } else {
      showSuccess('Event preferences saved.');
    }
    setSaving(false);
  }

  async function saveMemberPrefs() {
    if (!user) return;
    setSaving(true);
    setSaveMessage(null);

    const { error: profileError } = await updateProfile({
      preferences: {
        ...user.preferences,
        member_preferences: memberPrefs,
      },
    });

    if (profileError) {
      showError(profileError.message);
    } else {
      showSuccess('Privacy preferences saved.');
    }
    setSaving(false);
  }

  async function saveNotificationPrefs() {
    if (!user) return;
    setSaving(true);
    setSaveMessage(null);

    const { error: profileError } = await updateProfile({
      preferences: {
        ...user.preferences,
        notification_preferences: notificationPrefs,
      },
    });

    if (profileError) {
      showError(profileError.message);
    } else {
      showSuccess('Notification preferences saved.');
    }
    setSaving(false);
  }

  const formClass = 'rounded-[4px] border border-border bg-surface p-6 sm:p-8';

  return (
    <PageFrame>
      <div className="mb-8 lg:mb-10">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={section}
            initial={reduceMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -2 }}
            transition={{ duration: MOTION.state, ease: EASE_ENTER, exit: { duration: MOTION.overlayExit, ease: EASE_HOUSE } }}
          >
            <h1 className="page-title">{sectionMeta.title}</h1>
            <p className="mt-3 max-w-2xl text-[15px] text-slate">{sectionMeta.description}</p>
          </motion.div>
        </AnimatePresence>
        <div className="gilt-rule mt-6 w-12" />
      </div>

      {loading ? <LoadingState label="Loading profile" variant="profile" /> : null}
      {error ? <ErrorState message={error} /> : null}

      {!loading && !error && user ? (
        <motion.div
          className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12"
          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: MOTION.image, ease: EASE_ENTER }}
        >
          <ProfileSettingsNav />

          <div ref={panelRef} className="min-w-0 scroll-mt-6">
            <AnimatePresence initial={false}>
            {saveMessage ? (
              <motion.div
                key="save-message"
                initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: MOTION.disclosure, ease: EASE_HOUSE }}
                style={{ overflow: 'hidden' }}
              >
              <div
                className={
                  saveMessage.type === 'success'
                    ? 'mb-6 rounded-[4px] border border-ledger/20 bg-ledger/[0.06] p-4 text-[13px] text-ledger'
                    : 'mb-6 rounded-[4px] border border-danger/30 bg-danger/[0.06] p-4 text-[13px] text-danger'
                }
              >
                {saveMessage.text}
              </div>
              </motion.div>
            ) : null}
            </AnimatePresence>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={section}
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={{
                  duration: MOTION.page + 0.06,
                  ease: EASE_ENTER,
                  exit: { duration: MOTION.overlayExit, ease: EASE_HOUSE },
                }}
              >

            {section === 'personal' ? (
              <div id="personal" className={formClass}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <ProfileInput
                    label="Full name"
                    value={fullName}
                    onChange={setFullName}
                    className="sm:col-span-2"
                  />
                  <ProfileInput label="Email address" value={user.email} onChange={() => {}} disabled />
                  <ProfileInput label="Phone number" value={phone} onChange={setPhone} type="tel" />
                  <ProfileInput label="Firm" value={firm} onChange={setFirm} />
                  <ProfileInput label="Title / role" value={roleLabel} onChange={setRoleLabel} />
                  <SelectField
                    label="Capital role"
                    value={capitalRole}
                    onChange={(value) => setCapitalRole(value as CapitalMemberRole | '')}
                  >
                    <option value="">Select</option>
                    <option value="lp">Allocator (LP)</option>
                    <option value="gp">General Partner (GP)</option>
                  </SelectField>
                  <ProfileInput label="Primary city" value={primaryCity} onChange={setPrimaryCity} />
                  <AccreditationField
                    className="sm:col-span-2"
                    footnote="Depending on the vehicle, we may ask for proof of funds during diligence."
                  />
                </div>
                <FormActions
                  saving={saving}
                  saveLabel="Save profile"
                  onSave={() => void savePersonal()}
                  onDiscard={discard}
                />
              </div>
            ) : null}

            {section === 'capital' ? (
              pierPlus ? (
                <div className={formClass}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {capitalRole === 'gp' ? (
                      <>
                        <ProfileInput
                          label="Strategy / asset class"
                          value={focusSectors}
                          onChange={setFocusSectors}
                          placeholder="Venture, private credit, real assets..."
                          className="sm:col-span-2"
                        />
                        <ProfileInput
                          label="Fund size (display)"
                          value={aumDisplay}
                          onChange={setAumDisplay}
                          className="sm:col-span-2"
                        />
                        <ProfileInput
                          label="Bio"
                          value={bio}
                          onChange={setBio}
                          multiline
                          className="sm:col-span-2"
                        />
                        <ProfileInput
                          label="Investment thesis"
                          value={thesis}
                          onChange={setThesis}
                          multiline
                          className="sm:col-span-2"
                        />
                      </>
                    ) : (
                      <>
                        <SelectField
                          label="Investor type"
                          value={investorType}
                          onChange={setInvestorType}
                          className="sm:col-span-2"
                        >
                          <option value="">Select</option>
                          {INVESTOR_TYPES.map((option) => (
                            <option key={option.value} value={option.label}>
                              {option.label}
                            </option>
                          ))}
                          {investorType && !INVESTOR_TYPES.some((option) => option.label === investorType) ? (
                            <option value={investorType}>{investorType} (saved)</option>
                          ) : null}
                        </SelectField>
                        <CurrencyInput
                          label="Average check size"
                          className="sm:col-span-2"
                          value={averageCheck}
                          onChange={setAverageCheck}
                          hint={
                            legacyCheckDisplay
                              ? `Previously saved as “${legacyCheckDisplay}”. Enter your typical check.`
                              : 'Your typical commitment per fund or deal.'
                          }
                        />
                        <ProfileInput
                          label="Investment interests"
                          value={focusSectors}
                          onChange={setFocusSectors}
                          placeholder="Venture, private credit, real estate..."
                          className="sm:col-span-2"
                        />
                        <ProfileInput
                          label="Bio"
                          value={bio}
                          onChange={setBio}
                          multiline
                          className="sm:col-span-2"
                        />
                      </>
                    )}
                  </div>
                  <FormActions
                    saving={saving}
                    saveLabel="Save capital profile"
                    onSave={() => void saveCapital()}
                    onDiscard={discard}
                  />
                </div>
              ) : (
                <UpgradePrompt
                  variant="inline"
                  title="Capital directory is included with Pier+"
                  description="Your role, firm, and city stay on Personal information. Directory, AUM, and thesis are Pier+."
                />
              )
            ) : null}

            {section === 'events' ? (
              <div className={formClass}>
                <div className="grid gap-7">
                  <ChapterPicker
                    label="Preferred cities"
                    value={resolvePreferenceList(eventPrefs.preferred_cities, chapterFor)}
                    onChange={(cities) =>
                      setEventPrefs((prefs) => ({ ...prefs, preferred_cities: joinPreferenceList(cities) }))
                    }
                  />
                  <BubbleMultiSelect
                    label="Event interests"
                    options={EVENT_INTERESTS}
                    value={resolvePreferenceList(eventPrefs.interests || eventPrefs.formats, matchInterest)}
                    onChange={(interests) => {
                      const value = joinPreferenceList(interests);
                      setEventPrefs((prefs) => ({ ...prefs, interests: value, formats: value }));
                    }}
                  />
                  <ProfileInput
                    label="Dietary / hospitality notes"
                    value={eventPrefs.dietary || ''}
                    onChange={(value) => setEventPrefs((prefs) => ({ ...prefs, dietary: value }))}
                    multiline
                  />
                  <ProfileInput
                    label="Dining notes"
                    value={eventPrefs.dining || ''}
                    onChange={(value) => setEventPrefs((prefs) => ({ ...prefs, dining: value }))}
                  />
                  <ProfileInput
                    label="Travel notes"
                    value={eventPrefs.travel || ''}
                    onChange={(value) => setEventPrefs((prefs) => ({ ...prefs, travel: value }))}
                  />
                  <ProfileInput
                    label="Additional notes"
                    value={eventPrefs.notes || ''}
                    onChange={(value) => setEventPrefs((prefs) => ({ ...prefs, notes: value }))}
                    multiline
                  />
                </div>
                <FormActions
                  saving={saving}
                  saveLabel="Save event preferences"
                  onSave={() => void saveEventPrefs()}
                  onDiscard={discard}
                />
              </div>
            ) : null}

            {section === 'privacy' ? (
              <div className={formClass}>
                <div className="grid gap-4">
                  <SelectField
                    label="Allow intro requests"
                    value={memberPrefs.allow_intro_requests ? 'yes' : 'no'}
                    onChange={(value) =>
                      setMemberPrefs((prefs) => ({
                        ...prefs,
                        allow_intro_requests: value === 'yes',
                      }))
                    }
                  >
                    <option value="no">No (default)</option>
                    <option value="yes">Yes</option>
                  </SelectField>
                  <SelectField
                    label="Share event attendance"
                    value={memberPrefs.share_event_attendance ? 'yes' : 'no'}
                    onChange={(value) =>
                      setMemberPrefs((prefs) => ({
                        ...prefs,
                        share_event_attendance: value === 'yes',
                      }))
                    }
                  >
                    <option value="no">No (default)</option>
                    <option value="yes">Yes</option>
                  </SelectField>
                </div>
                <FormActions
                  saving={saving}
                  saveLabel="Save privacy preferences"
                  onSave={() => void saveMemberPrefs()}
                  onDiscard={discard}
                />
              </div>
            ) : null}

            {section === 'notifications' ? (
              <div className={formClass}>
                <div className="grid gap-4">
                  <SelectField
                    label="Deal flow alerts"
                    value={channelValue(notificationPrefs.deal_flow)}
                    onChange={(value) =>
                      setNotificationPrefs((prefs) => ({ ...prefs, deal_flow: value }))
                    }
                  >
                    <option value="Email">Email</option>
                    <option value="Off">Off</option>
                  </SelectField>
                  <SelectField
                    label="Event invitations"
                    value={channelValue(notificationPrefs.events)}
                    onChange={(value) => setNotificationPrefs((prefs) => ({ ...prefs, events: value }))}
                  >
                    <option value="Email">Email</option>
                    <option value="Off">Off</option>
                  </SelectField>
                  <SelectField
                    label="Partner updates"
                    value={channelValue(notificationPrefs.partners)}
                    onChange={(value) =>
                      setNotificationPrefs((prefs) => ({ ...prefs, partners: value }))
                    }
                  >
                    <option value="Email">Email</option>
                    <option value="Off">Off</option>
                  </SelectField>
                </div>
                <FormActions
                  saving={saving}
                  saveLabel="Save notifications"
                  onSave={() => void saveNotificationPrefs()}
                  onDiscard={discard}
                />
              </div>
            ) : null}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      ) : null}
    </PageFrame>
  );
}
