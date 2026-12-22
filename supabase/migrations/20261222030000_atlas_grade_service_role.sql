-- Network Atlas, Phase 2: the weekly grade (scripts/atlas/atlas_grade.mjs) runs Atlas against the live data with the
-- service role key, which is not a signed-in admin. These two read functions now also accept the service role.
-- Nothing changes for signed-in users: they still need fund_radar_is_admin().
--
-- Rollback: re-run the two function bodies from 20261222000000_network_atlas.sql and 20261222020000_atlas_embeddings.sql.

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
    'shortlist', COALESCE((SELECT jsonb_agg(jsonb_build_array(s.fund_key, s.person_key, m.first_name, s.added_at))
                           FROM public.atlas_shortlist s LEFT JOIN public.members m ON m.id = s.added_by), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.atlas_semantic(p_query vector(384), p_limit integer DEFAULT 2000)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT (public.fund_radar_is_admin() OR auth.role() = 'service_role') THEN
    RAISE EXCEPTION 'admins only' USING ERRCODE = '42501';
  END IF;
  WITH s AS (
    SELECT e.person_key, 1 - (e.embedding <=> p_query) AS sim FROM public.atlas_embeddings e
  ), stats AS (
    SELECT percentile_cont(0.9) WITHIN GROUP (ORDER BY sim) AS p90,
           percentile_cont(0.99) WITHIN GROUP (ORDER BY sim) AS p99,
           count(*) AS n
      FROM s
  ), top AS (
    SELECT s.person_key, s.sim FROM s, stats WHERE s.sim >= stats.p90
     ORDER BY s.sim DESC LIMIT greatest(1, least(p_limit, 3000))
  )
  SELECT jsonb_build_object(
           'n', stats.n, 'p90', round(stats.p90::numeric, 4), 'p99', round(stats.p99::numeric, 4),
           'hits', COALESCE((SELECT jsonb_agg(jsonb_build_array(top.person_key, round(top.sim::numeric, 4)) ORDER BY top.sim DESC) FROM top), '[]'::jsonb))
    INTO r FROM stats;
  RETURN r;
END $$;

GRANT EXECUTE ON FUNCTION public.atlas_export() TO service_role;
GRANT EXECUTE ON FUNCTION public.atlas_semantic(vector, integer) TO service_role;
