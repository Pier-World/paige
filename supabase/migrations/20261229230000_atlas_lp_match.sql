-- Network Atlas: LP match.
--   - atlas_facts gains the kind 'trait': evidence that a person has one trait an LP search looks for.
--     value = the trait's key; detail = {"level": "confirmed" | "public" | "inferred" | "excluded", "why", "quote"};
--     source_ref = the link or meeting id that lets anyone check it.
--   - atlas_fund_traits: what an LP for one fund should look like, saved with the fund. atlas_funds is rewritten by
--     the nightly sync, so this is its own table, joined by the fund's pipeline name.
--   - atlas_export returns those lists as fund_traits.
-- Additive. Existing pages ignore the new key.
--
-- Rollback:
--   re-run atlas_export() from 20261222030000_atlas_grade_service_role.sql;
--   DROP TABLE IF EXISTS public.atlas_fund_traits;
--   DELETE FROM public.atlas_facts WHERE kind = 'trait'; then restore the kind check without 'trait'.

ALTER TABLE public.atlas_facts DROP CONSTRAINT IF EXISTS atlas_facts_kind_check;
ALTER TABLE public.atlas_facts ADD CONSTRAINT atlas_facts_kind_check CHECK (kind IN (
  'relationship', 'gp_lp', 'investor_type', 'mandate', 'deal_status', 'pier_member', 'owner',
  'interest', 'lp_position', 'check_size', 'passed', 'feedback', 'event', 'role_change', 'trait'));

CREATE TABLE IF NOT EXISTS public.atlas_fund_traits (
  fund_name text NOT NULL,                        -- the fund's name in the pipeline
  trait_key text NOT NULL CHECK (trait_key ~ '^[a-z0-9_]{2,40}$'),
  label text NOT NULL CHECK (label <> ''),
  points numeric NOT NULL CHECK (points > 0 AND points <= 30),
  terms text[] NOT NULL DEFAULT '{}',             -- phrases that show the trait; a leading "-" marks a phrase to ignore
  position smallint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (fund_name, trait_key)
);

ALTER TABLE public.atlas_fund_traits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.atlas_fund_traits FROM anon, authenticated;
GRANT SELECT ON public.atlas_fund_traits TO authenticated;
GRANT ALL ON public.atlas_fund_traits TO service_role;
DROP POLICY IF EXISTS "Admins read atlas fund traits" ON public.atlas_fund_traits;
CREATE POLICY "Admins read atlas fund traits" ON public.atlas_fund_traits FOR SELECT TO authenticated
  USING (public.fund_radar_is_admin());

CREATE OR REPLACE FUNCTION public.atlas_export()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.fund_radar_is_admin() OR auth.role() = 'service_role') THEN
    RAISE EXCEPTION 'admins only' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'as_of', now(),
    'people', COALESCE((SELECT jsonb_agg(jsonb_build_array(p.person_key, p.first_name, p.last_name, p.linkedin_url, p.company, p.title, p.location, p.profile))
                        FROM public.atlas_people p), '[]'::jsonb),
    'connections', COALESCE((SELECT jsonb_agg(jsonb_build_array(c.person_key, c.owner_label, c.owner_name, c.connected_on))
                             FROM public.atlas_connections c), '[]'::jsonb),
    'facts', COALESCE((SELECT jsonb_agg(jsonb_build_array(f.person_key, f.kind, f.value, f.detail, f.source, f.source_ref, f.observed_on))
                       FROM public.atlas_facts f), '[]'::jsonb),
    'funds', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', f.name, 'focus', f.focus, 'strategy', f.strategy, 'stage', f.stage,
                                                      'target', f.target, 'manager', f.manager, 'url', f.notion_url))
                       FROM public.atlas_funds f WHERE f.stage <> 'Passed'), '[]'::jsonb),
    'fund_traits', COALESCE((SELECT jsonb_agg(jsonb_build_array(t.fund_name, t.trait_key, t.label, t.points, t.terms) ORDER BY t.fund_name, t.position)
                             FROM public.atlas_fund_traits t), '[]'::jsonb),
    'shortlist', COALESCE((SELECT jsonb_agg(jsonb_build_array(s.fund_key, s.person_key, m.first_name, s.added_at))
                           FROM public.atlas_shortlist s LEFT JOIN public.members m ON m.id = s.added_by), '[]'::jsonb)
  );
END;
$$;
