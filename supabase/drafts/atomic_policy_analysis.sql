-- DRAFT ONLY. 20261212120900 is reserved, not approved for hosted application.
-- Requires existing policy_analyses, privacy_findings, services, evidence_items,
-- service_evidence, agent_jobs, and afteryou_jobs_private.writer_key.
begin;

-- Existing migrations allowed direct owner inserts. Production policy writes must
-- pass the signed atomic RPC; keep owner SELECT policies intact.
revoke insert on public.policy_analyses,public.privacy_findings,public.finding_evidence from authenticated;

alter table public.policy_analyses add column retrieved_at timestamptz;
alter table public.policy_analyses add column document_fingerprint text
  check (document_fingerprint ~ '^[0-9a-f]{64}$');
alter table public.policy_analyses add column document_title text;
alter table public.policy_analyses add column effective_date text;
alter table public.policy_analyses add column incomplete_coverage boolean;

create table public.policy_passages (
  user_id uuid not null references auth.users(id) on delete cascade,
  analysis_id uuid not null,
  id text not null check (id ~ '^p[1-9][0-9]*-[0-9a-f]{8}$'),
  heading text not null check (char_length(heading) between 1 and 160),
  body text not null check (char_length(body) between 1 and 30000),
  source_url text not null,
  primary key (user_id,analysis_id,id),
  foreign key (user_id,analysis_id) references public.policy_analyses(user_id,id) on delete cascade
);
create unique index privacy_findings_owner_analysis_identity_idx
  on public.privacy_findings(user_id,policy_analysis_id,id);
create table public.policy_finding_passages (
  user_id uuid not null references auth.users(id) on delete cascade,
  analysis_id uuid not null,
  finding_id uuid not null,
  passage_id text not null,
  exact_quote text not null check (char_length(exact_quote) between 1 and 1200),
  primary key (user_id,analysis_id,finding_id,passage_id),
  foreign key (user_id,analysis_id,finding_id)
    references public.privacy_findings(user_id,policy_analysis_id,id) on delete cascade,
  foreign key (user_id,analysis_id,passage_id)
    references public.policy_passages(user_id,analysis_id,id) on delete cascade
);
create index policy_finding_passages_owner_finding_idx on public.policy_finding_passages(user_id,finding_id);
alter table public.policy_passages enable row level security;
alter table public.policy_finding_passages enable row level security;
revoke all on public.policy_passages,public.policy_finding_passages from public,anon,authenticated,service_role;
grant select on public.policy_passages,public.policy_finding_passages to authenticated;
create policy policy_passages_select on public.policy_passages for select to authenticated
  using ((select auth.uid())=user_id);
create policy policy_finding_passages_select on public.policy_finding_passages for select to authenticated
  using ((select auth.uid())=user_id);

create table afteryou_jobs_private.policy_runs (
  user_id uuid not null,
  job_id uuid not null,
  claim_id uuid not null,
  service_id uuid not null,
  policy_url text not null,
  host text not null,
  evidence_id uuid not null,
  freshness_bucket bigint not null,
  primary key(user_id,job_id),
  foreign key(user_id,job_id) references public.agent_jobs(user_id,id) on delete cascade,
  foreign key(user_id,service_id) references public.services(user_id,id) on delete cascade,
  foreign key(user_id,evidence_id) references public.evidence_items(user_id,id) on delete restrict
);
alter table afteryou_jobs_private.policy_runs enable row level security;
revoke all on afteryou_jobs_private.policy_runs from public,anon,authenticated,service_role;

create function public.mutate_my_policy_job(p_payload text,p_signature text)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '1500ms' as $$
declare
  caller uuid := auth.uid(); cmd jsonb; action text; v_job_id uuid; v_claim_id uuid;
  job public.agent_jobs; run afteryou_jobs_private.policy_runs;
  claimed boolean := false; item jsonb; citation jsonb; v_analysis_id uuid;
  v_finding_id uuid; doc jsonb; passage jsonb; seen_ids text[] := '{}';
  source_url text; v_passage_id text; quote text; failure_code text;
begin
  if caller is null or (auth.jwt() ->> 'role') is distinct from 'authenticated'
    or p_payload is null or octet_length(p_payload)>2100000
    or p_signature is null or p_signature !~ '^[a-f0-9]{64}$' then
    raise exception using errcode='42501',message='Policy writer authorization required';
  end if;
  if not exists (select 1 from afteryou_jobs_private.writer_key k
    where extensions.hmac(decode(p_signature,'hex'),k.secret,'sha256') = extensions.hmac(
      extensions.hmac(convert_to(p_payload,'UTF8'),k.secret,'sha256'),k.secret,'sha256')) then
    raise exception using errcode='42501',message='Policy writer authorization required';
  end if;
  cmd := p_payload::jsonb;
  if jsonb_typeof(cmd) is distinct from 'object'
    or cmd ->> 'scope' is distinct from 'afteryou.policy_jobs.v1'
    or cmd ->> 'owner' is distinct from caller::text
    or coalesce(cmd ->> 'expires','') !~ '^[0-9]{1,12}$'
    or (cmd ->> 'expires')::bigint not between floor(extract(epoch from clock_timestamp()))::bigint
      and floor(extract(epoch from clock_timestamp()))::bigint+60 then
    raise exception using errcode='42501',message='Policy writer authorization required';
  end if;
  action := cmd ->> 'operation';
  if action not in ('claim','complete','fail')
    or cmd - array['scope','owner','expires','operation','jobId','claimId',
      case action when 'claim' then 'serviceId' when 'complete' then 'document' else 'errorCode' end,
      case action when 'claim' then 'policyUrl' when 'complete' then 'findings' else 'errorCode' end,
      case action when 'claim' then 'host' else 'operation' end,
      case action when 'claim' then 'evidenceId' else 'operation' end,
      case action when 'claim' then 'bucket' else 'operation' end] <> '{}'::jsonb then
    raise exception using errcode='22023',message='Invalid Policy command';
  end if;
  v_job_id := (cmd ->> 'jobId')::uuid; v_claim_id := (cmd ->> 'claimId')::uuid;
  if v_job_id is null or v_claim_id is null then raise exception using errcode='22023',message='Invalid Policy identity'; end if;
  if action='claim' then
    if (cmd ->> 'policyUrl') !~ '^https?://[^/?#:]+/'
      or (cmd ->> 'host') !~ '^([a-z0-9-]+\.)+[a-z]{2,}$'
      or split_part(split_part(cmd ->> 'policyUrl','://',2),'/',1) <> cmd ->> 'host'
      or coalesce(cmd ->> 'bucket','') !~ '^[0-9]{1,12}$'
      or (cmd ->> 'bucket')::bigint <> floor(extract(epoch from clock_timestamp())/86400)::bigint then
      raise exception using errcode='22023',message='Invalid Policy claim';
    end if;
    if not exists (select 1 from public.services s where s.user_id=caller and s.id=(cmd ->> 'serviceId')::uuid)
      or not exists (select 1 from public.service_evidence se join public.evidence_items e
        on e.user_id=se.user_id and e.id=se.evidence_id
        where se.user_id=caller and se.service_id=(cmd ->> 'serviceId')::uuid
          and se.evidence_id=(cmd ->> 'evidenceId')::uuid
          and e.source_type='BROWSER' and e.synthetic=false
          and lower(e.source_label)=cmd ->> 'host'
          and e.excerpt='Browser visit to '||e.source_label||'. Account status unknown.') then
      raise exception using errcode='P0002',message='Policy service association not found';
    end if;
    insert into public.agent_jobs(user_id,id,type) values(caller,v_job_id,'POLICY')
      on conflict on constraint agent_jobs_pkey do nothing returning * into job;
    claimed := found;
  end if;
  select * into job from public.agent_jobs as j where j.user_id=caller and j.id=v_job_id for update;
  if job.id is null then raise exception using errcode='P0002',message='Policy job not found'; end if;
  select * into run from afteryou_jobs_private.policy_runs as r where r.user_id=caller and r.job_id=v_job_id;
  if action='claim' and claimed then
    insert into afteryou_jobs_private.policy_runs(user_id,job_id,claim_id,service_id,policy_url,host,evidence_id,freshness_bucket)
      values(caller,v_job_id,v_claim_id,(cmd ->> 'serviceId')::uuid,cmd ->> 'policyUrl',cmd ->> 'host',(cmd ->> 'evidenceId')::uuid,(cmd ->> 'bucket')::bigint);
    update public.agent_jobs set status='RUNNING',updated_at=clock_timestamp()
      where user_id=caller and id=v_job_id returning * into job;
    return jsonb_build_object('job',to_jsonb(job),'claimed',true);
  end if;
  if job.type <> 'POLICY' or run.job_id is null then raise exception using errcode='23514',message='Policy job binding conflict'; end if;
  if action='claim' then
    if run.service_id <> (cmd ->> 'serviceId')::uuid or run.policy_url <> cmd ->> 'policyUrl'
      or run.host <> cmd ->> 'host' or run.evidence_id <> (cmd ->> 'evidenceId')::uuid
      or run.freshness_bucket <> (cmd ->> 'bucket')::bigint then
      raise exception using errcode='23514',message='Policy claim differs';
    end if;
    return jsonb_build_object('job',to_jsonb(job),'claimed',false);
  end if;
  if job.status <> 'RUNNING' or run.claim_id <> v_claim_id then
    raise exception using errcode='23514',message='Policy claim inactive';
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
  doc := cmd -> 'document';
  if jsonb_typeof(doc) is distinct from 'object'
    or doc - array['url','retrievedAt','title','effectiveDate','fingerprint','passages','incompleteCoverage'] <> '{}'::jsonb
    or doc ->> 'url' is null
    or split_part(split_part(doc ->> 'url','://',2),'/',1) <> run.host
    or split_part(doc ->> 'url','://',1) <> split_part(run.policy_url,'://',1)
    or coalesce(doc ->> 'fingerprint','') !~ '^[0-9a-f]{64}$'
    or doc ->> 'retrievedAt' is null
    or (doc ->> 'retrievedAt')::timestamptz not between clock_timestamp()-interval '5 minutes' and clock_timestamp()+interval '1 minute'
    or jsonb_typeof(doc -> 'passages') is distinct from 'array'
    or jsonb_array_length(doc -> 'passages') not between 1 and 60
    or jsonb_typeof(cmd -> 'findings') is distinct from 'array'
    or jsonb_array_length(cmd -> 'findings')>12 then
    raise exception using errcode='22023',message='Invalid Policy document';
  end if;
  insert into public.policy_analyses(user_id,service_id,policy_url,analysed_at,status,retrieved_at,
      document_fingerprint,document_title,effective_date,incomplete_coverage)
    values(caller,run.service_id,doc ->> 'url',clock_timestamp(),'SUCCEEDED',(doc ->> 'retrievedAt')::timestamptz,
      doc ->> 'fingerprint',doc ->> 'title',doc ->> 'effectiveDate',(doc ->> 'incompleteCoverage')::boolean)
    returning id into v_analysis_id;
  for passage in select value from jsonb_array_elements(doc -> 'passages') as p(value) loop
    if jsonb_typeof(passage) is distinct from 'object'
      or passage - array['id','heading','text','url'] <> '{}'::jsonb
      or passage ->> 'url' is distinct from doc ->> 'url'
      or passage ->> 'id' = any(seen_ids) then
      raise exception using errcode='22023',message='Invalid Policy passage';
    end if;
    seen_ids := array_append(seen_ids,passage ->> 'id');
    insert into public.policy_passages(user_id,analysis_id,id,heading,body,source_url)
      values(caller,v_analysis_id,passage ->> 'id',passage ->> 'heading',passage ->> 'text',passage ->> 'url');
  end loop;
  for item in select value from jsonb_array_elements(cmd -> 'findings') as f(value) loop
    if jsonb_typeof(item) is distinct from 'object'
      or item - array['claim','classification','source','explanation','limitations','observedAt','evidenceIds'] <> '{}'::jsonb
      or item ->> 'classification' <> 'DECLARED'
      or item -> 'evidenceIds' is distinct from '[]'::jsonb
      or item ->> 'observedAt' is not null
      or char_length(item ->> 'claim') not between 1 and 1200 then
      raise exception using errcode='22023',message='Invalid Policy finding';
    end if;
    source_url := item ->> 'source';
    v_passage_id := split_part(source_url,'#',2);
    quote := item ->> 'claim';
    if source_url is distinct from (doc ->> 'url')||'#'||v_passage_id
      or not exists (select 1 from public.policy_passages p where p.user_id=caller and p.analysis_id=v_analysis_id
        and p.id=v_passage_id and strpos(p.body,quote)>0) then
      raise exception using errcode='23514',message='Policy citation not grounded';
    end if;
    insert into public.privacy_findings(user_id,policy_analysis_id,service_id,claim,classification,source,
      explanation,limitations,observed_at,analysed_at)
      values(caller,v_analysis_id,run.service_id,quote,'DECLARED',source_url,item ->> 'explanation',
        item ->> 'limitations',null,clock_timestamp()) returning id into v_finding_id;
    insert into public.policy_finding_passages(user_id,analysis_id,finding_id,passage_id,exact_quote)
      values(caller,v_analysis_id,v_finding_id,v_passage_id,quote);
  end loop;
  update public.agent_jobs set status='SUCCEEDED',progress=100,
    result_refs=jsonb_build_array(jsonb_build_object('kind','policy','id',run.service_id)),updated_at=clock_timestamp()
    where user_id=caller and id=v_job_id returning * into job;
  return jsonb_build_object('job',to_jsonb(job),'claimed',false);
end;
$$;
revoke all on function public.mutate_my_policy_job(text,text) from public,anon,authenticated,service_role;
grant execute on function public.mutate_my_policy_job(text,text) to authenticated;
commit;
