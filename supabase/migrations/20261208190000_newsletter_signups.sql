-- Public newsletter signups from joinpier.com (written only by the newsletter-subscribe edge function
-- with the service role). Mirrors what is sent to beehiiv so the team can use it in the CRM.
create table if not exists public.newsletter_signups (
  email text primary key check (email = lower(email)),
  beehiiv_subscription_id text,
  role text check (role in ('raising', 'allocating', 'both', 'following')),
  lp_type text check (lp_type in ('family_office', 'fund_of_funds', 'endowment_foundation', 'ria_wealth', 'individual')),
  first_name text,
  last_name text,
  firm text,
  city text,
  linkedin_url text,
  source_page text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,
  referring_site text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists newsletter_signups_created_at_idx on public.newsletter_signups (created_at desc);

-- RLS on with no policies: anon and authenticated users cannot read or write; the service role bypasses RLS.
alter table public.newsletter_signups enable row level security;

comment on table public.newsletter_signups is 'joinpier.com newsletter signups; written by the newsletter-subscribe edge function.';
