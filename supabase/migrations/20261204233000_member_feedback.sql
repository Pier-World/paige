/*
  Member feedback

  Backs the floating "Feedback" button on member pages. Members can submit
  feedback as themselves and nothing else: they cannot read other members' notes,
  set status, or edit/delete rows. Pier triages with the service role (daily
  health check) or as an admin member.

  Triage contract (read by the daily health check):
    SELECT * FROM public.member_feedback WHERE status = 'new' ORDER BY created_at;
  status: new -> triaged -> in_progress -> resolved | dismissed

  Rollback:
    DROP TABLE IF EXISTS public.member_feedback;
    DROP FUNCTION IF EXISTS public.member_feedback_touch_updated_at();
*/

CREATE TABLE IF NOT EXISTS public.member_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL DEFAULT auth.uid(),
  page text,
  category text,
  message text NOT NULL,
  user_agent text,
  status text NOT NULL DEFAULT 'new',
  triage_notes text,
  triaged_at timestamptz,
  CONSTRAINT member_feedback_message_length
    CHECK (char_length(btrim(message)) BETWEEN 3 AND 4000),
  CONSTRAINT member_feedback_category_valid
    CHECK (
      category IS NULL
      OR category IN ('deal_flow', 'gatherings', 'network', 'partners', 'bug', 'idea')
    ),
  CONSTRAINT member_feedback_status_valid
    CHECK (status IN ('new', 'triaged', 'in_progress', 'resolved', 'dismissed')),
  CONSTRAINT member_feedback_page_length CHECK (page IS NULL OR char_length(page) <= 500),
  CONSTRAINT member_feedback_user_agent_length
    CHECK (user_agent IS NULL OR char_length(user_agent) <= 500)
);

COMMENT ON TABLE public.member_feedback IS
  'Feedback members send from the platform feedback button. Triaged daily; status starts at new.';

CREATE INDEX IF NOT EXISTS member_feedback_status_created_at_idx
  ON public.member_feedback (status, created_at DESC);
CREATE INDEX IF NOT EXISTS member_feedback_user_id_idx
  ON public.member_feedback (user_id);

CREATE OR REPLACE FUNCTION public.member_feedback_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS member_feedback_touch_updated_at ON public.member_feedback;
CREATE TRIGGER member_feedback_touch_updated_at
  BEFORE UPDATE ON public.member_feedback
  FOR EACH ROW EXECUTE FUNCTION public.member_feedback_touch_updated_at();

ALTER TABLE public.member_feedback ENABLE ROW LEVEL SECURITY;

-- Column-level grants: members can only write the fields the form sends, so they
-- can never set status or triage fields even though RLS permits the insert.
REVOKE ALL ON TABLE public.member_feedback FROM anon, authenticated;
GRANT INSERT (user_id, page, category, message, user_agent)
  ON TABLE public.member_feedback TO authenticated;
GRANT SELECT ON TABLE public.member_feedback TO authenticated;
GRANT UPDATE (status, triage_notes, triaged_at)
  ON TABLE public.member_feedback TO authenticated;
GRANT ALL ON TABLE public.member_feedback TO service_role;

DROP POLICY IF EXISTS "Members submit their own feedback" ON public.member_feedback;
CREATE POLICY "Members submit their own feedback"
  ON public.member_feedback
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins read feedback" ON public.member_feedback;
CREATE POLICY "Admins read feedback"
  ON public.member_feedback
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.members
      WHERE members.id = auth.uid() AND members.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins triage feedback" ON public.member_feedback;
CREATE POLICY "Admins triage feedback"
  ON public.member_feedback
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.members
      WHERE members.id = auth.uid() AND members.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.members
      WHERE members.id = auth.uid() AND members.role = 'admin'
    )
  );
