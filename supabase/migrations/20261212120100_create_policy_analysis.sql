-- Depends on 20261212120000_create_evidence_and_services.sql.
create table public.policy_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  service_id uuid not null,
  policy_url text,
  analysed_at timestamptz not null default now(),
  status text not null check (status in ('SUCCEEDED','FAILED')),
  unique (user_id,id),
  unique (user_id,id,service_id),
  foreign key (user_id,service_id) references public.services(user_id,id) on delete cascade
);
create index policy_analyses_user_service_recent_idx on public.policy_analyses(user_id,service_id,analysed_at desc);

create table public.privacy_findings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  policy_analysis_id uuid not null,
  service_id uuid not null,
  claim text not null check (length(trim(claim)) > 0),
  classification text not null check (classification in ('OBSERVED','DECLARED','INFERRED','UNKNOWN')),
  source text not null,
  explanation text not null,
  limitations text not null,
  observed_at timestamptz,
  analysed_at timestamptz not null,
  unique (user_id,id),
  foreign key (user_id,policy_analysis_id,service_id) references public.policy_analyses(user_id,id,service_id) on delete cascade,
  foreign key (user_id,service_id) references public.services(user_id,id) on delete cascade
);
create index privacy_findings_user_service_idx on public.privacy_findings(user_id,service_id,analysed_at desc);

create table public.finding_evidence (
  user_id uuid not null references auth.users(id) on delete cascade,
  finding_id uuid not null,
  evidence_id uuid not null,
  primary key (user_id,finding_id,evidence_id),
  foreign key (user_id,finding_id) references public.privacy_findings(user_id,id) on delete cascade,
  foreign key (user_id,evidence_id) references public.evidence_items(user_id,id) on delete restrict
);
create index finding_evidence_user_evidence_idx on public.finding_evidence(user_id,evidence_id);

alter table public.policy_analyses enable row level security;
alter table public.privacy_findings enable row level security;
alter table public.finding_evidence enable row level security;
revoke all on public.policy_analyses, public.privacy_findings, public.finding_evidence from public, anon, authenticated;
grant select, insert on public.policy_analyses, public.privacy_findings, public.finding_evidence to authenticated;
create policy policy_analyses_select on public.policy_analyses for select to authenticated using ((select auth.uid()) = user_id);
create policy policy_analyses_insert on public.policy_analyses for insert to authenticated with check ((select auth.uid()) = user_id);
create policy privacy_findings_select on public.privacy_findings for select to authenticated using ((select auth.uid()) = user_id);
create policy privacy_findings_insert on public.privacy_findings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy finding_evidence_select on public.finding_evidence for select to authenticated using ((select auth.uid()) = user_id);
create policy finding_evidence_insert on public.finding_evidence for insert to authenticated with check ((select auth.uid()) = user_id);
