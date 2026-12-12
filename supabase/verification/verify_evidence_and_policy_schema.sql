-- Read-only review after 20261212120000_create_evidence_and_services.sql
-- and 20261212120100_create_policy_analysis.sql are applied.
select version from supabase_migrations.schema_migrations
where version in ('20261212120000','20261212120100') order by version;

select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name in
('evidence_imports','evidence_items','services','service_evidence','policy_analyses','privacy_findings','finding_evidence')
order by table_name, ordinal_position;

select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition
from pg_constraint where connamespace = 'public'::regnamespace and conrelid in
('public.evidence_imports'::regclass,'public.evidence_items'::regclass,'public.services'::regclass,'public.service_evidence'::regclass,'public.policy_analyses'::regclass,'public.privacy_findings'::regclass,'public.finding_evidence'::regclass)
order by table_name, conname;

select tablename, indexname, indexdef from pg_indexes
where schemaname = 'public' and tablename in
('evidence_imports','evidence_items','services','service_evidence','policy_analyses','privacy_findings','finding_evidence')
order by tablename, indexname;

select relname, relrowsecurity from pg_class where oid in
('public.evidence_imports'::regclass,'public.evidence_items'::regclass,'public.services'::regclass,'public.service_evidence'::regclass,'public.policy_analyses'::regclass,'public.privacy_findings'::regclass,'public.finding_evidence'::regclass)
order by relname;

select tablename, policyname, roles, cmd, qual, with_check from pg_policies
where schemaname = 'public' and tablename in
('evidence_imports','evidence_items','services','service_evidence','policy_analyses','privacy_findings','finding_evidence')
order by tablename, policyname;
