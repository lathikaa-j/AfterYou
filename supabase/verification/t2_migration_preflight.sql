-- Read-only catalog inventory. Run against the independently verified target.
begin read only;

select current_setting('server_version') as server_version,
       current_setting('transaction_read_only') as read_only,
       to_regclass('supabase_migrations.schema_migrations') as history_table,
       to_regclass('auth.users') as auth_users,
       to_regprocedure('auth.uid()') as auth_uid,
       to_regprocedure('pg_catalog.gen_random_uuid()') as uuid_generator;

-- All nine target relation names, including collisions with views or other relation types.
-- A null OID means there is currently no relation of that name in public.
with expected(name) as (values
  ('evidence_imports'), ('evidence_items'), ('services'), ('service_evidence'),
  ('policy_analyses'), ('privacy_findings'), ('finding_evidence'),
  ('user_preferences'), ('protected_services')
)
select e.name, c.oid, c.relkind, c.relrowsecurity, c.relforcerowsecurity,
       pg_get_userbyid(c.relowner) as owner
from expected as e
left join pg_catalog.pg_class as c
  on c.relname = e.name and c.relnamespace = 'public'::regnamespace
order by e.name;

select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name in (
  'evidence_imports', 'evidence_items', 'services', 'service_evidence',
  'policy_analyses', 'privacy_findings', 'finding_evidence',
  'user_preferences', 'protected_services'
)
order by table_name, ordinal_position;

select c.relname as relation_name, con.conname, con.contype,
       con.convalidated, pg_get_constraintdef(con.oid) as definition
from pg_catalog.pg_constraint as con
join pg_catalog.pg_class as c on c.oid = con.conrelid
where c.relnamespace = 'public'::regnamespace and c.relname in (
  'evidence_imports', 'evidence_items', 'services', 'service_evidence',
  'policy_analyses', 'privacy_findings', 'finding_evidence',
  'user_preferences', 'protected_services'
)
order by c.relname, con.conname;

select schemaname, tablename, indexname, indexdef
from pg_catalog.pg_indexes
where schemaname = 'public' and (
  tablename in (
    'evidence_imports', 'evidence_items', 'services', 'service_evidence',
    'policy_analyses', 'privacy_findings', 'finding_evidence',
    'user_preferences', 'protected_services'
  ) or indexname in (
    'evidence_imports_user_created_idx', 'evidence_items_user_observed_idx',
    'evidence_items_user_import_idx', 'services_user_name_idx',
    'service_evidence_user_evidence_idx', 'policy_analyses_user_service_recent_idx',
    'privacy_findings_user_service_idx', 'finding_evidence_user_evidence_idx'
  ) or indexname ~ '^(evidence_imports|evidence_items|services|service_evidence|policy_analyses|privacy_findings|finding_evidence|user_preferences|protected_services)_'
)
order by tablename, indexname;

select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_catalog.pg_policies
where schemaname = 'public' and tablename in (
  'evidence_imports', 'evidence_items', 'services', 'service_evidence',
  'policy_analyses', 'privacy_findings', 'finding_evidence',
  'user_preferences', 'protected_services'
)
order by tablename, policyname;

select c.relname as relation_name, t.tgname, t.tgenabled,
       t.tgfoid::regprocedure as trigger_function
from pg_catalog.pg_trigger as t
join pg_catalog.pg_class as c on c.oid = t.tgrelid
where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
  and c.relname in (
    'evidence_imports', 'evidence_items', 'services', 'service_evidence',
    'policy_analyses', 'privacy_findings', 'finding_evidence',
    'user_preferences', 'protected_services'
  )
order by c.relname, t.tgname;

-- Effective grants include privileges inherited from membership and PUBLIC.
select c.relname as relation_name, r.rolname as role_name,
       r.rolsuper, r.rolbypassrls,
       pg_has_role(r.oid, c.relowner, 'USAGE') as has_owner_role,
       has_schema_privilege(r.oid, c.relnamespace, 'USAGE') as schema_usage,
       has_any_column_privilege(r.oid, c.oid, 'SELECT') as can_select,
       has_any_column_privilege(r.oid, c.oid, 'INSERT') as can_insert,
       has_any_column_privilege(r.oid, c.oid, 'UPDATE') as can_update,
       has_table_privilege(r.oid, c.oid, 'DELETE') as can_delete,
       has_table_privilege(r.oid, c.oid, 'TRUNCATE') as can_truncate,
       has_any_column_privilege(r.oid, c.oid, 'REFERENCES') as can_reference,
       has_table_privilege(r.oid, c.oid, 'TRIGGER') as can_trigger,
       array(select a.attname::text from pg_catalog.pg_attribute as a
             where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
               and has_column_privilege(r.oid, c.oid, a.attnum, 'UPDATE')
             order by a.attnum) as update_columns
from pg_catalog.pg_class as c
cross join pg_catalog.pg_roles as r
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'f')
  and r.rolname in ('anon', 'authenticated', 'service_role')
  and c.relname in (
    'evidence_imports', 'evidence_items', 'services', 'service_evidence',
    'policy_analyses', 'privacy_findings', 'finding_evidence',
    'user_preferences', 'protected_services'
  )
order by c.relname, r.rolname;

-- Include same-name overloads and explicit PUBLIC grants without printing function bodies.
select p.oid::regprocedure as signature, owner.rolname as owner,
       owner.rolsuper, owner.rolbypassrls, p.prosecdef as security_definer, p.provolatile as volatility,
       array(select setting from unnest(p.proconfig) as settings(setting)
             where setting like 'search_path=%') as search_path,
       exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as acl
               where acl.grantee = 0 and acl.privilege_type = 'EXECUTE') as public_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute,
       pg_has_role('authenticated', p.proowner, 'USAGE') as authenticated_has_owner_role
from pg_catalog.pg_proc as p
join pg_catalog.pg_roles as owner on owner.oid = p.proowner
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('read_my_privacy_preferences', 'patch_my_privacy_preferences')
order by p.proname, p.oid;

commit;
