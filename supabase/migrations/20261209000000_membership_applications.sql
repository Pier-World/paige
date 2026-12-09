/*
  Membership applications (joinpier.com/apply) and the team's review tracker (pier.vip /admin/applications).

  - membership_applications: one row per application. Public inserts happen only through the
    `membership-apply` edge function (service role); anon/authenticated never touch the table directly.
  - Admins (members.role = 'admin') read everything and may edit only the tracker fields
    (status, owner_id, tags). Changing a status sends nothing and changes no account: the only
    action with side effects is the `membership-invite` edge function, called by an explicit button.
  - membership_application_events: append-only history (submitted, status/owner changes, notes,
    pre-read, receipt email, invite). Status/owner history is written by a trigger so it can't be skipped.
  - Notes are events of kind 'note' so the history and the notes log are one timeline.

  Rollback:
    DROP TABLE IF EXISTS public.membership_application_events;
    DROP TABLE IF EXISTS public.membership_applications;
    DROP FUNCTION IF EXISTS public.membership_application_log_change();
    DROP FUNCTION IF EXISTS public.add_membership_application_note(uuid, text);
*/

CREATE TABLE IF NOT EXISTS public.membership_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  -- Tracker fields (team-editable)
  status text NOT NULL DEFAULT 'new',
  owner_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  tags text[] NOT NULL DEFAULT '{}',
  status_changed_at timestamptz NOT NULL DEFAULT now(),

  -- Who they are
  first_name text NOT NULL,
  last_name text NOT NULL,
  email text NOT NULL,
  phone text,
  linkedin_url text,
  city text,
  firm text,
  title text,

  -- What they do
  investor_role text,           -- lp | gp | both | other
  lp_type text,                 -- family_office, fund_of_funds, endowment, ... (LP / both)
  check_size text,              -- range key (LP / both)
  fund_number text,             -- 1 | 2 | 3 | 4_plus (GP / both)
  fund_target_size text,        -- range key (GP / both)
  fund_strategy text,           -- venture | private_equity | credit | ... (GP / both)
  raising_now boolean,          -- GP / both
  interests text[] NOT NULL DEFAULT '{}',
  goals text,                   -- free text: what they want from Pier

  -- How they found Pier
  referrer_name text,
  referrer_member_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  heard_from text,

  -- Raw submission + attribution (everything the form sent, for questions added later)
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  attribution jsonb NOT NULL DEFAULT '{}'::jsonb,
  source text NOT NULL DEFAULT 'joinpier.com',
  user_agent text,

  -- Automatic, informational only
  pre_read jsonb,
  pre_read_at timestamptz,
  receipt_email_status text,    -- sent | failed | not_configured | skipped
  receipt_sent_at timestamptz,

  -- Membership (set only by the invite function)
  member_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  invited_at timestamptz,
  invited_by uuid REFERENCES public.members(id) ON DELETE SET NULL,

  CONSTRAINT membership_applications_status_check CHECK (
    status IN ('new', 'reviewing', 'call', 'approved', 'invited', 'declined', 'on_hold')
  ),
  CONSTRAINT membership_applications_role_check CHECK (
    investor_role IS NULL OR investor_role IN ('lp', 'gp', 'both', 'other')
  ),
  CONSTRAINT membership_applications_email_check CHECK (email = lower(btrim(email)) AND email LIKE '%@%')
);

CREATE INDEX IF NOT EXISTS idx_membership_applications_status ON public.membership_applications (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_membership_applications_email ON public.membership_applications (email);
CREATE INDEX IF NOT EXISTS idx_membership_applications_created ON public.membership_applications (created_at DESC);

CREATE TABLE IF NOT EXISTS public.membership_application_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.membership_applications(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  kind text NOT NULL,
  from_value text,
  to_value text,
  body text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT membership_application_events_kind_check CHECK (
    kind IN ('submitted', 'status', 'owner', 'note', 'pre_read', 'receipt_email', 'invite', 'import')
  )
);

CREATE INDEX IF NOT EXISTS idx_membership_application_events_app
  ON public.membership_application_events (application_id, created_at);

-- History trigger: every status/owner change is logged with the acting admin (auth.uid(), null for service role).
CREATE OR REPLACE FUNCTION public.membership_application_log_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_changed_at := now();
    INSERT INTO public.membership_application_events (application_id, actor_id, kind, from_value, to_value)
    VALUES (NEW.id, auth.uid(), 'status', OLD.status, NEW.status);
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    INSERT INTO public.membership_application_events (application_id, actor_id, kind, from_value, to_value)
    VALUES (NEW.id, auth.uid(), 'owner', OLD.owner_id::text, NEW.owner_id::text);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_membership_application_log_change ON public.membership_applications;
CREATE TRIGGER trg_membership_application_log_change
  BEFORE UPDATE ON public.membership_applications
  FOR EACH ROW EXECUTE FUNCTION public.membership_application_log_change();

-- Notes: admins add them through this function so author and time can't be forged.
CREATE OR REPLACE FUNCTION public.add_membership_application_note(p_application_id uuid, p_body text)
RETURNS public.membership_application_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.membership_application_events;
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  IF p_body IS NULL OR btrim(p_body) = '' THEN
    RAISE EXCEPTION 'empty note' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.membership_application_events (application_id, actor_id, kind, body)
  VALUES (p_application_id, auth.uid(), 'note', left(btrim(p_body), 4000))
  RETURNING * INTO v_row;
  UPDATE public.membership_applications SET updated_at = now() WHERE id = p_application_id;
  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.membership_application_log_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.add_membership_application_note(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_membership_application_note(uuid, text) TO authenticated;

ALTER TABLE public.membership_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_application_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.membership_applications, public.membership_application_events FROM anon, authenticated;
GRANT SELECT ON public.membership_applications, public.membership_application_events TO authenticated;
GRANT UPDATE (status, owner_id, tags) ON public.membership_applications TO authenticated;
GRANT ALL ON public.membership_applications, public.membership_application_events TO service_role;

DROP POLICY IF EXISTS "Admins read applications" ON public.membership_applications;
CREATE POLICY "Admins read applications" ON public.membership_applications
  FOR SELECT TO authenticated USING (public.fund_radar_is_admin());
DROP POLICY IF EXISTS "Admins update tracker fields" ON public.membership_applications;
CREATE POLICY "Admins update tracker fields" ON public.membership_applications
  FOR UPDATE TO authenticated USING (public.fund_radar_is_admin()) WITH CHECK (public.fund_radar_is_admin());
DROP POLICY IF EXISTS "Admins read application events" ON public.membership_application_events;
CREATE POLICY "Admins read application events" ON public.membership_application_events
  FOR SELECT TO authenticated USING (public.fund_radar_is_admin());
