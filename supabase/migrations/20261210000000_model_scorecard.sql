/*
  Model scorecard: the record every ranking feature is graded against.

  - model_predictions: append-only ledger. One row each time a feature scores something
    (an application pre-read, an Atlas shortlist, an Intro Desk suggestion...). Rows can't be
    edited or deleted, so a prediction can never be rewritten after the outcome is known.
    Only the service role (scheduled tasks, the weekly scorecard) reads or writes it directly.
  - model_outcomes: append-only log of what actually happened (a reviewer's first call, a
    status decision, a pre-read marked wrong, a decline reason, backtest relabels...).
  - membership_applications gains the tracker feedback fields:
      review_call      the reviewer's own first call, recorded BEFORE the pre-read score is
                       shown ("call first, then reveal"). Locked once set.
      pre_read_check   accurate | wrong, with an optional note on what was wrong.
      decline_reason   why an application was declined (fixed list).
    Admins set them only through the SECURITY DEFINER functions below, which also log an
    application event and a model_outcomes row, so the author and time can't be forged.
  - get_application_pre_read_score returns the latest pre-read prediction for an application,
    and only once a first call has been recorded.

  None of this changes a status, sends anything, or touches a member account.

  Rollback:
    DROP FUNCTION IF EXISTS public.record_application_first_call(uuid, text);
    DROP FUNCTION IF EXISTS public.record_application_pre_read_check(uuid, boolean, text);
    DROP FUNCTION IF EXISTS public.set_application_decline_reason(uuid, text);
    DROP FUNCTION IF EXISTS public.get_application_pre_read_score(uuid);
    DROP TABLE IF EXISTS public.model_outcomes;
    DROP TABLE IF EXISTS public.model_predictions;
    DROP FUNCTION IF EXISTS public.model_ledger_append_only();
    ALTER TABLE public.membership_applications
      DROP COLUMN IF EXISTS review_call, DROP COLUMN IF EXISTS review_call_at, DROP COLUMN IF EXISTS review_call_by,
      DROP COLUMN IF EXISTS pre_read_check, DROP COLUMN IF EXISTS pre_read_check_note,
      DROP COLUMN IF EXISTS pre_read_check_at, DROP COLUMN IF EXISTS pre_read_check_by,
      DROP COLUMN IF EXISTS decline_reason;
    (and restore membership_application_events_kind_check to its 20261209 list)
*/

-- ---------------------------------------------------------------- ledger

CREATE TABLE IF NOT EXISTS public.model_predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  feature text NOT NULL,          -- application_pre_read | network_atlas | intro_desk | fund_radar | ...
  version text NOT NULL,          -- prompt / weights version that produced it, e.g. pre-read-v2
  subject_type text NOT NULL,     -- membership_application | contact | fund | meeting | ...
  subject_id text NOT NULL,       -- id of the thing scored (uuid, LinkedIn URL, fund name...)
  context_id text,                -- what it was scored for, when relevant (e.g. the fund for an Atlas rank)
  score numeric,                  -- the feature's own scale, documented per feature
  rank integer,                   -- position in a ranked list, when the feature ranks
  predicted_label text,           -- e.g. invite | hold | decline
  confidence text,                -- low | medium | high
  as_of timestamptz NOT NULL DEFAULT now(), -- information cutoff (backtests set this in the past)
  is_backtest boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT model_predictions_confidence_check CHECK (confidence IS NULL OR confidence IN ('low', 'medium', 'high'))
);

CREATE INDEX IF NOT EXISTS idx_model_predictions_subject
  ON public.model_predictions (feature, subject_type, subject_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_model_predictions_feature_time
  ON public.model_predictions (feature, created_at DESC);

CREATE TABLE IF NOT EXISTS public.model_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  feature text NOT NULL,
  subject_type text NOT NULL,
  subject_id text NOT NULL,
  context_id text,
  outcome text NOT NULL,          -- e.g. first_call, pre_read_check, decline_reason, relabel, deal_status
  value text,                     -- e.g. invite, wrong, not_investor, declined, committed
  amount numeric,                 -- dollars, when the outcome has one
  source text NOT NULL,           -- tracker | crm_sync | backtest_relabel | scorecard | ...
  actor_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_model_outcomes_subject
  ON public.model_outcomes (feature, subject_type, subject_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.model_ledger_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_model_predictions_append_only ON public.model_predictions;
CREATE TRIGGER trg_model_predictions_append_only
  BEFORE UPDATE OR DELETE ON public.model_predictions
  FOR EACH ROW EXECUTE FUNCTION public.model_ledger_append_only();

DROP TRIGGER IF EXISTS trg_model_outcomes_append_only ON public.model_outcomes;
CREATE TRIGGER trg_model_outcomes_append_only
  BEFORE UPDATE OR DELETE ON public.model_outcomes
  FOR EACH ROW EXECUTE FUNCTION public.model_ledger_append_only();

ALTER TABLE public.model_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_outcomes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.model_predictions, public.model_outcomes FROM anon, authenticated;
GRANT SELECT, INSERT ON public.model_predictions, public.model_outcomes TO service_role;
-- No policies for anon/authenticated: reviewers must not read scores directly (they'd see them before
-- making their own call). The tracker reads a score only through get_application_pre_read_score.

-- ---------------------------------------------------------------- tracker feedback fields

ALTER TABLE public.membership_applications
  ADD COLUMN IF NOT EXISTS review_call text,
  ADD COLUMN IF NOT EXISTS review_call_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_call_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pre_read_check text,
  ADD COLUMN IF NOT EXISTS pre_read_check_note text,
  ADD COLUMN IF NOT EXISTS pre_read_check_at timestamptz,
  ADD COLUMN IF NOT EXISTS pre_read_check_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS decline_reason text;

ALTER TABLE public.membership_applications DROP CONSTRAINT IF EXISTS membership_applications_review_call_check;
ALTER TABLE public.membership_applications ADD CONSTRAINT membership_applications_review_call_check
  CHECK (review_call IS NULL OR review_call IN ('invite', 'hold', 'decline'));
ALTER TABLE public.membership_applications DROP CONSTRAINT IF EXISTS membership_applications_pre_read_check_check;
ALTER TABLE public.membership_applications ADD CONSTRAINT membership_applications_pre_read_check_check
  CHECK (pre_read_check IS NULL OR pre_read_check IN ('accurate', 'wrong'));
ALTER TABLE public.membership_applications DROP CONSTRAINT IF EXISTS membership_applications_decline_reason_check;
ALTER TABLE public.membership_applications ADD CONSTRAINT membership_applications_decline_reason_check
  CHECK (decline_reason IS NULL OR decline_reason IN
    ('not_investor', 'not_individual', 'off_thesis', 'too_early', 'duplicate', 'unverified', 'other'));

ALTER TABLE public.membership_application_events DROP CONSTRAINT IF EXISTS membership_application_events_kind_check;
ALTER TABLE public.membership_application_events ADD CONSTRAINT membership_application_events_kind_check CHECK (
  kind IN ('submitted', 'status', 'owner', 'note', 'pre_read', 'receipt_email', 'invite', 'import',
           'first_call', 'pre_read_check', 'decline_reason')
);

-- First call: once per application, before the score is revealed.
CREATE OR REPLACE FUNCTION public.record_application_first_call(p_application_id uuid, p_call text)
RETURNS public.membership_applications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.membership_applications;
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  IF p_call IS NULL OR p_call NOT IN ('invite', 'hold', 'decline') THEN
    RAISE EXCEPTION 'first call must be invite, hold or decline' USING ERRCODE = '22023';
  END IF;

  UPDATE public.membership_applications
     SET review_call = p_call, review_call_at = now(), review_call_by = auth.uid()
   WHERE id = p_application_id AND review_call IS NULL
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.membership_applications WHERE id = p_application_id) THEN
      RAISE EXCEPTION 'a first call is already recorded for this application' USING ERRCODE = '23505';
    END IF;
    RAISE EXCEPTION 'application not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.membership_application_events (application_id, actor_id, kind, to_value)
  VALUES (p_application_id, auth.uid(), 'first_call', p_call);
  INSERT INTO public.model_outcomes (feature, subject_type, subject_id, outcome, value, source, actor_id)
  VALUES ('application_pre_read', 'membership_application', p_application_id::text, 'first_call', p_call, 'tracker', auth.uid());
  RETURN v_row;
END;
$$;

-- Pre-read accuracy: can be changed; every change is logged, the latest wins on the row.
CREATE OR REPLACE FUNCTION public.record_application_pre_read_check(p_application_id uuid, p_accurate boolean, p_note text DEFAULT NULL)
RETURNS public.membership_applications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.membership_applications;
  v_value text := CASE WHEN p_accurate THEN 'accurate' ELSE 'wrong' END;
  v_note text := NULLIF(left(btrim(coalesce(p_note, '')), 1000), '');
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  IF p_accurate IS NULL THEN
    RAISE EXCEPTION 'say whether the pre-read was accurate' USING ERRCODE = '22023';
  END IF;

  UPDATE public.membership_applications
     SET pre_read_check = v_value,
         pre_read_check_note = CASE WHEN p_accurate THEN NULL ELSE v_note END,
         pre_read_check_at = now(),
         pre_read_check_by = auth.uid()
   WHERE id = p_application_id AND pre_read IS NOT NULL
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'no pre-read to check on this application' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.membership_application_events (application_id, actor_id, kind, to_value, body)
  VALUES (p_application_id, auth.uid(), 'pre_read_check', v_value, CASE WHEN p_accurate THEN NULL ELSE v_note END);
  INSERT INTO public.model_outcomes (feature, subject_type, subject_id, outcome, value, source, actor_id, detail)
  VALUES ('application_pre_read', 'membership_application', p_application_id::text, 'pre_read_check', v_value, 'tracker',
          auth.uid(), jsonb_build_object('note', CASE WHEN p_accurate THEN NULL ELSE v_note END));
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_application_decline_reason(p_application_id uuid, p_reason text)
RETURNS public.membership_applications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.membership_applications;
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('not_investor', 'not_individual', 'off_thesis', 'too_early', 'duplicate', 'unverified', 'other') THEN
    RAISE EXCEPTION 'unknown decline reason' USING ERRCODE = '22023';
  END IF;

  UPDATE public.membership_applications SET decline_reason = p_reason
   WHERE id = p_application_id
  RETURNING * INTO v_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'application not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.membership_application_events (application_id, actor_id, kind, to_value)
  VALUES (p_application_id, auth.uid(), 'decline_reason', p_reason);
  INSERT INTO public.model_outcomes (feature, subject_type, subject_id, outcome, value, source, actor_id)
  VALUES ('application_pre_read', 'membership_application', p_application_id::text, 'decline_reason', p_reason, 'tracker', auth.uid());
  RETURN v_row;
END;
$$;

-- The score, only after a first call. Returns no row when there is no call yet or no prediction.
CREATE OR REPLACE FUNCTION public.get_application_pre_read_score(p_application_id uuid)
RETURNS TABLE (score numeric, predicted_label text, confidence text, version text, reasoning text, created_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.membership_applications WHERE id = p_application_id AND review_call IS NOT NULL
  ) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT p.score, p.predicted_label, p.confidence, p.version, p.payload ->> 'reasoning', p.created_at
      FROM public.model_predictions p
     WHERE p.feature = 'application_pre_read'
       AND p.subject_type = 'membership_application'
       AND p.subject_id = p_application_id::text
       AND NOT p.is_backtest
     ORDER BY p.created_at DESC
     LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.model_ledger_append_only() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_application_first_call(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_application_pre_read_check(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_application_decline_reason(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_application_pre_read_score(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_application_first_call(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_application_pre_read_check(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_application_decline_reason(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_application_pre_read_score(uuid) TO authenticated;
