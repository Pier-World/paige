/*
  Active members tab in the applications tracker (pier.vip /admin/applications).

  admin_list_platform_members() lists everyone with a pier.vip account (public.members), with:
    - activated:       they have signed in at least once (auth.users.last_sign_in_at is set)
    - last_sign_in_at: last time they signed in
    - last_active_at:  the later of last sign-in and their latest session refresh
                       (auth.sessions), so someone who stays signed in still shows as active.
                       Sessions are deleted on sign-out or expiry, so this can only fall back
                       to the last sign-in, never forward.
    - onboarding_completed, membership level, account creation date
    - the linked membership application (if any), by member_id or by email.

  Admin only (fund_radar_is_admin). auth.* is read inside this SECURITY DEFINER function; the
  client never gets direct access to auth tables. Read-only: it changes nothing.

  Rollback:
    DROP FUNCTION IF EXISTS public.admin_list_platform_members();
*/

CREATE OR REPLACE FUNCTION public.admin_list_platform_members()
RETURNS TABLE (
  member_id uuid,
  first_name text,
  last_name text,
  email text,
  role text,
  membership_level text,
  account_created_at timestamptz,
  onboarding_completed boolean,
  activated boolean,
  last_sign_in_at timestamptz,
  last_active_at timestamptz,
  application_id uuid,
  application_status text,
  invited_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH sess AS (
    SELECT s.user_id, max(greatest(s.updated_at, s.refreshed_at::timestamptz)) AS last_session_at
      FROM auth.sessions s
     GROUP BY s.user_id
  ),
  app AS (
    SELECT DISTINCT ON (m.id) m.id AS member_id, a.id, a.status, a.invited_at
      FROM public.members m
      JOIN public.membership_applications a
        ON a.member_id = m.id OR lower(a.email) = lower(m.email)
     ORDER BY m.id, (a.member_id = m.id) DESC, a.created_at DESC
  )
  SELECT
    m.id,
    m.first_name::text,
    m.last_name::text,
    m.email::text,
    m.role::text,
    m.membership_level::text,
    coalesce(m.created_at::timestamptz, u.created_at::timestamptz),
    coalesce(m.onboarding_completed, false)::boolean,
    u.last_sign_in_at IS NOT NULL,
    u.last_sign_in_at::timestamptz,
    CASE
      WHEN u.last_sign_in_at IS NULL AND sess.last_session_at IS NULL THEN NULL
      ELSE greatest(u.last_sign_in_at::timestamptz, sess.last_session_at)
    END,
    app.id,
    app.status,
    app.invited_at::timestamptz
  FROM public.members m
  LEFT JOIN auth.users u ON u.id = m.id
  LEFT JOIN sess ON sess.user_id = m.id
  LEFT JOIN app ON app.member_id = m.id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_platform_members() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_platform_members() TO authenticated;
