// lyceo_local, the login of a developer's own machine on staging (scripts/local/role.ts), made on a real Postgres by
// the SQL the script writes and run the way it runs on Supabase: by a role that can create roles but is no superuser.
// Then the password is used to log in, and what the role can and cannot do is checked from the inside.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import postgres from 'postgres'
import { checkServerRole } from '../../scripts/local/live'
import { localRoleSql, newPassword, removalSql, scramVerifier } from '../../scripts/local/role'
import { expectedOnStaging } from '../../scripts/local/staging'
import { createTestDb, errorCode, makeUser, MIGRATIONS, skipReason, TEST_URL, type Sql, type TestDb } from './harness'

const quiet = { onnotice: () => {} }
const ROLE = 'lyceo_local'

let db: TestDb
let version = 0
/** The connection Supabase's SQL editor stands for: owner of the schema, able to create roles, not a superuser. */
let editor: Sql

const urlFor = (user: string, password: string, database = db.name) => {
  const u = new URL(TEST_URL!)
  u.username = user
  u.password = password
  u.pathname = `/${database}`
  return u.toString()
}
const connect = (user: string, password: string, database = db.name) =>
  postgres(urlFor(user, password, database), { max: 2, ...quiet })

/** What `npm run local:env -- check --live` expects to find on staging: read from the migrations, as it reads them. */
const expected = expectedOnStaging(
  MIGRATIONS.map((file) => ({ name: basename(file), text: readFileSync(file, 'utf8') })),
)

/**
 * Everything that could show lyceo_server was touched: its password, attributes, settings and memberships, and who
 * may use schema private and each function in it. A member leaves all of it as it was. A standalone role adds its
 * own entries to those lists, by design, so for it they are compared without its entries.
 */
async function serverRoleState(withoutLocal = false, sql: Sql = db.admin) {
  const [role] = await sql`
    select rolpassword, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls,
           rolconnlimit, rolvaliduntil
      from pg_authid where rolname = 'lyceo_server'`
  const settings = await sql`
    select d.datname, s.setconfig from pg_db_role_setting s left join pg_database d on d.oid = s.setdatabase
     where s.setrole = 'lyceo_server'::regrole order by 1`
  const memberOf = await sql`
    select g.rolname from pg_auth_members m join pg_roles g on g.oid = m.roleid
     where m.member = 'lyceo_server'::regrole order by 1`
  const functions = await sql`
    select p.oid::regprocedure::text as fn, p.proacl::text as acl, pg_get_userbyid(p.proowner) as owner
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' order by 1`
  const [schema] = await sql`select nspacl::text as acl from pg_namespace where nspname = 'private'`
  const state = JSON.stringify({
    role,
    settings: [...settings],
    memberOf: [...memberOf],
    functions: [...functions],
    schema,
  })
  return withoutLocal ? state.replace(new RegExp(`,${ROLE}=[A-Za-z*]+/[a-z_]+`, 'g'), '') : state
}

async function dropLocal(sql: Sql = db.admin) {
  const [{ exists }] = await sql`select exists (select 1 from pg_roles where rolname = ${ROLE}) as exists`
  if (!exists) return
  // Roles belong to the whole server: an earlier run may have left grants in a database that still exists.
  await sql.unsafe(`drop owned by ${ROLE}`)
  await sql.unsafe(`drop role ${ROLE}`)
}

describe('lyceo_local, a developer machine’s login on staging', { skip: skipReason }, () => {
  before(async () => {
    db = await createTestDb()
    const [{ v }] = await db.admin`select current_setting('server_version_num')::int as v`
    version = v
    editor = connect('migrator', 'migrator')
    await dropLocal()
  })
  after(async () => {
    await editor?.end()
    await dropLocal().catch(() => {})
    await db?.close()
  })

  test('the role that runs the SQL is like Supabase’s postgres: it creates roles and is no superuser', async () => {
    const [me] =
      await editor`select current_user as name, rolsuper, rolcreaterole from pg_roles where rolname = current_user`
    assert.deepEqual({ ...me }, { name: 'migrator', rolsuper: false, rolcreaterole: true })
    const [owner] = await editor`select pg_get_userbyid(nspowner) as owner from pg_namespace where nspname = 'private'`
    assert.equal(owner.owner, 'migrator')
  })

  for (const standalone of [false, true]) {
    const kind = standalone ? 'standalone' : 'a member of lyceo_server'

    describe(kind, () => {
      let password = ''
      let local: Sql
      let untouched = ''
      let user = ''

      before(async () => {
        await dropLocal()
        untouched = await serverRoleState()
        assert.ok(!untouched.includes(ROLE))
        user = await makeUser(db, `local-role-${standalone ? 'own' : 'member'}@example.com`)
        password = newPassword()
        await editor.unsafe(localRoleSql({ verifier: scramVerifier(password), standalone }))
        local = connect(ROLE, password)
      })
      after(async () => {
        await local?.end()
        await dropLocal()
      })

      test('the SQL reports both roles, and they can call the same functions', async () => {
        // Two statements come back as two results: the block's (nothing) and the report's.
        const results = (await editor.unsafe(
          localRoleSql({ verifier: scramVerifier(password), standalone }),
        )) as unknown as Record<string, unknown>[][]
        assert.equal(results.length, 2)
        const report = [...results[1]]
        assert.deepEqual(
          report.map((r) => r.role),
          ['lyceo_local', 'lyceo_server'],
        )
        const [mine, servers] = report
        assert.equal(mine.private_functions_it_can_call, servers.private_functions_it_can_call)
        assert.ok(Number(mine.private_functions_it_can_call) >= 20)
        for (const r of report) {
          assert.equal(r.can_login, true)
          assert.equal(r.superuser, false)
          assert.equal(r.bypasses_rls, false)
          assert.equal(r.creates_or_replicates, false)
          assert.equal(Number(r.lyceo_tables_it_can_touch), 0)
        }
        assert.equal(mine.member_of, standalone ? '' : 'lyceo_server')
        // The limit is lyceo_server's own (40, from migration 0003), which the pooler is known to work under.
        assert.equal(Number(servers.connection_limit), 40)
        assert.equal(Number(mine.connection_limit), Number(servers.connection_limit))
      })

      test('lyceo_server is left exactly as it was, and its open connections keep working', async () => {
        assert.equal(await serverRoleState(standalone), untouched)
        const [{ me }] = await db.server`select current_user as me`
        assert.equal(me, 'lyceo_server')
        // Logging in again with the password it had still works.
        const again = connect('lyceo_server', 'lyceo-test')
        try {
          assert.equal((await again`select current_user as me`)[0].me, 'lyceo_server')
        } finally {
          await again.end()
        }
      })

      test('the password logs in, and the database never saw it', async () => {
        const [{ me, session }] = await local`select current_user as me, session_user as session`
        assert.equal(me, ROLE)
        assert.equal(session, ROLE)
        const [{ stored }] = await db.admin`select rolpassword as stored from pg_authid where rolname = ${ROLE}`
        assert.match(stored, /^SCRAM-SHA-256\$4096:/)
        assert.ok(!stored.includes(password))
        const wrong = connect(ROLE, `${password}x`)
        assert.equal(await errorCode(() => wrong`select 1`), '28P01')
        await wrong.end()
      })

      test('it is an ordinary role with the server’s time limit and nothing of its own', async () => {
        const [r] = await db.admin`
          select rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication, rolcanlogin, rolconnlimit
            from pg_roles where rolname = ${ROLE}`
        assert.deepEqual(
          { ...r },
          {
            rolsuper: false,
            rolbypassrls: false,
            rolcreaterole: false,
            rolcreatedb: false,
            rolreplication: false,
            rolcanlogin: true,
            rolconnlimit: 40,
          },
        )
        assert.equal((await local`show statement_timeout`)[0].statement_timeout, '5s')
        const groups = await db.admin`
          select g.rolname from pg_auth_members m join pg_roles g on g.oid = m.roleid where m.member = ${ROLE}::regrole`
        assert.deepEqual(
          groups.map((g) => g.rolname),
          standalone ? [] : ['lyceo_server'],
        )
        const owned = await db.admin`
          select count(*)::int as n from pg_shdepend
           where refclassid = 'pg_authid'::regclass and refobjid = ${ROLE}::regrole and deptype = 'o'`
        assert.equal(owned[0].n, 0, 'it owns nothing')
        const granted = await db.admin`
          select count(*)::int as n from pg_shdepend
           where refclassid = 'pg_authid'::regclass and refobjid = ${ROLE}::regrole`
        // A member holds no grant at all; a standalone role holds the schema and one per function.
        if (standalone) assert.ok(granted[0].n >= 21, `${granted[0].n} grants`)
        else assert.equal(granted[0].n, 0)
        const tables = await db.admin`
          select table_schema, table_name from information_schema.role_table_grants where grantee = ${ROLE}`
        assert.deepEqual([...tables], [])
      })

      test('it does the server’s work: every function in private, through the app’s own queries', async () => {
        const fns = await db.admin`
          select p.proname, has_function_privilege(${ROLE}, p.oid, 'execute') as mine,
                 has_function_privilege('lyceo_server', p.oid, 'execute') as servers
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private'`
        assert.ok(fns.length >= 20)
        for (const f of fns) assert.equal(f.mine, f.servers, `${f.proname}`)
        // A paid call's reservation and its settlement, as the server makes them.
        const [{ id }] =
          await local`select private.usage_reserve(${user}::uuid, 'local-role', 'anthropic', 'probe', 0.0001, 'test') as id`
        const [{ settled }] = await local`select private.usage_settle(${id}::bigint, true, 0.0001) as settled`
        assert.equal(settled, true)
        const [{ pending }] = await local`select count(*)::int as pending from private.account_deletions_pending(5)`
        assert.equal(pending, 0)
      })

      test('it cannot read or change a table, raise its own rights or become anyone else', async () => {
        for (const query of [
          'select * from private.ai_usage limit 1',
          'select * from private.item_keys limit 1',
          'select * from public.users limit 1',
          'select * from public.materials limit 1',
          'select * from auth.users limit 1',
          "update private.usage_limits set daily_usd = 1000 where scope = 'student'",
          'delete from public.session_events',
          'create table public.mine (id int)',
          'create schema mine',
          'create role intruder',
          'alter role lyceo_local createrole',
          'alter role lyceo_server nologin',
          "alter role lyceo_server password 'changed'",
          'grant lyceo_server to anon',
          'set role migrator',
          'set role authenticated',
        ])
          assert.equal(await errorCode(() => local.unsafe(query)), '42501', query)
        // From Postgres 16 a member can't even take the server role's name; before, it could, and gained nothing.
        const switched = await errorCode(() => local.begin((tx) => tx.unsafe('set local role lyceo_server')))
        assert.equal(switched, standalone || version >= 160000 ? '42501' : null)
        // What it holds can't be passed on. (Postgres answers with a warning, not an error, and grants nothing.)
        await local.unsafe('grant execute on function private.calendar_get(uuid) to anon').catch(() => {})
        await local.unsafe('grant usage on schema private to anon').catch(() => {})
        const [passed] = await db.admin`
          select has_function_privilege('anon', 'private.calendar_get(uuid)', 'execute') as fn,
                 has_schema_privilege('anon', 'private', 'usage') as schema`
        assert.deepEqual({ ...passed }, { fn: false, schema: false })
      })

      test('the check a developer runs afterwards passes against it, and says nothing secret', async () => {
        const results = await checkServerRole(urlFor(ROLE, password), expected)
        assert.deepEqual(
          results.filter((r) => r.result !== 'PASS'),
          [],
        )
        assert.deepEqual(
          results.map((r) => r.check),
          [
            'the server connection logs in',
            'it is an ordinary role',
            'it borrows the server role’s rights and no other',
            'it has the server’s time limit',
            'staging has the server functions this branch calls',
            'this login may call them',
            'staging has the tables and columns this branch reads',
            'it cannot read a table',
            'a server function runs end to end',
          ],
        )
        assert.ok(!JSON.stringify(results).includes(password))
        // The check only reads: the server role and the role itself are as they were.
        assert.equal(await serverRoleState(standalone), untouched)

        const wrong = await checkServerRole(urlFor(ROLE, `${password}x`), expected)
        assert.deepEqual(
          wrong.map((r) => [r.check, r.result]),
          [['the server connection logs in', 'FAIL']],
        )
        assert.match(wrong[0].detail, /run the SQL the role script wrote/)
        assert.ok(!wrong[0].detail.includes(password))
      })

      test('running a newer copy changes its password and nothing else', async () => {
        const next = newPassword()
        await editor.unsafe(localRoleSql({ verifier: scramVerifier(next), standalone }))
        const old = connect(ROLE, password)
        assert.equal(await errorCode(() => old`select 1`), '28P01')
        await old.end()
        const fresh = connect(ROLE, next)
        try {
          assert.equal((await fresh`select current_user as me`)[0].me, ROLE)
        } finally {
          await fresh.end()
        }
        assert.equal(await serverRoleState(standalone), untouched)
        // An expiry, when one is asked for, is the role's own.
        const until = new Date(Date.UTC(2031, 0, 15))
        await editor.unsafe(localRoleSql({ verifier: scramVerifier(next), standalone, validUntil: until }))
        const [r] = await db.admin`select rolvaliduntil from pg_authid where rolname = ${ROLE}`
        assert.equal(new Date(r.rolvaliduntil).toISOString(), until.toISOString())
        assert.equal(await serverRoleState(standalone), untouched)
        password = next
      })

      test('whoever made it can take it away in one step, and the server role doesn’t notice', async () => {
        await local.end()
        await editor.unsafe(removalSql(ROLE, standalone))
        const [{ exists }] = await db.admin`select exists (select 1 from pg_roles where rolname = ${ROLE}) as exists`
        assert.equal(exists, false)
        assert.equal(await serverRoleState(standalone), untouched)
        assert.equal((await db.server`select current_user as me`)[0].me, 'lyceo_server')
      })
    })
  }

  describe('what the check expects of staging', () => {
    test('is what the migrations build: every function the server role is granted, every table and column', async () => {
      const granted = await db.admin`
        select distinct p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'private' and has_function_privilege('lyceo_server', p.oid, 'execute') order by 1`
      assert.deepEqual(
        expected.functions,
        granted.map((g) => g.name),
      )
      const present = new Set(
        (
          await db.admin`
            select n.nspname || '.' || c.relname as at from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where c.relkind in ('r', 'p')
            union all
            select n.nspname || '.' || c.relname || '.' || a.attname
              from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
             where a.attnum > 0 and not a.attisdropped and c.relkind in ('r', 'p')`
        ).map((r) => r.at),
      )
      const absent = expected.relations
        .map((r) => [r.schema, r.table, r.column].filter(Boolean).join('.'))
        .filter((at) => !present.has(at))
      // If this fails after a new migration, the migration does something expectedOnStaging can't read (a rename,
      // say): teach it, or the check would tell developers that staging is behind when it isn't.
      assert.deepEqual(absent, [])
      assert.ok(expected.relations.length >= 50)
      // A migration may add only private functions. Its expectations must still reach the live probe.
      const newest = MIGRATIONS.at(-1)!
      const added = expectedOnStaging([{ name: basename(newest), text: readFileSync(newest, 'utf8') }])
      assert.ok(added.relations.length + added.functions.length > 0, 'the newest migration is covered')
      for (const relation of added.relations)
        assert.ok(expected.relations.some((r) =>
          r.schema === relation.schema && r.table === relation.table && r.column === relation.column
          && r.migration === basename(newest)), 'the newest migration’s relation is covered')
      for (const fn of added.functions)
        assert.ok(expected.functions.includes(fn), `the newest migration’s ${fn} is covered`)
    })

    test('a staging database one migration behind is named as such, by the server role itself', async () => {
      const last = basename(MIGRATIONS.at(-1)!)
      const prior = expectedOnStaging(
        MIGRATIONS.slice(0, -1).map((file) => ({ name: basename(file), text: readFileSync(file, 'utf8') })),
      )
      const at = (r: (typeof expected.relations)[number]) => [r.schema, r.table, r.column].filter(Boolean).join('.')
      const priorRelations = new Set(prior.relations.map(at))
      const addedRelations = expected.relations.filter((r) => !priorRelations.has(at(r)))
      const addedFunctions = expected.functions.filter((fn) => !prior.functions.includes(fn))
      assert.ok(addedRelations.length + addedFunctions.length > 0, 'the latest migration adds a checked requirement')
      const behind = await createTestDb({ before: last })
      try {
        const results = await checkServerRole(behind.serverUrl, expected)
        const failed = results.filter((r) => r.result === 'FAIL')
        const functionCheck = 'staging has the server functions this branch calls'
        const relationCheck = 'staging has the tables and columns this branch reads'
        assert.deepEqual(
          failed.map((r) => r.check),
          [...(addedFunctions.length ? [functionCheck] : []), ...(addedRelations.length ? [relationCheck] : [])],
        )
        if (addedRelations.length)
          assert.ok(failed.find((r) => r.check === relationCheck)!.detail.includes(`not applied on staging: ${last}`))
        if (addedFunctions.length) {
          const detail = failed.find((r) => r.check === functionCheck)!.detail
          const present = new Set((await behind.admin`
            select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'private'`).map((r) => r.name))
          for (const fn of addedFunctions) {
            assert.ok(!present.has(fn), `${fn} must be absent before its migration`)
            assert.ok(detail.includes(fn), `the probe must name the missing ${fn}`)
          }
          assert.match(detail, /A migration is not applied there/)
        }
      } finally {
        await behind.close()
      }
    })

    test('an owner’s login is refused as the server’s, whatever else passes', async () => {
      const results = await checkServerRole(urlFor('migrator', 'migrator'), expected)
      const failed = results.filter((r) => r.result === 'FAIL').map((r) => r.check)
      assert.deepEqual(failed, ['it is an ordinary role', 'it cannot read a table'])
    })
  })

  describe('where it refuses', () => {
    test('a database without the trusted server path (production today) is left untouched', async () => {
      await dropLocal()
      const production = await createTestDb({ before: '0003_trusted_server.sql' })
      const there = postgres(
        (() => {
          const u = new URL(TEST_URL!)
          u.username = 'migrator'
          u.password = 'migrator'
          u.pathname = `/${production.name}`
          return u.toString()
        })(),
        { max: 1, ...quiet },
      )
      try {
        const [{ has }] =
          await production.admin`select exists (select 1 from pg_namespace where nspname = 'private') as has`
        assert.equal(has, false, 'this database stands for one that has no schema private')
        let message = ''
        try {
          await there.unsafe(localRoleSql({ verifier: scramVerifier(newPassword()) }))
        } catch (err) {
          message = (err as Error).message
        }
        assert.match(message, /not Lyceo's staging database\. Nothing was changed\./)
        const [{ exists }] =
          await production.admin`select exists (select 1 from pg_roles where rolname = ${ROLE}) as exists`
        assert.equal(exists, false, 'no role was left behind')
      } finally {
        await there.end()
        await production.close()
      }
    })

    test('a role of that name with more than a login is neither accepted nor changed', async () => {
      await dropLocal()
      await db.admin.unsafe(`create role ${ROLE} login createdb password 'kept'`)
      try {
        let message = ''
        try {
          await editor.unsafe(localRoleSql({ verifier: scramVerifier(newPassword()) }))
        } catch (err) {
          message = (err as Error).message
        }
        assert.match(message, /already exists with more than a login \(createdb\)\. Nothing was changed\./)
        const [r] = await db.admin`select rolcreatedb from pg_roles where rolname = ${ROLE}`
        assert.equal(r.rolcreatedb, true)
        const kept = connect(ROLE, 'kept')
        assert.equal((await kept`select current_user as me`)[0].me, ROLE, 'its password was not replaced')
        await kept.end()
      } finally {
        await dropLocal()
      }
    })

    test('a role of that name that holds grants of its own is refused', async () => {
      await dropLocal()
      // Made by the same role that runs the SQL, as a leftover of some earlier experiment would be.
      await editor.unsafe(`create role ${ROLE} login; grant select on public.users to ${ROLE}`)
      try {
        let message = ''
        try {
          await editor.unsafe(localRoleSql({ verifier: scramVerifier(newPassword()) }))
        } catch (err) {
          message = (err as Error).message
        }
        assert.match(
          message,
          /owns objects or holds grants of its own \(1 granted in pg_class\)\. Nothing was changed\./,
        )
        const [r] = await db.admin`select rolpassword from pg_authid where rolname = ${ROLE}`
        assert.equal(r.rolpassword, null, 'it was given no password')
        const groups = await db.admin`select 1 from pg_auth_members where member = ${ROLE}::regrole`
        assert.equal(groups.length, 0, 'and no membership')
      } finally {
        await dropLocal()
      }
    })

    test('only lyceo_local, or lyceo_local_<name>, can be made', () => {
      const verifier = scramVerifier('x')
      for (const role of [
        'lyceo_server',
        'postgres',
        'lyceo_local; drop role lyceo_server',
        'LYCEO_LOCAL',
        'lyceo_local_',
      ])
        assert.throws(() => localRoleSql({ role, verifier }), /lyceo_local/)
      assert.match(localRoleSql({ role: 'lyceo_local_ana', verifier }), /create role lyceo_local_ana login/)
      assert.throws(() => localRoleSql({ verifier: "x'; drop role lyceo_server; --" }), /verifier/)
    })
  })
})
