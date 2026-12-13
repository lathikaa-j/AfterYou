-- Run only in an isolated database after applying the draft SQL and prerequisite
-- migrations. Requires two disposable auth.users. All writes roll back.
begin;
do $$
declare
  owner_a uuid;
  owner_b uuid;
  signing_key bytea;
  v_job_id uuid := gen_random_uuid();
  other_job uuid := gen_random_uuid();
  order_job uuid := gen_random_uuid();
  rollback_job uuid := gen_random_uuid();
  command_text text;
  proof text;
  first_result jsonb;
  repeated jsonb;
  cross_result jsonb;
  alternate_text text;
  alternate_proof text;
  original_digest bytea;
  original_evidence uuid;
  original_count bigint;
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
  command_text := jsonb_build_object('operation','complete','jobId',v_job_id,'sourceType','BROWSER',
    'items',jsonb_build_array(item),'scope','afteryou.evidence_import.v1','owner',owner_a,
    'bindingVersion','afteryou.import.binding.v1',
    'expires',floor(extract(epoch from clock_timestamp()))::bigint + 30)::text;
  proof := encode(extensions.hmac(convert_to(command_text,'UTF8'),signing_key,'sha256'),'hex');
  first_result := public.complete_my_evidence_import(command_text,proof);
  repeated := public.complete_my_evidence_import(command_text,proof);
  if first_result -> 'job' ->> 'status' <> 'SUCCEEDED'
    or first_result -> 'evidence' -> 0 ->> 'id' is distinct from repeated -> 'evidence' -> 0 ->> 'id'
    or (select count(*) from public.evidence_imports where user_id=owner_a and id=v_job_id) <> 1 then
    raise exception 'Import or idempotent reuse failed';
  end if;
  select b.input_digest into original_digest from afteryou_jobs_private.evidence_import_bindings AS b
    where b.user_id=owner_a and b.job_id=v_job_id;
  original_evidence := (first_result -> 'evidence' -> 0 ->> 'id')::uuid;
  select count(*) into original_count from public.evidence_items where user_id=owner_a;
  if original_digest is null or (select import_id from public.evidence_items where user_id=owner_a and id=original_evidence) <> v_job_id then
    raise exception 'Original import binding or association missing';
  end if;
  -- The alternate record already belongs to the same owner. Ownership alone cannot authorize replay.
  insert into public.evidence_items(user_id,source_type,source_label,observed_at,excerpt,synthetic)
    values(owner_a,'BROWSER','other.test','2026-12-12T01:00:00Z','Browser visit to other.test. Account status unknown.',false);
  alternate_text := jsonb_set(command_text::jsonb,'{items}',jsonb_build_array(
    jsonb_build_object('sourceLabel','other.test','observedAt','2026-12-12T01:00:00.000Z',
      'excerpt','Browser visit to other.test. Account status unknown.')))::text;
  alternate_proof := encode(extensions.hmac(convert_to(alternate_text,'UTF8'),signing_key,'sha256'),'hex');
  begin
    perform public.complete_my_evidence_import(alternate_text,alternate_proof);
    raise exception 'Different already-owned input accepted for the same job';
  exception when check_violation then null;
  end;
  alternate_text := jsonb_set(command_text::jsonb,'{items,0,excerpt}',to_jsonb('Changed note'::text))::text;
  alternate_proof := encode(extensions.hmac(convert_to(alternate_text,'UTF8'),signing_key,'sha256'),'hex');
  begin
    perform public.complete_my_evidence_import(alternate_text,alternate_proof);
    raise exception 'Changed semantic input accepted';
  exception when check_violation then null;
  end;
  alternate_text := jsonb_set(command_text::jsonb,'{sourceType}',to_jsonb('MANUAL'::text))::text;
  alternate_proof := encode(extensions.hmac(convert_to(alternate_text,'UTF8'),signing_key,'sha256'),'hex');
  begin
    perform public.complete_my_evidence_import(alternate_text,alternate_proof);
    raise exception 'Changed source metadata accepted';
  exception when check_violation then null;
  end;
  alternate_text := jsonb_set(command_text::jsonb,'{bindingVersion}',to_jsonb('wrong.version'::text))::text;
  alternate_proof := encode(extensions.hmac(convert_to(alternate_text,'UTF8'),signing_key,'sha256'),'hex');
  begin
    perform public.complete_my_evidence_import(alternate_text,alternate_proof);
    raise exception 'Invalid binding version accepted';
  exception when insufficient_privilege then null;
  end;
  if (select b.input_digest from afteryou_jobs_private.evidence_import_bindings AS b where b.user_id=owner_a and b.job_id=v_job_id) <> original_digest
    or (select count(*) from public.evidence_items where user_id=owner_a) <> original_count + 1
    or (select import_id from public.evidence_items where user_id=owner_a and id=original_evidence) <> v_job_id
    or (select status from public.agent_jobs where user_id=owner_a and id=v_job_id) <> 'SUCCEEDED' then
    raise exception 'Rejected replay changed the original operation';
  end if;
  if public.complete_my_evidence_import(command_text,proof) -> 'evidence' -> 0 ->> 'id' <> original_evidence::text then
    raise exception 'Rejected replay changed the original result';
  end if;
  -- Item order does not change the immutable set binding.
  alternate_text := jsonb_set(command_text::jsonb,'{jobId}',to_jsonb(order_job::text))::text;
  alternate_text := jsonb_set(alternate_text::jsonb,'{items}',jsonb_build_array(item,
    jsonb_build_object('sourceLabel','other.test','observedAt','2026-12-12T01:00:00.000Z',
      'excerpt','Browser visit to other.test. Account status unknown.')))::text;
  alternate_proof := encode(extensions.hmac(convert_to(alternate_text,'UTF8'),signing_key,'sha256'),'hex');
  perform public.complete_my_evidence_import(alternate_text,alternate_proof);
  alternate_text := jsonb_set(alternate_text::jsonb,'{items}',jsonb_build_array(
    jsonb_build_object('sourceLabel','other.test','observedAt','2026-12-12T01:00:00.000Z',
      'excerpt','Browser visit to other.test. Account status unknown.'),item))::text;
  alternate_proof := encode(extensions.hmac(convert_to(alternate_text,'UTF8'),signing_key,'sha256'),'hex');
  if public.complete_my_evidence_import(alternate_text,alternate_proof) -> 'job' ->> 'status' <> 'SUCCEEDED' then
    raise exception 'Reordered identical import did not replay';
  end if;
  -- A malformed first operation cannot leave a job or binding behind.
  alternate_text := jsonb_set(command_text::jsonb,'{jobId}',to_jsonb(rollback_job::text))::text;
  alternate_text := jsonb_set(alternate_text::jsonb,'{items}',jsonb_build_array(item,
    jsonb_build_object('sourceLabel','','observedAt','2026-12-12T00:00:00.000Z','excerpt','bad')))::text;
  alternate_proof := encode(extensions.hmac(convert_to(alternate_text,'UTF8'),signing_key,'sha256'),'hex');
  begin
    perform public.complete_my_evidence_import(alternate_text,alternate_proof);
    raise exception 'Malformed import accepted';
  exception when invalid_parameter_value then null;
  end;
  if exists(select 1 from public.agent_jobs where user_id=owner_a and id=rollback_job)
    or exists(select 1 from afteryou_jobs_private.evidence_import_bindings AS b where b.user_id=owner_a and b.job_id=rollback_job) then
    raise exception 'Rejected first import left persistent state';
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
    'bindingVersion','afteryou.import.binding.v1',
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
-- Repeat with the same owner/job and two different signed item sets: exactly one
-- input binding may commit; the conflicting operation must fail without writes.
