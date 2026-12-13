-- REVIEW ONLY. Keep outside supabase/migrations until jointly approved.
-- Depends on the singleton private writer key and the installed 21000-21400 chain.
-- A later separately approved activation may grant EXECUTE only on this signed
-- entry point. Keep the five existing unsigned functions ungranted.

begin;

create function public.mutate_my_request_with_proof(p_payload text, p_signature text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  command jsonb;
  operation text;
  allowed_keys text[];
  expires_at bigint;
  now_epoch bigint;
  resource_id uuid;
begin
  if caller is null or (auth.jwt() ->> 'role') is distinct from 'authenticated'
    or p_payload is null or octet_length(p_payload) > 310000
    or p_signature is null or p_signature !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '42501', message = 'Request writer authorization required';
  end if;

  if not exists (
    select 1 from afteryou_jobs_private.writer_key as key_row
    where key_row.slot
      and extensions.hmac(decode(p_signature, 'hex'), key_row.secret, 'sha256')
        = extensions.hmac(
          extensions.hmac(convert_to(p_payload, 'UTF8'), key_row.secret, 'sha256'),
          key_row.secret, 'sha256'
        )
  ) then
    raise exception using errcode = '42501', message = 'Request writer authorization required';
  end if;

  command := p_payload::jsonb;
  if jsonb_typeof(command) is distinct from 'object'
    or (command ->> 'scope') is distinct from 'afteryou.request_writes.v1'
    or (command ->> 'owner') is distinct from caller::text
    or coalesce(command ->> 'expires', '') !~ '^[0-9]{1,12}$' then
    raise exception using errcode = '42501', message = 'Request writer authorization required';
  end if;

  expires_at := (command ->> 'expires')::bigint;
  now_epoch := floor(extract(epoch from clock_timestamp()));
  if expires_at not between now_epoch and now_epoch + 60 then
    raise exception using errcode = '42501', message = 'Request writer authorization required';
  end if;

  operation := command ->> 'operation';
  allowed_keys := case operation
    when 'decide' then array['decision', 'reason']
    when 'save-draft' then array['expectedVersion', 'subject', 'body']
    when 'handoff' then array['draftVersion', 'idempotencyKey']
    when 'declare-submission' then array['confirmed', 'submittedAt']
    when 'import-response' then array['receivedAt', 'body']
    else null
  end;

  if allowed_keys is null
    or command - (allowed_keys || array['scope', 'owner', 'expires', 'operation', 'id']) <> '{}'::jsonb
    or jsonb_typeof(command -> 'id') is distinct from 'string' then
    raise exception using errcode = '22023', message = 'Invalid request writer command';
  end if;

  resource_id := (command ->> 'id')::uuid;
  case operation
    when 'decide' then
      return public.decide_my_recommendation(resource_id, command ->> 'decision', command ->> 'reason');
    when 'save-draft' then
      return public.save_my_request_draft(
        resource_id, (command ->> 'expectedVersion')::integer, command ->> 'subject', command ->> 'body'
      );
    when 'handoff' then
      return public.record_my_request_handoff(
        resource_id, (command ->> 'draftVersion')::integer, command ->> 'idempotencyKey'
      );
    when 'declare-submission' then
      return public.declare_my_request_submission(
        resource_id, (command ->> 'confirmed')::boolean, (command ->> 'submittedAt')::timestamptz
      );
    when 'import-response' then
      return public.import_my_request_response(
        resource_id, (command ->> 'receivedAt')::timestamptz, command ->> 'body'
      );
  end case;
end;
$$;

revoke all on function public.mutate_my_request_with_proof(text,text)
  from public, anon, authenticated, service_role;

-- Separate activation after joint approval and application-side proof wiring:
-- grant execute on function public.mutate_my_request_with_proof(text,text) to authenticated;

commit;
