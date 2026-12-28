/*
  1. Listing photos: capital_deals.cover_image_url. Existing listings each get one of the
     public-domain photos in public/deal-photos, in rotation, so neighbours never match.
  2. Standard members see the real name of a closed deal. Open and closing deals keep
     showing public_name when one is set.

  public_name already exists in production; it is added here so a fresh database matches.
  The preview function gains a column, which Postgres only allows through DROP and CREATE.
  Run this before deploying the app version that saves cover_image_url. The app version
  before it ignores the new column, so nothing breaks in between.
*/

BEGIN;

ALTER TABLE public.capital_deals
  ADD COLUMN IF NOT EXISTS public_name text,
  ADD COLUMN IF NOT EXISTS cover_image_url text;

COMMENT ON COLUMN public.capital_deals.public_name IS
  'Name shown to Standard members while a deal is open or closing. Falls back to name.';
COMMENT ON COLUMN public.capital_deals.cover_image_url IS
  'Listing photo: an https address or a path such as /deal-photos/vault.jpg. Empty uses the app default.';

WITH photos AS (
  SELECT ARRAY[
      '/deal-photos/vault.jpg',
      '/deal-photos/silos.jpg',
      '/deal-photos/lens.jpg',
      '/deal-photos/turbine.jpg',
      '/deal-photos/ggtower.jpg',
      '/deal-photos/stair.jpg',
      '/deal-photos/manh.jpg',
      '/deal-photos/seagram.jpg',
      '/deal-photos/library.jpg',
      '/deal-photos/hoover.jpg',
      '/deal-photos/tunnel.jpg',
      '/deal-photos/freeway.jpg',
      '/deal-photos/dome.jpg',
      '/deal-photos/damrow.jpg',
      '/deal-photos/array.jpg',
      '/deal-photos/lever.jpg',
      '/deal-photos/lensup.jpg'
  ] AS paths
),
ordered AS (
  SELECT
    id,
    row_number() OVER (
      ORDER BY
        CASE status WHEN 'closing' THEN 0 WHEN 'open' THEN 1 WHEN 'closed' THEN 2 ELSE 3 END,
        close_date ASC NULLS LAST,
        sort_order ASC,
        published_at DESC NULLS LAST,
        id
    ) - 1 AS position
  FROM public.capital_deals
)
UPDATE public.capital_deals AS deals
SET cover_image_url = photos.paths[1 + (ordered.position % cardinality(photos.paths))::int]
FROM ordered, photos
WHERE deals.id = ordered.id
  AND deals.cover_image_url IS NULL;

DROP FUNCTION IF EXISTS public.published_capital_deal_previews(uuid, text);

CREATE FUNCTION public.published_capital_deal_previews(
  p_id uuid DEFAULT NULL,
  p_slug text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  slug text,
  name text,
  manager_name text,
  deal_type text,
  asset_class text,
  status text,
  geography text,
  sectors text[],
  description text,
  why_pier_selected text,
  published_at timestamptz,
  sort_order integer,
  has_target boolean,
  has_min_commitment boolean,
  has_return boolean,
  has_close_date boolean,
  has_progress boolean,
  has_holding_period boolean,
  has_liquidity boolean,
  has_vintage boolean,
  has_moic boolean,
  cover_image_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    deals.id,
    deals.slug,
    CASE
      WHEN deals.status = 'closed' THEN deals.name
      ELSE COALESCE(NULLIF(btrim(deals.public_name), ''), deals.name)
    END AS name,
    deals.manager_name,
    deals.deal_type,
    deals.asset_class,
    deals.status,
    deals.geography,
    deals.sectors,
    deals.description,
    COALESCE(NULLIF(btrim(deals.why_pier_selected), ''), NULLIF(btrim(deals.thesis), '')) AS why_pier_selected,
    deals.published_at,
    deals.sort_order,
    deals.target_size > 0 AS has_target,
    COALESCE(deals.min_commitment, 0) > 0 AS has_min_commitment,
    CASE
      WHEN deals.return_metric_type = 'none' THEN false
      WHEN deals.return_metric_type = 'custom' AND btrim(COALESCE(deals.return_display, '')) <> '' THEN true
      WHEN deals.return_metric_type = 'moic' AND COALESCE(deals.moic_target, 0) > 0 THEN true
      WHEN deals.return_metric_type = 'yield' AND btrim(COALESCE(deals.return_display, '')) <> '' THEN true
      WHEN deals.return_metric_type = 'irr' AND COALESCE(deals.target_irr, 0) > 0 THEN true
      WHEN btrim(COALESCE(deals.return_display, '')) <> '' THEN true
      WHEN COALESCE(deals.target_irr, 0) > 0 THEN true
      WHEN COALESCE(deals.moic_target, 0) > 0 THEN true
      ELSE false
    END AS has_return,
    deals.close_date IS NOT NULL AS has_close_date,
    (
      deals.target_size > 0
      OR deals.raised_size > 0
      OR deals.allocation_subscribed_percent > 0
    ) AS has_progress,
    COALESCE(deals.holding_period_years, 0) > 0 AS has_holding_period,
    btrim(COALESCE(deals.liquidity_note, '')) <> '' AS has_liquidity,
    COALESCE(deals.vintage, 0) > 0 AS has_vintage,
    deals.return_metric_type = 'irr' AND COALESCE(deals.moic_target, 0) > 0 AS has_moic,
    deals.cover_image_url
  FROM public.capital_deals AS deals
  WHERE auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.members
      WHERE members.id = auth.uid()
    )
    AND deals.published_at IS NOT NULL
    AND deals.status IN ('open', 'closing', 'closed')
    AND (p_id IS NULL OR deals.id = p_id)
    AND (NULLIF(btrim(COALESCE(p_slug, '')), '') IS NULL OR deals.slug = p_slug)
  ORDER BY
    CASE deals.status
      WHEN 'closing' THEN 0
      WHEN 'open' THEN 1
      WHEN 'closed' THEN 2
      ELSE 3
    END,
    deals.close_date ASC NULLS LAST,
    deals.sort_order ASC,
    deals.published_at DESC;
$$;

COMMENT ON FUNCTION public.published_capital_deal_previews(uuid, text) IS
  'Published deal previews for any member. Performance, terms, contacts, and internal notes are omitted. Full rows remain on capital_deals for Pier+ and admins.';

REVOKE ALL ON FUNCTION public.published_capital_deal_previews(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.published_capital_deal_previews(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.published_capital_deal_previews(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.published_capital_deal_previews(uuid, text) TO service_role;

COMMIT;
