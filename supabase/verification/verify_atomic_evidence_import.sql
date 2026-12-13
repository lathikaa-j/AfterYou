-- Run only in an isolated database after applying the draft SQL and prerequisite
-- migrations. Requires two disposable auth.users. All writes roll back.
begin;
do $$
declare
  owner_a uuid;
  owner_b uuid;
  signing_key bytea;
  job_id uuid := gen_random_uuid();
  other_job uuid := gen_random_uuid();
  command_text text;
  proof text;
  first_result jsonb;
  repeated jsonb;
  cross_result jsonb;
  item jsonb := jsonb_build_object('sourceLabel','example.test',
    'observedAt','2026-12-12T00:00:00.000Z',
    'excerpt','Browser visit to example.test. Account status unknown.');
begin
  if has_table_privilege('authenticated', 'public.evidence_imports', 'INSERT')
    or has_table_privilege('authenticated', 'public.evidence_items', 'INSERT') then
    raise exception 'Direct authenticated evidence import writes remain enabled';
  end if;
  select id into owner_a from auth.users order by id limit 1;
  select id into owner_b from auth.users where id <> owner_a order by id limit 1;
  select secret into signing_key from afteryou_jobs_private.writer_key where slot;
  if owner_a is null or owner_b is null or signing_key is null then
    raise exception 'Two synthetic users and an isolated synthetic writer key are required';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub',owner_a,'role','authenticated')::text, true);
  command_text := jsonb_build_object('operation','complete','jobId',job_id,'sourceType','BROWSER',
    'items',jsonb_build_array(item),'scope','afteryou.evidence_import.v1','owner',owner_a,
    'expires',floor(extract(epoch from clock_timestamp()))::bigint + 30)::text;
  proof := encode(extensions.hmac(convert_to(command_text,'UTF8'),signing_key,'sha256'),'hex');
  first_result := public.complete_my_evidence_import(command_text,proof);
  repeated := public.complete_my_evidence_import(command_text,proof);
  if first_result -> 'job' ->> 'status' <> 'SUCCEEDED'
    or first_result -> 'evidence' -> 0 ->> 'id' is distinct from repeated -> 'evidence' -> 0 ->> 'id'
    or (select count(*) from public.evidence_imports where user_id=owner_a and id=job_id) <> 1 then
    raise exception 'Import or idempotent reuse failed';
  end if;
  begin
    perform public.complete_my_evidence_import(command_text,repeat('0',64));
    raise exception 'Invalid proof accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub',owner_b,'role','authenticated')::text, true);
  begin
    perform public.complete_my_evidence_import(command_text,proof);
    raise exception 'Cross-owner proof accepted';
  exception when insufficient_privilege then null;
  end;
  command_text := jsonb_build_object('operation','complete','jobId',other_job,'sourceType','BROWSER',
    'items',jsonb_build_array(item),'scope','afteryou.evidence_import.v1','owner',owner_b,
    'expires',floor(extract(epoch from clock_timestamp()))::bigint + 30)::text;
  proof := encode(extensions.hmac(convert_to(command_text,'UTF8'),signing_key,'sha256'),'hex');
  cross_result := public.complete_my_evidence_import(command_text,proof);
  if cross_result -> 'evidence' -> 0 ->> 'id' = first_result -> 'evidence' -> 0 ->> 'id' then
    raise exception 'Cross-owner evidence collapsed';
  end if;
end;
$$;
rollback;
-- Two independent connections must also submit the same owner/job/input concurrently.
-- Verify both return the same evidence ID and one import/job remains.
