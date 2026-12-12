-- Provisional after the jobs and recommendation migrations. Requires T2 preferences.
begin;

create table afteryou_jobs_private.recommendation_runs (
  user_id uuid not null,
  job_id uuid not null,
  claim_id uuid not null,
  selection_hash bytea not null check (octet_length(selection_hash) = 32),
  primary key (user_id, job_id),
  foreign key (user_id, job_id) references public.agent_jobs(user_id, id) on delete cascade
);
create table afteryou_jobs_private.recommendation_run_services (
  user_id uuid not null,
  job_id uuid not null,
  service_id uuid not null,
  primary key (user_id, job_id, service_id),
  foreign key (user_id, job_id) references afteryou_jobs_private.recommendation_runs(user_id, job_id) on delete cascade,
  foreign key (user_id, service_id) references public.services(user_id, id)
);
create index recommendation_run_services_owner_service_idx
  on afteryou_jobs_private.recommendation_run_services (user_id, service_id);
alter table afteryou_jobs_private.recommendation_runs enable row level security;
alter table afteryou_jobs_private.recommendation_run_services enable row level security;
revoke all on afteryou_jobs_private.recommendation_runs, afteryou_jobs_private.recommendation_run_services
  from public, anon, authenticated, service_role;

create function public.mutate_my_recommendation_job(p_payload text, p_signature text)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '1500ms' as $$
declare
  caller uuid := auth.uid();
  cmd jsonb;
  operation text;
  epoch_now bigint;
  requested_job uuid;
  requested_claim uuid;
  requested_services uuid[];
  bound_services uuid[];
  stored_claim uuid;
  stored_selection_hash bytea;
  claimed boolean := false;
  job public.agent_jobs;
  draft jsonb;
  evidence_ids uuid[];
  found_ids uuid[];
  seen_services uuid[] := '{}';
  refs jsonb := '[]';
  service public.services;
  target_service uuid;
  proposed_action text;
  proposed_rationale text;
  proposal_id uuid;
  failure_code text;
begin
  if caller is null or (auth.jwt() ->> 'role') is distinct from 'authenticated'
    or p_signature is null or p_signature !~ '^[a-f0-9]{64}$'
    or p_payload is null or octet_length(p_payload) > 65536 then
    raise exception using errcode = '42501', message = 'Recommendation writer authorization required';
  end if;
  -- Match the shared jobs verifier's blinded HMAC comparison, with a distinct scope.
  if not exists (
    select 1 from afteryou_jobs_private.writer_key as k
    where extensions.hmac(decode(p_signature, 'hex'), k.secret, 'sha256') = extensions.hmac(
      extensions.hmac(convert_to(p_payload, 'UTF8'), k.secret, 'sha256'), k.secret, 'sha256'
    )
  ) then
    raise exception using errcode = '42501', message = 'Recommendation writer authorization required';
  end if;

  cmd := p_payload::jsonb;
  if jsonb_typeof(cmd) is distinct from 'object' or (cmd ->> 'scope') is distinct from 'afteryou.recommendation_jobs.v1'
    or (cmd ->> 'owner') is distinct from caller::text or coalesce(cmd ->> 'expires', '') !~ '^[0-9]{1,12}$' then
    raise exception using errcode = '42501', message = 'Recommendation writer authorization required';
  end if;
  epoch_now := floor(extract(epoch from clock_timestamp()));
  if (cmd ->> 'expires')::bigint not between epoch_now and epoch_now + 60 then
    raise exception using errcode = '42501', message = 'Recommendation writer authorization required';
  end if;

  operation := cmd ->> 'operation';
  requested_job := (cmd ->> 'jobId')::uuid;
  requested_claim := (cmd ->> 'claimId')::uuid;
  if requested_job is null or requested_claim is null or operation is null
    or operation not in ('claim', 'check', 'complete', 'fail')
    or cmd - array['scope','owner','expires','jobId','claimId','operation',
      case operation when 'claim' then 'serviceIds' when 'complete' then 'drafts' when 'fail' then 'errorCode' else 'operation' end]
      <> '{}'::jsonb then
    raise exception using errcode = '22023', message = 'Invalid recommendation job command';
  end if;

  if operation = 'claim' then
    if jsonb_typeof(cmd -> 'serviceIds') is distinct from 'array' then
      raise exception using errcode = '22023', message = 'Invalid service selection';
    end if;
    if jsonb_array_length(cmd -> 'serviceIds') not between 1 and 10 then
      raise exception using errcode = '22023', message = 'Invalid service selection';
    end if;
    requested_services := array(select distinct item::uuid from jsonb_array_elements_text(cmd -> 'serviceIds') as s(item) order by item::uuid);
    if array_position(requested_services, null) is not null or cardinality(requested_services) <> jsonb_array_length(cmd -> 'serviceIds') then
      raise exception using errcode = '22023', message = 'Invalid service selection';
    end if;
    insert into public.agent_jobs (user_id, id, type) values (caller, requested_job, 'RECOMMENDATIONS')
      on conflict (user_id, id) do nothing returning * into job;
    claimed := found;

    if claimed then
      select array_agg(s.id order by s.id) into bound_services from (
        select id from public.services where user_id = caller and id = any(requested_services) order by id for key share
      ) as s;
      if bound_services is distinct from requested_services then
        raise exception using errcode = 'P0002', message = 'Selected services were not found';
      end if;
      insert into afteryou_jobs_private.recommendation_runs (user_id, job_id, claim_id, selection_hash)
        values (caller, requested_job, requested_claim, sha256(convert_to(array_to_string(bound_services, ','), 'UTF8')));
      insert into afteryou_jobs_private.recommendation_run_services (user_id, job_id, service_id)
        select caller, requested_job, id from unnest(bound_services) as items(id);
      update public.agent_jobs set status = 'RUNNING', updated_at = clock_timestamp()
        where user_id = caller and id = requested_job returning * into strict job;
      return jsonb_build_object('job', to_jsonb(job), 'serviceIds', bound_services, 'claimed', true);
    end if;
  end if;

  select * into job from public.agent_jobs where user_id = caller and id = requested_job for update;
  if not found then raise exception using errcode = 'P0002', message = 'Recommendation job was not found'; end if;
  select claim_id, selection_hash into stored_claim, stored_selection_hash
    from afteryou_jobs_private.recommendation_runs where user_id = caller and job_id = requested_job;
  select array_agg(service_id order by service_id) into bound_services
    from afteryou_jobs_private.recommendation_run_services where user_id = caller and job_id = requested_job;
  if job.type <> 'RECOMMENDATIONS' or stored_claim is null or coalesce(cardinality(bound_services), 0) not between 1 and 10
    or stored_selection_hash is distinct from sha256(convert_to(array_to_string(bound_services, ','), 'UTF8')) then
    raise exception using errcode = '23514', message = 'Job has no valid recommendation selection';
  end if;
  if operation = 'claim' then
    if bound_services is distinct from requested_services then
      raise exception using errcode = '23514', message = 'Job ID already bound to a different service selection';
    end if;
    return jsonb_build_object('job', to_jsonb(job), 'serviceIds', bound_services, 'claimed', false);
  end if;
  if stored_claim <> requested_claim or job.status <> 'RUNNING' then
    raise exception using errcode = '23514', message = 'Recommendation job is no longer held by this claim';
  end if;
  if operation = 'check' then
    -- Catch missing persistence tables before the server dispatches any external work.
    perform 1 from public.recommendations where false;
    perform 1 from public.recommendation_evidence where false;
    perform 1 from public.protected_services where false;
    return jsonb_build_object('job', to_jsonb(job), 'serviceIds', bound_services, 'claimed', false);
  end if;

  if operation = 'fail' then
    failure_code := cmd ->> 'errorCode';
    if failure_code is null or failure_code not in ('AI_UNAVAILABLE', 'RATE_LIMITED', 'INTERNAL') then
      raise exception using errcode = '22023', message = 'Invalid failure code';
    end if;
    update public.agent_jobs set status = 'FAILED', error_code = failure_code, updated_at = greatest(updated_at, clock_timestamp())
      where user_id = caller and id = requested_job returning * into strict job;
    return jsonb_build_object('job', to_jsonb(job), 'serviceIds', bound_services, 'claimed', false);
  end if;

  if jsonb_typeof(cmd -> 'drafts') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Invalid recommendation drafts';
  end if;
  if jsonb_array_length(cmd -> 'drafts') > cardinality(bound_services) then
    raise exception using errcode = '22023', message = 'Invalid recommendation drafts';
  end if;

  -- Serialize with T2 updates. Lock the owner key only if there is no preference row yet,
  -- to prevent a concurrent first INSERT from changing protection during completion.
  perform 1 from public.user_preferences where user_id = caller for share;
  if not found then
    perform 1 from auth.users where id = caller for update;
    perform 1 from public.user_preferences where user_id = caller for share;
  end if;

  for draft in select item from jsonb_array_elements(cmd -> 'drafts') as d(item) order by item ->> 'serviceId' loop
    if jsonb_typeof(draft) is distinct from 'object' or draft - array['serviceId','action','rationale','evidenceIds'] <> '{}'::jsonb
      or jsonb_typeof(draft -> 'evidenceIds') is distinct from 'array' or jsonb_typeof(draft -> 'rationale') is distinct from 'string' then
      raise exception using errcode = '22023', message = 'Invalid recommendation draft';
    end if;
    target_service := (draft ->> 'serviceId')::uuid;
    proposed_action := draft ->> 'action';
    proposed_rationale := draft ->> 'rationale';
    if target_service is null or not (target_service = any(bound_services)) or target_service = any(seen_services)
      or proposed_action is null or proposed_action not in ('ACCESS','REVOKE_PERMISSION','LOCAL_CLEANUP')
      or char_length(trim(proposed_rationale)) not between 1 and 4000 or jsonb_array_length(draft -> 'evidenceIds') not between 1 and 50 then
      raise exception using errcode = '22023', message = 'Invalid recommendation draft';
    end if;
    select * into service from public.services where user_id = caller and id = target_service for share;
    if not found then raise exception using errcode = 'P0002', message = 'Selected services were not found'; end if;
    if (proposed_action = 'ACCESS' and service.relationship not in ('ACCOUNT','OAUTH','SUBSCRIPTION'))
      or (proposed_action = 'REVOKE_PERMISSION' and service.relationship <> 'OAUTH')
      or (proposed_action = 'LOCAL_CLEANUP' and service.relationship not in ('GUEST','UNKNOWN'))
      or (proposed_action <> 'ACCESS' and (service.is_essential or exists (
        select 1 from public.protected_services where user_id = caller and service_id = target_service
      ))) then
      raise exception using errcode = '22023', message = 'Recommendation no longer satisfies service constraints';
    end if;
    evidence_ids := array(select distinct item::uuid from jsonb_array_elements_text(draft -> 'evidenceIds') as v(item) order by item::uuid);
    if array_position(evidence_ids, null) is not null or cardinality(evidence_ids) <> jsonb_array_length(draft -> 'evidenceIds') then
      raise exception using errcode = '22023', message = 'Invalid recommendation citations';
    end if;
    select array_agg(c.id order by c.id) into found_ids from (
      select e.id from public.service_evidence as l
      join public.evidence_items as e on e.user_id = l.user_id and e.id = l.evidence_id
      where l.user_id = caller and l.service_id = target_service and e.id = any(evidence_ids) and not e.synthetic
        and ((proposed_action = 'ACCESS' and e.source_type in ('EMAIL','OAUTH','MANUAL','COMPANY_RESPONSE'))
          or (proposed_action = 'REVOKE_PERMISSION' and e.source_type = 'OAUTH')
          or (proposed_action = 'LOCAL_CLEANUP' and e.source_type = 'BROWSER'))
      order by e.id for share of l, e
    ) as c;
    if found_ids is distinct from evidence_ids then
      raise exception using errcode = '22023', message = 'Invalid recommendation citations';
    end if;

    insert into public.recommendations (user_id, service_id, job_id, action, rationale, status)
      values (caller, target_service, requested_job, proposed_action, proposed_rationale, 'PROPOSED') returning id into proposal_id;
    insert into public.recommendation_evidence (user_id, recommendation_id, service_id, evidence_id)
      select caller, proposal_id, target_service, id from unnest(evidence_ids) as items(id);
    seen_services := array_append(seen_services, target_service);
    refs := refs || jsonb_build_array(jsonb_build_object('kind', 'recommendation', 'id', proposal_id));
  end loop;

  update public.agent_jobs set status = 'SUCCEEDED', progress = 100, result_refs = refs, updated_at = greatest(updated_at, clock_timestamp())
    where user_id = caller and id = requested_job returning * into strict job;
  return jsonb_build_object('job', to_jsonb(job), 'serviceIds', bound_services, 'claimed', false);
end;
$$;

revoke execute on function public.mutate_my_recommendation_job(text, text) from public, anon, authenticated, service_role;
grant execute on function public.mutate_my_recommendation_job(text, text) to authenticated;

commit;
