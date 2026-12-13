-- T8 draft. Depends on the approved request, handoff and monitoring projections in 21000-21300.
begin;

create index privacy_requests_owner_prepared_idx
  on public.privacy_requests (user_id, prepared_at desc, id desc);

create function public.project_my_request_lifecycle(p_id uuid)
returns table (request_id uuid, prepared_at timestamptz, current_status text, latest_response_id uuid)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.prepared_at,
    case when q.id is not null then public.request_response_status(q.outcome)
      when s.request_id is not null then 'SUBMITTED' else 'PREPARED' end,
    q.id
  from public.privacy_requests as p
  join public.recommendations as r on r.user_id = p.user_id and r.id = p.recommendation_id
  left join public.privacy_request_submissions as s on s.user_id = p.user_id and s.request_id = p.id
  left join lateral (
    select h.id, h.outcome from public.privacy_request_company_responses as h
    where h.user_id = p.user_id and h.request_id = p.id
    order by h.received_at desc, h.recorded_at desc, h.id desc limit 1
  ) as q on true
  where p.user_id = (select auth.uid()) and (p_id is null or p.id = p_id)
    and p.status = 'PREPARED' and r.status = 'APPROVED'
    and r.action = p.action and r.decided_at = p.prepared_at;
$$;

-- Format only the selected item. The list computes statuses before it paginates.
create function public.project_my_request_item(p_id uuid, p_current_status text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
      'id', p.id, 'recommendationId', p.recommendation_id, 'serviceId', p.service_id, 'action', p.action,
      'status', p_current_status, 'preparedAt', p.prepared_at, 'submittedAt', s.submitted_at, 'confirmedAt', null,
      'idempotencyKey', (select h.idempotency_key from public.privacy_request_handoffs as h
        where h.user_id = p.user_id and h.request_id = p.id order by h.draft_version desc limit 1),
      'timeline', (select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'status', e.status,
          'detail', e.detail, 'simulated', false) order by e.at, e.kind, e.id) from (
          select p.id, p.prepared_at as at, 'PREPARED' as status,
            'Prepared request created after approval.' as detail, 0 as kind
          union all
          select h.id, h.recorded_at, 'PREPARED', 'User confirmed preparation for manual handoff. Request remains unsent.', 1
            from public.privacy_request_handoffs as h where h.user_id = p.user_id and h.request_id = p.id
          union all
          select s.id, s.recorded_at, 'SUBMITTED', 'User reported submitting this request independently. Submission is unverified.', 1
            where s.id is not null
          union all
          select h.id, h.recorded_at, public.request_response_status(h.outcome),
            'User pasted a company response. Source and outcome are unverified.', 1
            from public.privacy_request_company_responses as h where h.user_id = p.user_id and h.request_id = p.id
        ) as e))
  from public.privacy_requests as p
  left join public.privacy_request_submissions as s on s.user_id = p.user_id and s.request_id = p.id
  where p.id = p_id and p.user_id = (select auth.uid());
$$;

-- Keep the T7 detail envelope and privileges. Share lifecycle selection with the list and counts.
create or replace function public.read_my_request_monitoring(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('owner', auth.uid(),
    'request', public.project_my_request_item(lifecycle.request_id, lifecycle.current_status),
    'submission', case when s.id is not null then
      jsonb_build_object('source', s.source, 'submittedAt', s.submitted_at, 'recordedAt', s.recorded_at) end,
    'latestResponse', case when q.id is not null then
      jsonb_build_object('source', q.source, 'receivedAt', q.received_at, 'recordedAt', q.recorded_at,
        'outcome', q.outcome, 'excerpt', q.excerpt) end)
  from public.project_my_request_lifecycle(p_id) as lifecycle
  left join public.privacy_request_submissions as s on s.user_id = (select auth.uid()) and s.request_id = lifecycle.request_id
  left join public.privacy_request_company_responses as q on q.id = lifecycle.latest_response_id
    and q.user_id = (select auth.uid()) and q.request_id = lifecycle.request_id
  where p_id is not null;
$$;

create function public.read_my_request_counts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  return (select jsonb_build_object('owner', auth.uid(),
    'requestsOpen', count(*) filter (where current_status <> 'COMPANY_CONFIRMED'),
    'requestsCompanyConfirmed', count(*) filter (where current_status = 'COMPANY_CONFIRMED'))
    from public.project_my_request_lifecycle(null));
end;
$$;

create function public.read_my_requests(p_limit integer, p_after_prepared_at timestamptz, p_after_id uuid, p_status text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100
    or (p_after_prepared_at is null) <> (p_after_id is null)
    or (p_after_prepared_at is not null and not isfinite(p_after_prepared_at))
    or (p_status is not null and p_status not in ('PREPARED','SUBMITTED','ACKNOWLEDGED','PARTIAL','COMPANY_CONFIRMED','FAILED','UNRESOLVED')) then
    raise exception using errcode = '22023', message = 'Invalid request page';
  end if;
  return (select jsonb_build_object('owner', auth.uid(), 'items', coalesce(jsonb_agg(
    public.project_my_request_item(page.request_id, page.current_status) order by page.prepared_at desc, page.request_id desc
  ), '[]'::jsonb)) from (
    select request_id, prepared_at, current_status from public.project_my_request_lifecycle(null)
    where (p_status is null or current_status = p_status)
      and (p_after_id is null or (prepared_at, request_id) < (p_after_prepared_at, p_after_id))
    order by prepared_at desc, request_id desc limit (p_limit + 1)
  ) as page);
end;
$$;

revoke execute on function public.project_my_request_lifecycle(uuid), public.project_my_request_item(uuid, text), public.read_my_request_counts(),
  public.read_my_requests(integer, timestamptz, uuid, text), public.read_my_request_monitoring(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.read_my_request_counts(),
  public.read_my_requests(integer, timestamptz, uuid, text), public.read_my_request_monitoring(uuid) to authenticated;

commit;
