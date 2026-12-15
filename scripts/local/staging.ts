// What a developer's own machine needs to run Lyceo against STAGING: which variable comes from where, how the
// machine's .env.local is brought in line with the Preview environment without losing the keys it already holds, and
// what can be checked about the result without touching the network. Everything here is pure and never returns a
// secret: results name variables and say what is wrong with them, and show only what is public anyway (a project
// ref, a bucket's name, a host).
import { assignment, entriesOf, rawAssignment, valuesOf, withAssignment, without } from './env-file'
import { LOCAL_ROLE, POOLER_HOST, PROJECT_REF, SERVER_ROLE } from './role'

// ---- every variable the app reads, and where a local copy gets it ----

export type Origin =
  /** Which staging project and bucket this machine talks to. Taken from the Preview environment, as a whole. */
  | 'staging'
  /** Credentials made for this machine alone. Never copied from anywhere, Preview included. */
  | 'own'
  /** How Lyceo behaves (models, who the learning loop is open to). Preview's value where it has one. */
  | 'settings'
  /** The developer's own keys for other services. Kept; taken from Preview only where this machine has none. */
  | 'credential'
  /** Only means something on this machine. */
  | 'local'

type Variable = { origin: Origin; unit?: string }

export const VARIABLES: Record<string, Variable> = {
  NEXT_PUBLIC_SUPABASE_URL: { origin: 'staging', unit: 'the Supabase project' },
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: { origin: 'staging', unit: 'the Supabase project' },
  NEXT_PUBLIC_SUPABASE_ANON_KEY: { origin: 'staging', unit: 'the Supabase project' },
  LYCEO_MATERIALS_BUCKET: { origin: 'staging', unit: 'the materials bucket' },
  LYCEO_MATERIALS_R2_ENDPOINT: { origin: 'staging', unit: 'the materials bucket' },

  LYCEO_SERVER_DATABASE_URL: { origin: 'own' },
  LYCEO_MATERIALS_R2_ACCESS_KEY_ID: { origin: 'own' },
  LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY: { origin: 'own' },

  LYCEO_AI_ROUTING: { origin: 'settings' },
  LYCEO_AI_FALLBACK: { origin: 'settings' },
  LYCEO_FIGURES: { origin: 'settings' },
  LYCEO_ADAPTIVE: { origin: 'settings' },
  LYCEO_LOOP: { origin: 'settings' },
  LYCEO_KNOWLEDGE_TREE: { origin: 'settings' },
  LYCEO_GROUP_STUDY: { origin: 'settings' },
  LYCEO_TREE_CINEMATIC: { origin: 'settings' },
  LYCEO_LESSON_CACHE: { origin: 'settings' },
  LYCEO_MODEL: { origin: 'settings' },
  LYCEO_MODEL_LESSON: { origin: 'settings' },
  LYCEO_MODEL_EXPLANATION: { origin: 'settings' },
  LYCEO_MODEL_ASK: { origin: 'settings' },
  LYCEO_MODEL_ASK_ESCALATION: { origin: 'settings' },
  LYCEO_MODEL_SKILL_MAP: { origin: 'settings' },
  LYCEO_MODEL_SKILL_MAP_ESCALATION: { origin: 'settings' },
  LYCEO_GRADE_MODEL: { origin: 'settings' },
  LYCEO_LEARNING_LOOP_EMAILS: { origin: 'settings' },
  LYCEO_USAGE_LOG: { origin: 'settings' },
  ELEVENLABS_VOICE_ID: { origin: 'settings' },
  ELEVENLABS_MODEL_ID: { origin: 'settings' },

  ANTHROPIC_API_KEY: { origin: 'credential' },
  OPENAI_API_KEY: { origin: 'credential' },
  ELEVENLABS_API_KEY: { origin: 'credential' },
  UPLOADTHING_TOKEN: { origin: 'credential' },
  LYCEO_TTS_SECRET: { origin: 'credential' },
  // The audio cache: its keys only open its own bucket, so the four travel together.
  CLOUDFLARE_R2_ENDPOINT: { origin: 'credential', unit: 'the audio cache' },
  CLOUDFLARE_R2_BUCKET: { origin: 'credential', unit: 'the audio cache' },
  CLOUDFLARE_R2_ACCESS_KEY_ID: { origin: 'credential', unit: 'the audio cache' },
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: { origin: 'credential', unit: 'the audio cache' },
  // Google Calendar: tokens already stored on staging were sealed with Preview's CALENDAR_TOKEN_KEY. A different key
  // here couldn't read them, and a connection made from here couldn't be read there. All three or none.
  GOOGLE_CALENDAR_CLIENT_ID: { origin: 'credential', unit: 'Google Calendar' },
  GOOGLE_CALENDAR_CLIENT_SECRET: { origin: 'credential', unit: 'Google Calendar' },
  CALENDAR_TOKEN_KEY: { origin: 'credential', unit: 'Google Calendar' },

  LYCEO_DEV_GALLERY: { origin: 'local' },
}

/**
 * Variables Vercel sets for its own deployments. `vercel env pull` writes some of them into the file, and a local
 * server must not have them: with VERCEL_ENV=preview, Lyceo would send Google Calendar back to the branch's address
 * instead of localhost.
 */
export const isSystem = (key: string) => /^(?:VERCEL|VERCEL_.+|TURBO_.+|NX_.+)$/.test(key)

const has = (map: Map<string, string>, key: string) => (map.get(key) ?? '').trim() !== ''
const unitOf = (unit: string) =>
  Object.entries(VARIABLES)
    .filter(([, v]) => v.unit === unit)
    .map(([k]) => k)

// ---- bringing .env.local in line with Preview ----

export type Step = {
  key: string
  /**
   * take: Preview's value is written. keep: the local assignment stays as it is. drop: the local one is removed.
   * missing: needed, and neither file has it. skip: nothing is done, and the reason says why.
   */
  action: 'take' | 'keep' | 'drop' | 'missing' | 'skip'
  why: string
  /** For take: the name the value has in the Preview file, where that is another name. */
  source?: string
}

/** What happens to each variable, by name. Says nothing about any value beyond whether the two files agree. */
export function planMerge(localText: string, previewText: string): Step[] {
  const local = valuesOf(localText)
  const preview = valuesOf(previewText)
  const steps: Step[] = []
  const keys = [...new Set([...Object.keys(VARIABLES), ...local.keys(), ...preview.keys()])]
  // A deployment with no endpoint of its own for the materials uses the audio cache's (lib/server/materials.ts).
  const sourceOf = (key: string) =>
    key === 'LYCEO_MATERIALS_R2_ENDPOINT' && !has(preview, key) && has(preview, 'CLOUDFLARE_R2_ENDPOINT')
      ? 'CLOUDFLARE_R2_ENDPOINT'
      : key

  for (const key of keys) {
    const source = sourceOf(key)
    const here = has(local, key)
    const there = has(preview, source)
    const same = here && there && local.get(key) === preview.get(source)
    const add = (action: Step['action'], why: string) =>
      steps.push({ key, action, why, ...(action === 'take' && source !== key ? { source } : {}) })

    if (isSystem(key)) {
      if (local.has(key)) add('drop', 'set by Vercel for its own deployments; a local server must not have it')
      else add('skip', 'set by Vercel for its own deployments')
      continue
    }
    const variable = VARIABLES[key]
    if (!variable) {
      if (local.has(key)) add('keep', 'not read by Lyceo on this branch; left as it is')
      else add('skip', 'not read by Lyceo on this branch')
      continue
    }
    const unit = variable.unit ? unitOf(variable.unit) : [key]

    if (variable.origin === 'staging') {
      // The unit is Preview's or it is nothing: half of one project and half of another is the fault to avoid.
      if (there) add(same ? 'keep' : 'take', same ? 'already Preview’s' : `${variable.unit}, from Preview`)
      else if (preview.has(key) && !key.startsWith('NEXT_PUBLIC_')) {
        // Set in Preview, and empty in the file: a value Vercel keeps to itself. (A public one is never that.)
        if (here) add('keep', 'Preview has one that Vercel doesn’t show; make sure this is the same')
        else add('missing', `Preview has one that Vercel doesn’t show: store it with npm run local:env -- set ${key}`)
      } else if (unit.some((k) => has(preview, sourceOf(k)))) {
        if (local.has(key)) add('drop', `Preview doesn’t set it, so it belonged to another setup of ${variable.unit}`)
      } else if (here) add('keep', `Preview doesn’t say which is ${variable.unit}; check what this one points at`)
      else if (key === unit[0] && unit.every((k) => !has(local, k)))
        add('missing', `neither file says which is ${variable.unit}`)
    } else if (variable.origin === 'own') {
      if (here) add('keep', 'this machine’s own credential')
      else
        add(
          'missing',
          there ? 'made for this machine; Preview’s is not copied to a laptop' : 'made for this machine, never copied',
        )
    } else if (variable.origin === 'settings') {
      if (there) add(same ? 'keep' : 'take', same ? 'same as Preview' : 'Preview’s setting')
      else if (here) add('keep', 'Preview doesn’t set it; this machine’s value stays')
    } else if (variable.origin === 'credential') {
      if (here)
        add(
          'keep',
          `${variable.unit ? `${variable.unit}, this machine’s own` : 'this machine’s own key'}${same ? ' (Preview has the same)' : ''}`,
        )
      else if (unit.some((k) => has(local, k))) {
        // Part of a set this machine already holds: never completed with pieces of another.
        add('skip', `this machine has its own ${variable.unit}, without this part; Preview’s is not mixed in`)
      } else if (unit.every((k) => has(preview, k)))
        add(
          'take',
          variable.unit
            ? `${variable.unit}, from Preview (this machine had none)`
            : 'from Preview; this machine had none',
        )
      else if (there)
        add('skip', `Preview shows only part of ${variable.unit} (Vercel hides secrets), so none of it is copied`)
      else add('skip', 'not set here, and Preview shows none')
    } else if (local.has(key)) add('keep', 'only for this machine')
  }
  return steps
}

/** The local file after the plan: Preview's assignments copied as they are written there, dropped ones removed. */
export function applyMerge(localText: string, previewText: string, steps: Step[]): string {
  const preview = valuesOf(previewText)
  let out = without(
    localText,
    steps.filter((s) => s.action === 'drop').map((s) => s.key),
  )
  for (const step of steps.filter((s) => s.action === 'take')) {
    const line = step.source
      ? assignment(step.key, preview.get(step.source) ?? '')
      : rawAssignment(previewText, step.key)
    if (line) out = withAssignment(out, step.key, line, 'Staging, from the Preview environment')
  }
  return out
}

// ---- reading what the variables point at ----

/** The project a Supabase address belongs to: https://<ref>.supabase.co. Null for anything else. */
export function refOfSupabaseUrl(url: string | undefined): string | null {
  try {
    const u = new URL(url ?? '')
    const ref = u.hostname.match(/^([a-z0-9]{20})\.supabase\.(?:co|in)$/)?.[1]
    return u.protocol === 'https:' && ref ? ref : null
  } catch {
    return null
  }
}

export type PublicKey =
  | { kind: 'publishable' }
  /** A key of the new kind that is not publishable: it belongs on a server and nowhere in this app. */
  | { kind: 'server' }
  /** The legacy key: a token that names its project and its role. */
  | { kind: 'legacy'; ref: string | null; role: string | null }
  | { kind: 'unknown' }

/** What kind of key this is, from its shape alone. A legacy key says which project it belongs to; a new one doesn't. */
export function describePublicKey(key: string | undefined): PublicKey {
  const value = (key ?? '').trim()
  if (value.startsWith('sb_publishable_')) return { kind: 'publishable' }
  // Supabase's new keys all start with sb_. One that isn't publishable is a server key, whatever comes next.
  if (value.startsWith('sb_')) return { kind: 'server' }
  const parts = value.split('.')
  if (parts.length === 3) {
    try {
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
      return {
        kind: 'legacy',
        ref: typeof claims.ref === 'string' ? claims.ref : null,
        role: typeof claims.role === 'string' ? claims.role : null,
      }
    } catch {
      return { kind: 'unknown' }
    }
  }
  return { kind: 'unknown' }
}

export type Database =
  | { ok: false; problem: string }
  | { ok: true; role: string; ref: string | null; host: string; port: number; pooler: boolean; ssl: boolean }

/** Who a connection string logs in as and to which project, without its password. */
export function describeDatabaseUrl(url: string | undefined): Database {
  let u: URL
  try {
    u = new URL(url ?? '')
  } catch {
    return { ok: false, problem: 'not a connection string' }
  }
  if (!/^postgres(?:ql)?:$/.test(u.protocol)) return { ok: false, problem: 'not a postgresql:// connection string' }
  if (!u.password) return { ok: false, problem: 'has no password' }
  const user = decodeURIComponent(u.username)
  const pooled = user.match(/^([a-z_][a-z0-9_]*)\.([a-z0-9]{20})$/)
  const direct = u.hostname.match(/^db\.([a-z0-9]{20})\.supabase\.co$/)?.[1]
  return {
    ok: true,
    role: pooled?.[1] ?? user,
    ref: pooled?.[2] ?? direct ?? null,
    host: u.hostname,
    port: Number(u.port || 5432),
    pooler: POOLER_HOST.test(u.hostname),
    ssl: ['require', 'verify-ca', 'verify-full'].includes(u.searchParams.get('sslmode') ?? ''),
  }
}

// ---- what can be said without the network ----

export type Result = { check: string; result: 'PASS' | 'FAIL' | 'WARN' | 'SKIP'; detail: string }
type Env = Record<string, string | undefined>
const set = (env: Env, key: string) => (env[key] ?? '').trim() !== ''

/** What the app itself asks for before it shows the learning environment (lib/server/learning-data.ts). */
export function learningLoopNeeds(env: Env): string[] {
  return [
    !set(env, 'LYCEO_SERVER_DATABASE_URL') && 'LYCEO_SERVER_DATABASE_URL',
    !set(env, 'LYCEO_MATERIALS_BUCKET') && 'LYCEO_MATERIALS_BUCKET',
    !set(env, 'LYCEO_MATERIALS_R2_ENDPOINT') && !set(env, 'CLOUDFLARE_R2_ENDPOINT') && 'LYCEO_MATERIALS_R2_ENDPOINT',
    !set(env, 'LYCEO_MATERIALS_R2_ACCESS_KEY_ID') && 'LYCEO_MATERIALS_R2_ACCESS_KEY_ID',
    !set(env, 'LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY') && 'LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY',
  ].filter((m): m is string => Boolean(m))
}

export type Expectations = {
  /** The staging project, as read from the Supabase dashboard or from the Preview where the lectures are. */
  ref?: string
  productionRef?: string
  /** The Preview environment's file, to hold this machine to the same project and bucket. */
  previewText?: string
}

export function staticChecks(env: Env, expect: Expectations = {}): Result[] {
  const results: Result[] = []
  const report = (check: string, result: Result['result'], detail: string) => results.push({ check, result, detail })

  // Nothing that makes the app believe it is a Vercel deployment (a shell's own VERCEL_TOKEN and the like are fine).
  const system = ['VERCEL', 'VERCEL_ENV', 'VERCEL_BRANCH_URL'].filter((k) => set(env, k))
  report(
    'not posing as a Vercel deployment',
    system.length ? 'FAIL' : 'PASS',
    system.length
      ? `remove ${system.join(', ')} (npm run local:env -- merge does)`
      : 'none of Vercel’s deployment variables is set',
  )

  // The public side: the address and the key the browser and the server-as-student both use.
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const publicRef = refOfSupabaseUrl(url)
  report(
    'Supabase address',
    publicRef ? 'PASS' : 'FAIL',
    publicRef
      ? `project ${publicRef}`
      : url
        ? 'NEXT_PUBLIC_SUPABASE_URL is not https://<ref>.supabase.co'
        : 'NEXT_PUBLIC_SUPABASE_URL is not set',
  )
  // The same order the app reads them in (lib/supabase.ts, lib/server/auth.ts).
  const keyName = set(env, 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
    ? 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
    : 'NEXT_PUBLIC_SUPABASE_ANON_KEY'
  const key = describePublicKey(env[keyName])
  if (!set(env, keyName))
    report('Supabase public key', 'FAIL', 'neither the publishable key nor the legacy anon key is set')
  else if (key.kind === 'publishable') report('Supabase public key', 'PASS', `${keyName}, a publishable key`)
  else if (key.kind === 'server')
    report(
      'Supabase public key',
      'FAIL',
      `${keyName} holds a server key, which the browser would receive. Remove it and revoke that key.`,
    )
  else if (key.kind === 'legacy' && key.role !== 'anon')
    report(
      'Supabase public key',
      'FAIL',
      `${keyName} is not a public key (its role is "${key.role}"), and the browser would receive it. Remove it.`,
    )
  else if (key.kind === 'legacy' && key.ref !== publicRef)
    report(
      'Supabase public key',
      'FAIL',
      `${keyName} belongs to project ${key.ref}, not to ${publicRef ?? 'the address above'}`,
    )
  else if (key.kind === 'legacy') report('Supabase public key', 'PASS', `${keyName}, the legacy anon key of ${key.ref}`)
  else report('Supabase public key', 'WARN', `${keyName} has a shape this check doesn't know; --live will try it`)
  // A legacy key left behind from another project is harmless only while a publishable key hides it.
  const leftover = describePublicKey(env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  if (keyName !== 'NEXT_PUBLIC_SUPABASE_ANON_KEY' && leftover.kind === 'legacy' && leftover.ref !== publicRef)
    report(
      'no key of another project',
      'WARN',
      `NEXT_PUBLIC_SUPABASE_ANON_KEY belongs to project ${leftover.ref}; unused while the publishable key is set, better removed`,
    )

  // The private side: the server's own connection.
  const db = describeDatabaseUrl(env.LYCEO_SERVER_DATABASE_URL)
  if (!set(env, 'LYCEO_SERVER_DATABASE_URL'))
    report('server connection', 'FAIL', 'LYCEO_SERVER_DATABASE_URL is not set')
  else if (!db.ok) report('server connection', 'FAIL', `LYCEO_SERVER_DATABASE_URL: ${db.problem}`)
  else {
    const where = `${db.role} at ${db.host}:${db.port}`
    if (LOCAL_ROLE.test(db.role)) report('server connection', 'PASS', `${where}, this machine's own login`)
    else if (db.role === SERVER_ROLE)
      report(
        'server connection',
        'WARN',
        `${where}: the deployments' login. A machine of one's own should use lyceo_local.`,
      )
    else
      report(
        'server connection',
        'FAIL',
        `logs in as ${db.role}. Lyceo's server must be lyceo_local here, never an owner of the database.`,
      )
    report(
      'server connection goes through the pooler, encrypted',
      db.pooler && db.ssl && [6543, 5432].includes(db.port) ? 'PASS' : 'WARN',
      db.pooler
        ? db.ssl
          ? `port ${db.port}`
          : 'add ?sslmode=require'
        : 'expected <…>.pooler.supabase.com (Connect > Transaction pooler)',
    )
  }

  // One project on both sides, and the one that was meant.
  const privateRef = db.ok ? db.ref : null
  if (publicRef && privateRef)
    report(
      'public and private connections reach the same project',
      publicRef === privateRef ? 'PASS' : 'FAIL',
      publicRef === privateRef
        ? `both are ${publicRef}`
        : `the public address is ${publicRef}, the server connection is ${privateRef}`,
    )
  else
    report('public and private connections reach the same project', 'FAIL', 'one of the two could not be read (above)')
  if (expect.ref)
    report(
      'it is the project you named',
      PROJECT_REF.test(expect.ref) && publicRef === expect.ref && privateRef === expect.ref ? 'PASS' : 'FAIL',
      publicRef === expect.ref && privateRef === expect.ref
        ? expect.ref
        : `you named ${expect.ref}; found ${publicRef} and ${privateRef}`,
    )
  if (expect.productionRef) {
    const prod = [publicRef, privateRef].includes(expect.productionRef)
    report(
      'it is not production',
      prod ? 'FAIL' : 'PASS',
      prod ? 'THIS IS THE PRODUCTION PROJECT. Stop.' : 'differs from the production ref',
    )
  } else report('it is not production', 'SKIP', 'pass --production-ref <ref> to compare')

  // The private bucket.
  const endpoint = (env.LYCEO_MATERIALS_R2_ENDPOINT || env.CLOUDFLARE_R2_ENDPOINT || '').trim()
  const bucket = env.LYCEO_MATERIALS_BUCKET?.trim()
  const r2 = /^https:\/\/[0-9a-f]{32}(?:\.(?:eu|us|fedramp))?\.r2\.cloudflarestorage\.com\/?$/.test(endpoint)
  report(
    'materials bucket',
    bucket && r2 ? 'PASS' : bucket && endpoint ? 'WARN' : 'FAIL',
    bucket && r2
      ? `"${bucket}" on R2`
      : bucket && endpoint
        ? `"${bucket}", at an address that is not https://<account>.r2.cloudflarestorage.com`
        : `set ${[!bucket && 'LYCEO_MATERIALS_BUCKET', !endpoint && 'LYCEO_MATERIALS_R2_ENDPOINT'].filter(Boolean).join(' and ')}`,
  )
  const id = env.LYCEO_MATERIALS_R2_ACCESS_KEY_ID?.trim() ?? ''
  const secret = env.LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY?.trim() ?? ''
  if (!id || !secret)
    report(
      'materials bucket credentials',
      'FAIL',
      `set ${[!id && 'LYCEO_MATERIALS_R2_ACCESS_KEY_ID', !secret && 'LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY'].filter(Boolean).join(' and ')}`,
    )
  else if (/^[0-9a-f]{32}$/.test(id) && /^[0-9a-f]{64}$/.test(secret))
    report('materials bucket credentials', 'PASS', 'an R2 token (32 and 64 characters)')
  else
    report(
      'materials bucket credentials',
      'WARN',
      'set, but not shaped like an R2 token (32 and 64 hex characters): were the two fields swapped?',
    )
  if (id && id === env.CLOUDFLARE_R2_ACCESS_KEY_ID?.trim())
    report(
      'materials bucket credentials are its own',
      'WARN',
      'the same token as the audio cache; a token limited to the staging bucket is safer',
    )

  // Same staging as Preview, by what each side ends up using.
  if (expect.previewText !== undefined) {
    const preview = Object.fromEntries(valuesOf(expect.previewText)) as Env
    const used: [string, (e: Env) => string][] = [
      ['the Supabase address', (e) => (e.NEXT_PUBLIC_SUPABASE_URL ?? '').trim()],
      [
        'the public key',
        (e) => (e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || e.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim(),
      ],
      ['the materials bucket', (e) => (e.LYCEO_MATERIALS_BUCKET ?? '').trim()],
      [
        'the bucket’s endpoint',
        (e) => (e.LYCEO_MATERIALS_R2_ENDPOINT || e.CLOUDFLARE_R2_ENDPOINT || '').trim().replace(/\/+$/, ''),
      ],
    ]
    const unknown = used.filter(([, of]) => !of(preview)).map(([name]) => name)
    const differs = used.filter(([, of]) => of(preview) && of(preview) !== of(env)).map(([name]) => name)
    report(
      'same project and bucket as the Preview environment',
      differs.length ? 'FAIL' : unknown.length ? 'WARN' : 'PASS',
      differs.length
        ? `${differs.join(', ')} differ from Preview (npm run local:env -- merge shows what would change)`
        : unknown.length
          ? `the Preview file doesn’t say ${unknown.join(', ')}; the rest matches`
          : 'the address, the public key, the bucket and its endpoint match',
    )
    const calendarKey = (preview.CALENDAR_TOKEN_KEY ?? '').trim()
    if (set(env, 'CALENDAR_TOKEN_KEY') && calendarKey && calendarKey !== env.CALENDAR_TOKEN_KEY!.trim())
      report(
        'Google Calendar uses staging’s own key',
        'FAIL',
        'CALENDAR_TOKEN_KEY is not Preview’s: connections stored on staging can’t be read with it. Remove the three Calendar variables here, or take Preview’s.',
      )
  }

  // What the app will decide.
  const needs = learningLoopNeeds(env)
  report(
    'the learning environment is on (My Academy, lectures)',
    needs.length ? 'FAIL' : 'PASS',
    needs.length ? `still missing: ${needs.join(', ')}` : 'everything learningLoopEnabled() asks for is set',
  )
  if (set(env, 'LYCEO_LEARNING_LOOP_EMAILS'))
    report(
      'the learning environment is open to you',
      'WARN',
      'LYCEO_LEARNING_LOOP_EMAILS limits it: your email must be in that list',
    )

  // Google Calendar: all three or none.
  const calendar = unitOf('Google Calendar')
  const some = calendar.filter((k) => set(env, k))
  if (some.length && some.length < calendar.length)
    report('Google Calendar', 'PASS', `off here (only ${some.join(', ')} set), which is the safe state for a laptop`)
  else if (some.length)
    report(
      'Google Calendar',
      'WARN',
      'configured. It reads and refreshes the connection stored on staging, so the three variables must be Preview’s own; connecting from here also needs this address among the Google client’s redirect URIs',
    )
  else report('Google Calendar', 'PASS', 'off here, which is the safe state for a laptop')
  return results
}

/** The names a file sets twice: the last one wins, which is rarely what its author believes. */
export function duplicates(text: string): string[] {
  const seen = new Map<string, number>()
  for (const e of entriesOf(text)) seen.set(e.key, (seen.get(e.key) ?? 0) + 1)
  return [...seen].filter(([, n]) => n > 1).map(([k]) => k)
}

// ---- what staging must have for this branch (looked for in its catalog by --live, never in a table) ----

export type Expected = {
  /** The functions in schema private that the migrations grant to the server role: everything the app's server calls. */
  functions: string[]
  /** The tables, columns and named constraints added by the migrations, each with the migration that brings it. */
  relations: { migration: string; schema: string; table: string; column?: string; constraint?: string }[]
  /** Explicit policy revisions: replacing a function need not add any table or column. */
  functionRevisions?: { migration: string; name: string; revision: string }[]
}

export function schemaObjectName(r: Expected['relations'][number]) {
  return [r.schema, r.table, r.constraint ? 'constraint:' + r.constraint : r.column].filter(Boolean).join('.')
}

/** SQL without what only looks like statements: function bodies and comments. */
const statementsOf = (text: string) =>
  text
    .replace(/\$([a-z_]*)\$[\s\S]*?\$\1\$/gi, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(';')
    .map((statement) => statement.trim())

const NAME = '([a-z_][a-z0-9_]*)'
const QUALIFIED = `${NAME}\\.${NAME}`

/**
 * What a database has once these migrations are applied, as far as it can be read from them without running them:
 * enough to tell which migration a staging database is missing. Read in order, so a later drop takes back an earlier
 * create. tests/db checks it against a real database built from the same files.
 */
export function expectedOnStaging(migrations: { name: string; text: string }[]): Expected {
  const functions = new Set<string>()
  const relations = new Map<string, Expected['relations'][number]>()
  const revisions = new Map<string, NonNullable<Expected['functionRevisions']>[number]>()
  const forget = (schema: string, table: string, column?: string) => {
    for (const [at, r] of relations)
      if (r.schema === schema && r.table === table && (column === undefined || r.column === column))
        relations.delete(at)
  }
  for (const { name, text } of [...migrations].sort((x, y) => x.name.localeCompare(y.name))) {
    for (const statement of statementsOf(text)) {
      let m: RegExpExecArray | null
      if ((m = new RegExp(`^create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${QUALIFIED}\\b`, 'i').exec(statement)))
        relations.set(`${m[1]}.${m[2]}`, { migration: name, schema: m[1], table: m[2] })
      else if ((m = new RegExp(`^drop\\s+table\\s+(?:if\\s+exists\\s+)?${QUALIFIED}\\b`, 'i').exec(statement)))
        forget(m[1], m[2])
      else if (
        (m = new RegExp(`^alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${QUALIFIED}\\s+([\\s\\S]+)$`, 'i').exec(
          statement,
        ))
      ) {
        const [, schema, table, body] = m
        // A rename can't be followed from here, so nothing more is claimed about that table.
        if (/\brename\b/i.test(body)) forget(schema, table)
        for (const c of body.matchAll(new RegExp(`\\badd\\s+column\\s+(?:if\\s+not\\s+exists\\s+)?${NAME}\\b`, 'gi')))
          relations.set(`${schema}.${table}.${c[1]}`, { migration: name, schema, table, column: c[1] })
        for (const c of body.matchAll(new RegExp(`\\bdrop\\s+column\\s+(?:if\\s+exists\\s+)?${NAME}\\b`, 'gi')))
          forget(schema, table, c[1])
        for (const c of body.matchAll(/\b(add|drop)\s+constraint\s+(?:if\s+exists\s+)?([a-z_][a-z0-9_]*)/gi)) {
          const relation = { schema, table, constraint: c[2], migration: name }
          const key = schemaObjectName(relation)
          if (c[1].toLowerCase() === 'add') relations.set(key, relation)
          else relations.delete(key)
        }
      } else if ((m = /^grant\s+execute\s+on\s+function\s+([\s\S]+?)\s+to\s+([\s\S]+)$/i.exec(statement))) {
        if (new RegExp(`\\b${SERVER_ROLE}\\b`).test(m[2]))
          for (const f of m[1].matchAll(/\bprivate\.([a-z_][a-z0-9_]*)\s*\(/gi)) functions.add(f[1])
      } else if ((m = /^revoke\s+[\s\S]*?\bon\s+function\s+([\s\S]+?)\s+from\s+([\s\S]+)$/i.exec(statement))) {
        if (new RegExp(`\\b${SERVER_ROLE}\\b`).test(m[2]))
          for (const f of m[1].matchAll(/\bprivate\.([a-z_][a-z0-9_]*)\s*\(/gi)) functions.delete(f[1])
      } else if ((m = /^drop\s+function\s+(?:if\s+exists\s+)?private\.([a-z_][a-z0-9_]*)\b/i.exec(statement))) {
        functions.delete(m[1])
        revisions.delete(m[1])
      } else if ((m = /^comment\s+on\s+function\s+private\.([a-z_][a-z0-9_]*)\s*\([\s\S]*?\)\s+is\s+(?:'(lyceo:[a-z0-9_-]+)'|(null))$/i.exec(statement))) {
        if (m[3]) revisions.delete(m[1])
        else revisions.set(m[1], { migration: name, name: m[1], revision: m[2] })
      }
    }
  }
  return { functions: [...functions].sort(), relations: [...relations.values()], functionRevisions: [...revisions.values()] }
}
