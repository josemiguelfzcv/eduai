// Inspect only the catalog when a legacy migration is absent from the ledger but
// its objects may already exist. This never reads application rows or adopts a
// migration. Function bodies are represented by hashes in the returned report.
import { createHash } from 'node:crypto'

export const auditableMigrations = new Set([
  '0011_notes.sql', '0018_material_types.sql', '0019_review_problems.sql', '0020_exam_pdf_checkpoints.sql',
])

const originalRoles = ['lecture', 'assignment', 'reading', 'other']
const assessmentRoles = [...originalRoles, 'exam', 'midterm', 'final', 'quiz',
  'practice', 'practice_midterm', 'practice_final', 'practice_quiz']
// Exact predecessor checks as deparsed by Postgres. A changed/renamed check is
// ambiguous, even if it happens to use one of the old constraint names.
const roleDefinition = (roles) => `CHECK ((role = ANY (ARRAY[${roles.map((role) => `'${role}'::text`).join(', ')}])))`
const predecessor = (checks, name, roles) => checks.length === 1 && checks[0].name === name
  && checks[0].validated === true && checks[0].definition === roleDefinition(roles)

export async function auditUntrackedMigrations(sql, pending) {
  const requested = pending.filter((name) => auditableMigrations.has(name))
  if (!requested.length) return null
  return sql.begin('read only', (tx) => collectMigrationAudit(tx, requested))
}

// The reconciliation path calls this with its already-locked transaction. Do
// not open a second transaction or use the main connection from inside it.
export async function collectMigrationAudit(tx, pending) {
  const requested = pending.filter((name) => auditableMigrations.has(name))
  if (!requested.length) return null
  // Deparsed definitions must not depend on the connection's default search path.
  await tx`select pg_catalog.set_config('search_path', 'pg_catalog', true)`
  const [context] = await tx`select current_user as migration_role,
    current_setting('server_version') as postgres_version,
    current_setting('server_version_num') as postgres_version_num,
    to_regclass('public.materials') is not null as materials_exist`
  const tables = await tx`
    select n.nspname || '.' || c.relname as object,
      c.relkind::text as kind, pg_get_userbyid(c.relowner) as owner,
      c.relrowsecurity as rls, c.relforcerowsecurity as force_rls,
      coalesce((select jsonb_agg(jsonb_build_object(
        'name', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
        'nullable', not a.attnotnull, 'default', pg_get_expr(d.adbin, d.adrelid),
        'identity', a.attidentity::text, 'generated', a.attgenerated::text
      ) order by a.attnum) from pg_attribute a left join pg_attrdef d
        on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped), '[]'::jsonb) as columns,
      coalesce((select jsonb_agg(jsonb_build_object(
        'name', k.conname, 'definition', pg_get_constraintdef(k.oid),
        'validated', k.convalidated, 'deferrable', k.condeferrable, 'deferred', k.condeferred
      ) order by k.conname) from pg_constraint k where k.conrelid = c.oid), '[]'::jsonb) as constraints,
      coalesce((select jsonb_agg(jsonb_build_object(
        'definition', pg_get_indexdef(i.indexrelid), 'valid', i.indisvalid, 'ready', i.indisready
      ) order by pg_get_indexdef(i.indexrelid)) from pg_index i
        where i.indrelid = c.oid), '[]'::jsonb) as indexes,
      coalesce((select jsonb_agg(jsonb_build_object(
        'name', p.polname, 'command', p.polcmd::text, 'permissive', p.polpermissive,
        'roles', (select jsonb_agg(case when r = 0 then 'PUBLIC' else pg_get_userbyid(r) end
          order by case when r = 0 then 'PUBLIC' else pg_get_userbyid(r) end)
          from unnest(p.polroles) r),
        'using', pg_get_expr(p.polqual, p.polrelid), 'with_check', pg_get_expr(p.polwithcheck, p.polrelid)
      ) order by p.polname) from pg_policy p where p.polrelid = c.oid), '[]'::jsonb) as policies,
      coalesce((select jsonb_agg(jsonb_build_object(
        'grantee', case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
        'privilege', a.privilege_type, 'grantable', a.is_grantable
      ) order by case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end, a.privilege_type)
        from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a), '[]'::jsonb) as grants,
      coalesce((select jsonb_agg(jsonb_build_object(
        'role', r.rolname, 'privilege', p.priv
      ) order by r.rolname, p.priv) from pg_roles r cross join
        (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
        where r.rolname in ('anon', 'authenticated', 'lyceo_server')
          and has_table_privilege(r.oid, c.oid, p.priv)), '[]'::jsonb) as effective_grants,
      coalesce((select jsonb_agg(jsonb_build_object(
        'column', a.attname, 'role', r.rolname, 'privilege', p.priv
      ) order by a.attnum, r.rolname, p.priv)
        from pg_attribute a cross join pg_roles r cross join
          (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(priv)
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          and r.rolname in ('anon', 'authenticated', 'lyceo_server')
          and has_column_privilege(r.oid, c.oid, a.attnum, p.priv)
          and not has_table_privilege(r.oid, c.oid, p.priv)), '[]'::jsonb) as column_grants,
      coalesce((select jsonb_agg(jsonb_build_object(
        'name', t.tgname, 'enabled', t.tgenabled::text, 'definition', pg_get_triggerdef(t.oid)
      ) order by t.tgname) from pg_trigger t where t.tgrelid = c.oid
        and not t.tgisinternal), '[]'::jsonb) as triggers
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where (n.nspname = 'public' and c.relname in ('notes', 'note_ink'))
      or (n.nspname = 'private' and c.relname = 'exam_pdf_checkpoints')
    order by n.nspname, c.relname`
  const materialConstraints = await tx`
    select k.conname as name, pg_get_constraintdef(k.oid) as definition,
      k.convalidated as validated, pg_get_userbyid(c.relowner) as owner
    from pg_constraint k join pg_class c on c.oid = k.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'materials' and k.contype = 'c'
      and (k.conname in ('materials_role_check', 'materials_role_with_assessments', 'materials_role_with_review_problems')
        or exists (select 1 from pg_attribute a where a.attrelid = c.oid
          and a.attname = 'role' and a.attnum = any(k.conkey)))
    order by k.conname`
  const functions = await tx`
    select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as object,
      pg_get_function_result(p.oid) as returns, pg_get_userbyid(p.proowner) as owner,
      p.prosecdef as security_definer, p.proconfig as config, p.provolatile::text as volatility,
      p.proisstrict as strict, p.proparallel::text as parallel, l.lanname as language,
      pg_get_functiondef(p.oid) as definition, p.prosrc as source,
      coalesce((select jsonb_agg(jsonb_build_object(
        'grantee', case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
        'privilege', a.privilege_type, 'grantable', a.is_grantable
      ) order by case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end, a.privilege_type)
        from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a), '[]'::jsonb) as grants,
      coalesce((select jsonb_agg(r.rolname order by r.rolname) from pg_roles r
        where r.rolname in ('anon', 'authenticated', 'lyceo_server')
          and has_function_privilege(r.oid, p.oid, 'execute')), '[]'::jsonb) as effective_execute
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    where n.nspname = 'private' and p.proname = 'exam_pdf_checkpoint' and p.prokind in ('f', 'p')
    order by pg_get_function_identity_arguments(p.oid)`
  const existing = new Set(tables.map((table) => table.object))
  const original = predecessor(materialConstraints, 'materials_role_check', originalRoles)
  const assessments = predecessor(materialConstraints, 'materials_role_with_assessments', assessmentRoles)
  const untracked = requested.filter((name) => {
    if (name === '0011_notes.sql') return existing.has('public.notes') || existing.has('public.note_ink')
    if (name === '0018_material_types.sql') return context.materials_exist && !original
    if (name === '0019_review_problems.sql')
      return context.materials_exist && !assessments && !(requested.includes('0018_material_types.sql') && original)
    return existing.has('private.exam_pdf_checkpoints') || functions.length > 0
  })
  return {
    ...context, pending: requested, untracked, tables, materialConstraints,
    functions: functions.map(({ definition, source, ...fn }) => ({
      ...fn, definition_sha256: createHash('sha256').update(definition).digest('hex'),
      source_sha256: createHash('sha256').update(source).digest('hex'),
    })),
  }
}
