// The checks of a developer machine's setup that need the network: Supabase's public API with the public key, the
// server's own connection, and the private bucket. All of them read. None writes a row or a file, none prints a
// row, a key or a password, and each says what to do about what it finds. The one request that is not a read is
// made only when asked for (checkBucket's tryWrite) and changes nothing: the bucket is asked to delete a name that
// doesn't exist. STAGING only: the caller has already refused anything that looks like production.
import postgres from 'postgres'
import { LOCAL_ROLE, SERVER_ROLE } from './role'
import { describeDatabaseUrl, schemaObjectName, type Expected, type Result } from './staging'

type Report = (check: string, result: Result['result'], detail: string) => void
const collect = (): [Result[], Report] => {
  const results: Result[] = []
  return [results, (check, result, detail) => results.push({ check, result, detail })]
}

/** A short, harmless name for what went wrong: an error's code or the start of its message, never a value. */
const reason = (err: unknown) => {
  const e = err as { code?: string; name?: string; message?: string; cause?: { code?: string } }
  return e?.code ?? e?.cause?.code ?? e?.name ?? String(e?.message ?? err).slice(0, 80)
}

// ---- Supabase's public API ----

/**
 * With the public key only: does this project accept it, and is Google sign-in on. Both come from one GET of the
 * project's public auth settings.
 *
 * Whether Supabase will send someone who signs in from `origin` back to it can't be asked this way. The list of
 * allowed redirect addresses is not public, and asking the sign-in endpoint itself is not a read: Supabase Auth
 * stores a row for every sign-in it starts. So that one is said, not checked.
 */
export async function checkSupabaseApi(
  url: string,
  key: string,
  origin: string,
  send: typeof fetch = fetch,
): Promise<Result[]> {
  const [results, report] = collect()
  const base = url.replace(/\/+$/, '')

  type Settings = { external?: Record<string, unknown> }
  let settings: Settings | null = null
  try {
    const res = await send(`${base}/auth/v1/settings`, { headers: { apikey: key } })
    if (res.ok) settings = (await res.json()) as Settings
    report(
      'Supabase accepts the public key',
      res.ok ? 'PASS' : 'FAIL',
      res.ok
        ? 'the address and the key belong together'
        : res.status === 401 || res.status === 403
          ? 'refused: the key is of another project, or was replaced'
          : `answered ${res.status}`,
    )
  } catch (err) {
    report('Supabase accepts the public key', 'FAIL', `could not reach the project (${reason(err)})`)
    return results
  }
  if (!settings) return results
  report(
    'Google sign-in is on in this project',
    settings.external?.google === true ? 'PASS' : 'FAIL',
    settings.external?.google === true ? 'enabled' : 'enable Google under Authentication > Sign In / Providers',
  )
  report(
    `signing in from ${origin} comes back to it`,
    'SKIP',
    `not something a public key can ask. By eye: Authentication > URL Configuration > Redirect URLs must list ${origin}/** (without it, signing in lands on the Site URL instead)`,
  )
  return results
}

// ---- the server's own connection ----

/**
 * Logs in the way the app's server does and looks only at the catalog and at what is refused: who it is, that it is
 * an ordinary role, that it can call every function this branch needs and read no table, and that staging has the
 * columns the branch expects. One harmless read-only function is called to see the whole path work.
 */
export async function checkServerRole(databaseUrl: string, schema: Expected): Promise<Result[]> {
  const [results, report] = collect()
  const target = describeDatabaseUrl(databaseUrl)
  const expected = target.ok ? target.role : ''
  const sql = postgres(databaseUrl, {
    // As the app connects (lib/server/trusted-db.ts): the transaction pooler keeps no prepared statements.
    prepare: false,
    max: 1,
    connect_timeout: 15,
    idle_timeout: 5,
    connection: { application_name: 'lyceo-local-check' },
    onnotice: () => {},
  })
  try {
    let me: { role: string; timeout: string; version: string }
    try {
      ;[me] = await sql<{ role: string; timeout: string; version: string }[]>`
        select current_user as role, current_setting('statement_timeout') as timeout,
               current_setting('server_version') as version`
    } catch (err) {
      const code = reason(err)
      const hint =
        code === '28P01'
          ? 'the database doesn’t know this role with this password: run the SQL the role script wrote (just did? the pooler can take a minute to notice, so try again), or run the script again and then its new SQL'
          : code === '28000'
            ? 'the role does not exist there or may not log in: run the SQL the role script wrote'
            : /tenant or user not found/i.test(String((err as Error).message))
              ? 'the pooler found no such project for that host: copy the host again from Connect > Transaction pooler'
              : /invalid secret format/i.test(String((err as Error).message))
                ? 'the role’s password has passed its "valid until" date: run the role script again, then its SQL'
                : ['ENOTFOUND', 'ETIMEDOUT', 'ECONNREFUSED', 'CONNECT_TIMEOUT'].includes(code)
                  ? 'could not reach the pooler: check the host and the network'
                  : 'could not log in'
      report('the server connection logs in', 'FAIL', `${hint} (${code})`)
      return results
    }
    report(
      'the server connection logs in',
      me.role === expected ? 'PASS' : 'FAIL',
      me.role === expected ? `as ${me.role}, Postgres ${me.version}` : `as ${me.role}, not as ${expected}`,
    )

    const [attrs] = await sql`
      select rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication from pg_roles where rolname = current_user`
    const powers = Object.entries(attrs ?? {})
      .filter(([, on]) => on === true)
      .map(([name]) => name.replace(/^rol/, ''))
    report(
      'it is an ordinary role',
      powers.length ? 'FAIL' : 'PASS',
      powers.length
        ? `it has ${powers.join(', ')}: never run Lyceo with this login`
        : 'no superuser, no bypass of row-level security, creates nothing',
    )
    const groups = (
      await sql<{ name: string }[]>`
        select g.rolname as name from pg_auth_members m join pg_roles g on g.oid = m.roleid
         where m.member = (select oid from pg_roles where rolname = current_user) order by 1`
    ).map((g) => g.name)
    if (LOCAL_ROLE.test(me.role))
      report(
        'it borrows the server role’s rights and no other',
        groups.every((g) => g === SERVER_ROLE) ? 'PASS' : 'FAIL',
        groups.length === 0 ? 'standalone: its own grants on schema private' : `member of ${groups.join(', ')}`,
      )
    report(
      'it has the server’s time limit',
      me.timeout === '5s' ? 'PASS' : 'WARN',
      `statement_timeout is ${me.timeout}`,
    )

    // What this branch calls, against what staging has and what this login may run.
    const fns = await sql<{ name: string; mine: boolean; revisions: string[] }[]>`
      select p.proname as name, bool_or(has_function_privilege(current_user, p.oid, 'execute')) as mine,
             array_agg(coalesce(obj_description(p.oid, 'pg_proc'), '')) as revisions
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' group by 1`
    const there = new Map(fns.map((f) => [f.name, f.mine]))
    const absent = schema.functions.filter((f) => !there.has(f))
    const refused = schema.functions.filter((f) => there.get(f) === false)
    report(
      'staging has the server functions this branch calls',
      absent.length ? 'FAIL' : 'PASS',
      absent.length
        ? `not on staging: ${absent.join(', ')}. A migration is not applied there (the "Staging database" workflow applies them).`
        : `${schema.functions.length} of ${schema.functions.length}`,
    )
    report(
      'this login may call them',
      refused.length ? 'FAIL' : 'PASS',
      refused.length ? `refused: ${refused.join(', ')}. Run the role script's SQL again.` : 'all of them',
    )

    // A migration may only replace grading behaviour. Presence and execute permission cannot distinguish that
    // version from its predecessor. These explicit revision markers live in the catalog, not in student tables.
    if (schema.functionRevisions?.length) {
      const installed = new Map(fns.map((f) => [f.name, f.revisions]))
      const outdated = schema.functionRevisions.filter((f) => !installed.get(f.name)?.includes(f.revision))
      report(
        'staging has the function revisions this branch requires',
        outdated.length ? 'FAIL' : 'PASS',
        outdated.length
          ? `not applied on staging: ${[...new Set(outdated.map((f) => f.migration))].join(', ')} (${outdated.map((f) => f.name).join(', ')})`
          : `${schema.functionRevisions.length} required policy revisions`,
      )
    }

    // Tables and columns, by name, from the catalog (which every role may read). No row is looked at.
    const tables = await sql<{ at: string }[]>`
      select n.nspname || '.' || c.relname as at from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind in ('r', 'p') and n.nspname in ('public', 'private')`
    const columns = await sql<{ at: string }[]>`
      select n.nspname || '.' || c.relname || '.' || a.attname as at
        from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
       where a.attnum > 0 and not a.attisdropped and c.relkind in ('r', 'p') and n.nspname in ('public', 'private')`
    const constraints = await sql<{ at: string }[]>`
      select n.nspname || '.' || c.relname || '.constraint:' || k.conname as at
        from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'private')`
    const present = new Set([...tables, ...columns, ...constraints].map((r) => r.at))
    const lacking = schema.relations.filter((r) => !present.has(schemaObjectName(r)))
    const behind = [...new Set(lacking.map((r) => r.migration))].sort()
    report(
      'staging has the tables and columns this branch reads',
      behind.length ? 'FAIL' : 'PASS',
      behind.length
        ? `not applied on staging: ${behind.join(', ')} (no ${lacking
            .slice(0, 3)
            .map(schemaObjectName)
            .join(', ')}${lacking.length > 3 ? ', …' : ''})`
        : `${schema.relations.length} schema objects, through ${
            schema.relations
              .map((r) => r.migration)
              .sort()
              .at(-1) ?? 'no migration'
          }`,
    )

    // It must be refused everything else. Each of these asks for one row and expects "permission denied".
    const leaks: string[] = []
    for (const table of ['private.ai_usage', 'private.item_keys', 'public.users', 'public.materials', 'auth.users']) {
      const code = await sql.unsafe(`select 1 from ${table} limit 1`).then(
        () => 'readable',
        (e) => reason(e),
      )
      // 42501 is "permission denied". A table that isn't there (42P01) can't be read either, and is reported above.
      if (code !== '42501' && code !== '42P01') leaks.push(`${table} (${code})`)
    }
    report(
      'it cannot read a table',
      leaks.length ? 'FAIL' : 'PASS',
      leaks.length
        ? `not refused: ${leaks.join(', ')}`
        : 'refused on usage records, answer keys, students, materials and accounts',
    )

    const ran = await sql`select count(*)::int as n from private.account_deletions_pending(1)`.then(
      () => null,
      (e) => reason(e),
    )
    report(
      'a server function runs end to end',
      ran ? 'FAIL' : 'PASS',
      ran ? `private.account_deletions_pending failed (${ran})` : 'private.account_deletions_pending, which only reads',
    )
  } catch (err) {
    report('the server connection', 'FAIL', `stopped (${reason(err)})`)
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {})
  }
  return results
}

// ---- the private bucket ----

export type Bucket = { bucket: string; endpoint: string; accessKeyId: string; secretAccessKey: string }

/**
 * With this machine's own token: can it list the bucket, which is all that reading needs, and does the bucket let a
 * browser on `origin` upload to it. With `tryWrite` it also finds out whether the token may write, the only way a
 * token can be asked: it requests the deletion of a name that doesn't exist, which changes nothing and is refused to
 * a read-only token. Uses the app's own client settings, so what passes here is what the app does.
 */
export async function checkBucket(target: Bucket, origin: string, tryWrite = false): Promise<Result[]> {
  const [results, report] = collect()
  const { DeleteObjectCommand, ListObjectsV2Command, PutObjectCommand } = await import('@aws-sdk/client-s3')
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner')
  const materials = await import('../../app/lib/server/materials')
  const s3 = materials.r2Client(target.endpoint, target.accessKeyId, target.secretAccessKey)
  const why = (err: unknown) => {
    const e = err as { name?: string; $metadata?: { httpStatusCode?: number } }
    const name = e?.name ?? 'error'
    if (name === 'InvalidAccessKeyId' || name === 'SignatureDoesNotMatch' || name === 'Unauthorized')
      return 'the key id or the secret is not what Cloudflare issued (were they swapped, or cut short?)'
    if (name === 'AccessDenied' || e?.$metadata?.httpStatusCode === 403)
      return 'refused: the token is not allowed on this bucket'
    if (name === 'NoSuchBucket' || e?.$metadata?.httpStatusCode === 404)
      return 'no bucket of that name at this endpoint'
    // No answer at all: the endpoint is wrong or out of reach.
    if (!e?.$metadata?.httpStatusCode)
      return `could not reach the endpoint (${reason(err)}): check LYCEO_MATERIALS_R2_ENDPOINT and the network`
    return `failed (${name})`
  }

  try {
    await s3.send(new ListObjectsV2Command({ Bucket: target.bucket, MaxKeys: 1 }))
    report('the bucket token reads the staging bucket', 'PASS', `"${target.bucket}"`)
  } catch (err) {
    report('the bucket token reads the staging bucket', 'FAIL', why(err))
    return results
  }
  const uploads = 'adding or deleting a lecture from this machine'
  if (!tryWrite)
    report(
      'whether the bucket token may also write',
      'SKIP',
      `not tried. Only ${uploads} needs it. To find out, add --can-write: it asks the bucket to delete a name that doesn't exist.`,
    )
  else
    try {
      const nothing = `local-check/${Date.now().toString(36)}-does-not-exist`
      await s3.send(new DeleteObjectCommand({ Bucket: target.bucket, Key: nothing }))
      report('whether the bucket token may also write', 'PASS', `Object Read & Write: ${uploads} will work`)
    } catch (err) {
      const e = err as { name?: string; $metadata?: { httpStatusCode?: number } }
      if (e?.name === 'AccessDenied' || e?.$metadata?.httpStatusCode === 403)
        report(
          'whether the bucket token may also write',
          'WARN',
          `read only: everything shows, and ${uploads} will fail (a deletion stops before anything is deleted)`,
        )
      else report('whether the bucket token may also write', 'FAIL', why(err))
    }

  // The browser sends files straight to the bucket, so the bucket has to accept this origin. Only uploads need it.
  try {
    const signed = await getSignedUrl(
      s3,
      new PutObjectCommand({
        Bucket: target.bucket,
        Key: 'local-check/preflight',
        ContentType: 'application/pdf',
        ContentLength: 1,
      }),
      { expiresIn: 60, signableHeaders: new Set(['content-type', 'content-length']) },
    )
    const res = await fetch(signed, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'content-type',
      },
    })
    const allowed = res.headers.get('access-control-allow-origin')
    const ok = allowed === origin || allowed === '*'
    report(
      `uploads from ${origin} are accepted by the bucket`,
      ok ? 'PASS' : 'WARN',
      ok
        ? 'its CORS policy lists this origin'
        : `its CORS policy doesn't list ${origin}: everything shows, but adding a file from here will fail until it is added (R2 > the bucket > Settings > CORS policy)`,
    )
  } catch (err) {
    report(`uploads from ${origin} are accepted by the bucket`, 'SKIP', `could not be checked (${reason(err)})`)
  }
  return results
}
