-- Unapplied Lathikaa migration. Review duplicate preflight before remote application.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pgcrypto' and n.nspname = 'extensions'
  ) then
    raise exception 'Evidence fingerprints require pgcrypto in the extensions schema';
  end if;
end;
$$;

alter table public.evidence_items add column fingerprint text;

-- JSONB array framing avoids delimiter ambiguity; epoch is timezone independent.
create function public.set_evidence_fingerprint()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.fingerprint := pg_catalog.encode(
    extensions.digest(
      pg_catalog.convert_to(
        pg_catalog.jsonb_build_array(
          'afteryou.evidence.v1', new.source_type, new.source_label,
          extract(epoch from new.observed_at), new.excerpt, new.synthetic
        )::text, 'UTF8'
      ), 'sha256'
    ), 'hex'
  );
  return new;
end;
$$;
revoke all on function public.set_evidence_fingerprint() from public, anon, authenticated;
create trigger evidence_items_fingerprint_write
before insert or update on public.evidence_items
for each row execute function public.set_evidence_fingerprint();

-- Backfill through the trigger. Duplicate groups abort the entire transaction.
update public.evidence_items set fingerprint = null;
do $$
begin
  if exists (
    select 1 from public.evidence_items
    group by user_id, fingerprint having count(*) > 1
  ) then
    raise exception 'Existing owner-scoped canonical evidence duplicates require review before fingerprint migration';
  end if;
end;
$$;

alter table public.evidence_items
  alter column fingerprint set not null,
  add constraint evidence_items_fingerprint_format check (fingerprint ~ '^[0-9a-f]{64}$'),
  add constraint evidence_items_user_fingerprint_unique unique (user_id, fingerprint);
commit;

