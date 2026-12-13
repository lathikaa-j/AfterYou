-- DRAFT ONLY: 20261212120800 is reserved, not approved. Requires the fingerprint and shared jobs migrations.
-- Existing duplicate lower(name) groups must be reconciled manually before this runs.
begin;
-- Discovery persistence must not be bypassed through the original direct grants.
revoke insert on public.services, public.service_evidence from authenticated;
revoke update (name,relationship,last_observed_at,is_essential,summary,updated_at)
  on public.services from authenticated;
do $$
begin
  if exists (select 1 from public.services group by user_id, lower(name) having count(*) > 1) then
    raise exception 'Existing per-owner service names collide; review before Discovery migration';
  end if;
end;
$$;
create unique index services_owner_canonical_host_idx on public.services (user_id, lower(name));
create table afteryou_jobs_private.discovery_runs (
  user_id uuid not null, job_id uuid not null, claim_id uuid not null,
  selection_hash bytea not null check (octet_length(selection_hash)=32),
  primary key(user_id,job_id),
  foreign key(user_id,job_id) references public.agent_jobs(user_id,id) on delete cascade
);
create table afteryou_jobs_private.discovery_run_evidence (
  user_id uuid not null, job_id uuid not null, evidence_id uuid not null,
  fingerprint text not null,
  primary key(user_id,job_id,evidence_id),
  foreign key(user_id,job_id) references afteryou_jobs_private.discovery_runs(user_id,job_id) on delete cascade,
  foreign key(user_id,evidence_id) references public.evidence_items(user_id,id) on delete restrict
);
alter table afteryou_jobs_private.discovery_runs enable row level security;
alter table afteryou_jobs_private.discovery_run_evidence enable row level security;
revoke all on afteryou_jobs_private.discovery_runs, afteryou_jobs_private.discovery_run_evidence
  from public,anon,authenticated,service_role;

create function public.mutate_my_discovery_job(p_payload text,p_signature text)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '1500ms' as $$
declare
  caller uuid := auth.uid(); cmd jsonb; action text; v_job_id uuid; v_claim_id uuid;
  job public.agent_jobs; run afteryou_jobs_private.discovery_runs;
  snapshot jsonb; selected public.evidence_items; finding jsonb; host text;
  relation text; ids uuid[]; service public.services; v_evidence_id uuid;
  refs jsonb := '[]'::jsonb; claimed boolean := false; v_selection_hash bytea;
  seen_hosts text[] := '{}'; failure_code text;
begin
  if caller is null or (auth.jwt() ->> 'role') is distinct from 'authenticated'
    or p_payload is null or octet_length(p_payload)>2100000
    or p_signature is null or p_signature !~ '^[a-f0-9]{64}$' then
    raise exception using errcode='42501',message='Discovery writer authorization required';
  end if;
  if not exists (select 1 from afteryou_jobs_private.writer_key k
    where extensions.hmac(decode(p_signature,'hex'),k.secret,'sha256') = extensions.hmac(
      extensions.hmac(convert_to(p_payload,'UTF8'),k.secret,'sha256'),k.secret,'sha256')) then
    raise exception using errcode='42501',message='Discovery writer authorization required';
  end if;
  cmd := p_payload::jsonb;
  if jsonb_typeof(cmd) is distinct from 'object'
    or cmd ->> 'scope' is distinct from 'afteryou.discovery_jobs.v1'
    or cmd ->> 'owner' is distinct from caller::text
    or coalesce(cmd ->> 'expires','') !~ '^[0-9]{1,12}$'
    or (cmd ->> 'expires')::bigint not between floor(extract(epoch from clock_timestamp()))::bigint
      and floor(extract(epoch from clock_timestamp()))::bigint + 60 then
    raise exception using errcode='42501',message='Discovery writer authorization required';
  end if;
  action := cmd ->> 'operation';
  if action not in ('claim','complete','fail')
    or cmd - array['scope','owner','expires','operation','jobId','claimId',
      case action when 'claim' then 'evidence' when 'complete' then 'findings' else 'errorCode' end] <> '{}'::jsonb then
    raise exception using errcode='22023',message='Invalid Discovery command';
  end if;
  v_job_id := (cmd ->> 'jobId')::uuid; v_claim_id := (cmd ->> 'claimId')::uuid;
  if v_job_id is null or v_claim_id is null then
    raise exception using errcode='22023',message='Invalid Discovery identity';
  end if;
  if action='claim' then
    if jsonb_typeof(cmd -> 'evidence') is distinct from 'array'
      or jsonb_array_length(cmd -> 'evidence') not between 1 and 100 then
      raise exception using errcode='22023',message='Invalid evidence selection';
    end if;
    v_selection_hash := extensions.digest(convert_to((cmd -> 'evidence')::text,'UTF8'),'sha256');
    insert into public.agent_jobs(user_id,id,type) values(caller,v_job_id,'DISCOVERY')
      on conflict on constraint agent_jobs_pkey do nothing returning * into job;
    claimed := found;
  end if;
  select * into job from public.agent_jobs as j where j.user_id=caller and j.id=v_job_id for update;
  if job.id is null then raise exception using errcode='P0002',message='Discovery job not found'; end if;
  select * into run from afteryou_jobs_private.discovery_runs as r where r.user_id=caller and r.job_id=v_job_id;
  if action='claim' and claimed then
    insert into afteryou_jobs_private.discovery_runs(user_id,job_id,claim_id,selection_hash)
      values(caller,v_job_id,v_claim_id,v_selection_hash);
    for snapshot in select value from jsonb_array_elements(cmd -> 'evidence') as items(value) loop
      if jsonb_typeof(snapshot) is distinct from 'object'
        or snapshot - array['id','fingerprint'] <> '{}'::jsonb
        or (snapshot ->> 'fingerprint') !~ '^[0-9a-f]{64}$' then
        raise exception using errcode='22023',message='Invalid evidence snapshot';
      end if;
      select * into selected from public.evidence_items where user_id=caller and id=(snapshot ->> 'id')::uuid for key share;
      if selected.id is null then raise exception using errcode='P0002',message='Selected evidence not found'; end if;
      if selected.fingerprint is distinct from snapshot ->> 'fingerprint' then
        raise exception using errcode='23514',message='Evidence snapshot changed';
      end if;
      insert into afteryou_jobs_private.discovery_run_evidence(user_id,job_id,evidence_id,fingerprint)
        values(caller,v_job_id,selected.id,selected.fingerprint);
    end loop;
    update public.agent_jobs set status='RUNNING',updated_at=clock_timestamp()
      where user_id=caller and id=v_job_id returning * into job;
    return jsonb_build_object('job',to_jsonb(job),'claimed',true);
  end if;
  if job.type <> 'DISCOVERY' or run.job_id is null then
    raise exception using errcode='23514',message='Discovery job binding conflict';
  end if;
  if action='claim' then
    if run.selection_hash is distinct from v_selection_hash then
      raise exception using errcode='23514',message='Discovery selection differs';
    end if;
    return jsonb_build_object('job',to_jsonb(job),'claimed',false);
  end if;
  if job.status <> 'RUNNING' or run.claim_id <> v_claim_id then
    raise exception using errcode='23514',message='Discovery claim is no longer active';
  end if;
  if action='fail' then
    failure_code := cmd ->> 'errorCode';
    if failure_code not in ('AI_UNAVAILABLE','RATE_LIMITED','INTERNAL') then
      raise exception using errcode='22023',message='Invalid failure code';
    end if;
    update public.agent_jobs set status='FAILED',error_code=failure_code,updated_at=clock_timestamp()
      where user_id=caller and id=v_job_id returning * into job;
    return jsonb_build_object('job',to_jsonb(job),'claimed',false);
  end if;
  if jsonb_typeof(cmd -> 'findings') is distinct from 'array'
    or jsonb_array_length(cmd -> 'findings') > 100 then
    raise exception using errcode='22023',message='Invalid Discovery findings';
  end if;
  if exists (select 1 from afteryou_jobs_private.discovery_run_evidence r
    left join public.evidence_items e on e.user_id=r.user_id and e.id=r.evidence_id
    where r.user_id=caller and r.job_id=v_job_id and (e.id is null or e.fingerprint <> r.fingerprint)) then
    raise exception using errcode='23514',message='Evidence snapshot changed';
  end if;
  for finding in select value from jsonb_array_elements(cmd -> 'findings') as findings(value) loop
    if jsonb_typeof(finding) is distinct from 'object'
      or finding - array['name','relationship','evidenceIds','summary','confidence'] <> '{}'::jsonb
      or jsonb_typeof(finding -> 'evidenceIds') is distinct from 'array'
      or jsonb_array_length(finding -> 'evidenceIds') not between 1 and 100 then
      raise exception using errcode='22023',message='Invalid Discovery finding';
    end if;
    host := finding ->> 'name'; relation := finding ->> 'relationship';
    if host !~ '^([a-z0-9-]+\.)+[a-z]{2,}$' or length(host)>253
      or host=any(seen_hosts) or relation not in ('ACCOUNT','GUEST','OAUTH','SUBSCRIPTION','UNKNOWN')
      or char_length(finding ->> 'summary')>500
      or finding ->> 'confidence' not in ('LOW','MEDIUM','HIGH') then
      raise exception using errcode='22023',message='Invalid service identity';
    end if;
    seen_hosts := array_append(seen_hosts,host);
    ids := array(select value::uuid from jsonb_array_elements_text(finding -> 'evidenceIds') as v(value));
    if cardinality(ids) <> jsonb_array_length(finding -> 'evidenceIds')
      or cardinality(ids) <> (select count(distinct value) from unnest(ids) as v(value))
      or exists (select 1 from unnest(ids) as v(value)
        left join afteryou_jobs_private.discovery_run_evidence r
          on r.user_id=caller and r.job_id=v_job_id and r.evidence_id=v.value
        left join public.evidence_items e on e.user_id=caller and e.id=v.value
        where r.evidence_id is null or e.id is null or split_part(lower(e.source_label),' ',1) <> host) then
      raise exception using errcode='23514',message='Unselected or unrelated evidence';
    end if;
    insert into public.services(user_id,name,relationship,summary)
      values(caller,host,relation,finding ->> 'summary')
      on conflict (user_id, (lower(name))) do nothing returning * into service;
    if service.id is null then
      select * into service from public.services where user_id=caller and lower(name)=host for update;
      if service.id is null then raise exception using errcode='23514',message='Service collision unresolved'; end if;
      -- Preserve an established relationship, user-entered fields and summary.
      if service.relationship='UNKNOWN' and relation<>'UNKNOWN' then
        update public.services set relationship=relation,updated_at=clock_timestamp()
          where user_id=caller and id=service.id returning * into service;
      end if;
    end if;
    foreach v_evidence_id in array ids loop
      insert into public.service_evidence(user_id,service_id,evidence_id)
        values(caller,service.id,v_evidence_id) on conflict do nothing;
    end loop;
    refs := refs || jsonb_build_array(jsonb_build_object('kind','service','id',service.id));
    service := null;
  end loop;
  update public.agent_jobs set status='SUCCEEDED',progress=100,result_refs=refs,updated_at=clock_timestamp()
    where user_id=caller and id=v_job_id returning * into job;
  return jsonb_build_object('job',to_jsonb(job),'claimed',false);
end;
$$;
revoke all on function public.mutate_my_discovery_job(text,text) from public,anon,authenticated,service_role;
grant execute on function public.mutate_my_discovery_job(text,text) to authenticated;
commit;
