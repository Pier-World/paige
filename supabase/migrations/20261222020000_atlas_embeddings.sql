-- Network Atlas, Phase 2: meaning-based matching next to keywords.
-- Each person's own words (title, firm, industries, expertise, investing strategy, CRM mandate) are embedded with
-- Supabase's built-in gte-small model inside the atlas-embed edge function, so no text leaves Supabase.
-- LP likelihood and the LP / LP-introducer reasoning are left out of the text on purpose: they are shown, never scored.
--
-- Rollback:
/*
    DROP FUNCTION IF EXISTS public.atlas_semantic(vector, integer);
    DROP FUNCTION IF EXISTS public.atlas_embed_store(jsonb);
    DROP FUNCTION IF EXISTS public.atlas_embed_queue(integer, integer, integer);
    DROP FUNCTION IF EXISTS public.atlas_embed_text(text);
    DROP TABLE IF EXISTS public.atlas_embeddings;
*/


CREATE TABLE IF NOT EXISTS public.atlas_embeddings (
  person_key text PRIMARY KEY REFERENCES public.atlas_people(person_key) ON DELETE CASCADE,
  text_hash text NOT NULL,                       -- md5 of the embedded text; a change re-queues the person
  embedding vector(384) NOT NULL,
  embedded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.atlas_embeddings ENABLE ROW LEVEL SECURITY;
-- No policies: only the functions below (and the service role) touch this table.
REVOKE ALL ON public.atlas_embeddings FROM anon, authenticated;

-- The text Atlas embeds for one person. Same fields the keyword matcher reads, minus anything about LP likelihood.
CREATE OR REPLACE FUNCTION public.atlas_embed_text(p_key text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT left(concat_ws('. ',
           nullif(p.title, ''),
           nullif(p.company, ''),
           nullif(p.profile->>'industries', ''),
           nullif(p.profile->>'functional_expertise', ''),
           nullif(p.profile->>'VC Strategy (value)', ''),
           nullif(p.profile->>'VC Strategy (reason)', ''),
           nullif(p.profile->>'Venture Capitalist (reason)', ''),
           nullif(p.profile->>'angel_investor_reason', ''),
           (SELECT nullif(string_agg(f.value, '; ' ORDER BY f.value), '')
              FROM public.atlas_facts f
             WHERE f.person_key = p.person_key AND f.kind IN ('mandate', 'interest', 'investor_type'))
         ), 2000)
    FROM public.atlas_people p
   WHERE p.person_key = p_key
$$;

-- People whose text is new or has changed since it was embedded. Service role only (the edge function's backfill).
-- p_shard / p_shards split the queue so several backfill workers can run at once without overlapping.
CREATE OR REPLACE FUNCTION public.atlas_embed_queue(p_limit integer DEFAULT 50, p_shard integer DEFAULT 0, p_shards integer DEFAULT 1)
RETURNS TABLE (person_key text, body text, text_hash text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH t AS (
    SELECT p.person_key, public.atlas_embed_text(p.person_key) AS body FROM public.atlas_people p
  )
  SELECT t.person_key, t.body, md5(t.body)
    FROM t LEFT JOIN public.atlas_embeddings e ON e.person_key = t.person_key
   WHERE length(t.body) > 0 AND (e.person_key IS NULL OR e.text_hash <> md5(t.body))
     AND mod(abs(hashtext(t.person_key)), greatest(1, p_shards)) = p_shard
   ORDER BY t.person_key
   LIMIT greatest(1, least(p_limit, 500))
$$;

CREATE OR REPLACE FUNCTION public.atlas_embed_store(p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE n integer;
BEGIN
  INSERT INTO public.atlas_embeddings (person_key, text_hash, embedding, embedded_at)
  SELECT r->>'person_key', r->>'text_hash', (r->>'embedding')::vector(384), now()
    FROM jsonb_array_elements(p_rows) r
    JOIN public.atlas_people p ON p.person_key = r->>'person_key'
  ON CONFLICT (person_key) DO UPDATE
    SET text_hash = excluded.text_hash, embedding = excluded.embedding, embedded_at = excluded.embedded_at;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.atlas_embed_text(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.atlas_embed_queue(integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.atlas_embed_store(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atlas_embed_text(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.atlas_embed_queue(integer, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.atlas_embed_store(jsonb) TO service_role;

-- How close in meaning each person is to a fund description. Admins only.
-- Returns everyone in the network's closest tenth (at most p_limit people) plus where the network sits (90th and 99th
-- percentile), so the page can turn a raw cosine into "how unusually close is this person" without a fixed threshold.
CREATE OR REPLACE FUNCTION public.atlas_semantic(p_query vector(384), p_limit integer DEFAULT 2000)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.fund_radar_is_admin() THEN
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

REVOKE ALL ON FUNCTION public.atlas_semantic(vector, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atlas_semantic(vector, integer) TO authenticated;
