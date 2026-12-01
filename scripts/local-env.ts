// A developer's own machine against STAGING: bringing .env.local in line with the Preview environment, storing a
// secret without it crossing the screen or the shell's history, and checking the result.
//
//   npm run local:env -- merge --from <file pulled from Vercel> [--into .env.local] [--write]
//   npm run local:env -- set <NAME> [--into .env.local]
//   npm run local:env -- check [--live [--can-write]] [--ref <staging ref>] [--production-ref <ref>] [--from <pulled file>]
//
// merge   Shows, by name, what would happen to every variable, and does it with --write (after saving a copy of the
//         file). Which staging project and bucket to use comes from Preview. The keys this machine already holds
//         stay. Credentials that must be this machine's own (the server's database login, the bucket token) are
//         never copied: scripts/db/local-role.ts makes the first, `set` stores the second. Variables Vercel sets for
//         its own deployments are removed.
// set     Asks for a value without showing it and stores it under NAME.
// check   Reads the files the way `next dev` will and says what is wrong, variable by variable. With --live it also
//         asks staging: Supabase's public auth settings, the server's login and what it may do, the bucket. Those
//         requests only read. --can-write adds the one that doesn't, to learn whether the bucket token may write:
//         the bucket is asked to delete a name that doesn't exist, which changes nothing.
//
// None of the three prints a value. Staging only: nothing here is given a way to reach production, and check fails
// on it when told its ref (--production-ref, or PRODUCTION_SUPABASE_REF).
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { loadEnvConfig } from '@next/env'
import { assignment, valuesOf, withAssignment } from './local/env-file'
import { backup, hidden, readText, writePrivate } from './local/files'
import { PROJECT_REF } from './local/role'
import {
  applyMerge,
  describeDatabaseUrl,
  duplicates,
  expectedOnStaging,
  planMerge,
  refOfSupabaseUrl,
  staticChecks,
  VARIABLES,
  type Result,
  type Step,
} from './local/staging'

const ROOT = resolve(import.meta.dirname, '..')
const argv = process.argv.slice(2)
const flag = (name: string) => argv.includes(`--${name}`)
const option = (name: string) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined
}
const USAGE = [
  'npm run local:env -- merge --from <file pulled from Vercel> [--into .env.local] [--write]',
  'npm run local:env -- set <NAME> [--into .env.local]',
  'npm run local:env -- check [--live [--can-write]] [--ref <staging ref>] [--production-ref <ref>] [--from <pulled file>]',
].join('\n')

class Stop extends Error {
  constructor(
    message: string,
    public code = 2,
  ) {
    super(message)
  }
}

// ---- printing: names and verdicts, never values ----

function printResults(results: Result[]) {
  const width = Math.min(56, Math.max(...results.map((r) => r.check.length)))
  for (const r of results) console.log(`  ${r.result.padEnd(4)}  ${r.check.padEnd(width)}  ${r.detail}`)
}

const WORDS: Record<Step['action'], string> = {
  take: 'from Preview',
  drop: 'removed',
  missing: 'MISSING',
  keep: 'kept',
  skip: 'not copied',
}

/** What a stored assignment reads back as. `assignment` writes a dollar sign as \$, which Next turns back. */
const stored = (text: string, key: string) => valuesOf(text).get(key)?.replace(/\\\$/g, '$')

// ---- merge ----

function merge() {
  const from = option('from')
  if (!from)
    throw new Stop('Say which file holds the Preview environment: --from <file> (the one `vercel env pull` wrote).')
  if (!existsSync(from)) throw new Stop(`${from} does not exist.`)
  const into = resolve(option('into') ?? '.env.local')
  const previewText = readFileSync(from, 'utf8')
  const localText = readText(into)
  const steps = planMerge(localText, previewText)

  console.log(`\n${basename(into)}  <-  ${basename(from)}   (names only; no value is shown)\n`)
  const width = Math.max(...steps.map((s) => s.key.length))
  for (const action of ['take', 'drop', 'missing', 'keep', 'skip'] as const)
    for (const s of steps.filter((x) => x.action === action))
      console.log(`  ${WORDS[action].padEnd(12)}  ${s.key.padEnd(width)}  ${s.why}`)
  const twice = duplicates(localText)
  if (twice.length) console.log(`\n  ${basename(into)} sets ${twice.join(', ')} more than once; the last one counts.`)

  const next = applyMerge(localText, previewText, steps)
  const values = valuesOf(next)
  const ref = refOfSupabaseUrl(values.get('NEXT_PUBLIC_SUPABASE_URL'))
  console.log(
    `\n  Supabase project after this: ${ref ?? 'unknown (NEXT_PUBLIC_SUPABASE_URL is not a Supabase address)'}`,
  )
  console.log(
    `  Materials bucket after this: ${values.get('LYCEO_MATERIALS_BUCKET') || 'unknown (LYCEO_MATERIALS_BUCKET is not set)'}`,
  )

  if (!flag('write')) {
    console.log('\nNothing was written. If this is what you expect, run it again with --write.\n')
    return
  }
  if (next === localText) {
    console.log(`\n${basename(into)} already is what this would write. Nothing was changed.\n`)
    return
  }
  const copy = backup(into)
  writePrivate(into, next)
  // What was written must read back as planned: Preview's values where taken, nothing else touched.
  const before = valuesOf(localText)
  const preview = valuesOf(previewText)
  const after = readFileSync(into, 'utf8')
  const wrong = steps.filter((s) =>
    s.action === 'take'
      ? (s.source ? stored(after, s.key) : valuesOf(after).get(s.key)) !== preview.get(s.source ?? s.key)
      : s.action === 'drop'
        ? valuesOf(after).has(s.key)
        : valuesOf(after).get(s.key) !== before.get(s.key),
  )
  if (wrong.length) {
    if (copy) copyFileSync(copy, into)
    throw new Stop(
      `The file did not read back as planned (${wrong.map((s) => s.key).join(', ')}), so it was put back as it was.`,
      1,
    )
  }
  console.log(`\nWritten. ${copy ? `The file as it was: ${basename(copy)}` : 'There was no file before.'}`)
  console.log('Next: npm run local:role (the server login), then npm run local:env -- set for the two bucket keys.\n')
}

// ---- set ----

/** What a value should look like, where that is known. Said without showing the value. */
const SHAPES: Record<string, [RegExp, string]> = {
  LYCEO_MATERIALS_R2_ACCESS_KEY_ID: [/^[0-9a-f]{32}$/, 'an R2 Access Key ID is 32 characters, 0-9 and a-f'],
  LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY: [/^[0-9a-f]{64}$/, 'an R2 Secret Access Key is 64 characters, 0-9 and a-f'],
  LYCEO_MATERIALS_R2_ENDPOINT: [
    /^https:\/\/[0-9a-f]{32}(?:\.(?:eu|us|fedramp))?\.r2\.cloudflarestorage\.com$/,
    'an R2 endpoint is https://<account id>.r2.cloudflarestorage.com',
  ],
  NEXT_PUBLIC_SUPABASE_URL: [
    /^https:\/\/[a-z0-9]{20}\.supabase\.co$/,
    'a project address is https://<ref>.supabase.co',
  ],
}

async function setValue() {
  const name = argv[1]
  const known = `Known: ${Object.keys(VARIABLES).join(', ')}`
  if (!name || name.startsWith('--')) throw new Stop(`Say which variable: npm run local:env -- set <NAME>\n${known}`)
  if (!VARIABLES[name]) throw new Stop(`${name} is not a variable Lyceo reads on this branch.\n${known}`)
  if (name === 'LYCEO_SERVER_DATABASE_URL')
    throw new Stop(
      'The server login is made and stored by: npm run local:role -- --ref <staging ref> --host <pooler host>',
    )
  const into = resolve(option('into') ?? '.env.local')
  const value = (
    await hidden(`${name} (paste it and press Enter; it will not be shown): `).catch((e: Error) => {
      throw new Stop(e.message, 130)
    })
  ).trim()
  if (!value) throw new Stop('Nothing was entered, so nothing was changed.')
  const shape = SHAPES[name]
  const line = assignment(name, value)
  const copy = backup(into)
  writePrivate(into, withAssignment(readText(into), name, line, 'This machine’s own credentials for staging'))
  if (stored(readFileSync(into, 'utf8'), name) !== value) {
    if (copy) copyFileSync(copy, into)
    throw new Stop('The file did not read back what was entered, so it was put back as it was.', 1)
  }
  console.log(
    `  ${name} is set in ${basename(into)} (${value.length} characters).${copy ? ` The file as it was: ${basename(copy)}` : ''}`,
  )
  if (shape && !shape[0].test(value))
    console.log(`  Note: ${shape[1]}. What was entered has another shape; it was stored as entered.`)
}

// ---- check ----

async function check() {
  const expectRef = option('ref')
  const productionRef = option('production-ref') ?? process.env.PRODUCTION_SUPABASE_REF?.trim()
  for (const [name, ref] of [
    ['--ref', expectRef],
    ['--production-ref', productionRef],
  ] as const)
    if (ref && !PROJECT_REF.test(ref)) throw new Stop(`${name} is a project ref: 20 lowercase letters and digits.`)
  const from = option('from')
  if (from && !existsSync(from)) throw new Stop(`${from} does not exist.`)
  const origin = (option('origin') ?? 'http://localhost:3000').replace(/\/+$/, '')
  // The directory whose .env files are read. The project's, unless a test points elsewhere.
  const dir = resolve(option('dir') ?? ROOT)

  // Exactly what `next dev` will load, in its own order: the shell first, then the files.
  const shell = { ...process.env }
  const loaded = loadEnvConfig(dir, true, { info: () => {}, error: () => {} }, true)
  const env = process.env
  const results: Result[] = []
  const report = (name: string, result: Result['result'], detail: string) =>
    results.push({ check: name, result, detail })

  // Each file's own words, in Next's order of precedence. (Next's own per-file record already has the shell's and
  // earlier files' values mixed in, so it can't tell who set what.)
  const files = loaded.loadedEnvFiles.map((f) => ({ path: f.path, own: valuesOf(f.contents) }))
  report(
    'files next dev reads',
    files.some((f) => f.path === '.env.local') ? 'PASS' : 'FAIL',
    files.length ? files.map((f) => f.path).join(', ') : 'no .env file here',
  )
  const watched = [...Object.keys(VARIABLES), 'VERCEL', 'VERCEL_ENV', 'VERCEL_BRANCH_URL']
  const fromShell = watched.filter(
    (k) => shell[k] !== undefined && files.some((f) => f.own.has(k) && f.own.get(k) !== shell[k]),
  )
  if (fromShell.length)
    report(
      'the shell overrides the files',
      'WARN',
      `${fromShell.join(', ')}: exported in this shell with another value, and the shell wins`,
    )
  const elsewhere = watched.flatMap((k) => {
    const first = files.find((f) => f.own.has(k))
    return first && first.path !== '.env.local' && shell[k] === undefined ? [`${k} (${first.path})`] : []
  })
  if (elsewhere.length)
    report(
      'variables that come from another file',
      'WARN',
      `${elsewhere.join(', ')}: that file wins over, or fills in for, .env.local`,
    )

  const local = join(dir, '.env.local')
  if (existsSync(local)) {
    if (dir === ROOT) {
      const ignored = spawnSync('git', ['check-ignore', '-q', '.env.local'], { cwd: ROOT }).status === 0
      const tracked =
        spawnSync('git', ['ls-files', '--error-unmatch', '.env.local'], { cwd: ROOT, stdio: 'ignore' }).status === 0
      report(
        '.env.local stays out of git',
        ignored && !tracked ? 'PASS' : 'FAIL',
        tracked
          ? 'IT IS TRACKED BY GIT: git rm --cached .env.local'
          : ignored
            ? 'ignored'
            : 'not ignored by .gitignore',
      )
    }
    const open = (statSync(local).mode & 0o077) !== 0
    report(
      '.env.local is readable only by you',
      open ? 'WARN' : 'PASS',
      open ? 'run: chmod 600 .env.local' : 'mode 600',
    )
    const twice = duplicates(readFileSync(local, 'utf8'))
    if (twice.length) report('no variable set twice', 'WARN', `${twice.join(', ')}: the last one counts`)
  }

  results.push(
    ...staticChecks(env, { ref: expectRef, productionRef, previewText: from ? readFileSync(from, 'utf8') : undefined }),
  )

  // The app's own answers, from its own code.
  try {
    const { learningLoopEnabled } = await import('../app/lib/server/learning-data')
    const on = learningLoopEnabled()
    report(
      'learningLoopEnabled()',
      on ? 'PASS' : 'FAIL',
      on ? 'true: localhost shows the new My Academy' : 'false: localhost shows the old dashboard',
    )
    const { route } = await import('../app/lib/server/model-routing')
    const { requireKey } = await import('../app/lib/server/models')
    const problems = new Set<string>()
    for (const task of ['lesson-section', 'ask', 'explanation', 'skill-map'] as const) {
      try {
        requireKey(route(task).model)
      } catch (err) {
        problems.add((err as Error).message)
      }
    }
    report(
      'a key for the models this setup routes to',
      problems.size ? 'WARN' : 'PASS',
      problems.size
        ? `${[...problems].join(' ')} Lessons already written still show; new ones and Ask Lyceo won't work.`
        : 'present (nothing was called)',
    )
  } catch (err) {
    report('the app’s own configuration', 'FAIL', (err as Error).message.slice(0, 160))
  }

  const staticFailed = results.some((r) => r.result === 'FAIL')
  if (flag('live')) {
    const publicRef = refOfSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL)
    const db = describeDatabaseUrl(env.LYCEO_SERVER_DATABASE_URL)
    if (productionRef && [publicRef, db.ok ? db.ref : null].includes(productionRef))
      report('asking staging', 'FAIL', 'not done: this is the production project')
    else {
      const live = await import('./local/live')
      const key = (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()
      if (publicRef && key)
        results.push(...(await live.checkSupabaseApi(env.NEXT_PUBLIC_SUPABASE_URL!.trim(), key, origin)))
      else report('Supabase’s public API', 'SKIP', 'the address or the key is missing (above)')

      if (db.ok) {
        // What this branch's migrations add up to, so that a staging database behind the branch is named as such.
        const migrationsDir = join(ROOT, 'supabase', 'migrations')
        const migrations = readdirSync(migrationsDir)
          .filter((f) => /^\d{4}_.+\.sql$/.test(f))
          .map((name) => ({ name, text: readFileSync(join(migrationsDir, name), 'utf8') }))
        results.push(
          ...(await live.checkServerRole(env.LYCEO_SERVER_DATABASE_URL!.trim(), expectedOnStaging(migrations))),
        )
      } else report('the server connection', 'SKIP', 'LYCEO_SERVER_DATABASE_URL is missing or unreadable (above)')

      const bucket = {
        bucket: env.LYCEO_MATERIALS_BUCKET?.trim() ?? '',
        endpoint: (env.LYCEO_MATERIALS_R2_ENDPOINT || env.CLOUDFLARE_R2_ENDPOINT || '').trim(),
        accessKeyId: env.LYCEO_MATERIALS_R2_ACCESS_KEY_ID?.trim() ?? '',
        secretAccessKey: env.LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY?.trim() ?? '',
      }
      if (Object.values(bucket).every(Boolean))
        results.push(...(await live.checkBucket(bucket, origin, flag('can-write'))))
      else report('the materials bucket', 'SKIP', 'its name, endpoint or keys are missing (above)')
    }
  }

  console.log('')
  printResults(results)
  const failed = results.filter((r) => r.result === 'FAIL').length
  const warned = results.filter((r) => r.result === 'WARN').length
  const next = flag('live')
    ? failed
      ? ''
      : ' Start it: npm run dev, then http://localhost:3000'
    : staticFailed
      ? ''
      : ' Now ask staging too: npm run local:env -- check --live'
  console.log(`\n${failed ? `${failed} to fix` : 'Nothing to fix'}${warned ? `, ${warned} to read` : ''}.${next}\n`)
  return failed ? 1 : 0
}

async function main(): Promise<number> {
  const command = argv[0]
  if (command === 'merge') merge()
  else if (command === 'set') await setValue()
  else if (command === 'check') return check()
  else throw new Stop(USAGE)
  return 0
}

main().then(
  (code) => process.exit(code),
  (err) => {
    // A Stop is something to tell the person. Anything else is a fault of this script, said without what an error
    // message might carry along: whatever stands where a connection string keeps its password is cut out.
    const said = String((err as Error)?.message ?? err)
      .replace(/:\/\/[^\s/@]*@/g, '://…@')
      .slice(0, 200)
    console.error(err instanceof Stop ? err.message : `Stopped: ${said}`)
    process.exit(err instanceof Stop ? err.code : 1)
  },
)
