-- Read-only preflight for the unapplied 20261212120300 migration.
-- Run as the authorized operator with visibility into all evidence rows.
select count(*) as evidence_rows, count(distinct user_id) as owners from public.evidence_items;
select e.extname, n.nspname as extension_schema
from pg_catalog.pg_extension e join pg_catalog.pg_namespace n on n.oid = e.extnamespace
where e.extname = 'pgcrypto';
with identities as (
  select user_id,
    pg_catalog.jsonb_build_array(
      'afteryou.evidence.v1', source_type, source_label,
      extract(epoch from observed_at), excerpt, synthetic
    ) as canonical_identity
  from public.evidence_items
), duplicate_groups as (
  select user_id, canonical_identity, count(*) as row_count
  from identities group by user_id, canonical_identity having count(*) > 1
)
select user_id, row_count from duplicate_groups order by row_count desc, user_id;
-- The result lists owners and counts only. Investigate any groups before applying.
