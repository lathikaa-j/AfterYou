-- Provisional version for joint review. Depends on services and policy_analyses.
begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_extension as e join pg_catalog.pg_namespace as n on n.oid = e.extnamespace
    where e.extname = 'pgcrypto' and n.nspname = 'extensions'
  ) then
    raise exception 'Agent jobs require pgcrypto in the extensions schema';
  end if;
end;
$$;

create table public.agent_jobs (
  id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('DISCOVERY', 'POLICY', 'RECOMMENDATIONS', 'RESPONSE')),
  status text not null default 'QUEUED' check (status in ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED')),
  progress integer not null default 0,
  result_refs jsonb not null default '[]'::jsonb,
  error_code text check (error_code in ('AI_UNAVAILABLE', 'RATE_LIMITED', 'INTERNAL')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  check (progress = case when status = 'SUCCEEDED' then 100 else 0 end),
  check (jsonb_typeof(result_refs) = 'array' and jsonb_array_length(result_refs) <= 100),
  check (status = 'SUCCEEDED' or result_refs = '[]'::jsonb),
  check ((status = 'FAILED') = (error_code is not null))
);
create index agent_jobs_owner_status_created_idx on public.agent_jobs (user_id, status, created_at);
alter table public.agent_jobs enable row level security;
revoke all on public.agent_jobs from public, anon, authenticated, service_role;
grant select on public.agent_jobs to authenticated;
create policy agent_jobs_owner_select on public.agent_jobs for select to authenticated
  using ((select auth.uid()) = user_id);

-- No key is seeded here. An approved operator provisions a signing key separately.
create schema afteryou_jobs_private;
revoke all on schema afteryou_jobs_private from public, anon, authenticated, service_role;
create table afteryou_jobs_private.writer_key (
  slot boolean primary key default true check (slot),
  secret bytea not null check (octet_length(secret) = 32)
);
alter table afteryou_jobs_private.writer_key enable row level security;
revoke all on afteryou_jobs_private.writer_key from public, anon, authenticated, service_role;

create function public.mutate_my_agent_job(p_payload text, p_signature text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  signed_command jsonb;
  now_seconds bigint;
  operation text;
  job_type text;
  job_id uuid;
  result_refs jsonb;
  failure_code text;
  job public.agent_jobs;
  ref jsonb;
  ref_id uuid;
  ref_kind text;
  canonical_refs jsonb := '[]'::jsonb;
begin
  if caller is null or (auth.jwt() ->> 'role') is distinct from 'authenticated'
    or p_signature is null or p_signature !~ '^[a-f0-9]{64}$'
    or p_payload is null or octet_length(p_payload) > 32768 then
    raise exception using errcode = '42501', message = 'Job writer authorization required';
  end if;
  -- Blind both MACs before comparing so comparison timing does not expose the proof.
  if not exists (
    select 1 from afteryou_jobs_private.writer_key as k
    where extensions.hmac(decode(p_signature, 'hex'), k.secret, 'sha256') = extensions.hmac(
      extensions.hmac(convert_to(p_payload, 'UTF8'), k.secret, 'sha256'), k.secret, 'sha256'
    )
  ) then
    raise exception using errcode = '42501', message = 'Job writer authorization required';
  end if;
  signed_command := p_payload::jsonb;
  if jsonb_typeof(signed_command) is distinct from 'object'
    or (signed_command ->> 'scope') is distinct from 'afteryou.agent_jobs.v1'
    or (signed_command ->> 'owner') is distinct from caller::text
    or coalesce(signed_command ->> 'expires', '') !~ '^[0-9]{1,12}$' then
    raise exception using errcode = '42501', message = 'Job writer authorization required';
  end if;
  now_seconds := floor(extract(epoch from clock_timestamp()));
  if (signed_command ->> 'expires')::bigint not between now_seconds and now_seconds + 60 then
    raise exception using errcode = '42501', message = 'Job writer authorization required';
  end if;

  operation := signed_command ->> 'operation';
  job_id := (signed_command ->> 'id')::uuid;
  job_type := signed_command ->> 'type';
  result_refs := signed_command -> 'refs';
  failure_code := signed_command ->> 'errorCode';

  if operation = 'create' then
    if job_type is null or job_type not in ('DISCOVERY', 'POLICY', 'RECOMMENDATIONS', 'RESPONSE')
      or job_id is null or result_refs is not null or failure_code is not null then
      raise exception using errcode = '22023', message = 'Invalid job parameters';
    end if;
    insert into public.agent_jobs (user_id, id, type) values (caller, job_id, job_type)
      on conflict (user_id, id) do nothing returning * into job;
    if not found then
      select * into strict job from public.agent_jobs where user_id = caller and id = job_id;
      if job.type <> job_type then
        raise exception using errcode = '23514', message = 'Job ID already used for a different type';
      end if;
    end if;
    return to_jsonb(job);
  end if;

  if operation is null or operation not in ('start', 'complete', 'fail')
    or job_id is null or job_type is not null
    or (operation = 'complete') <> (result_refs is not null)
    or (operation = 'fail') <> (failure_code is not null)
    or (operation = 'fail' and failure_code not in ('AI_UNAVAILABLE', 'RATE_LIMITED', 'INTERNAL')) then
    raise exception using errcode = '22023', message = 'Invalid job parameters';
  end if;

  select * into job from public.agent_jobs where user_id = caller and id = job_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Job was not found';
  end if;

  if (operation = 'start' and job.status <> 'QUEUED')
    or (operation = 'complete' and job.status <> 'RUNNING')
    or (operation = 'fail' and job.status not in ('QUEUED', 'RUNNING')) then
    raise exception using errcode = '23514', message = 'Invalid job transition';
  end if;

  if operation = 'complete' then
    if jsonb_typeof(result_refs) <> 'array' then
      raise exception using errcode = '22023', message = 'Invalid job results';
    end if;
    if jsonb_array_length(result_refs) > 100 or job.type not in ('DISCOVERY', 'POLICY')
       or (job.type = 'POLICY' and jsonb_array_length(result_refs) <> 1) then
      raise exception using errcode = '22023', message = 'Invalid job results';
    end if;

    for ref in select value from jsonb_array_elements(result_refs) loop
      if jsonb_typeof(ref) <> 'object' then
        raise exception using errcode = '22023', message = 'Invalid job result reference';
      end if;
      if ref - array['kind', 'id'] <> '{}'::jsonb or jsonb_typeof(ref -> 'id') is distinct from 'string'
        or jsonb_typeof(ref -> 'kind') is distinct from 'string'
        or (ref ->> 'id') !~* '^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$' then
        raise exception using errcode = '22023', message = 'Invalid job result reference';
      end if;
      ref_id := (ref ->> 'id')::uuid;
      ref_kind := ref ->> 'kind';
      if (job.type = 'DISCOVERY' and ref_kind <> 'service') or (job.type = 'POLICY' and ref_kind <> 'policy') then
        raise exception using errcode = '22023', message = 'Invalid job result reference';
      end if;
      perform 1 from public.services where user_id = caller and id = ref_id for key share;
      if not found then
        raise exception using errcode = '22023', message = 'Invalid job result reference';
      end if;
      if job.type = 'POLICY' then
        perform 1 from public.policy_analyses where user_id = caller and service_id = ref_id and status = 'SUCCEEDED'
          order by id limit 1 for share;
        if not found then
          raise exception using errcode = '22023', message = 'Invalid job result reference';
        end if;
      end if;
      ref := jsonb_build_object('kind', ref_kind, 'id', ref_id);
      if canonical_refs @> jsonb_build_array(ref) then
        raise exception using errcode = '22023', message = 'Duplicate job result reference';
      end if;
      canonical_refs := canonical_refs || jsonb_build_array(ref);
    end loop;
  end if;

  update public.agent_jobs set
    status = case operation when 'start' then 'RUNNING' when 'complete' then 'SUCCEEDED' else 'FAILED' end,
    progress = case when operation = 'complete' then 100 else 0 end,
    result_refs = canonical_refs,
    error_code = failure_code,
    updated_at = greatest(updated_at, clock_timestamp())
  where user_id = caller and id = job_id returning * into job;
  return to_jsonb(job);
end;
$$;

revoke execute on function public.mutate_my_agent_job(text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.mutate_my_agent_job(text, text) to authenticated;

commit;
