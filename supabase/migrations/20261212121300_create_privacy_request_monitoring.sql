-- T7 draft. T4 approvals remain immutable. T7 projects the lifecycle from owner-scoped records.
begin;

create table public.privacy_request_submissions (
  id uuid not null unique default gen_random_uuid(),
  user_id uuid not null,
  request_id uuid not null,
  source text not null default 'USER_REPORTED' check (source = 'USER_REPORTED'),
  submitted_at timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp(),
  check (submitted_at <= recorded_at),
  primary key (user_id, request_id),
  foreign key (user_id, request_id) references public.privacy_requests(user_id, id) on delete cascade
);

create table public.privacy_request_company_responses (
  id uuid not null unique default gen_random_uuid(),
  user_id uuid not null,
  request_id uuid not null,
  source text not null default 'USER_DECLARED' check (source = 'USER_DECLARED'),
  received_at timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp(),
  response_body text not null check (char_length(response_body) between 1 and 50000),
  fingerprint bytea not null check (octet_length(fingerprint) = 32),
  outcome text not null check (outcome in ('ACKNOWLEDGEMENT','MORE_INFORMATION','PARTIAL','CLAIMED_COMPLETION','REJECTION','AMBIGUOUS','FOLLOW_UP')),
  excerpt text check (char_length(excerpt) <= 160),
  check ((outcome = 'AMBIGUOUS') = (excerpt is null)),
  check (received_at <= recorded_at),
  primary key (user_id, request_id, fingerprint),
  foreign key (user_id, request_id) references public.privacy_request_submissions(user_id, request_id) on delete cascade
);
create index privacy_request_responses_order_idx
  on public.privacy_request_company_responses(user_id, request_id, received_at desc, recorded_at desc, id desc);

alter table public.privacy_request_submissions enable row level security;
alter table public.privacy_request_company_responses enable row level security;
revoke all on public.privacy_request_submissions, public.privacy_request_company_responses
  from public, anon, authenticated, service_role;

create function public.request_response_status(p_outcome text)
returns text language sql immutable set search_path = '' as $$
  select case p_outcome when 'ACKNOWLEDGEMENT' then 'ACKNOWLEDGED' when 'PARTIAL' then 'PARTIAL'
    when 'CLAIMED_COMPLETION' then 'COMPANY_CONFIRMED' when 'REJECTION' then 'FAILED' else 'UNRESOLVED' end;
$$;

create function public.read_my_request_monitoring(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('owner', p.user_id,
    'request', jsonb_build_object(
      'id', p.id, 'recommendationId', p.recommendation_id, 'serviceId', p.service_id, 'action', p.action,
      'status', case when q.id is not null then public.request_response_status(q.outcome)
        when s.id is not null then 'SUBMITTED' else 'PREPARED' end,
      'preparedAt', p.prepared_at, 'submittedAt', s.submitted_at, 'confirmedAt', null,
      'idempotencyKey', (select h.idempotency_key from public.privacy_request_handoffs as h
        where h.user_id = p.user_id and h.request_id = p.id order by h.draft_version desc limit 1),
      'timeline', jsonb_build_array(jsonb_build_object('id', p.id, 'at', p.prepared_at, 'status', 'PREPARED',
        'detail', 'Prepared request created after approval.', 'simulated', false))
        || coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'status', e.status,
          'detail', e.detail, 'simulated', false) order by e.at, e.id) from (
          select h.id, h.recorded_at as at, 'PREPARED' as status,
            'User confirmed preparation for manual handoff. Request remains unsent.' as detail
            from public.privacy_request_handoffs as h where h.user_id = p.user_id and h.request_id = p.id
          union all
          select s.id, s.recorded_at, 'SUBMITTED', 'User reported submitting this request independently. Submission is unverified.'
            where s.id is not null
          union all
          select h.id, h.recorded_at, public.request_response_status(h.outcome),
            'User pasted a company response. Source and outcome are unverified.'
            from public.privacy_request_company_responses as h where h.user_id = p.user_id and h.request_id = p.id
        ) as e), '[]'::jsonb)),
    'submission', case when s.id is not null then
      jsonb_build_object('source', s.source, 'submittedAt', s.submitted_at, 'recordedAt', s.recorded_at) end,
    'latestResponse', case when q.id is not null then
      jsonb_build_object('source', q.source, 'receivedAt', q.received_at, 'recordedAt', q.recorded_at,
        'outcome', q.outcome, 'excerpt', q.excerpt) end)
  from public.privacy_requests as p
  join public.recommendations as r on r.user_id = p.user_id and r.id = p.recommendation_id
  left join public.privacy_request_submissions as s on s.user_id = p.user_id and s.request_id = p.id
  left join lateral (select h.* from public.privacy_request_company_responses as h
    where h.user_id = p.user_id and h.request_id = p.id order by h.received_at desc, h.recorded_at desc, h.id desc limit 1) as q on true
  where p.user_id = (select auth.uid()) and p.id = p_id and p.status = 'PREPARED'
    and r.status = 'APPROVED' and r.action = p.action and r.decided_at = p.prepared_at;
$$;

create function public.lock_my_request_monitoring(p_id uuid)
returns public.privacy_requests language plpgsql volatile set search_path = '' as $$
declare req public.privacy_requests%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  select p.* into req from public.privacy_requests as p
  join public.recommendations as r on r.user_id = p.user_id and r.id = p.recommendation_id
  where p.user_id = auth.uid() and p.id = p_id and p.status = 'PREPARED'
    and r.status = 'APPROVED' and r.action = p.action and r.decided_at = p.prepared_at
  for update of p for share of r;
  if not found then
    raise exception using errcode = 'PT404', message = 'Prepared request not found';
  end if;
  return req;
end;
$$;

create function public.declare_my_request_submission(p_id uuid, p_confirmed boolean, p_submitted_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  req public.privacy_requests%rowtype;
  previous timestamptz;
begin
  if p_confirmed is distinct from true or p_submitted_at is null or not isfinite(p_submitted_at) then
    raise exception using errcode = '22023', message = 'Explicit submission and time required';
  end if;
  req := public.lock_my_request_monitoring(p_id);
  if req.action in ('LOCAL_CLEANUP', 'REVOKE_PERMISSION') then
    raise exception using errcode = 'PT409', message = 'This action is a personal review note';
  end if;
  if p_submitted_at < req.prepared_at or p_submitted_at > clock_timestamp() then
    raise exception using errcode = '22023', message = 'Invalid submission time';
  end if;
  select submitted_at into previous from public.privacy_request_submissions
    where user_id = req.user_id and request_id = req.id;
  if found then
    if previous <> p_submitted_at then
      raise exception using errcode = 'PT409', message = 'Submission was already reported';
    end if;
  else
    insert into public.privacy_request_submissions(user_id, request_id, submitted_at)
      values (req.user_id, req.id, p_submitted_at);
  end if;
  return public.read_my_request_monitoring(p_id);
end;
$$;

create function public.import_my_request_response(p_id uuid, p_received_at timestamptz, p_body text)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  req public.privacy_requests%rowtype;
  submitted timestamptz;
  content text;
  content_hash bytea;
  phrase text;
  assessed text;
  saved public.privacy_request_company_responses%rowtype;
begin
  req := public.lock_my_request_monitoring(p_id);
  select submitted_at into submitted from public.privacy_request_submissions
    where user_id = req.user_id and request_id = req.id;
  if not found then
    raise exception using errcode = 'PT409', message = 'Report actual submission first';
  end if;
  content := btrim(replace(replace(p_body, E'\r\n', E'\n'), E'\r', E'\n'), E' \t\n');
  if p_received_at is null or not isfinite(p_received_at) or p_received_at < submitted or p_received_at > clock_timestamp()
     or content is null or char_length(content) not between 1 and 50000 then
    raise exception using errcode = '22023', message = 'Invalid response or received time';
  end if;
  content_hash := sha256(convert_to(content, 'UTF8'));
  select * into saved from public.privacy_request_company_responses
    where user_id = req.user_id and request_id = req.id and fingerprint = content_hash;
  if found then
    if saved.received_at <> p_received_at or saved.response_body <> content then
      raise exception using errcode = 'PT409', message = 'Response already recorded';
    end if;
  else
    -- Mirror the narrow whole-statement rules used in the local preview.
    phrase := regexp_replace(lower(content collate "C"), '[.!]$', '');
    assessed := case
      when phrase in ('we received your request', 'we have received your request', 'we acknowledge receipt of your request') then 'ACKNOWLEDGEMENT'
      when phrase in ('we need more information to process your request', 'please provide more information to process your request') then 'MORE_INFORMATION'
      when phrase = 'we completed part of your request' then 'PARTIAL'
      when phrase in ('we cannot fulfill your request', 'we have rejected your request') then 'REJECTION'
      when phrase = 'your request is still under review' then 'FOLLOW_UP'
      when (req.action = 'ERASURE' and phrase = 'we have deleted all of your personal data')
        or (req.action = 'DELETE_ACCOUNT' and phrase = 'we have closed your account') then 'CLAIMED_COMPLETION'
      else 'AMBIGUOUS' end;
    insert into public.privacy_request_company_responses(user_id, request_id, received_at, response_body, fingerprint, outcome, excerpt)
      values (req.user_id, req.id, p_received_at, content, content_hash, assessed,
        case when assessed <> 'AMBIGUOUS' then content end)
      returning * into saved;
  end if;
  return public.read_my_request_monitoring(p_id) || jsonb_build_object(
    'assessment', jsonb_build_object('outcome', saved.outcome, 'excerpt', saved.excerpt));
end;
$$;

-- T5 and T6 already serialize writes with the same parent lock.
create function public.prevent_preparation_after_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.privacy_request_submissions
      where user_id = new.user_id and request_id = new.request_id) then
    raise exception using errcode = 'PT409', message = 'Submission has already been reported';
  end if;
  return new;
end;
$$;
create trigger privacy_request_drafts_stop_after_submission before insert or update
  on public.privacy_request_drafts for each row execute function public.prevent_preparation_after_submission();
create trigger privacy_request_handoffs_stop_after_submission before insert
  on public.privacy_request_handoffs for each row execute function public.prevent_preparation_after_submission();

revoke execute on function public.request_response_status(text), public.read_my_request_monitoring(uuid),
  public.lock_my_request_monitoring(uuid), public.declare_my_request_submission(uuid, boolean, timestamptz),
  public.import_my_request_response(uuid, timestamptz, text), public.prevent_preparation_after_submission()
  from public, anon, authenticated, service_role;
grant execute on function public.read_my_request_monitoring(uuid) to authenticated;

commit;
