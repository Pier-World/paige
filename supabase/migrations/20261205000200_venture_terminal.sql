-- Venture Terminal: the venture manager universe beyond Fund Radar's live feed.
--
--   venture_firms          one row per venture manager (firm), merged across every source
--   venture_firm_sources   the raw record each source holds about a firm, kept for provenance and refreshes
--   venture_funds          historical venture funds from the SEC Form D quarterly data sets (2008 onward)
--
-- Fund Radar (fund_radar_*) stays the live hourly feed; these tables hold history and outside lists.
-- All three are admin-only, like Fund Radar. Writes come from scripts/venture-terminal/load.py (service role).

create table public.venture_firms (
  firm_key text primary key,                 -- normalized firm name; the merge key across sources
  name text not null,
  website text,
  linkedin_url text,
  hq_city text,
  hq_state text,
  hq_country text,
  founded_year int,
  aum_usd numeric,
  latest_fund_name text,
  latest_fund_size_usd numeric,
  latest_fund_vintage int,
  fund_count int,
  stages text[] not null default '{}',
  sectors text[] not null default '{}',
  check_min_usd numeric,
  check_max_usd numeric,
  lead_follow text,
  solo_gp boolean,
  partners text[] not null default '{}',
  about text,
  sources text[] not null default '{}',     -- which sources list this firm
  sec_ciks text[] not null default '{}',    -- Form D issuers matched to this firm
  first_fund_filed_on date,
  latest_fund_filed_on date,
  review_notes text,                         -- internal notes after a call
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index venture_firms_sources_idx on public.venture_firms using gin (sources);
create index venture_firms_country_idx on public.venture_firms (hq_country);

create table public.venture_firm_sources (
  source text not null,                      -- e.g. 'sec_form_d', 'emerging_manager_map', 'shai_sheet'
  source_key text not null,                  -- the source's own id or name for the record
  firm_key text references public.venture_firms (firm_key) on delete set null,
  name text not null,
  source_url text,
  match_method text,                         -- how the record was tied to a firm: strict | loose | website | new
  payload jsonb not null default '{}',
  fetched_at timestamptz not null default now(),
  primary key (source, source_key)
);

create index venture_firm_sources_firm_idx on public.venture_firm_sources (firm_key);

create table public.venture_funds (
  cik text primary key,
  firm_key text references public.venture_firms (firm_key) on delete set null,
  program_key text,
  name text not null,
  family_name text,
  fund_number int,
  manager_firm text,
  managers text[] not null default '{}',
  city text,
  state_or_country text,
  state_or_country_description text,
  form_d_fund_type text,
  offering_amount numeric,
  offering_indefinite boolean not null default false,
  amount_sold numeric,
  total_investors int,
  minimum_investment numeric,
  date_of_first_sale date,
  first_filed_on date,
  latest_filed_on date,
  filings int not null default 1,
  vehicle_role text,
  tags text[] not null default '{}',
  is_tracked boolean not null default true,
  exclusion_reason text,
  updated_at timestamptz not null default now()
);

create index venture_funds_firm_idx on public.venture_funds (firm_key);
create index venture_funds_program_idx on public.venture_funds (program_key);
create index venture_funds_first_filed_idx on public.venture_funds (first_filed_on desc);

alter table public.venture_firms enable row level security;
alter table public.venture_firm_sources enable row level security;
alter table public.venture_funds enable row level security;

create policy "Admins read venture firms" on public.venture_firms for select to authenticated using (public.fund_radar_is_admin());
create policy "Admins note venture firms" on public.venture_firms for update to authenticated
  using (public.fund_radar_is_admin()) with check (public.fund_radar_is_admin());
create policy "Admins read venture firm sources" on public.venture_firm_sources for select to authenticated using (public.fund_radar_is_admin());
create policy "Admins read venture funds" on public.venture_funds for select to authenticated using (public.fund_radar_is_admin());

revoke all on public.venture_firms, public.venture_firm_sources, public.venture_funds from anon;
revoke insert, update, delete on public.venture_firms, public.venture_firm_sources, public.venture_funds from authenticated;
grant update (review_notes) on public.venture_firms to authenticated;
