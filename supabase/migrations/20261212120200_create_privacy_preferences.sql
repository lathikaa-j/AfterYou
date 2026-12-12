-- T2 draft. Review with both owners before applying after the evidence/services migration.
begin;

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  allow_external_ai boolean not null default false,
  redact_before_ai boolean not null default true,
  notify_on_response boolean not null default true,
  updated_at timestamptz not null default clock_timestamp()
);

create table public.protected_services (
  user_id uuid not null references public.user_preferences(user_id) on delete cascade,
  service_id uuid not null,
  primary key (user_id, service_id),
  foreign key (user_id, service_id) references public.services(user_id, id) on delete cascade
);

alter table public.user_preferences enable row level security;
alter table public.protected_services enable row level security;

revoke all on public.user_preferences, public.protected_services from public, anon, authenticated, service_role;
grant select on public.user_preferences, public.protected_services to authenticated;

create policy user_preferences_select on public.user_preferences
for select to authenticated using ((select auth.uid()) = user_id);
create policy protected_services_select on public.protected_services
for select to authenticated using ((select auth.uid()) = user_id);

-- Aggregate the entire selection in one snapshot without PostgREST row pagination.
create function public.read_my_privacy_preferences()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'userId', p.user_id,
    'allowExternalAi', p.allow_external_ai,
    'redactBeforeAi', p.redact_before_ai,
    'notifyOnResponse', p.notify_on_response,
    'protectedServiceIds', coalesce((
      select jsonb_agg(s.service_id order by s.service_id)
      from public.protected_services as s
      where s.user_id = p.user_id
    ), '[]'::jsonb),
    'updatedAt', p.updated_at
  )
  from public.user_preferences as p
  where p.user_id = (select auth.uid());
$$;

-- Only this writer can modify preference rows through the application role.
-- The upsert locks the caller's preference row through the end of the RPC transaction.
create function public.patch_my_privacy_preferences(patch jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  selected_ids uuid[];
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  if jsonb_typeof(patch) is distinct from 'object' or patch = '{}'::jsonb then
    raise exception using errcode = '22023', message = 'Invalid preference patch';
  end if;
  if exists (
    select 1 from jsonb_object_keys(patch) as fields(field)
    where field not in ('allowExternalAi', 'redactBeforeAi', 'notifyOnResponse', 'protectedServiceIds')
  ) or (patch ? 'allowExternalAi' and jsonb_typeof(patch -> 'allowExternalAi') is distinct from 'boolean')
    or (patch ? 'redactBeforeAi' and jsonb_typeof(patch -> 'redactBeforeAi') is distinct from 'boolean')
    or (patch ? 'notifyOnResponse' and jsonb_typeof(patch -> 'notifyOnResponse') is distinct from 'boolean') then
    raise exception using errcode = '22023', message = 'Invalid preference patch';
  end if;

  if patch ? 'protectedServiceIds' then
    if jsonb_typeof(patch -> 'protectedServiceIds') is distinct from 'array' then
      raise exception using errcode = '22023', message = 'Invalid protected service selection';
    end if;
    if exists (
      select 1 from jsonb_array_elements(patch -> 'protectedServiceIds') as entries(entry)
      where jsonb_typeof(entry) is distinct from 'string'
        -- PostgreSQL accepts UUID bit patterns the shared Zod Id schema rejects.
        -- Match its version/variant requirements and explicit nil/max exceptions.
        or (entry #>> '{}') !~ '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$'
    ) then
      raise exception using errcode = '22023', message = 'Invalid protected service selection';
    end if;
    selected_ids := array(
      select distinct entry::uuid
      from jsonb_array_elements_text(patch -> 'protectedServiceIds') as entries(entry)
      order by entry::uuid
    );
    if exists (
      select 1 from unnest(selected_ids) as selected(service_id)
      where not exists (
        select 1 from public.services as s where s.user_id = caller and s.id = selected.service_id
      )
    ) then
      raise exception using errcode = '22023', message = 'Invalid protected service selection';
    end if;
  end if;

  insert into public.user_preferences as saved (user_id, allow_external_ai, redact_before_ai, notify_on_response)
  values (
    caller,
    coalesce((patch ->> 'allowExternalAi')::boolean, false),
    coalesce((patch ->> 'redactBeforeAi')::boolean, true),
    coalesce((patch ->> 'notifyOnResponse')::boolean, true)
  )
  on conflict (user_id) do update set
    allow_external_ai = coalesce((patch ->> 'allowExternalAi')::boolean, saved.allow_external_ai),
    redact_before_ai = coalesce((patch ->> 'redactBeforeAi')::boolean, saved.redact_before_ai),
    notify_on_response = coalesce((patch ->> 'notifyOnResponse')::boolean, saved.notify_on_response),
    updated_at = clock_timestamp();

  if selected_ids is not null then
    delete from public.protected_services
    where user_id = caller and not (service_id = any(selected_ids));

    insert into public.protected_services (user_id, service_id)
    select caller, selected.service_id from unnest(selected_ids) as selected(service_id)
    on conflict (user_id, service_id) do nothing;
  end if;

  return public.read_my_privacy_preferences();
end;
$$;

revoke execute on function public.read_my_privacy_preferences() from public, anon, authenticated, service_role;
revoke execute on function public.patch_my_privacy_preferences(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.read_my_privacy_preferences() to authenticated;
grant execute on function public.patch_my_privacy_preferences(jsonb) to authenticated;

commit;
