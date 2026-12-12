-- T5 draft. Requires the T4 approval snapshot at 20261212121000.
begin;

create table public.privacy_request_drafts (
  user_id uuid not null,
  request_id uuid not null,
  subject text not null check (
    char_length(subject) between 1 and 160 and subject ~ '[^[:space:]]'
    and subject !~ '[[:cntrl:]]' and subject !~ U&'[\007F-\009F]'
  ),
  body text not null check (
    char_length(body) between 1 and 6000 and body ~ '[^[:space:]]'
    and translate(body, E'\n\t', '') !~ '[[:cntrl:]]' and body !~ U&'[\007F-\009F]'
  ),
  version integer not null check (version > 0),
  primary key (user_id, request_id),
  foreign key (user_id, request_id) references public.privacy_requests(user_id, id) on delete cascade
);

alter table public.privacy_request_drafts enable row level security;
revoke all on public.privacy_request_drafts from public, anon, authenticated, service_role;
grant select on public.privacy_request_drafts to authenticated;
create policy privacy_request_drafts_owner_read on public.privacy_request_drafts for select to authenticated
  using (
    user_id = (select auth.uid()) and exists (
      select 1 from public.privacy_requests as p
      join public.recommendations as r on r.user_id = p.user_id and r.id = p.recommendation_id
      where p.user_id = privacy_request_drafts.user_id and p.id = privacy_request_drafts.request_id
        and p.status = 'PREPARED' and r.status = 'APPROVED'
    )
  );

create function public.read_my_request_draft(p_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('owner', p.user_id, 'approval', jsonb_build_object(
    'requestId', p.id, 'serviceId', p.service_id, 'serviceName', p.approved_service_name,
    'action', p.action, 'rationale', p.approved_rationale, 'evidenceIds', p.approved_evidence_ids,
    'preparedAt', p.prepared_at, 'status', p.status
  ), 'draft', case when d.request_id is not null then
    jsonb_build_object('subject', d.subject, 'body', d.body, 'version', d.version)
  end)
  from public.privacy_requests as p
  join public.recommendations as r on r.user_id = p.user_id and r.id = p.recommendation_id
  left join public.privacy_request_drafts as d on d.user_id = p.user_id and d.request_id = p.id
  where p.user_id = (select auth.uid()) and p.id = p_id and p.status = 'PREPARED' and r.status = 'APPROVED';
$$;

create function public.save_my_request_draft(p_id uuid, p_expected_version integer, p_subject text, p_body text)
returns jsonb language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  caller uuid := auth.uid();
  saved public.privacy_request_drafts%rowtype;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if p_id is null or p_expected_version is null or p_expected_version < 0
    or p_subject is null or p_body is null then
    raise exception using errcode = '22023', message = 'Invalid draft input';
  end if;

  -- Lock the existing request even when it has no draft row yet.
  perform 1 from public.privacy_requests as p
  join public.recommendations as r on r.user_id = p.user_id and r.id = p.recommendation_id
  where p.user_id = caller and p.id = p_id and p.status = 'PREPARED' and r.status = 'APPROVED'
  for update of p for share of r;
  if not found then
    raise exception using errcode = 'PT404', message = 'Prepared request not found';
  end if;

  select * into saved from public.privacy_request_drafts where user_id = caller and request_id = p_id;
  if saved.subject = p_subject and saved.body = p_body then
    return public.read_my_request_draft(p_id);
  end if;
  if coalesce(saved.version, 0) <> p_expected_version then
    raise exception using errcode = 'PT409', message = 'The draft has changed';
  end if;

  insert into public.privacy_request_drafts (user_id, request_id, subject, body, version)
    values (caller, p_id, p_subject, p_body, p_expected_version + 1)
    on conflict (user_id, request_id) do update
      set subject = excluded.subject, body = excluded.body, version = excluded.version;
  return public.read_my_request_draft(p_id);
end;
$$;

revoke execute on function public.read_my_request_draft(uuid), public.save_my_request_draft(uuid, integer, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_my_request_draft(uuid) to authenticated;
-- Keep the writer disabled until the separately reviewed activation grant.

commit;
