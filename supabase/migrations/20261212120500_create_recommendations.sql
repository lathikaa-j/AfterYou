-- Provisional after agent_jobs. Requires the evidence/services and policy migrations.
begin;

create table public.recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  service_id uuid not null,
  job_id uuid not null,
  action text not null check (action in ('ACCESS','WITHDRAW_CONSENT','REVOKE_PERMISSION','OPT_OUT','ERASURE','DELETE_ACCOUNT','LOCAL_CLEANUP','NONE')),
  rationale text not null check (char_length(trim(rationale)) between 1 and 4000),
  status text not null default 'PROPOSED' check (status in ('PROPOSED','APPROVED','REJECTED')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decision_reason text,
  check ((status = 'PROPOSED') = (decided_at is null)),
  check (status <> 'PROPOSED' or decision_reason is null),
  unique (user_id, id),
  unique (user_id, id, service_id),
  unique (user_id, job_id, service_id),
  foreign key (user_id, service_id) references public.services(user_id, id) on delete cascade,
  foreign key (user_id, job_id) references public.agent_jobs(user_id, id) on delete cascade
);
create index recommendations_owner_id_idx on public.recommendations (user_id, id);
create index recommendations_owner_service_idx on public.recommendations (user_id, service_id);

create table public.recommendation_evidence (
  user_id uuid not null references auth.users(id) on delete cascade,
  recommendation_id uuid not null,
  service_id uuid not null,
  evidence_id uuid not null,
  primary key (user_id, recommendation_id, evidence_id),
  foreign key (user_id, recommendation_id, service_id)
    references public.recommendations(user_id, id, service_id) on delete cascade,
  foreign key (user_id, service_id, evidence_id)
    references public.service_evidence(user_id, service_id, evidence_id)
);
create index recommendation_evidence_owner_link_idx on public.recommendation_evidence (user_id, service_id, evidence_id);

alter table public.recommendations enable row level security;
alter table public.recommendation_evidence enable row level security;
revoke all on public.recommendations, public.recommendation_evidence from public, anon, authenticated, service_role;
grant select on public.recommendations, public.recommendation_evidence to authenticated;
create policy recommendations_owner_select on public.recommendations for select to authenticated using ((select auth.uid()) = user_id);
create policy recommendation_evidence_owner_select on public.recommendation_evidence for select to authenticated using ((select auth.uid()) = user_id);

-- Include the complete citation set in a single snapshot, without PostgREST pagination on links.
create function public.read_my_recommendations(p_limit integer, p_after uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'owner', r.user_id, 'id', r.id, 'serviceId', r.service_id, 'action', r.action, 'rationale', r.rationale,
    'status', r.status, 'createdAt', r.created_at, 'decidedAt', r.decided_at,
    'evidenceIds', coalesce((select jsonb_agg(e.evidence_id order by e.evidence_id)
      from public.recommendation_evidence as e where e.user_id = r.user_id and e.recommendation_id = r.id), '[]'::jsonb)
  ) order by r.id), '[]'::jsonb)
  from (
    select * from public.recommendations where user_id = (select auth.uid()) and (p_after is null or id > p_after)
    order by id limit (greatest(1, least(100, p_limit)) + 1)
  ) as r;
$$;

-- The Decision Agent needs classifications and provenance IDs, not raw evidence or claim text.
create function public.read_my_decision_context(p_services uuid[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'owner', s.user_id, 'id', s.id, 'relationship', s.relationship, 'essential', s.is_essential,
    'evidence', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'source', e.source_type, 'synthetic', e.synthetic)
      order by e.observed_at desc, e.id) from (
      select e.id, e.source_type, e.synthetic, e.observed_at
      from public.service_evidence as l join public.evidence_items as e on e.user_id = l.user_id and e.id = l.evidence_id
      where l.user_id = s.user_id and l.service_id = s.id and not e.synthetic
      order by e.observed_at desc, e.id limit 50
    ) as e), '[]'::jsonb),
    'findings', coalesce((select jsonb_agg(jsonb_build_object('classification', f.classification, 'evidenceIds',
      coalesce((select jsonb_agg(l.evidence_id order by l.evidence_id) from (
        select evidence_id from public.finding_evidence where user_id = s.user_id and finding_id = f.id
        order by evidence_id limit 50
      ) as l), '[]'::jsonb)) order by f.id) from (
      select id, classification from public.privacy_findings where user_id = s.user_id and service_id = s.id
        and policy_analysis_id = (select id from public.policy_analyses where user_id = s.user_id and service_id = s.id
          and status = 'SUCCEEDED' order by analysed_at desc, id desc limit 1)
      order by id limit 20
    ) as f), '[]'::jsonb)
  ) order by s.id), '[]'::jsonb)
  from public.services as s
  where s.user_id = (select auth.uid()) and cardinality(p_services) between 1 and 10 and s.id = any(p_services);
$$;

revoke execute on function public.read_my_recommendations(integer, uuid), public.read_my_decision_context(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.read_my_recommendations(integer, uuid), public.read_my_decision_context(uuid[]) to authenticated;

commit;
