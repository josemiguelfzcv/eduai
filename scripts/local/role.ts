// The login of one developer's own machine on STAGING: lyceo_local. What it is, the SQL that makes it and the
// connection string that uses it. Everything here is pure: scripts/db/local-role.ts writes the files, and
// tests/db/local-role.test.ts runs the SQL on a real Postgres and logs in with the result.
//
// lyceo_local exists so that a laptop never needs lyceo_server's password, which only Vercel and GitHub hold and
// which can't be read back from either. It is a member of lyceo_server and holds nothing of its own, so it can do
// exactly what Lyceo's server can do on staging (call the functions in schema private) and nothing more, and taking
// it away is one statement that touches nothing else: drop role lyceo_local.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'

export const SERVER_ROLE = 'lyceo_server'
/** lyceo_local, or lyceo_local_<name> when several people each want their own. */
export const LOCAL_ROLE = /^lyceo_local(?:_[a-z0-9]{1,24})?$/
export const PROJECT_REF = /^[a-z0-9]{20}$/
export const POOLER_HOST = /^[a-z0-9.-]+\.pooler\.supabase\.com$/
/**
 * What the role's connection limit is when lyceo_server has none to copy (migration 0003 gives it 40). The limit is
 * copied rather than made smaller because Supabase's pooler opens ten connections for each role as soon as that role
 * connects and more on demand: a limit the server role is known to work under is the one to use.
 */
export const FALLBACK_CONNECTION_LIMIT = 40

/**
 * What Postgres stores for a password, computed here so that the password itself is never sent to the database:
 * not in the SQL, not in the SQL editor's history, not in a server log. The verifier can't be used to log in.
 */
export function scramVerifier(password: string, salt: Buffer = randomBytes(16), iterations = 4096) {
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256')
  const clientKey = createHmac('sha256', salted).update('Client Key').digest()
  const storedKey = createHash('sha256').update(clientKey).digest()
  const serverKey = createHmac('sha256', salted).update('Server Key').digest()
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`
}
const VERIFIER = /^SCRAM-SHA-256\$\d+:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/

/** A password no person chose: 32 random bytes, in characters that need no escaping in a URL or a .env file. */
export const newPassword = () => randomBytes(32).toString('base64url')

/**
 * The statements that take the login away again, for whoever created it. A member is gone with its role. A standalone
 * role's grants are taken back first, by the owner of the schema; "drop owned by" would need a superuser.
 */
export function removalSql(role = 'lyceo_local', standalone = false) {
  if (!LOCAL_ROLE.test(role)) throw new Error(`The role must be lyceo_local or lyceo_local_<name>, not "${role}"`)
  return standalone
    ? `revoke all on all functions in schema private from ${role}; revoke all on schema private from ${role}; drop role ${role};`
    : `drop role ${role};`
}

export type RoleOptions = {
  role?: string
  verifier: string
  /** When the password stops working: an ISO date, or never. */
  validUntil?: Date | null
  /**
   * false (the default): a member of lyceo_server with nothing of its own. true: no tie to lyceo_server; it is
   * granted the schema and each function lyceo_server may call, and has to be granted again after a migration that
   * adds one.
   */
  standalone?: boolean
}

/**
 * The SQL that creates the role, or gives an existing one a new password. One block: it does all of it or nothing.
 * It never alters lyceo_server, and it refuses to run where lyceo_server and schema private don't exist.
 */
export function localRoleSql({ role = 'lyceo_local', verifier, validUntil = null, standalone = false }: RoleOptions) {
  if (!LOCAL_ROLE.test(role)) throw new Error(`The role must be lyceo_local or lyceo_local_<name>, not "${role}"`)
  if (!VERIFIER.test(verifier)) throw new Error('That is not a SCRAM-SHA-256 verifier')
  const until = validUntil ? validUntil.toISOString() : 'infinity'

  const grant = standalone
    ? `  -- Its own grants: the schema, and each function ${SERVER_ROLE} may call, read from the catalog. Nothing else.
  grant usage on schema private to ${role};
  for found in
    select p.oid::regprocedure::text
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and has_function_privilege('${SERVER_ROLE}', p.oid, 'execute')
  loop
    execute format('grant execute on function %s to ${role}', found);
  end loop;`
    : `  -- Membership is the whole grant. ${role} holds no privilege of its own, so it can never do more than
  -- ${SERVER_ROLE}, and a function a later migration grants to ${SERVER_ROLE} reaches it too. From Postgres 16 it
  -- can't even switch to ${SERVER_ROLE}'s name (set false): it only borrows what that role may do.
  if current_setting('server_version_num')::int >= 160000 then
    execute 'grant ${SERVER_ROLE} to ${role} with inherit true, set false';
  else
    execute 'grant ${SERVER_ROLE} to ${role}';
  end if;`

  // What may depend on the role afterwards: nothing at all for a member; for a standalone role, only the grants
  // above (schema private and functions in it). Ownership, or a grant on anything else, stops everything.
  const allowed = standalone
    ? `
       and not (d.deptype = 'a'
                and d.dbid = (select oid from pg_database where datname = current_database())
                and ((d.classid = 'pg_namespace'::regclass and d.objid = 'private'::regnamespace)
                  or (d.classid = 'pg_proc'::regclass
                      and exists (select 1 from pg_proc p
                                   where p.oid = d.objid and p.pronamespace = 'private'::regnamespace))))`
    : ''

  return `-- Lyceo, STAGING only: the login of one developer's machine, ${role}.
--
-- Run all of this in the SQL editor of the staging project. It is one block: it does everything or changes nothing.
--   * ${role} can log in and is an ordinary role: no superuser, no bypass of row-level security, creates nothing.
--   * It can do what ${SERVER_ROLE} can do (call the functions in schema private) and nothing else.
--   * ${SERVER_ROLE} is not altered: its password, its attributes and its grants stay exactly as they are.
-- The password is not written here. This holds only its SCRAM-SHA-256 verifier, which can't be used to log in.
-- Running a newer copy of this file gives ${role} a new password and changes nothing else.
-- To take the login away: ${removalSql(role, standalone)}
do $lyceo$
declare
  found text;
  connections integer;
begin
  -- Only where Lyceo's trusted server path exists. A database without it is not staging, and is left alone.
  if not exists (select 1 from pg_roles where rolname = '${SERVER_ROLE}')
     or not exists (select 1 from pg_namespace where nspname = 'private') then
    raise exception 'This database has no ${SERVER_ROLE} role or no private schema, so it is not Lyceo''s staging database. Nothing was changed.';
  end if;

  if not exists (select 1 from pg_roles where rolname = '${role}') then
    create role ${role} login inherit;
  end if;

  -- A role by this name that was already here is accepted only if it is as harmless as a new one.
  select concat_ws(', ', case when rolsuper then 'superuser' end, case when rolbypassrls then 'bypassrls' end,
                   case when rolcreaterole then 'createrole' end, case when rolcreatedb then 'createdb' end,
                   case when rolreplication then 'replication' end)
    into found from pg_roles where rolname = '${role}';
  if found <> '' then
    raise exception '${role} already exists with more than a login (%). Nothing was changed.', found;
  end if;
  select string_agg(g.rolname, ', ') into found
    from pg_auth_members m join pg_roles g on g.oid = m.roleid
   where m.member = '${role}'::regrole and g.rolname <> '${SERVER_ROLE}';
  if found is not null then
    raise exception '${role} already belongs to other roles (%). Nothing was changed.', found;
  end if;

  -- The guards ${SERVER_ROLE} has: its limit on connections, read from the role itself, and its limit on how long
  -- anything this login runs may take.
  select case when rolconnlimit < 0 then ${FALLBACK_CONNECTION_LIMIT} else rolconnlimit end into connections
    from pg_roles where rolname = '${SERVER_ROLE}';
  execute format('alter role ${role} with login inherit connection limit %s password %L valid until %L',
                 connections, '${verifier}', '${until}');
  alter role ${role} set statement_timeout = '5s';

${grant}

  -- What it must be able to do: use the schema and call every function ${SERVER_ROLE} can.
  if not has_schema_privilege('${role}', 'private', 'usage') then
    raise exception '${role} was not given schema private. Nothing was changed.';
  end if;
  select count(*)::text into found
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('${SERVER_ROLE}', p.oid, 'execute')
     and not has_function_privilege('${role}', p.oid, 'execute');
  if found <> '0' then
    raise exception '${role} cannot call % of the functions ${SERVER_ROLE} can. Nothing was changed.', found;
  end if;

  -- And all it may do. It owns nothing and has been granted nothing${standalone ? ' but those functions and their schema' : ''}, here or in any other
  -- database of this server, and there is no table or view it can touch that ${SERVER_ROLE} cannot.
  select string_agg(n || case kind when 'o' then ' owned' when 'a' then ' granted' else ' referring to it' end
                    || ' in ' || catalog, ', ' order by catalog, kind) into found
    from (select d.classid::regclass::text as catalog, d.deptype as kind, count(*)::text as n
            from pg_shdepend d
           where d.refclassid = 'pg_authid'::regclass and d.refobjid = '${role}'::regrole${allowed}
           group by 1, 2) own;
  if found is not null then
    raise exception '${role} owns objects or holds grants of its own (%). Nothing was changed.', found;
  end if;
  select count(*)::text into found
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind in ('r', 'p', 'v', 'm', 'f') and n.nspname not in ('pg_catalog', 'information_schema')
     and has_table_privilege('${role}', c.oid, 'select, insert, update, delete, truncate, references, trigger')
     and not has_table_privilege('${SERVER_ROLE}', c.oid,
                                 'select, insert, update, delete, truncate, references, trigger');
  if found <> '0' then
    raise exception '${role} can touch % tables or views that ${SERVER_ROLE} cannot. Nothing was changed.', found;
  end if;
end
$lyceo$;

-- What is there now. The two rows should differ only in their name and, for a member, in member_of.
select r.rolname as role,
       r.rolcanlogin as can_login,
       r.rolsuper as superuser,
       r.rolbypassrls as bypasses_rls,
       r.rolcreaterole or r.rolcreatedb or r.rolreplication as creates_or_replicates,
       r.rolconnlimit as connection_limit,
       coalesce(r.rolvaliduntil::text, 'never set') as password_valid_until,
       coalesce((select string_agg(g.rolname, ', ' order by g.rolname)
                   from pg_auth_members m join pg_roles g on g.oid = m.roleid where m.member = r.oid), '') as member_of,
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'private' and has_function_privilege(r.oid, p.oid, 'execute')) as private_functions_it_can_call,
       (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname in ('public', 'private') and c.relkind in ('r', 'p', 'v', 'm')
           and has_table_privilege(r.oid, c.oid, 'select, insert, update, delete')) as lyceo_tables_it_can_touch
  from pg_roles r
 where r.rolname in ('${role}', '${SERVER_ROLE}')
 order by r.rolname;
`
}

export type Login = { role?: string; ref: string; host: string; port?: number; password: string }

/** The connection string Lyceo's server uses: Supabase's pooler, which finds the project by the name's suffix. */
export function loginUrl({ role = 'lyceo_local', ref, host, port = 6543, password }: Login) {
  if (!LOCAL_ROLE.test(role)) throw new Error(`The role must be lyceo_local or lyceo_local_<name>, not "${role}"`)
  if (!PROJECT_REF.test(ref)) throw new Error('The project ref is 20 lowercase letters and digits')
  if (!POOLER_HOST.test(host)) throw new Error('The host is the pooler of the staging project (….pooler.supabase.com)')
  if (port !== 6543 && port !== 5432) throw new Error('The pooler listens on 6543 (transaction) or 5432 (session)')
  return `postgresql://${role}.${ref}:${encodeURIComponent(password)}@${host}:${port}/postgres?sslmode=require`
}

/** Where to run the SQL: the staging project's own editor, so it can't be pasted into another project by a wrong tab. */
export const sqlEditorUrl = (ref: string) => `https://supabase.com/dashboard/project/${ref}/sql/new`
