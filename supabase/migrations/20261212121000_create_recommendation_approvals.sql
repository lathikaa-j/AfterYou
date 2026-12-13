-- T4 draft. Requires preferences and recommendations. Slots 20700-20900 are reserved.
begin;

-- The prepared record is the approval handoff. Draft content and destinations belong to T5.
create table public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recommendation_id uuid not null,
  service_id uuid not null,
  action text not null check (action in (
    'ACCESS','WITHDRAW_CONSENT','REVOKE_PERMISSION','OPT_OUT','ERASURE','DELETE_ACCOUNT','LOCAL_CLEANUP'
  )),
  status text not null default 'PREPARED' check (status = 'PREPARED'),
  prepared_at timestamptz not null,
  approved_service_name text not null,
  approved_rationale text not null,
  approved_evidence_ids uuid[] not null,
  unique (user_id, id),
  unique (user_id, recommendation_id),
  foreign key (user_id, recommendation_id, service_id)
    references public.recommendations(user_id, id, service_id) on delete cascade
);

alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from public, anon, authenticated, service_role;
grant select on public.privacy_requests to authenticated;
create policy privacy_requests_owner_select on public.privacy_requests for select to authenticated
  using ((select auth.uid()) = user_id);

create function public.prevent_approval_snapshot_edit()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '23514', message = 'Approval details are immutable';
end;
$$;

create trigger privacy_requests_freeze_approval
before update of id, user_id, recommendation_id, service_id, action, prepared_at,
  approved_service_name, approved_rationale, approved_evidence_ids
on public.privacy_requests for each row execute function public.prevent_approval_snapshot_edit();

revoke execute on function public.prevent_approval_snapshot_edit() from public, anon, authenticated, service_role;

create function public.decide_my_recommendation(p_id uuid, p_decision text, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  caller uuid := auth.uid();
  rec public.recommendations%rowtype;
  service public.services%rowtype;
  prepared public.privacy_requests%rowtype;
  citations uuid[];
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if p_id is null or p_decision is null or p_decision not in ('APPROVED', 'REJECTED')
     or char_length(p_reason) > 2000 then
    raise exception using errcode = '22023', message = 'Invalid decision';
  end if;

  select * into rec from public.recommendations
    where user_id = caller and id = p_id for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'Recommendation not found';
  end if;
  if rec.status <> 'PROPOSED' and rec.status <> p_decision then
    raise exception using errcode = 'PT409', message = 'Recommendation already decided';
  end if;

  select coalesce(array_agg(evidence_id order by evidence_id), '{}'::uuid[])
    into citations from public.recommendation_evidence
    where user_id = caller and recommendation_id = rec.id;

  if rec.status = 'PROPOSED' then
    if p_decision = 'APPROVED' then
      -- Serialize with updates to the saved preferences row and the service.
      perform 1 from public.user_preferences where user_id = caller for share;
      select * into strict service from public.services
        where user_id = caller and id = rec.service_id for share;
      if rec.action = 'NONE' or (rec.action <> 'ACCESS' and (service.is_essential or exists (
        select 1 from public.protected_services where user_id = caller and service_id = rec.service_id
      ))) then
        raise exception using errcode = 'PT409', message = 'Action cannot be approved';
      end if;
    end if;

    update public.recommendations set status = p_decision, decided_at = clock_timestamp(), decision_reason = p_reason
      where user_id = caller and id = rec.id returning * into strict rec;

    if p_decision = 'APPROVED' then
      insert into public.privacy_requests (
        user_id, recommendation_id, service_id, action, prepared_at,
        approved_service_name, approved_rationale, approved_evidence_ids
      ) values (
        caller, rec.id, rec.service_id, rec.action, rec.decided_at,
        service.name, rec.rationale, citations
      ) returning * into prepared;
    end if;
  elsif rec.status = 'APPROVED' then
    -- A terminal replay returns the same receipt and cannot change the original reason.
    select * into strict prepared from public.privacy_requests
      where user_id = caller and recommendation_id = rec.id;
  end if;

  return jsonb_build_object('owner', caller, 'requestId', prepared.id, 'recommendation', jsonb_build_object(
    'id', rec.id, 'serviceId', coalesce(prepared.service_id, rec.service_id),
    'action', coalesce(prepared.action, rec.action), 'rationale', coalesce(prepared.approved_rationale, rec.rationale),
    'evidenceIds', coalesce(prepared.approved_evidence_ids, citations), 'status', rec.status,
    'createdAt', rec.created_at, 'decidedAt', rec.decided_at
  ));
end;
$$;

revoke execute on function public.decide_my_recommendation(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.decide_my_recommendation(uuid, text, text) to authenticated;

commit;
