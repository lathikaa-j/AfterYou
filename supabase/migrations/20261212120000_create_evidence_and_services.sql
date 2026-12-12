-- Lathikaa-owned parent tables. Review with both owners before remote application.
create table public.evidence_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('EMAIL','BROWSER','OAUTH','MANUAL')),
  status text not null check (status in ('PENDING','COMPLETED','FAILED')),
  created_at timestamptz not null default now(),
  unique (user_id,id)
);
create index evidence_imports_user_created_idx on public.evidence_imports(user_id,created_at desc);

create table public.evidence_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  import_id uuid,
  source_type text not null check (source_type in ('EMAIL','BROWSER','OAUTH','MANUAL','POLICY','COMPANY_RESPONSE')),
  source_label text not null check (length(trim(source_label)) > 0),
  observed_at timestamptz not null,
  captured_at timestamptz not null default now(),
  excerpt text not null check (char_length(excerpt) <= 20000),
  synthetic boolean not null default false,
  unique (user_id,id),
  foreign key (user_id,import_id) references public.evidence_imports(user_id,id) on delete restrict
);
create index evidence_items_user_observed_idx on public.evidence_items(user_id,observed_at desc);
create index evidence_items_user_import_idx on public.evidence_items(user_id,import_id);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  relationship text not null check (relationship in ('ACCOUNT','GUEST','OAUTH','SUBSCRIPTION','UNKNOWN')),
  last_observed_at timestamptz,
  is_essential boolean not null default false,
  summary text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id,id)
);
create index services_user_name_idx on public.services(user_id,name);

create table public.service_evidence (
  user_id uuid not null references auth.users(id) on delete cascade,
  service_id uuid not null,
  evidence_id uuid not null,
  primary key (user_id,service_id,evidence_id),
  foreign key (user_id,service_id) references public.services(user_id,id) on delete cascade,
  foreign key (user_id,evidence_id) references public.evidence_items(user_id,id) on delete restrict
);
create index service_evidence_user_evidence_idx on public.service_evidence(user_id,evidence_id);

alter table public.evidence_imports enable row level security;
alter table public.evidence_items enable row level security;
alter table public.services enable row level security;
alter table public.service_evidence enable row level security;

revoke all on public.evidence_imports, public.evidence_items, public.services, public.service_evidence from public, anon, authenticated;
grant select, insert on public.evidence_imports, public.evidence_items, public.service_evidence to authenticated;
grant select, insert on public.services to authenticated;
grant update (name,relationship,last_observed_at,is_essential,summary,updated_at) on public.services to authenticated;

create policy evidence_imports_select on public.evidence_imports for select to authenticated using ((select auth.uid()) = user_id);
create policy evidence_imports_insert on public.evidence_imports for insert to authenticated with check ((select auth.uid()) = user_id);
create policy evidence_items_select on public.evidence_items for select to authenticated using ((select auth.uid()) = user_id);
create policy evidence_items_insert on public.evidence_items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy services_select on public.services for select to authenticated using ((select auth.uid()) = user_id);
create policy services_insert on public.services for insert to authenticated with check ((select auth.uid()) = user_id);
create policy services_update on public.services for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy service_evidence_select on public.service_evidence for select to authenticated using ((select auth.uid()) = user_id);
create policy service_evidence_insert on public.service_evidence for insert to authenticated with check ((select auth.uid()) = user_id);
