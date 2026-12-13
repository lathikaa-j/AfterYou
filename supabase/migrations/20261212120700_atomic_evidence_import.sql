-- DRAFT ONLY. 20261212120700 is reserved, not approved. Requires 120300 fingerprint and 120400 jobs.
-- Review and test with Thulasi before promoting into supabase/migrations.
begin;
-- The signed RPC is the only production import writer after this migration.
revoke insert on public.evidence_imports, public.evidence_items from authenticated;
create table afteryou_jobs_private.evidence_import_bindings (
  user_id uuid not null,
  job_id uuid not null,
  input_digest bytea not null check (octet_length(input_digest) = 32),
  primary key (user_id, job_id),
  foreign key (user_id, job_id) references public.agent_jobs(user_id, id) on delete cascade,
  foreign key (user_id, job_id) references public.evidence_imports(user_id, id) on delete cascade
);
alter table afteryou_jobs_private.evidence_import_bindings enable row level security;
revoke all on afteryou_jobs_private.evidence_import_bindings from public, anon, authenticated, service_role;
create function public.complete_my_evidence_import(p_payload text, p_signature text)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '1500ms' as $$
declare
  caller uuid := auth.uid();
  cmd jsonb;
  epoch_now bigint;
  requested_job uuid;
  source text;
  item jsonb;
  evidence public.evidence_items;
  job public.agent_jobs;
  response_rows jsonb := '[]'::jsonb;
  label text;
  observed timestamptz;
  excerpt_text text;
  existing_import public.evidence_imports;
  bound_digest bytea;
  original_digest bytea;
  canonical_items jsonb;
begin
  if caller is null or (auth.jwt() ->> 'role') is distinct from 'authenticated'
    or p_signature is null or p_signature !~ '^[a-f0-9]{64}$'
    or p_payload is null or octet_length(p_payload) > 2100000 then
    raise exception using errcode = '42501', message = 'Import writer authorization required';
  end if;
  if not exists (
    select 1 from afteryou_jobs_private.writer_key k
    where extensions.hmac(decode(p_signature, 'hex'), k.secret, 'sha256') = extensions.hmac(
      extensions.hmac(convert_to(p_payload, 'UTF8'), k.secret, 'sha256'), k.secret, 'sha256'
    )
  ) then
    raise exception using errcode = '42501', message = 'Import writer authorization required';
  end if;
  cmd := p_payload::jsonb;
  if jsonb_typeof(cmd) is distinct from 'object'
    or (cmd ->> 'scope') is distinct from 'afteryou.evidence_import.v1'
    or (cmd ->> 'owner') is distinct from caller::text
    or (cmd ->> 'operation') is distinct from 'complete'
    or coalesce(cmd ->> 'expires', '') !~ '^[0-9]{1,12}$'
    or (cmd ->> 'bindingVersion') is distinct from 'afteryou.import.binding.v1'
    or cmd - array['scope','owner','operation','expires','jobId','sourceType','items','bindingVersion'] <> '{}'::jsonb then
    raise exception using errcode = '42501', message = 'Import writer authorization required';
  end if;
  epoch_now := floor(extract(epoch from clock_timestamp()));
  if (cmd ->> 'expires')::bigint not between epoch_now and epoch_now + 60 then
    raise exception using errcode = '42501', message = 'Import writer authorization required';
  end if;
  requested_job := (cmd ->> 'jobId')::uuid;
  source := cmd ->> 'sourceType';
  if requested_job is null or source not in ('EMAIL','BROWSER','OAUTH','MANUAL')
    or jsonb_typeof(cmd -> 'items') is distinct from 'array'
    or jsonb_array_length(cmd -> 'items') not between 1 and 100 then
    raise exception using errcode = '22023', message = 'Invalid import data';
  end if;
  -- Validate every signed item before deriving the immutable, versioned set digest.
  for item in select value from jsonb_array_elements(cmd -> 'items') as entries(value) loop
    if jsonb_typeof(item) is distinct from 'object'
      or item - array['sourceLabel','observedAt','excerpt'] <> '{}'::jsonb
      or jsonb_typeof(item -> 'sourceLabel') is distinct from 'string'
      or jsonb_typeof(item -> 'observedAt') is distinct from 'string'
      or jsonb_typeof(item -> 'excerpt') is distinct from 'string'
      or length(trim(item ->> 'sourceLabel')) = 0
      or char_length(item ->> 'sourceLabel') > 500
      or char_length(item ->> 'excerpt') > 20000 then
      raise exception using errcode = '22023', message = 'Invalid evidence item';
    end if;
    perform (item ->> 'observedAt')::timestamptz;
  end loop;
  select coalesce(jsonb_agg(unique_items.value order by unique_items.value), '[]'::jsonb) into canonical_items
    from (select distinct entries.value from jsonb_array_elements(cmd -> 'items') as entries(value)) as unique_items;
  bound_digest := extensions.digest(convert_to(jsonb_build_array(
    'afteryou.import.binding.v1', caller::text, 'complete', source, canonical_items
  )::text, 'UTF8'), 'sha256');
  insert into public.agent_jobs(user_id,id,type) values(caller,requested_job,'DISCOVERY')
    on conflict (user_id,id) do nothing;
  select * into job from public.agent_jobs where user_id=caller and id=requested_job for update;
  if job.type <> 'DISCOVERY' or job.status not in ('QUEUED','SUCCEEDED') then
    raise exception using errcode = '23514', message = 'Import job state conflict';
  end if;
  select * into existing_import from public.evidence_imports where user_id=caller and id=requested_job for update;
  if existing_import.id is not null and (existing_import.source_type <> source or existing_import.status <> 'COMPLETED' or job.status <> 'SUCCEEDED') then
    raise exception using errcode = '23514', message = 'Import operation conflict';
  end if;
  if existing_import.id is null and job.status <> 'QUEUED' then
    raise exception using errcode = '23514', message = 'Import job collision';
  end if;
  if existing_import.id is null then
    insert into public.evidence_imports(id,user_id,source_type,status)
      values(requested_job,caller,source,'COMPLETED');
    insert into afteryou_jobs_private.evidence_import_bindings(user_id,job_id,input_digest)
      values(caller,requested_job,bound_digest);
  else
    select b.input_digest into original_digest from afteryou_jobs_private.evidence_import_bindings as b
      where b.user_id=caller and b.job_id=requested_job for update;
    if original_digest is null or original_digest <> bound_digest then
      raise exception using errcode = '23514', message = 'Import input differs from original operation';
    end if;
  end if;
  for item in select value from jsonb_array_elements(cmd -> 'items') as items(value) loop
    if jsonb_typeof(item) is distinct from 'object'
      or item - array['sourceLabel','observedAt','excerpt'] <> '{}'::jsonb
      or jsonb_typeof(item -> 'sourceLabel') is distinct from 'string'
      or jsonb_typeof(item -> 'observedAt') is distinct from 'string'
      or jsonb_typeof(item -> 'excerpt') is distinct from 'string' then
      raise exception using errcode = '22023', message = 'Invalid evidence item';
    end if;
    label := item ->> 'sourceLabel';
    observed := (item ->> 'observedAt')::timestamptz;
    excerpt_text := item ->> 'excerpt';
    if length(trim(label)) = 0 or char_length(label) > 500 or char_length(excerpt_text) > 20000 then
      raise exception using errcode = '22023', message = 'Invalid evidence item';
    end if;
    if existing_import.id is null then
      insert into public.evidence_items(user_id,import_id,source_type,source_label,observed_at,excerpt,synthetic)
        values(caller,requested_job,source,label,observed,excerpt_text,false)
        on conflict (user_id,fingerprint) do nothing returning * into evidence;
    else
      evidence := null;
    end if;
    if evidence.id is null then
      select * into evidence from public.evidence_items
        where user_id=caller and source_type=source and source_label=label
          and observed_at=observed and excerpt=excerpt_text and synthetic=false;
    end if;
    if evidence.id is null then raise exception using errcode = '23514', message = 'Evidence conflict unresolved'; end if;
    response_rows := response_rows || pg_catalog.jsonb_build_array(pg_catalog.to_jsonb(evidence));
  end loop;
  if existing_import.id is null then
    update public.agent_jobs set status='RUNNING', updated_at=clock_timestamp()
      where user_id=caller and id=requested_job;
    update public.agent_jobs set status='SUCCEEDED', progress=100, result_refs='[]'::jsonb, updated_at=clock_timestamp()
      where user_id=caller and id=requested_job returning * into job;
  end if;
  return pg_catalog.jsonb_build_object('job',pg_catalog.to_jsonb(job),'evidence',response_rows);
end;
$$;
revoke all on function public.complete_my_evidence_import(text,text) from public, anon, authenticated, service_role;
grant execute on function public.complete_my_evidence_import(text,text) to authenticated;
commit;
