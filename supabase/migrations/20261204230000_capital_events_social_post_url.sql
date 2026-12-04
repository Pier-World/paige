-- Past gatherings link out to the public post about them (LinkedIn, Instagram, X…)
-- so the Events page archive doubles as social proof. Optional; recap_url stays
-- for long-form recaps.
ALTER TABLE public.capital_events
  ADD COLUMN IF NOT EXISTS social_post_url text;

COMMENT ON COLUMN public.capital_events.social_post_url IS
  'Optional public social post about the event, shown on past-event cards.';
