-- Disposable database verification after applying the migration. Run as an authorized
-- database operator with two synthetic auth users. Transaction always rolls back.
begin;
do $$
declare
  owner_a uuid;
  owner_b uuid;
  row_a uuid := gen_random_uuid();
  row_b uuid := gen_random_uuid();
  digest_a text;
  digest_b text;
  rejected boolean := false;
begin
  select id into owner_a from auth.users order by id limit 1;
  select id into owner_b from auth.users where id <> owner_a order by id limit 1;
  if owner_a is null or owner_b is null then
    raise exception 'Two synthetic auth users required';
  end if;
  insert into public.evidence_items(id,user_id,source_type,source_label,observed_at,excerpt,synthetic,fingerprint)
  values (row_a,owner_a,'BROWSER','example.test','2026-12-12T00:00:00Z','visited',true,null);
  select fingerprint into digest_a from public.evidence_items where id=row_a;
  if digest_a is null or length(digest_a) <> 64 then raise exception 'null bypass'; end if;
  begin
    insert into public.evidence_items(user_id,source_type,source_label,observed_at,excerpt,synthetic,fingerprint)
    values (owner_a,'BROWSER','example.test','2026-12-12T00:00:00Z','visited',true,repeat('f',64));
  exception when unique_violation then rejected := true;
  end;
  if not rejected then raise exception 'same-owner duplicate accepted'; end if;
  insert into public.evidence_items(id,user_id,source_type,source_label,observed_at,excerpt,synthetic,fingerprint)
  values (row_b,owner_b,'BROWSER','example.test','2026-12-12T00:00:00Z','visited',true,repeat('f',64));
  select fingerprint into digest_b from public.evidence_items where id=row_b;
  if digest_a <> digest_b then raise exception 'cross-owner canonical mismatch'; end if;
  update public.evidence_items set fingerprint=repeat('f',64) where id=row_a;
  if (select fingerprint from public.evidence_items where id=row_a) <> digest_a then
    raise exception 'update bypass';
  end if;
  insert into public.evidence_items(user_id,source_type,source_label,observed_at,excerpt,synthetic)
  values (owner_a,'BROWSER','example.test','2026-12-12T00:00:01Z','visited',true);
  if (select count(distinct fingerprint) from public.evidence_items
      where user_id=owner_a and source_label='example.test' and excerpt='visited') < 2 then
    raise exception 'distinct observation collapsed';
  end if;
end;
$$;
rollback;
-- Separately verify concurrent identical inserts with two independent transactions,
-- and run the read-only preflight before migration to cover existing-row duplicates.
