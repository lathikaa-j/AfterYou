-- Execute only in an isolated database after applying the draft and prerequisites.
-- Requires two disposable auth.users and a synthetic private writer key. Rolls back.
begin;
do $$
declare
  owner_a uuid; owner_b uuid; signing_key bytea; item public.evidence_items;
  job_id uuid := gen_random_uuid(); claim_id uuid := gen_random_uuid();
  failed_job_id uuid := gen_random_uuid(); failed_claim_id uuid := gen_random_uuid();
  payload text; proof text; result jsonb; completed jsonb; refs jsonb;
begin
  if has_table_privilege('authenticated', 'public.services', 'INSERT')
    or has_table_privilege('authenticated', 'public.service_evidence', 'INSERT')
    or has_column_privilege('authenticated', 'public.services', 'relationship', 'UPDATE') then
    raise exception 'Direct authenticated Discovery writes remain enabled';
  end if;
  select id into owner_a from auth.users order by id limit 1;
  select id into owner_b from auth.users where id<>owner_a order by id limit 1;
  select secret into signing_key from afteryou_jobs_private.writer_key where slot;
  if owner_a is null or owner_b is null or signing_key is null then
    raise exception 'Two synthetic users and a synthetic writer key are required';
  end if;
  insert into public.evidence_items(user_id,source_type,source_label,observed_at,excerpt,synthetic)
    values(owner_a,'BROWSER','example.test','2026-12-12T00:00:00Z',
      'Browser visit to example.test. Account status unknown.',false) returning * into item;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_a,'role','authenticated')::text,true);
  payload := jsonb_build_object('operation','claim','jobId',job_id,'claimId',claim_id,
    'evidence',jsonb_build_array(jsonb_build_object('id',item.id,'fingerprint',item.fingerprint)),
        'scope','afteryou.discovery_jobs.v1','owner',owner_a,
    'expires',floor(extract(epoch from clock_timestamp()))::bigint+30)::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  result := public.mutate_my_discovery_job(payload,proof);
  if result ->> 'claimed' <> 'true' or result -> 'job' ->> 'status' <> 'RUNNING' then
    raise exception 'Claim failed';
  end if;
  result := public.mutate_my_discovery_job(payload,proof);
  if result ->> 'claimed' <> 'false' then raise exception 'Competing claim accepted'; end if;
  begin
    perform public.mutate_my_discovery_job(payload,repeat('0',64));
    raise exception 'Invalid proof accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_b,'role','authenticated')::text,true);
  begin
    perform public.mutate_my_discovery_job(payload,proof);
    raise exception 'Cross-owner claim accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_a,'role','authenticated')::text,true);
  payload := jsonb_build_object('operation','complete','jobId',job_id,'claimId',claim_id,
    'findings',jsonb_build_array(jsonb_build_object('name','example.test','relationship','GUEST',
      'evidenceIds',jsonb_build_array(item.id),'confidence','LOW','summary','Current account status unknown.')),
    'scope','afteryou.discovery_jobs.v1','owner',owner_a,
    'expires',floor(extract(epoch from clock_timestamp()))::bigint+30)::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  completed := public.mutate_my_discovery_job(payload,proof);
  refs := completed -> 'job' -> 'result_refs';
  if completed -> 'job' ->> 'status' <> 'SUCCEEDED' or jsonb_array_length(refs) <> 1
    or (select count(*) from public.service_evidence where user_id=owner_a and evidence_id=item.id) <> 1 then
    raise exception 'Atomic completion failed';
  end if;
  begin
    perform public.mutate_my_discovery_job(payload,proof);
    raise exception 'Repeated completion accepted';
  exception when check_violation then null;
  end;
  payload := jsonb_build_object('operation','claim','jobId',failed_job_id,'claimId',failed_claim_id,
    'evidence',jsonb_build_array(jsonb_build_object('id',item.id,'fingerprint',item.fingerprint)),
    'scope','afteryou.discovery_jobs.v1','owner',owner_a,
    'expires',floor(extract(epoch from clock_timestamp()))::bigint+30)::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  if public.mutate_my_discovery_job(payload,proof) ->> 'claimed' <> 'true' then
    raise exception 'Failure-path claim failed';
  end if;
  payload := jsonb_set(payload::jsonb,'{operation}',to_jsonb('fail'::text))::text;
  payload := ((payload::jsonb - 'evidence') || jsonb_build_object('errorCode','AI_UNAVAILABLE'))::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  if public.mutate_my_discovery_job(payload,proof) -> 'job' ->> 'status' <> 'FAILED' then
    raise exception 'Discovery failure transition failed';
  end if;
  payload := ((payload::jsonb - 'errorCode') || jsonb_build_object('operation','claim',
    'evidence',jsonb_build_array(jsonb_build_object('id',item.id,'fingerprint',item.fingerprint))))::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  if public.mutate_my_discovery_job(payload,proof) -> 'job' ->> 'status' <> 'FAILED' then
    raise exception 'Failed Discovery claim replay changed status';
  end if;
end;
$$;
rollback;
-- Also test two independent connections claiming the same owner/job and two
-- simultaneous distinct jobs discovering the same host; expect one service row.
-- Before applying the draft, run this read-only duplicate preflight:
-- select user_id, lower(name), count(*) from public.services
-- group by user_id, lower(name) having count(*)>1;
