-- T6 draft. Requires T2 preferences, T4 approvals and T5 versioned drafts.
begin;

create table public.privacy_request_handoffs (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  request_id uuid not null,
  draft_version integer not null check (draft_version > 0),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (user_id, request_id, draft_version),
  unique (user_id, request_id, idempotency_key),
  unique (id),
  foreign key (user_id, request_id) references public.privacy_requests(user_id, id) on delete cascade
);

alter table public.privacy_request_handoffs enable row level security;
revoke all on public.privacy_request_handoffs from public, anon, authenticated, service_role;
grant select on public.privacy_request_handoffs to authenticated;
create policy privacy_request_handoffs_owner_read on public.privacy_request_handoffs for select to authenticated
  using ((select auth.uid()) = user_id);

create function public.record_my_request_handoff(p_id uuid, p_draft_version integer, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  caller uuid := auth.uid();
  req public.privacy_requests%rowtype;
  essential boolean;
  current_version integer;
  events jsonb;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if p_id is null or p_draft_version is null or p_draft_version < 1 or p_key is null
    or char_length(p_key) not between 8 and 128 or p_key ~ '[[:cntrl:]]' or p_key ~ U&'[\007F-\009F]' then
    raise exception using errcode = '22023', message = 'Invalid handoff';
  end if;

  -- Use the same parent locks as T5 so the checked draft cannot change during recording.
  select p.* into req from public.privacy_requests as p
  join public.recommendations as r on r.user_id = p.user_id and r.id = p.recommendation_id
  where p.user_id = caller and p.id = p_id and p.status = 'PREPARED' and r.status = 'APPROVED'
    and r.action = p.action and r.decided_at = p.prepared_at
  for update of p for share of r;
  if not found then
    raise exception using errcode = 'PT404', message = 'Prepared request not found';
  end if;

  select d.version into current_version from public.privacy_request_drafts as d
    where d.user_id = caller and d.request_id = req.id;
  if current_version is distinct from p_draft_version then
    raise exception using errcode = 'PT409', message = 'Reviewed draft changed or is missing';
  end if;

  perform 1 from public.user_preferences where user_id = caller for share;
  select s.is_essential into strict essential from public.services as s where s.user_id = caller and s.id = req.service_id for share;
  if req.action <> 'ACCESS' and (essential or exists (
    select 1 from public.protected_services where user_id = caller and service_id = req.service_id
  )) then
    raise exception using errcode = 'PT403', message = 'Protected or essential service';
  end if;

  if exists (
    select 1 from public.privacy_request_handoffs as h where h.user_id = caller and h.request_id = req.id
      and (h.draft_version = p_draft_version or h.idempotency_key = p_key)
      and (h.draft_version <> p_draft_version or h.idempotency_key <> p_key)
  ) then
    raise exception using errcode = 'PT409', message = 'Handoff key conflicts with an existing receipt';
  end if;
  insert into public.privacy_request_handoffs (user_id, request_id, draft_version, idempotency_key)
    values (caller, req.id, p_draft_version, p_key) on conflict (user_id, request_id, draft_version) do nothing;

  select jsonb_agg(jsonb_build_object('id', h.id, 'at', h.recorded_at, 'status', 'PREPARED',
    'detail', 'User confirmed preparation for manual handoff. Request remains unsent.', 'simulated', false)
    order by h.recorded_at, h.id) into events
    from public.privacy_request_handoffs as h where h.user_id = caller and h.request_id = req.id;
  return jsonb_build_object('owner', caller, 'id', req.id, 'recommendationId', req.recommendation_id, 'serviceId', req.service_id,
    'action', req.action, 'status', req.status, 'preparedAt', req.prepared_at, 'submittedAt', null, 'confirmedAt', null,
    'idempotencyKey', p_key, 'timeline', jsonb_build_array(jsonb_build_object('id', req.id, 'at', req.prepared_at,
      'status', 'PREPARED', 'detail', 'Prepared request created after approval.', 'simulated', false)) || events);
end;
$$;

revoke execute on function public.record_my_request_handoff(uuid, integer, text) from public, anon, authenticated, service_role;
-- Keep the writer disabled pending review and the separate activation grant.

commit;
