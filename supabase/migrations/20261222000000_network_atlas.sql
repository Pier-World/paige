/*
  Network Atlas, phase 1: the team's contacts and what we know about them, in one place that learns.

  - atlas_people: one row per person, keyed by their LinkedIn path (linkedin.com/in/<slug>) or, when a
    source has no LinkedIn link, by "name|firm". LinkedIn profile fields (LI Profiler) sit in `profile`.
  - atlas_connections: who on the team is connected to whom, and since when (one row per person per teammate).
  - atlas_facts: dated facts about a person, each with its source and a pointer back to it
    (CRM relationship, deal tab status, an interest stated in a Granola note, team feedback in Atlas...).
    The nightly sync rewrites the facts it owns (source 'crm', 'deal_tab'); facts from Granola and from
    Atlas feedback accumulate.
  - atlas_shortlist: the team's shared shortlist per fund.
  - atlas_funds: the Notion fund pipeline, copied in nightly.

  Every table is admin-only (members.role = 'admin'), like the Venture Terminal tables. Atlas logs each
  ranking it shows into model_predictions (feature 'network_atlas') through atlas_log_search, and
  feedback into model_outcomes, so the weekly scorecard can grade it.

  Nothing here contacts anyone or changes a CRM status.

  Rollback:
    DROP FUNCTION IF EXISTS public.atlas_export();
    DROP FUNCTION IF EXISTS public.atlas_log_search(text, text, text, jsonb);
    DROP FUNCTION IF EXISTS public.atlas_add_feedback(text, text, text, text);
    DROP FUNCTION IF EXISTS public.atlas_upload_network(text, text, jsonb);
    DROP TABLE IF EXISTS public.atlas_funds, public.atlas_shortlist, public.atlas_facts, public.atlas_connections, public.atlas_people;
*/

CREATE TABLE IF NOT EXISTS public.atlas_people (
  person_key text PRIMARY KEY,
  first_name text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT '',
  linkedin_url text,
  company text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  profile jsonb NOT NULL DEFAULT '{}'::jsonb,   -- LI Profiler columns, by their sheet names
  profiled_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.atlas_connections (
  person_key text NOT NULL REFERENCES public.atlas_people(person_key) ON DELETE CASCADE,
  owner_label text NOT NULL,                     -- teammate label shown in Atlas: Spencer, Ben, David, Laurent...
  owner_name text NOT NULL DEFAULT '',
  connected_on text NOT NULL DEFAULT '',         -- as LinkedIn exports it ("18 Dec 2026")
  source_file text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (person_key, owner_label)
);
CREATE INDEX IF NOT EXISTS idx_atlas_connections_owner ON public.atlas_connections (owner_label);

CREATE TABLE IF NOT EXISTS public.atlas_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_key text NOT NULL REFERENCES public.atlas_people(person_key) ON DELETE CASCADE,
  kind text NOT NULL,
  value text NOT NULL DEFAULT '',
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,     -- e.g. {"deal":"Kinetica"} or {"quote":"...","meeting":"..."}
  source text NOT NULL,
  source_ref text NOT NULL DEFAULT '',           -- a link or id that lets anyone check the fact
  observed_on date,
  created_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT atlas_facts_kind_check CHECK (kind IN (
    'relationship', 'gp_lp', 'investor_type', 'mandate', 'deal_status', 'pier_member', 'owner',
    'interest', 'lp_position', 'check_size', 'passed', 'feedback', 'event', 'role_change')),
  CONSTRAINT atlas_facts_source_check CHECK (source IN ('crm', 'deal_tab', 'granola', 'platform', 'atlas', 'event', 'li_profiler', 'web'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_atlas_facts ON public.atlas_facts (person_key, kind, source, source_ref, value);
CREATE INDEX IF NOT EXISTS idx_atlas_facts_person ON public.atlas_facts (person_key);
CREATE INDEX IF NOT EXISTS idx_atlas_facts_source ON public.atlas_facts (source);

-- The Notion fund pipeline, copied in by the nightly sync so the Atlas page can list funds without Notion access.
CREATE TABLE IF NOT EXISTS public.atlas_funds (
  name text PRIMARY KEY,
  focus text NOT NULL DEFAULT '',
  strategy text[] NOT NULL DEFAULT '{}',
  stage text NOT NULL DEFAULT '',
  target numeric,
  manager text NOT NULL DEFAULT '',
  notion_url text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.atlas_shortlist (
  fund_key text NOT NULL,                        -- the fund's name as Atlas shows it, lower-cased
  person_key text NOT NULL REFERENCES public.atlas_people(person_key) ON DELETE CASCADE,
  added_by uuid DEFAULT auth.uid() REFERENCES public.members(id) ON DELETE SET NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  note text NOT NULL DEFAULT '',
  PRIMARY KEY (fund_key, person_key)
);

ALTER TABLE public.atlas_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atlas_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atlas_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atlas_shortlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atlas_funds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.atlas_people, public.atlas_connections, public.atlas_facts, public.atlas_shortlist, public.atlas_funds FROM anon;
DROP POLICY IF EXISTS "Admins read atlas funds" ON public.atlas_funds;
CREATE POLICY "Admins read atlas funds" ON public.atlas_funds FOR SELECT TO authenticated USING (public.fund_radar_is_admin());

DROP POLICY IF EXISTS "Admins read atlas people" ON public.atlas_people;
CREATE POLICY "Admins read atlas people" ON public.atlas_people FOR SELECT TO authenticated USING (public.fund_radar_is_admin());
DROP POLICY IF EXISTS "Admins read atlas connections" ON public.atlas_connections;
CREATE POLICY "Admins read atlas connections" ON public.atlas_connections FOR SELECT TO authenticated USING (public.fund_radar_is_admin());
DROP POLICY IF EXISTS "Admins read atlas facts" ON public.atlas_facts;
CREATE POLICY "Admins read atlas facts" ON public.atlas_facts FOR SELECT TO authenticated USING (public.fund_radar_is_admin());
DROP POLICY IF EXISTS "Admins manage the atlas shortlist" ON public.atlas_shortlist;
CREATE POLICY "Admins manage the atlas shortlist" ON public.atlas_shortlist FOR ALL TO authenticated
  USING (public.fund_radar_is_admin()) WITH CHECK (public.fund_radar_is_admin());
-- Signed-in users read through RLS (admins only) and write only through the atlas_* functions; new public
-- tables get broad default grants in Supabase, so take the write ones back explicitly.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.atlas_people, public.atlas_connections, public.atlas_facts, public.atlas_funds FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.atlas_shortlist FROM authenticated;
GRANT SELECT ON public.atlas_people, public.atlas_connections, public.atlas_facts, public.atlas_funds TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.atlas_shortlist TO authenticated;
GRANT ALL ON public.atlas_people, public.atlas_connections, public.atlas_facts, public.atlas_shortlist, public.atlas_funds TO service_role;

-- Everything the Atlas page needs, in one compact call (arrays, not objects, to keep it small).
CREATE OR REPLACE FUNCTION public.atlas_export()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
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
    'shortlist', COALESCE((SELECT jsonb_agg(jsonb_build_array(s.fund_key, s.person_key, m.first_name, s.added_at))
                           FROM public.atlas_shortlist s LEFT JOIN public.members m ON m.id = s.added_by), '[]'::jsonb)
  );
END;
$$;

-- Log the top of a ranking so the scorecard can grade it later. p_top: [{"person_key","rank","score","propensity","reach","base"}...]
CREATE OR REPLACE FUNCTION public.atlas_log_search(p_fund text, p_fund_text text, p_version text, p_top jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
    RAISE EXCEPTION 'admins only' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.model_predictions (feature, version, subject_type, subject_id, context_id, score, rank, payload)
  SELECT 'network_atlas', left(coalesce(p_version, 'unknown'), 40), 'contact', t->>'person_key', left(p_fund, 300),
         (t->>'score')::numeric, (t->>'rank')::integer,
         jsonb_build_object('base', t->'base', 'propensity', t->'propensity', 'reach', t->'reach',
                            'fund_text', left(coalesce(p_fund_text, ''), 2000), 'by', auth.uid())
  FROM jsonb_array_elements(p_top) AS t
  WHERE coalesce(t->>'person_key', '') <> ''
  LIMIT 100;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- One-tap feedback from the Atlas page: becomes a fact on the person and an outcome for the scorecard.
CREATE OR REPLACE FUNCTION public.atlas_add_feedback(p_person_key text, p_reason text, p_fund text, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
    RAISE EXCEPTION 'admins only' USING ERRCODE = '42501';
  END IF;
  IF p_reason NOT IN ('not_an_lp', 'wrong_thesis', 'dont_know_them', 'already_passed', 'good_fit') THEN
    RAISE EXCEPTION 'unknown reason %', p_reason USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.atlas_facts (person_key, kind, value, detail, source, source_ref, observed_on, created_by)
  VALUES (p_person_key, 'feedback', p_reason, jsonb_build_object('fund', p_fund, 'note', left(coalesce(p_note, ''), 500)),
          'atlas', coalesce(p_fund, '') || ':' || auth.uid()::text, current_date, auth.uid())
  ON CONFLICT (person_key, kind, source, source_ref, value) DO NOTHING;
  INSERT INTO public.model_outcomes (feature, subject_type, subject_id, context_id, outcome, value, source, actor_id, detail)
  VALUES ('network_atlas', 'contact', p_person_key, p_fund, 'atlas_feedback', p_reason, 'atlas', auth.uid(),
          jsonb_build_object('note', left(coalesce(p_note, ''), 500)));
END;
$$;

-- A teammate adds their own LinkedIn export from the page. p_rows: [{"first","last","url","company","title","connected_on"}...]
CREATE OR REPLACE FUNCTION public.atlas_upload_network(p_label text, p_owner text, p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n_people integer;
  n_links integer;
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
    RAISE EXCEPTION 'admins only' USING ERRCODE = '42501';
  END IF;
  IF coalesce(trim(p_label), '') = '' THEN
    RAISE EXCEPTION 'a label is required' USING ERRCODE = '22023';
  END IF;
  WITH r AS (
    SELECT DISTINCT ON (k) k, x
    FROM (
      SELECT x, CASE WHEN x->>'url' ~* 'linkedin\.com/in/'
                     THEN lower(regexp_replace(regexp_replace(regexp_replace(x->>'url', '^https?://(www\.)?', ''), '[?#].*$', ''), '/+$', ''))
                     ELSE lower(coalesce(x->>'first', '') || '|' || coalesce(x->>'last', '') || '|' || coalesce(x->>'company', '')) END AS k
      FROM jsonb_array_elements(p_rows) AS x
      WHERE coalesce(x->>'first', '') <> '' OR coalesce(x->>'url', '') <> ''
    ) s
    ORDER BY k
  ), up AS (
    INSERT INTO public.atlas_people AS p (person_key, first_name, last_name, linkedin_url, company, title)
    SELECT k, coalesce(x->>'first', ''), coalesce(x->>'last', ''), nullif(x->>'url', ''), coalesce(x->>'company', ''), coalesce(x->>'title', '')
    FROM r
    ON CONFLICT (person_key) DO UPDATE
      SET company = CASE WHEN excluded.company <> '' THEN excluded.company ELSE p.company END,
          title = CASE WHEN excluded.title <> '' THEN excluded.title ELSE p.title END,
          updated_at = now()
    RETURNING 1
  ), links AS (
    INSERT INTO public.atlas_connections (person_key, owner_label, owner_name, connected_on, source_file)
    SELECT k, p_label, coalesce(p_owner, p_label), coalesce(x->>'connected_on', ''), 'upload ' || current_date::text
    FROM r
    ON CONFLICT (person_key, owner_label) DO UPDATE SET connected_on = excluded.connected_on, updated_at = now()
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM up), (SELECT count(*) FROM links) INTO n_people, n_links;
  RETURN jsonb_build_object('people', n_people, 'connections', n_links);
END;
$$;

REVOKE ALL ON FUNCTION public.atlas_export() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.atlas_log_search(text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.atlas_add_feedback(text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.atlas_upload_network(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atlas_export() TO authenticated;
GRANT EXECUTE ON FUNCTION public.atlas_log_search(text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.atlas_add_feedback(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.atlas_upload_network(text, text, jsonb) TO authenticated;
