/*
  Members may edit their own row (name, email, phone, preferences, onboarding), but not the columns that
  grant access or money: role, membership tier, ids and billing. Only team admins may change those. Before this, the "Users can update own
  data" policy let any signed-in member set their own role to 'admin' or their tier to Premium.

  The app never changes these columns from a member's session. Edge functions use the service role and
  SQL run by the project owner has no JWT role; both are left alone, as are signed-in admins.

  Rollback:
    DROP TRIGGER IF EXISTS members_protect_privileged_columns ON public.members;
    DROP FUNCTION IF EXISTS public.members_protect_privileged_columns();
*/

CREATE OR REPLACE FUNCTION public.members_protect_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF coalesce(auth.role(), '') IN ('authenticated', 'anon') AND NOT public.fund_radar_is_admin() AND (
       NEW.id IS DISTINCT FROM OLD.id
    OR NEW.role IS DISTINCT FROM OLD.role
    OR NEW.membership_level IS DISTINCT FROM OLD.membership_level
    OR NEW.member_id IS DISTINCT FROM OLD.member_id
    OR NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
    OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
    OR NEW.subscription_tier IS DISTINCT FROM OLD.subscription_tier
    OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  ) THEN
    RAISE EXCEPTION 'These member fields can only be changed by Pier staff' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.members_protect_privileged_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS members_protect_privileged_columns ON public.members;
CREATE TRIGGER members_protect_privileged_columns
  BEFORE UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.members_protect_privileged_columns();
