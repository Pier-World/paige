-- Venture Terminal: every active manager on the map, with when it last raised and when it is likely to
-- raise next. Filled by scripts/venture-terminal/build.py (timing.py); see that module for the method.
alter table public.venture_firms
  add column last_raise_on date,
  add column raise_dates date[] not null default '{}',
  add column typical_gap_months numeric,
  add column next_raise_from date,
  add column next_raise_to date,
  add column next_raise_basis text check (next_raise_basis in ('own_history', 'typical_next_fund', 'list_reported', 'list_only')),
  add column latest_fund_cik text,
  add column latest_fund_number integer,
  add column latest_fund_amount_sold_usd numeric,
  add column latest_fund_investors integer,
  add column latest_fund_open_ended boolean,
  add column latest_fund_last_filing_on date,
  add column listed_active boolean not null default false;

comment on column public.venture_firms.listed_active is 'A curated list we pulled marks the manager as active today.';
comment on column public.venture_firms.next_raise_basis is 'own_history: its own gaps; typical_next_fund: typical gap for its next fund; list_reported/list_only: latest raise known only from a list (year).';

create index venture_firms_last_raise_idx on public.venture_firms (last_raise_on desc nulls last);
create index venture_firms_next_raise_idx on public.venture_firms (next_raise_from);
