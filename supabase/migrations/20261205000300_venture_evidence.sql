-- Venture Terminal proof: public links that show a manager is real and raising (news, press releases,
-- LinkedIn and X posts and pages). One row per manager and link. Loaded by scripts/venture-terminal
-- (evidence.py -> load.py) with the service role; admins read it in /admin/venture.
create table public.venture_evidence (
  id bigint generated always as identity primary key,
  firm_key text not null references public.venture_firms (firm_key) on delete cascade,
  fund_cik text,
  kind text not null check (kind in ('news', 'press_release', 'linkedin_post', 'linkedin_page', 'x_post', 'x_profile')),
  url text not null,
  title text,
  publisher text,
  published_on date,
  event text check (event in ('launch', 'first_close', 'final_close', 'raise')),
  amount_usd numeric,
  found_via text not null,
  found_at timestamptz not null default now(),
  unique (firm_key, url)
);

create index venture_evidence_firm_idx on public.venture_evidence (firm_key, published_on desc nulls last);
create index venture_evidence_fund_idx on public.venture_evidence (fund_cik) where fund_cik is not null;

alter table public.venture_evidence enable row level security;
create policy "Admins read venture evidence" on public.venture_evidence
  for select to authenticated using (public.fund_radar_is_admin());
revoke all on public.venture_evidence from anon;
