-- Fund Radar: internal tracker of new private funds (VC, PE, credit, hedge, quant) from SEC Form D
-- filings and public announcements. New tables only; nothing existing is altered.
-- Written by the `fund-radar` edge function (service role). Readable and annotatable by admins only.

create extension if not exists pg_trgm with schema extensions;

-- One row per issuer (fund vehicle), keyed by SEC CIK. Holds the latest known state of the raise.
create table public.fund_radar_funds (
  id uuid primary key default gen_random_uuid(),
  cik text not null unique,
  name text not null,
  previous_names text[] not null default '{}',
  family_name text,
  fund_number int,
  program_key text not null,
  vehicle_role text not null default 'main'
    check (vehicle_role in ('main', 'parallel', 'feeder', 'annex', 'co_invest', 'continuation', 'spv')),
  strategy text not null
    check (strategy in ('venture', 'private_equity', 'credit', 'hedge', 'quant', 'real_estate', 'fund_of_funds', 'other')),
  form_d_fund_type text,
  industry_group text,
  is_tracked boolean not null default false,
  exclusion_reason text,
  manager_firm text,
  managers text[] not null default '{}',
  related_persons jsonb not null default '[]',
  sales_recipients jsonb not null default '[]',
  street text,
  city text,
  state_or_country text,
  state_or_country_description text,
  zip text,
  phone text,
  entity_type text,
  jurisdiction text,
  year_of_inc text,
  year_of_inc_bucket text,
  offering_amount numeric,
  offering_indefinite boolean not null default false,
  amount_sold numeric,
  amount_remaining numeric,
  minimum_investment numeric,
  total_investors int,
  aggregate_nav_range text,
  date_of_first_sale date,
  first_sale_yet_to_occur boolean not null default false,
  exemptions text[] not null default '{}',
  tags text[] not null default '{}',
  priority int not null default 0,
  first_filed_on date,
  latest_filed_on date,
  latest_accession text,
  filing_count int not null default 0,
  is_new_raise boolean not null default false, -- first filing we saw for this CIK was an original Form D
  prior_fund_count int, -- other funds of the same family found on EDGAR (fund progression)
  review_status text not null default 'new'
    check (review_status in ('new', 'watching', 'reached_out', 'in_pipeline', 'passed', 'not_relevant')),
  review_notes text,
  alerted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector -- maintained by fund_radar_funds_before_write()
);

create index fund_radar_funds_latest_idx on public.fund_radar_funds (latest_filed_on desc);
create index fund_radar_funds_first_idx on public.fund_radar_funds (first_filed_on desc);
create index fund_radar_funds_tracked_idx on public.fund_radar_funds (is_tracked, strategy, latest_filed_on desc);
create index fund_radar_funds_program_idx on public.fund_radar_funds (program_key);
create index fund_radar_funds_search_idx on public.fund_radar_funds using gin (search);
create index fund_radar_funds_name_trgm_idx on public.fund_radar_funds using gin (name extensions.gin_trgm_ops);
create index fund_radar_funds_unalerted_idx on public.fund_radar_funds (created_at) where alerted_at is null and is_tracked;

-- Every Form D / D/A accession seen, including non-fund issuers (fund_id null), so nothing is fetched twice.
create table public.fund_radar_filings (
  accession text primary key,
  cik text not null,
  fund_id uuid references public.fund_radar_funds (id) on delete cascade,
  form_type text not null,
  is_amendment boolean not null default false,
  filed_on date not null,
  entity_name text,
  industry_group text,
  offering_amount numeric,
  amount_sold numeric,
  total_investors int,
  document_url text not null,
  index_url text not null,
  parsed jsonb,
  parse_error text,
  created_at timestamptz not null default now()
);

create index fund_radar_filings_fund_idx on public.fund_radar_filings (fund_id, filed_on desc);
create index fund_radar_filings_filed_idx on public.fund_radar_filings (filed_on desc);
create index fund_radar_filings_retry_idx on public.fund_radar_filings (created_at) where parse_error is not null;

-- Public fund announcements (press releases, trade press, news index), optionally matched to a fund.
create table public.fund_radar_news (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  title text not null,
  source text not null,
  source_id text not null,
  published_at timestamptz,
  summary text,
  amount_usd numeric,
  amount_text text,
  event_type text not null default 'other'
    check (event_type in ('final_close', 'first_close', 'launch', 'raise', 'other')),
  fund_id uuid references public.fund_radar_funds (id) on delete set null,
  alerted_at timestamptz,
  created_at timestamptz not null default now(),
  search tsvector generated always as (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(summary, ''))) stored
);

create index fund_radar_news_published_idx on public.fund_radar_news (published_at desc nulls last);
create index fund_radar_news_fund_idx on public.fund_radar_news (fund_id);
create index fund_radar_news_search_idx on public.fund_radar_news using gin (search);

-- One row per ingestion run, for monitoring that the hourly job is healthy.
create table public.fund_radar_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null default 'cron',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'ok', 'partial', 'error')),
  window_start date,
  window_end date,
  filings_discovered int not null default 0,
  filings_new int not null default 0,
  filings_parsed int not null default 0,
  funds_new int not null default 0,
  tracked_new int not null default 0,
  news_new int not null default 0,
  alerts_sent int not null default 0,
  backlog int not null default 0,
  error text,
  details jsonb not null default '{}'
);

create index fund_radar_runs_started_idx on public.fund_radar_runs (started_at desc);

-- Keep updated_at and the full-text search vector fresh on every write.
create or replace function public.fund_radar_funds_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.search :=
    setweight(to_tsvector('simple'::regconfig, coalesce(new.name, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(new.family_name, '') || ' ' || coalesce(new.manager_firm, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, array_to_string(new.managers, ' ')), 'B') ||
    setweight(to_tsvector('simple'::regconfig, concat_ws(' ', new.city, new.state_or_country_description, new.state_or_country)), 'C') ||
    setweight(to_tsvector('simple'::regconfig, array_to_string(new.previous_names, ' ')), 'D');
  return new;
end;
$$;

create trigger fund_radar_funds_before_write
before insert or update on public.fund_radar_funds
for each row execute function public.fund_radar_funds_before_write();

-- Grouped view: one row per fund program (main fund + its parallel / feeder vehicles), tracked funds only.
create or replace view public.fund_radar_programs
with (security_invoker = true)
as
with tracked as (
  select * from public.fund_radar_funds where is_tracked
),
agg as (
  select
    program_key,
    sum(offering_amount) filter (where not offering_indefinite) as offering_amount,
    bool_or(offering_indefinite) as offering_indefinite,
    sum(amount_sold) as amount_sold,
    sum(total_investors) as total_investors,
    min(first_filed_on) as first_filed_on,
    max(latest_filed_on) as latest_filed_on,
    count(*)::int as vehicle_count,
    bool_or(is_new_raise) as is_new_raise,
    max(priority) as priority,
    max(prior_fund_count) as prior_fund_count,
    min(created_at) as first_seen_at,
    array_agg(name order by first_filed_on) as vehicle_names
  from tracked
  group by program_key
),
people as (
  select program_key, array_agg(distinct m order by m) as managers
  from tracked, unnest(managers) as m
  group by program_key
),
tag_list as (
  select program_key, array_agg(distinct t order by t) as tags
  from tracked, unnest(tags) as t
  group by program_key
),
lead as (
  select distinct on (program_key) *
  from tracked
  order by program_key, (vehicle_role = 'main') desc, offering_amount desc nulls last, first_filed_on
)
select
  lead.program_key,
  lead.id as lead_fund_id,
  lead.cik as lead_cik,
  lead.name,
  lead.family_name,
  lead.fund_number,
  lead.strategy,
  lead.form_d_fund_type,
  lead.manager_firm,
  coalesce(people.managers, '{}') as managers,
  lead.city,
  lead.state_or_country,
  lead.state_or_country_description,
  lead.minimum_investment,
  lead.date_of_first_sale,
  lead.review_status,
  lead.review_notes,
  agg.offering_amount,
  agg.offering_indefinite,
  agg.amount_sold,
  agg.total_investors,
  agg.first_filed_on,
  agg.latest_filed_on,
  agg.vehicle_count,
  agg.is_new_raise,
  agg.priority,
  agg.prior_fund_count,
  agg.first_seen_at,
  agg.vehicle_names,
  coalesce(tag_list.tags, '{}') as tags,
  lower(concat_ws(' ', lead.name, lead.family_name, lead.manager_firm, lead.city, lead.state_or_country_description,
    array_to_string(people.managers, ' '), array_to_string(agg.vehicle_names, ' '))) as search_text
from lead
join agg using (program_key)
left join people using (program_key)
left join tag_list using (program_key);

-- Access: Pier admins only. The edge function uses the service role and bypasses RLS.
alter table public.fund_radar_funds enable row level security;
alter table public.fund_radar_filings enable row level security;
alter table public.fund_radar_news enable row level security;
alter table public.fund_radar_runs enable row level security;

create or replace function public.fund_radar_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m where m.id = (select auth.uid()) and m.role = 'admin'
  );
$$;

revoke all on function public.fund_radar_is_admin() from public, anon;
grant execute on function public.fund_radar_is_admin() to authenticated;

create policy "Admins read funds" on public.fund_radar_funds for select to authenticated using (public.fund_radar_is_admin());
create policy "Admins review funds" on public.fund_radar_funds for update to authenticated
  using (public.fund_radar_is_admin()) with check (public.fund_radar_is_admin());
create policy "Admins read filings" on public.fund_radar_filings for select to authenticated using (public.fund_radar_is_admin());
create policy "Admins read news" on public.fund_radar_news for select to authenticated using (public.fund_radar_is_admin());
create policy "Admins read runs" on public.fund_radar_runs for select to authenticated using (public.fund_radar_is_admin());

-- Admins may only change review fields from the client.
revoke update on public.fund_radar_funds from authenticated;
grant update (review_status, review_notes) on public.fund_radar_funds to authenticated;
revoke all on public.fund_radar_funds, public.fund_radar_filings, public.fund_radar_news, public.fund_radar_runs from anon;
revoke all on public.fund_radar_programs from anon;
