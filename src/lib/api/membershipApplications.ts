import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { teamFromMembers, type PlatformMember, type TeamMember } from '../activeMembers';

// The generated Database types predate these tables; query them through an untyped client.
const db = supabase as unknown as SupabaseClient;

export interface MembershipApplication {
  id: string;
  created_at: string;
  updated_at: string;
  status: string;
  owner_id: string | null;
  tags: string[];
  status_changed_at: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  linkedin_url: string | null;
  city: string | null;
  firm: string | null;
  title: string | null;
  investor_role: string | null;
  lp_type: string | null;
  check_size: string | null;
  fund_number: string | null;
  fund_target_size: string | null;
  fund_strategy: string | null;
  raising_now: boolean | null;
  interests: string[];
  goals: string | null;
  referrer_name: string | null;
  referrer_member_id: string | null;
  heard_from: string | null;
  answers: Record<string, unknown>;
  attribution: Record<string, string>;
  source: string;
  pre_read: PreRead | null;
  pre_read_at: string | null;
  receipt_email_status: string | null;
  receipt_sent_at: string | null;
  member_id: string | null;
  invited_at: string | null;
  invited_by: string | null;
  review_call: 'invite' | 'hold' | 'decline' | null;
  review_call_at: string | null;
  review_call_by: string | null;
  pre_read_check: 'accurate' | 'wrong' | null;
  pre_read_check_note: string | null;
  pre_read_check_at: string | null;
  pre_read_check_by: string | null;
  decline_reason: string | null;
}

/** Written by the nightly pre-read task. Informational only; it never changes a status. */
export interface PreRead {
  summary?: string;
  fit?: string;
  linkedin?: string;
  referrer?: string;
  crm_match?: string;
  flags?: string[];
  sources?: { label: string; url: string }[];
}

export interface ApplicationEvent {
  id: string;
  application_id: string;
  created_at: string;
  actor_id: string | null;
  kind:
    | 'submitted'
    | 'status'
    | 'owner'
    | 'note'
    | 'pre_read'
    | 'receipt_email'
    | 'invite'
    | 'import'
    | 'first_call'
    | 'pre_read_check'
    | 'decline_reason';
  from_value: string | null;
  to_value: string | null;
  body: string | null;
  detail: Record<string, unknown>;
}

export type { PlatformMember, TeamMember } from '../activeMembers';

export async function listApplications(): Promise<MembershipApplication[]> {
  // 10 to 25 a week: the whole table fits comfortably in one request for years.
  const { data, error } = await db
    .from('membership_applications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(2000);
  if (error) throw new Error(error.message);
  return (data ?? []) as MembershipApplication[];
}

export async function listEvents(applicationId: string): Promise<ApplicationEvent[]> {
  const { data, error } = await db
    .from('membership_application_events')
    .select('*')
    .eq('application_id', applicationId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ApplicationEvent[];
}

/**
 * Everyone who can own an application: admins plus anyone with a @joinpier.com account
 * (teammates who aren't admins still review). Test aliases like name+test@ are left out.
 */
export async function listTeam(): Promise<TeamMember[]> {
  const { data, error } = await supabase
    .from('members')
    .select('id, first_name, last_name, email')
    .or('role.eq.admin,email.ilike.%@joinpier.com');
  if (error) throw new Error(error.message);
  return teamFromMembers(data ?? []);
}

/** Everyone with a pier.vip account, with activation and last activity. Admin-only RPC. */
export async function listPlatformMembers(): Promise<PlatformMember[]> {
  const { data, error } = await db.rpc('admin_list_platform_members');
  if (error) throw new Error(error.message);
  return (data ?? []) as PlatformMember[];
}

/** Tracker fields only. A status change is a label: it sends nothing and creates no account. */
export async function updateTracker(
  id: string,
  patch: Partial<Pick<MembershipApplication, 'status' | 'owner_id' | 'tags'>>,
): Promise<MembershipApplication> {
  const { data, error } = await db.from('membership_applications').update(patch).eq('id', id).select('*').single();
  if (error) throw new Error(error.message);
  return data as MembershipApplication;
}

export async function addNote(applicationId: string, body: string): Promise<ApplicationEvent> {
  const { data, error } = await db.rpc('add_membership_application_note', {
    p_application_id: applicationId,
    p_body: body,
  });
  if (error) throw new Error(error.message);
  return data as ApplicationEvent;
}

/** Pre-read score from the prediction ledger. The server returns it only after a first call. */
export interface PreReadScore {
  score: number | null;
  predicted_label: string | null;
  confidence: string | null;
  version: string;
  reasoning: string | null;
  created_at: string;
}

async function reviewRpc(fn: string, args: Record<string, unknown>): Promise<MembershipApplication> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as MembershipApplication;
}

/** Records the reviewer's own first call. Locked once set; the score is revealed after this. */
export const recordFirstCall = (applicationId: string, call: 'invite' | 'hold' | 'decline') =>
  reviewRpc('record_application_first_call', { p_application_id: applicationId, p_call: call });

export const recordPreReadCheck = (applicationId: string, accurate: boolean, note?: string) =>
  reviewRpc('record_application_pre_read_check', { p_application_id: applicationId, p_accurate: accurate, p_note: note ?? null });

export const setDeclineReason = (applicationId: string, reason: string) =>
  reviewRpc('set_application_decline_reason', { p_application_id: applicationId, p_reason: reason });

export async function getPreReadScore(applicationId: string): Promise<PreReadScore | null> {
  const { data, error } = await db.rpc('get_application_pre_read_score', { p_application_id: applicationId });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as PreReadScore[];
  return rows[0] ?? null;
}

export interface InvitePreview {
  blocker: string | null;
  already_member: boolean;
  resend: boolean;
  email_configured: boolean;
  to: string;
  subject: string;
  text: string;
}

export interface InviteResult {
  ok: boolean;
  already_member?: boolean;
  member_id: string;
  email_status?: 'sent' | 'failed' | 'not_configured';
  welcome_url?: string;
  expires_at?: string;
}

async function callInvite<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('membership-invite', { body });
  if (error) {
    // supabase-js wraps non-2xx responses; surface the function's own message when there is one.
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      const payload = await ctx.json().catch(() => null);
      if (payload?.message || payload?.error) throw new Error(payload.message ?? payload.error);
    }
    throw new Error(error.message);
  }
  return data as T;
}

export const previewInvite = (applicationId: string) => callInvite<InvitePreview>({ application_id: applicationId, preview: true });
export const sendInvite = (applicationId: string) => callInvite<InviteResult>({ application_id: applicationId });
