-- Isolated PostgreSQL only, after applying draft and dependencies. Requires two
-- disposable auth users and a disposable writer key. No hosted execution.
begin;
do $$
declare
  owner_a uuid; owner_b uuid; signing_key bytea; v_service_id uuid; evidence_id uuid;
  job_id uuid := gen_random_uuid(); claim_id uuid := gen_random_uuid();
  failed_job_id uuid := gen_random_uuid(); failed_claim_id uuid := gen_random_uuid();
  payload text; proof text; result jsonb; finished jsonb; v_analysis_id uuid; v_finding_id uuid;
  document jsonb; finding jsonb; passage jsonb;
begin
  select id into owner_a from auth.users order by id limit 1;
  select id into owner_b from auth.users where id<>owner_a order by id limit 1;
  select secret into signing_key from afteryou_jobs_private.writer_key where slot;
  if owner_a is null or owner_b is null or signing_key is null then
    raise exception 'Two synthetic users and synthetic writer key required';
  end if;
  insert into public.services(user_id,name,relationship) values(owner_a,'example.com','GUEST') returning id into v_service_id;
  insert into public.evidence_items(user_id,source_type,source_label,observed_at,excerpt,synthetic)
    values(owner_a,'BROWSER','example.com',clock_timestamp(),
      'Browser visit to example.com. Account status unknown.',false) returning id into evidence_id;
  insert into public.service_evidence(user_id,service_id,evidence_id) values(owner_a,v_service_id,evidence_id);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_a,'role','authenticated')::text,true);
  payload := jsonb_build_object('operation','claim','jobId',job_id,'claimId',claim_id,
    'serviceId',v_service_id,'policyUrl','https://example.com/privacy','host','example.com',
    'evidenceId',evidence_id,'bucket',floor(extract(epoch from clock_timestamp())/86400)::bigint,
    'scope','afteryou.policy_jobs.v1','owner',owner_a,
    'expires',floor(extract(epoch from clock_timestamp()))::bigint+30)::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  result := public.mutate_my_policy_job(payload,proof);
  if result ->> 'claimed' <> 'true' or result -> 'job' ->> 'status' <> 'RUNNING' then raise exception 'Claim failed'; end if;
  if public.mutate_my_policy_job(payload,proof) ->> 'claimed' <> 'false' then raise exception 'Competing claim accepted'; end if;
  begin
    perform public.mutate_my_policy_job(payload,repeat('0',64));
    raise exception 'Invalid proof accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_b,'role','authenticated')::text,true);
  begin
    perform public.mutate_my_policy_job(payload,proof);
    raise exception 'Cross-owner claim accepted';
  exception when insufficient_privilege then null;
  end;
  declare
    foreign_payload text; foreign_proof text;
  begin
    foreign_payload := jsonb_build_object('operation','claim','jobId',gen_random_uuid(),'claimId',gen_random_uuid(),
      'serviceId',v_service_id,'policyUrl','https://example.com/privacy','host','example.com',
      'evidenceId',evidence_id,'bucket',floor(extract(epoch from clock_timestamp())/86400)::bigint,
      'scope','afteryou.policy_jobs.v1','owner',owner_b,
      'expires',floor(extract(epoch from clock_timestamp()))::bigint+30)::text;
    foreign_proof := encode(extensions.hmac(convert_to(foreign_payload,'UTF8'),signing_key,'sha256'),'hex');
    begin
      perform public.mutate_my_policy_job(foreign_payload,foreign_proof);
      raise exception 'Cross-owner service or evidence accepted';
    exception when no_data_found then null;
    end;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_a,'role','authenticated')::text,true);
  declare
    wrong_job uuid := gen_random_uuid(); wrong_payload text; wrong_proof text;
  begin
    insert into public.agent_jobs(user_id,id,type) values(owner_a,wrong_job,'DISCOVERY');
    wrong_payload := jsonb_build_object('operation','claim','jobId',wrong_job,'claimId',gen_random_uuid(),
      'serviceId',v_service_id,'policyUrl','https://example.com/privacy','host','example.com',
      'evidenceId',evidence_id,'bucket',floor(extract(epoch from clock_timestamp())/86400)::bigint,
      'scope','afteryou.policy_jobs.v1','owner',owner_a,
      'expires',floor(extract(epoch from clock_timestamp()))::bigint+30)::text;
    wrong_proof := encode(extensions.hmac(convert_to(wrong_payload,'UTF8'),signing_key,'sha256'),'hex');
    begin
      perform public.mutate_my_policy_job(wrong_payload,wrong_proof);
      raise exception 'Incorrect job type accepted';
    exception when check_violation then null;
    end;
  end;
  passage := jsonb_build_object('id','p1-aaaaaaaa','heading','Retention',
    'text','We keep records for 30 days.','url','https://example.com/privacy');
  document := jsonb_build_object('url','https://example.com/privacy','retrievedAt',clock_timestamp(),
    'title','Synthetic policy','effectiveDate',null,'fingerprint',repeat('a',64),
    'incompleteCoverage',false,'passages',jsonb_build_array(passage));
  finding := jsonb_build_object('claim','We keep records for 30 days.','classification','DECLARED',
    'source','https://example.com/privacy#p1-aaaaaaaa','explanation','Declared passage.',
    'limitations','Declaration only.','observedAt',null,'evidenceIds','[]'::jsonb);
  payload := jsonb_build_object('operation','complete','jobId',job_id,'claimId',claim_id,
    'document',document,'findings',jsonb_build_array(finding),'scope','afteryou.policy_jobs.v1',
    'owner',owner_a,'expires',floor(extract(epoch from clock_timestamp()))::bigint+30)::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  declare
    invalid_payload text; invalid_proof text;
  begin
    invalid_payload := jsonb_set(payload::jsonb,'{findings,0,source}',
      to_jsonb('https://example.com/privacy#p2-bbbbbbbb'::text))::text;
    invalid_proof := encode(extensions.hmac(convert_to(invalid_payload,'UTF8'),signing_key,'sha256'),'hex');
    begin
      perform public.mutate_my_policy_job(invalid_payload,invalid_proof);
      raise exception 'Invalid passage accepted';
    exception when check_violation then null;
    end;
    if (select status from public.agent_jobs where user_id=owner_a and id=job_id) <> 'RUNNING'
      or exists(select 1 from public.policy_analyses where user_id=owner_a and service_id=v_service_id) then
      raise exception 'Failed completion did not roll back';
    end if;
    invalid_payload := jsonb_set(payload::jsonb,'{expires}',
      to_jsonb(floor(extract(epoch from clock_timestamp()))::bigint-1))::text;
    invalid_proof := encode(extensions.hmac(convert_to(invalid_payload,'UTF8'),signing_key,'sha256'),'hex');
    begin
      perform public.mutate_my_policy_job(invalid_payload,invalid_proof);
      raise exception 'Expired proof accepted';
    exception when insufficient_privilege then null;
    end;
  end;
  begin
    perform public.mutate_my_policy_job(payload,repeat('0',64));
    raise exception 'Tampered completion accepted';
  exception when insufficient_privilege then null;
  end;
  finished := public.mutate_my_policy_job(payload,proof);
  if finished -> 'job' ->> 'status' <> 'SUCCEEDED' then raise exception 'Atomic completion failed'; end if;
  select id into v_analysis_id from public.policy_analyses where user_id=owner_a and service_id=v_service_id
    order by analysed_at desc limit 1;
  if v_analysis_id is null or (select count(*) from public.policy_finding_passages where user_id=owner_a and analysis_id=v_analysis_id)<>1
    or (select count(*) from public.policy_passages where user_id=owner_a and analysis_id=v_analysis_id)<>1 then
    raise exception 'Durable citation missing';
  end if;
  select id into v_finding_id from public.privacy_findings
    where user_id=owner_a and policy_analysis_id=v_analysis_id limit 1;
  begin
    insert into public.policy_finding_passages(user_id,analysis_id,finding_id,passage_id,exact_quote)
      values(owner_b,v_analysis_id,v_finding_id,'p1-aaaaaaaa','We keep records for 30 days.');
    raise exception 'Cross-owner citation accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    perform public.mutate_my_policy_job(payload,proof);
    raise exception 'Repeated completion accepted';
  exception when check_violation then null;
  end;
  payload := jsonb_build_object('operation','claim','jobId',failed_job_id,'claimId',failed_claim_id,
    'serviceId',v_service_id,'policyUrl','https://example.com/privacy','host','example.com',
    'evidenceId',evidence_id,'bucket',floor(extract(epoch from clock_timestamp())/86400)::bigint,
    'scope','afteryou.policy_jobs.v1','owner',owner_a,
    'expires',floor(extract(epoch from clock_timestamp()))::bigint+30)::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  if public.mutate_my_policy_job(payload,proof) ->> 'claimed' <> 'true' then
    raise exception 'Failure-path policy claim failed';
  end if;
  payload := ((payload::jsonb - array['serviceId','policyUrl','host','evidenceId','bucket'])
    || jsonb_build_object('operation','fail','errorCode','AI_UNAVAILABLE'))::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  if public.mutate_my_policy_job(payload,proof) -> 'job' ->> 'status' <> 'FAILED' then
    raise exception 'Policy failure transition failed';
  end if;
  payload := ((payload::jsonb - 'errorCode') || jsonb_build_object('operation','claim',
    'serviceId',v_service_id,'policyUrl','https://example.com/privacy','host','example.com',
    'evidenceId',evidence_id,'bucket',floor(extract(epoch from clock_timestamp())/86400)::bigint))::text;
  proof := encode(extensions.hmac(convert_to(payload,'UTF8'),signing_key,'sha256'),'hex');
  if public.mutate_my_policy_job(payload,proof) -> 'job' ->> 'status' <> 'FAILED' then
    raise exception 'Failed policy claim replay changed status';
  end if;
end;
$$;
rollback;
-- Also run two concurrent connections claiming the same owner/job. Expect exactly
-- one claimed=true and one claimed=false, with a single policy_run. Repeat with
-- invalid passage IDs, cross-owner service/evidence IDs, expired proof, wrong job
-- type/state, and a failing citation insert; expect rollback of analysis and job.
