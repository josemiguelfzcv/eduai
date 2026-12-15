// A developer's own machine against staging (scripts/local/*, scripts/local-env.ts, scripts/db/local-role.ts):
// reading and changing .env files the way Next.js reads them, which variable comes from where, what the checks say,
// and that nothing these scripts print or write outside .env.local carries a secret. The role's SQL is run on a real
// Postgres in tests/db/local-role.test.ts.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { loadEnvConfig } from '@next/env'
import { assignment, entriesOf, rawAssignment, valuesOf, withAssignment, without } from '../scripts/local/env-file'
import { checkBucket, checkSupabaseApi } from '../scripts/local/live'
import {
  LOCAL_ROLE,
  localRoleSql,
  loginUrl,
  newPassword,
  removalSql,
  scramVerifier,
  sqlEditorUrl,
} from '../scripts/local/role'
import {
  applyMerge,
  describeDatabaseUrl,
  describePublicKey,
  duplicates,
  expectedOnStaging,
  schemaObjectName,
  isSystem,
  learningLoopNeeds,
  planMerge,
  refOfSupabaseUrl,
  staticChecks,
  VARIABLES,
  type Step,
} from '../scripts/local/staging'

const scratch = mkdtempSync(join(tmpdir(), 'lyceo-local-'))
after(() => rmSync(scratch, { recursive: true, force: true }))
const dir = () => mkdtempSync(join(scratch, 'd'))
const quiet = { info: () => {}, error: () => {} }

// Next.js lets the shell's value win over a file's. These tests are about the files, so whatever the shell that runs
// them exports under these names has no say here.
for (const k of Object.keys(process.env))
  if (VARIABLES[k] || isSystem(k) || k === 'SOMETHING_OF_MINE' || k.startsWith('LYCEO_T_')) delete process.env[k]

/** What Next.js itself reads from a file with this content: the reference every reader here is held to. */
function nextReads(content: string): Record<string, string | undefined> {
  const d = dir()
  writeFileSync(join(d, '.env.local'), content)
  const loaded = loadEnvConfig(d, true, quiet, true)
  return loaded.loadedEnvFiles[0]?.env ?? {}
}

const jwt = (claims: object) =>
  [{ alg: 'HS256', typ: 'JWT' }, claims]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.') + '.c2ln'

const PROD = 'prodprodprodprodprod'
const STAGING = 'stagstagstagstagstag'
const HOST = 'aws-0-us-east-1.pooler.supabase.com'
const ACCOUNT = 'c'.repeat(32)
/** Values that must never show up in anything printed, reported or written outside the env file. */
const SECRETS = {
  anthropic: 'sk-ant-local-0123456789abcdefghij',
  openai: 'sk-local-openai-0123456789abcdef',
  eleven: 'el-local-0123456789abcdef',
  audioId: 'a'.repeat(32),
  audioSecret: 'b'.repeat(64),
  upload: 'ut-local-0123456789',
  previewOidc: 'eyJhbGciOi.preview-oidc.token',
  bucketId: 'd'.repeat(32),
  bucketSecret: 'e'.repeat(64),
  publishable: 'sb_publishable_AbCdEfGhIjKlMnOpQrStUv_12345678',
  prodAnon: jwt({ iss: 'supabase', ref: PROD, role: 'anon' }),
}
const LOCAL_BEFORE = `# Supabase (Project settings > API)
NEXT_PUBLIC_SUPABASE_URL=https://${PROD}.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=${SECRETS.prodAnon}

# Claude writes lessons and grades answers
ANTHROPIC_API_KEY=${SECRETS.anthropic}
LYCEO_MODEL=

OPENAI_API_KEY=${SECRETS.openai}
ELEVENLABS_API_KEY="${SECRETS.eleven}"

# Cloudflare R2 caches generated audio
CLOUDFLARE_R2_ACCESS_KEY_ID=${SECRETS.audioId}
CLOUDFLARE_R2_SECRET_ACCESS_KEY=${SECRETS.audioSecret}
CLOUDFLARE_R2_ENDPOINT=https://${ACCOUNT}.r2.cloudflarestorage.com
CLOUDFLARE_R2_BUCKET=lyceo-audio

UPLOADTHING_TOKEN='${SECRETS.upload}'
SOMETHING_OF_MINE=keep me # and my comment
`
// As `vercel env pull` writes it: every value quoted, secrets it won't show left empty, its own variables included.
const PREVIEW = `# Created by Vercel CLI
ANTHROPIC_API_KEY=""
CALENDAR_TOKEN_KEY=""
CLOUDFLARE_R2_ACCESS_KEY_ID=""
CLOUDFLARE_R2_BUCKET="lyceo-audio"
CLOUDFLARE_R2_ENDPOINT="https://${ACCOUNT}.r2.cloudflarestorage.com"
CLOUDFLARE_R2_SECRET_ACCESS_KEY=""
GOOGLE_CALENDAR_CLIENT_ID="1234-abc.apps.googleusercontent.com"
GOOGLE_CALENDAR_CLIENT_SECRET=""
LYCEO_AI_ROUTING="v2"
LYCEO_MATERIALS_BUCKET="lyceo-materials-staging"
LYCEO_MATERIALS_R2_ACCESS_KEY_ID=""
LYCEO_MATERIALS_R2_ENDPOINT="https://${ACCOUNT}.r2.cloudflarestorage.com"
LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY=""
LYCEO_SERVER_DATABASE_URL=""
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="${SECRETS.publishable}"
NEXT_PUBLIC_SUPABASE_URL="https://${STAGING}.supabase.co"
NX_DAEMON="false"
OPENAI_API_KEY=""
TURBO_CACHE="remote:rw"
VERCEL="1"
VERCEL_ENV="preview"
VERCEL_GIT_COMMIT_REF="teaching-reliability"
VERCEL_OIDC_TOKEN="${SECRETS.previewOidc}"
VERCEL_URL="lyceo-git-teaching-reliability.vercel.app"
`
const actions = (steps: Step[]) => Object.fromEntries(steps.map((s) => [s.key, s.action]))
const noSecretIn = (text: string, extra: string[] = []) => {
  for (const [name, value] of [...Object.entries(SECRETS), ...extra.map((v, i) => [`extra ${i}`, v] as const)])
    assert.ok(!text.includes(value), `the ${name} value is shown`)
}

describe('reading a .env file', () => {
  const awkward = [
    'LYCEO_T_PLAIN=value',
    'export LYCEO_T_EXPORTED=yes',
    '  LYCEO_T_INDENTED = spaced out  ',
    'LYCEO_T_EMPTY=',
    'LYCEO_T_QUOTED="two words"',
    "LYCEO_T_SINGLE='it is # not a comment'",
    'LYCEO_T_HASH=before # after',
    'LYCEO_T_HASH_IN_QUOTES="before # inside" # after',
    'LYCEO_T_EQUALS=a=b=c',
    'LYCEO_T_URL=postgresql://role.ref:pass%2Fword@host:6543/postgres?sslmode=require',
    'LYCEO_T_BACKTICK=`has "both" and \'kinds\'`',
    'LYCEO_T_NEWLINES="line one\\nline two"',
    'LYCEO_T_MULTI="first',
    'second"',
    '# LYCEO_T_COMMENTED=out',
    'LYCEO_T_REPEATED=one',
    'LYCEO_T_REPEATED=two',
    'LYCEO_T_UNCLOSED="no end',
    'LYCEO_T_AFTER=still read',
  ].join('\n')

  test('reads what Next.js reads, key by key, from a file full of edge cases', () => {
    const mine = Object.fromEntries(valuesOf(awkward))
    assert.deepEqual(mine, nextReads(awkward))
    assert.equal(mine.LYCEO_T_REPEATED, 'two')
    assert.equal(mine.LYCEO_T_MULTI, 'first\nsecond')
    assert.equal(mine.LYCEO_T_NEWLINES, 'line one\nline two')
    assert.equal(mine.LYCEO_T_COMMENTED, undefined)
    assert.ok(Object.keys(mine).length >= 16)
  })

  test('the same with Windows line endings', () => {
    const crlf = awkward.replace(/\n/g, '\r\n')
    assert.deepEqual(Object.fromEntries(valuesOf(crlf)), nextReads(crlf))
  })

  test('a file as Vercel writes it and one as a person writes it', () => {
    for (const text of [PREVIEW, LOCAL_BEFORE]) assert.deepEqual(Object.fromEntries(valuesOf(text)), nextReads(text))
  })

  test('names set twice are found', () => {
    assert.deepEqual(duplicates(awkward), ['LYCEO_T_REPEATED'])
    assert.deepEqual(duplicates(PREVIEW), [])
  })
})

describe('writing a value', () => {
  const values = [
    'plain',
    'https://abc.supabase.co',
    'postgresql://lyceo_local.ref:Zm9v-YmFy_QQ@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require',
    'two words',
    'has # a hash',
    'costs $5 and $HOME stays',
    'a$b',
    "it's",
    'say "hi"',
    'both \' and "',
    'back`tick',
    'a=b',
    'tab\there',
    'ünïcödé ✓',
    'ends with backslash\\',
    '{"json":"value","n":1}',
    '',
  ]

  test('whatever is stored, Next.js reads back exactly', () => {
    const text = values.map((v, i) => assignment(`LYCEO_T_${i}`, v)).join('\n')
    const read = nextReads(text)
    values.forEach((v, i) => assert.equal(read[`LYCEO_T_${i}`], v, `value ${i} (${JSON.stringify(v)})`))
  })

  test('the values Lyceo stores need no quotes at all', () => {
    const url = loginUrl({ ref: STAGING, host: HOST, password: newPassword() })
    assert.equal(assignment('LYCEO_SERVER_DATABASE_URL', url), `LYCEO_SERVER_DATABASE_URL=${url}`)
    assert.equal(assignment('K', 'e'.repeat(64)), `K=${'e'.repeat(64)}`)
  })

  test('what can’t be written faithfully is refused, not stored as something else', () => {
    assert.throws(() => assignment('K', 'two\nlines'), /line breaks/)
    assert.throws(() => assignment('K', ' padded '), /space/)
    assert.throws(() => assignment('K', `all ' " \` three`), /every kind of quote/)
    assert.throws(() => assignment('not a name', 'v'), /not a variable name/)
  })

  test('setting one variable leaves every other line as it was', () => {
    const next = withAssignment(LOCAL_BEFORE, 'ANTHROPIC_API_KEY', 'ANTHROPIC_API_KEY=changed')
    const before = LOCAL_BEFORE.split('\n')
    const after = next.split('\n')
    assert.equal(after.length, before.length)
    const changed = after.filter((line, i) => line !== before[i])
    assert.deepEqual(changed, ['ANTHROPIC_API_KEY=changed'])
  })

  test('a repeated variable becomes one, where the first stood', () => {
    const next = withAssignment('A=1\nB=x\nA=2\nC=y\nA=3\n', 'A', 'A=new')
    assert.equal(next, 'A=new\nB=x\nC=y\n')
  })

  test('a new variable goes at the end, under its heading, once', () => {
    const once = withAssignment('A=1', 'B', 'B=2', 'Staging')
    assert.equal(once, 'A=1\n\n# Staging\nB=2\n')
    assert.equal(withAssignment(once, 'C', 'C=3', 'Staging'), 'A=1\n\n# Staging\nB=2\nC=3\n')
    assert.equal(withAssignment('', 'B', 'B=2', 'Staging'), '# Staging\nB=2\n')
  })

  test('removing variables takes their lines, multi-line values included, and nothing else', () => {
    assert.equal(without('A=1\nB="x\ny"\nC=3\n# note\nB=again\n', ['B']), 'A=1\nC=3\n# note\n')
    assert.equal(without('A=1\r\nB=2\r\nC=3\r\n', ['B']), 'A=1\r\nC=3\r\n')
  })

  test('an assignment is copied as written', () => {
    assert.equal(rawAssignment(PREVIEW, 'LYCEO_AI_ROUTING'), 'LYCEO_AI_ROUTING="v2"')
    assert.equal(rawAssignment('A=1\nA="2" # last\n', 'A'), 'A="2" # last')
    assert.equal(rawAssignment(PREVIEW, 'NOT_THERE'), null)
    assert.equal(entriesOf(PREVIEW).length, PREVIEW.split('\n').filter((line) => /^[A-Z]/.test(line)).length)
  })
})

describe('which variable comes from where', () => {
  const read = (p: string) => readFileSync(p, 'utf8')
  const sources = (readdirSync('app', { recursive: true }) as string[])
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => read(join('app', f)))

  test('every variable the app reads is accounted for', () => {
    const named = new Set<string>()
    for (const src of sources) {
      for (const m of src.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) named.add(m[1])
      // Names used through a table: a task's model override, a provider's key.
      for (const m of src.matchAll(
        /['"]((?:LYCEO|ANTHROPIC|OPENAI|ELEVENLABS|CLOUDFLARE|GOOGLE|UPLOADTHING|CALENDAR)_[A-Z0-9_]+)['"]/g,
      ))
        named.add(m[1])
      for (const m of src.matchAll(/\benv\.([A-Z][A-Z0-9_]{4,})/g)) named.add(m[1])
    }
    assert.ok(named.size >= 30, `found ${named.size}`)
    const unknown = [...named].filter((k) => !VARIABLES[k] && !isSystem(k) && k !== 'NODE_ENV').sort()
    assert.deepEqual(unknown, [], 'add these to VARIABLES in scripts/local/staging.ts, saying where a laptop gets them')
    // And what the learning environment needs is exactly what the app asks for.
    for (const k of [
      'LYCEO_SERVER_DATABASE_URL',
      'LYCEO_MATERIALS_BUCKET',
      'LYCEO_MATERIALS_R2_ENDPOINT',
      'LYCEO_MATERIALS_R2_ACCESS_KEY_ID',
      'LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY',
    ])
      assert.ok(
        sources.some((s) => s.includes(`process.env.${k}`)),
        k,
      )
  })

  test('a laptop’s own credentials are never taken from anywhere', () => {
    const own = Object.entries(VARIABLES)
      .filter(([, v]) => v.origin === 'own')
      .map(([k]) => k)
    assert.deepEqual(own, [
      'LYCEO_SERVER_DATABASE_URL',
      'LYCEO_MATERIALS_R2_ACCESS_KEY_ID',
      'LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY',
    ])
    const everywhere = PREVIEW.replace(
      /^(LYCEO_SERVER_DATABASE_URL|LYCEO_MATERIALS_R2_(?:ACCESS_KEY_ID|SECRET_ACCESS_KEY))=""$/gm,
      '$1="from-preview"',
    )
    const steps = planMerge(LOCAL_BEFORE, everywhere)
    for (const k of own) assert.equal(actions(steps)[k], 'missing', k)
    assert.ok(!applyMerge(LOCAL_BEFORE, everywhere, steps).includes('from-preview'))
  })

  test('Vercel’s own variables are recognised', () => {
    for (const k of [
      'VERCEL',
      'VERCEL_ENV',
      'VERCEL_URL',
      'VERCEL_OIDC_TOKEN',
      'VERCEL_GIT_COMMIT_SHA',
      'TURBO_CACHE',
      'NX_DAEMON',
    ])
      assert.ok(isSystem(k), k)
    for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'VERCELISH', 'MY_VERCEL', 'LYCEO_MODEL']) assert.ok(!isSystem(k), k)
  })
})

describe('bringing .env.local in line with Preview', () => {
  const steps = planMerge(LOCAL_BEFORE, PREVIEW)
  const merged = applyMerge(LOCAL_BEFORE, PREVIEW, steps)
  const after = valuesOf(merged)

  test('the plan, name by name', () => {
    const a = actions(steps)
    assert.deepEqual(Object.fromEntries(Object.entries(a).filter(([, action]) => action === 'take')), {
      NEXT_PUBLIC_SUPABASE_URL: 'take',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'take',
      LYCEO_MATERIALS_BUCKET: 'take',
      LYCEO_MATERIALS_R2_ENDPOINT: 'take',
      LYCEO_AI_ROUTING: 'take',
    })
    assert.deepEqual(
      Object.keys(a).filter((k) => a[k] === 'drop'),
      ['NEXT_PUBLIC_SUPABASE_ANON_KEY'],
    )
    assert.deepEqual(
      Object.keys(a).filter((k) => a[k] === 'missing'),
      ['LYCEO_SERVER_DATABASE_URL', 'LYCEO_MATERIALS_R2_ACCESS_KEY_ID', 'LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY'],
    )
    for (const k of [
      'ANTHROPIC_API_KEY',
      'OPENAI_API_KEY',
      'ELEVENLABS_API_KEY',
      'UPLOADTHING_TOKEN',
      'CLOUDFLARE_R2_ACCESS_KEY_ID',
      'CLOUDFLARE_R2_SECRET_ACCESS_KEY',
      'CLOUDFLARE_R2_ENDPOINT',
      'CLOUDFLARE_R2_BUCKET',
      'SOMETHING_OF_MINE',
    ])
      assert.equal(a[k], 'keep', k)
    for (const k of [
      'VERCEL',
      'VERCEL_ENV',
      'VERCEL_OIDC_TOKEN',
      'VERCEL_URL',
      'TURBO_CACHE',
      'NX_DAEMON',
      'GOOGLE_CALENDAR_CLIENT_ID',
    ])
      assert.equal(a[k], 'skip', k)
  })

  test('the result points at staging on both the address and the key, and keeps this machine’s own keys', () => {
    const before = valuesOf(LOCAL_BEFORE)
    assert.equal(after.get('NEXT_PUBLIC_SUPABASE_URL'), `https://${STAGING}.supabase.co`)
    assert.equal(after.get('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), SECRETS.publishable)
    assert.ok(!after.has('NEXT_PUBLIC_SUPABASE_ANON_KEY'), 'the other project’s key is gone')
    assert.equal(after.get('LYCEO_MATERIALS_BUCKET'), 'lyceo-materials-staging')
    assert.equal(after.get('LYCEO_AI_ROUTING'), 'v2')
    for (const k of [
      'ANTHROPIC_API_KEY',
      'OPENAI_API_KEY',
      'ELEVENLABS_API_KEY',
      'UPLOADTHING_TOKEN',
      'CLOUDFLARE_R2_ACCESS_KEY_ID',
      'CLOUDFLARE_R2_SECRET_ACCESS_KEY',
      'SOMETHING_OF_MINE',
    ])
      assert.equal(after.get(k), before.get(k), k)
    for (const k of after.keys()) assert.ok(!isSystem(k), `${k} was copied`)
    assert.ok(!merged.includes(SECRETS.previewOidc))
    // Empty secrets from Preview never overwrite or add anything.
    for (const k of ['LYCEO_SERVER_DATABASE_URL', 'CALENDAR_TOKEN_KEY', 'GOOGLE_CALENDAR_CLIENT_ID'])
      assert.ok(!after.has(k), k)
    assert.deepEqual(Object.fromEntries(after), nextReads(merged), 'and Next.js reads the file the same way')
  })

  test('comments, order and untouched lines survive; Preview’s lines are copied as written', () => {
    const kept = LOCAL_BEFORE.split('\n').filter((line) => !line.startsWith('NEXT_PUBLIC_SUPABASE_'))
    for (const line of kept) assert.ok(merged.includes(line), line)
    assert.ok(merged.includes('\n# Staging, from the Preview environment\n'))
    assert.ok(merged.includes(`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="${SECRETS.publishable}"`))
    assert.ok(
      merged.indexOf('NEXT_PUBLIC_SUPABASE_URL=') < merged.indexOf('ANTHROPIC_API_KEY='),
      'replaced where it stood',
    )
  })

  test('doing it again changes nothing', () => {
    const again = planMerge(merged, PREVIEW)
    assert.deepEqual(
      again.filter((s) => s.action === 'take' || s.action === 'drop'),
      [],
    )
    assert.equal(applyMerge(merged, PREVIEW, again), merged)
  })

  test('a pull that overwrote .env.local itself is cleaned in place', () => {
    const cleaned = applyMerge(PREVIEW, PREVIEW, planMerge(PREVIEW, PREVIEW))
    const now = valuesOf(cleaned)
    for (const k of now.keys()) assert.ok(!isSystem(k), k)
    assert.equal(now.get('NEXT_PUBLIC_SUPABASE_URL'), `https://${STAGING}.supabase.co`)
    assert.ok(cleaned.startsWith('# Created by Vercel CLI\n'))
  })

  test('a Preview with no endpoint of its own for the materials gives the one it uses', () => {
    const preview = PREVIEW.replace(/^LYCEO_MATERIALS_R2_ENDPOINT=.*\n/m, '')
    const other = LOCAL_BEFORE.replace(`https://${ACCOUNT}.r2`, `https://${'9'.repeat(32)}.r2`)
    const plan = planMerge(other, preview)
    const step = plan.find((s) => s.key === 'LYCEO_MATERIALS_R2_ENDPOINT')
    assert.deepEqual([step?.action, step?.source], ['take', 'CLOUDFLARE_R2_ENDPOINT'])
    const result = valuesOf(applyMerge(other, preview, plan))
    assert.equal(result.get('LYCEO_MATERIALS_R2_ENDPOINT'), `https://${ACCOUNT}.r2.cloudflarestorage.com`)
    // This machine's own audio cache is not repointed by it.
    assert.equal(result.get('CLOUDFLARE_R2_ENDPOINT'), `https://${'9'.repeat(32)}.r2.cloudflarestorage.com`)
  })

  test('a bucket name or endpoint that Vercel hides is asked for, and one already here is not thrown away', () => {
    const hidden = PREVIEW.replace(/^LYCEO_MATERIALS_R2_ENDPOINT=.*$/m, 'LYCEO_MATERIALS_R2_ENDPOINT=""').replace(
      /^CLOUDFLARE_R2_ENDPOINT=.*$/m,
      'CLOUDFLARE_R2_ENDPOINT=""',
    )
    const empty = planMerge('', hidden).find((s) => s.key === 'LYCEO_MATERIALS_R2_ENDPOINT')!
    assert.equal(empty.action, 'missing')
    assert.match(empty.why, /npm run local:env -- set LYCEO_MATERIALS_R2_ENDPOINT/)
    const mine = `LYCEO_MATERIALS_R2_ENDPOINT=https://${ACCOUNT}.r2.cloudflarestorage.com\n`
    assert.equal(actions(planMerge(mine, hidden)).LYCEO_MATERIALS_R2_ENDPOINT, 'keep')
    // A public value is never hidden: an empty one in Preview means there is none.
    const noAnon = `${PREVIEW}NEXT_PUBLIC_SUPABASE_ANON_KEY=""\n`
    assert.equal(actions(planMerge(LOCAL_BEFORE, noAnon)).NEXT_PUBLIC_SUPABASE_ANON_KEY, 'drop')
  })

  test('a set of credentials is taken whole or not at all', () => {
    const whole = PREVIEW.replace('CALENDAR_TOKEN_KEY=""', 'CALENDAR_TOKEN_KEY="k"').replace(
      'GOOGLE_CALENDAR_CLIENT_SECRET=""',
      'GOOGLE_CALENDAR_CLIENT_SECRET="s"',
    )
    const taken = actions(planMerge(LOCAL_BEFORE, whole))
    for (const k of ['GOOGLE_CALENDAR_CLIENT_ID', 'GOOGLE_CALENDAR_CLIENT_SECRET', 'CALENDAR_TOKEN_KEY'])
      assert.equal(taken[k], 'take', k)
    // With one of its own, this machine keeps its set and Preview's pieces are not mixed in.
    const mine = actions(planMerge(`${LOCAL_BEFORE}CALENDAR_TOKEN_KEY=mine\n`, whole))
    assert.deepEqual(
      [mine.CALENDAR_TOKEN_KEY, mine.GOOGLE_CALENDAR_CLIENT_ID, mine.GOOGLE_CALENDAR_CLIENT_SECRET],
      ['keep', 'skip', 'skip'],
    )
    // An audio cache Preview shows only half of is not half-configured here.
    const none = actions(planMerge('', PREVIEW))
    for (const k of ['CLOUDFLARE_R2_ENDPOINT', 'CLOUDFLARE_R2_BUCKET', 'CLOUDFLARE_R2_ACCESS_KEY_ID'])
      assert.equal(none[k], 'skip', k)
  })

  test('the plan’s words carry no value', () => {
    noSecretIn(JSON.stringify(steps))
    assert.ok(!JSON.stringify(steps).includes(STAGING) && !JSON.stringify(steps).includes('lyceo-materials-staging'))
  })
})

describe('what the variables point at', () => {
  test('a Supabase address names its project', () => {
    assert.equal(refOfSupabaseUrl(`https://${STAGING}.supabase.co`), STAGING)
    assert.equal(refOfSupabaseUrl(`https://${STAGING}.supabase.co/`), STAGING)
    for (const bad of [
      undefined,
      '',
      'not a url',
      `http://${STAGING}.supabase.co`,
      'https://short.supabase.co',
      `https://${STAGING}.supabase.co.evil.example`,
      'https://example.com',
    ])
      assert.equal(refOfSupabaseUrl(bad), null, String(bad))
  })

  test('a public key is told from a server key by its shape alone', () => {
    assert.deepEqual(describePublicKey(SECRETS.publishable), { kind: 'publishable' })
    assert.deepEqual(describePublicKey(SECRETS.prodAnon), { kind: 'legacy', ref: PROD, role: 'anon' })
    assert.deepEqual(describePublicKey(jwt({ ref: STAGING, role: 'service_role' })).kind, 'legacy')
    assert.deepEqual(describePublicKey('sb_secret_abcdef'), { kind: 'server' })
    assert.deepEqual(describePublicKey('garbage'), { kind: 'unknown' })
    assert.deepEqual(describePublicKey(undefined), { kind: 'unknown' })
  })

  test('a connection string says who logs in and where, never with what', () => {
    const password = newPassword()
    const pooled = describeDatabaseUrl(loginUrl({ ref: STAGING, host: HOST, password }))
    assert.deepEqual(pooled, {
      ok: true,
      role: 'lyceo_local',
      ref: STAGING,
      host: HOST,
      port: 6543,
      pooler: true,
      ssl: true,
    })
    assert.ok(!JSON.stringify(pooled).includes(password))
    const direct = describeDatabaseUrl(`postgresql://postgres:pw@db.${STAGING}.supabase.co:5432/postgres`)
    assert.deepEqual(direct, {
      ok: true,
      role: 'postgres',
      ref: STAGING,
      host: `db.${STAGING}.supabase.co`,
      port: 5432,
      pooler: false,
      ssl: false,
    })
    assert.deepEqual(describeDatabaseUrl(''), { ok: false, problem: 'not a connection string' })
    assert.deepEqual(describeDatabaseUrl(`https://${STAGING}.supabase.co`), {
      ok: false,
      problem: 'not a postgresql:// connection string',
    })
    assert.deepEqual(describeDatabaseUrl(`postgresql://lyceo_local.${STAGING}@${HOST}:6543/postgres`), {
      ok: false,
      problem: 'has no password',
    })
  })
})

describe('what can be said about a setup without the network', () => {
  const password = newPassword()
  const good: Record<string, string> = {
    NEXT_PUBLIC_SUPABASE_URL: `https://${STAGING}.supabase.co`,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SECRETS.publishable,
    LYCEO_SERVER_DATABASE_URL: loginUrl({ ref: STAGING, host: HOST, password }),
    LYCEO_MATERIALS_BUCKET: 'lyceo-materials-staging',
    LYCEO_MATERIALS_R2_ENDPOINT: `https://${ACCOUNT}.r2.cloudflarestorage.com`,
    LYCEO_MATERIALS_R2_ACCESS_KEY_ID: SECRETS.bucketId,
    LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY: SECRETS.bucketSecret,
    ANTHROPIC_API_KEY: SECRETS.anthropic,
  }
  const expect: Parameters<typeof staticChecks>[1] = { ref: STAGING, productionRef: PROD, previewText: PREVIEW }
  const verdicts = (env: Record<string, string | undefined>, e = expect) =>
    Object.fromEntries(staticChecks(env, e).map((r) => [r.check, r.result]))
  const failing = (env: Record<string, string | undefined>, e = expect) =>
    staticChecks(env, e)
      .filter((r) => r.result === 'FAIL')
      .map((r) => r.check)

  test('a finished setup passes everything, and the report shows no secret', () => {
    const results = staticChecks(good, expect)
    assert.deepEqual(
      results.filter((r) => r.result !== 'PASS'),
      [],
    )
    assert.ok(results.length >= 13)
    noSecretIn(JSON.stringify(results), [password, good.LYCEO_SERVER_DATABASE_URL])
    assert.deepEqual(learningLoopNeeds(good), [])
  })

  test('the setup the problem started from: everything the old dashboard is missing, by name', () => {
    const before = Object.fromEntries(valuesOf(LOCAL_BEFORE))
    assert.deepEqual(learningLoopNeeds(before), [
      'LYCEO_SERVER_DATABASE_URL',
      'LYCEO_MATERIALS_BUCKET',
      'LYCEO_MATERIALS_R2_ACCESS_KEY_ID',
      'LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY',
    ])
    const v = verdicts(before)
    assert.equal(v['the learning environment is on (My Academy, lectures)'], 'FAIL')
    assert.equal(v['it is not production'], 'FAIL')
    noSecretIn(JSON.stringify(staticChecks(before, expect)))
  })

  test('a server login for one project beside the public address of another is the first thing said', () => {
    const mixed = { ...good, NEXT_PUBLIC_SUPABASE_URL: `https://${PROD}.supabase.co` }
    const failed = failing(mixed)
    assert.ok(failed.includes('public and private connections reach the same project'))
    assert.ok(failed.includes('it is the project you named'))
    assert.ok(failed.includes('it is not production'))
    const detail = staticChecks(mixed, expect).find(
      (r) => r.check === 'public and private connections reach the same project',
    )!.detail
    assert.equal(detail, `the public address is ${PROD}, the server connection is ${STAGING}`)
  })

  test('production is refused on either side', () => {
    assert.ok(
      failing({ ...good, LYCEO_SERVER_DATABASE_URL: loginUrl({ ref: PROD, host: HOST, password }) }).includes(
        'it is not production',
      ),
    )
    assert.equal(verdicts(good, { ...expect, productionRef: undefined })['it is not production'], 'SKIP')
  })

  test('a key of another project, or one that is not public at all', () => {
    const alone = { ref: STAGING, productionRef: PROD }
    const legacy = {
      ...good,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: SECRETS.prodAnon,
    }
    assert.deepEqual(failing(legacy, alone), ['Supabase public key'])
    assert.equal(
      verdicts({ ...good, NEXT_PUBLIC_SUPABASE_ANON_KEY: SECRETS.prodAnon })['no key of another project'],
      'WARN',
    )
    const own = {
      ...good,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ ref: STAGING, role: 'anon' }),
    }
    assert.equal(verdicts(own, alone)['Supabase public key'], 'PASS')
    for (const server of [jwt({ ref: STAGING, role: 'service_role' }), 'sb_secret_abc']) {
      const results = staticChecks({ ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: server }, expect)
      const key = results.find((r) => r.check === 'Supabase public key')!
      assert.equal(key.result, 'FAIL')
      assert.match(key.detail, /browser would receive/)
      assert.ok(!JSON.stringify(results).includes(server))
    }
  })

  test('who the server logs in as', () => {
    const as = (role: string) => `postgresql://${role}.${STAGING}:pw@${HOST}:6543/postgres?sslmode=require`
    assert.equal(verdicts({ ...good, LYCEO_SERVER_DATABASE_URL: as('lyceo_local_ana') })['server connection'], 'PASS')
    assert.equal(verdicts({ ...good, LYCEO_SERVER_DATABASE_URL: as('lyceo_server') })['server connection'], 'WARN')
    assert.equal(verdicts({ ...good, LYCEO_SERVER_DATABASE_URL: as('postgres') })['server connection'], 'FAIL')
    assert.equal(verdicts({ ...good, LYCEO_SERVER_DATABASE_URL: 'nonsense' })['server connection'], 'FAIL')
    const direct = {
      ...good,
      LYCEO_SERVER_DATABASE_URL: `postgresql://lyceo_local:pw@db.${STAGING}.supabase.co:5432/postgres`,
    }
    assert.equal(verdicts(direct)['server connection goes through the pooler, encrypted'], 'WARN')
  })

  test('a setup that poses as a Vercel deployment', () => {
    assert.deepEqual(failing({ ...good, VERCEL_ENV: 'preview', VERCEL_BRANCH_URL: 'x.vercel.app' }), [
      'not posing as a Vercel deployment',
    ])
    // A token for the Vercel CLI in the shell is not that.
    assert.deepEqual(failing({ ...good, VERCEL_TOKEN: 'x', VERCEL_ORG_ID: 'y' }), [])
  })

  test('the bucket: its name, where it is, and a token of its own', () => {
    assert.deepEqual(failing({ ...good, LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY: '' }), [
      'materials bucket credentials',
      'the learning environment is on (My Academy, lectures)',
    ])
    assert.equal(
      verdicts({
        ...good,
        LYCEO_MATERIALS_R2_ACCESS_KEY_ID: SECRETS.bucketSecret,
        LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY: SECRETS.bucketId,
      })['materials bucket credentials'],
      'WARN',
    )
    assert.equal(
      verdicts({ ...good, CLOUDFLARE_R2_ACCESS_KEY_ID: SECRETS.bucketId })['materials bucket credentials are its own'],
      'WARN',
    )
    assert.equal(
      verdicts({ ...good, LYCEO_MATERIALS_BUCKET: 'another-bucket' })[
        'same project and bucket as the Preview environment'
      ],
      'FAIL',
    )
    // The audio cache's endpoint stands in where the bucket has none of its own, as in the app.
    const fallback = {
      ...good,
      LYCEO_MATERIALS_R2_ENDPOINT: '',
      CLOUDFLARE_R2_ENDPOINT: `https://${ACCOUNT}.r2.cloudflarestorage.com/`,
    }
    assert.deepEqual(failing(fallback), [])
    assert.deepEqual(learningLoopNeeds(fallback), [])
  })

  test('Google Calendar is safe when off, and never half another project’s', () => {
    assert.equal(verdicts(good)['Google Calendar'], 'PASS')
    const whole = {
      ...good,
      GOOGLE_CALENDAR_CLIENT_ID: 'i',
      GOOGLE_CALENDAR_CLIENT_SECRET: 's',
      CALENDAR_TOKEN_KEY: 'mine',
    }
    assert.equal(verdicts(whole)['Google Calendar'], 'WARN')
    const preview = PREVIEW.replace('CALENDAR_TOKEN_KEY=""', 'CALENDAR_TOKEN_KEY="stagings"')
    assert.ok(failing(whole, { ...expect, previewText: preview }).includes('Google Calendar uses staging’s own key'))
    assert.deepEqual(failing({ ...whole, CALENDAR_TOKEN_KEY: 'stagings' }, { ...expect, previewText: preview }), [])
  })

  test('a list of allowed accounts is pointed out', () => {
    assert.equal(
      verdicts({ ...good, LYCEO_LEARNING_LOOP_EMAILS: 'a@example.com' })['the learning environment is open to you'],
      'WARN',
    )
  })
})

describe('the role and its login', () => {
  test('the verifier is the one SCRAM-SHA-256 defines (RFC 7677’s own example)', () => {
    const verifier = scramVerifier('pencil', Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64'), 4096)
    const [stored, server] = verifier
      .split('$')[2]
      .split(':')
      .map((k) => Buffer.from(k, 'base64'))
    const exchange = [
      'n=user,r=rOprNGfwEbeRWgbNEkqO',
      'r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096',
      'c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0',
    ].join(',')
    // The server's signature in the RFC comes from the server key...
    assert.equal(
      createHmac('sha256', server).update(exchange).digest('base64'),
      '6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=',
    )
    // ...and the client's proof opens to a key whose hash is the stored key.
    const signature = createHmac('sha256', stored).update(exchange).digest()
    const proof = Buffer.from('dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=', 'base64')
    const clientKey = Buffer.from(proof.map((b, i) => b ^ signature[i]))
    assert.ok(createHash('sha256').update(clientKey).digest().equals(stored))
  })

  test('each password is new, long, and safe to write in a URL and a .env file unquoted', () => {
    const made = new Set(Array.from({ length: 50 }, newPassword))
    assert.equal(made.size, 50)
    for (const p of made) assert.match(p, /^[A-Za-z0-9_-]{43}$/)
  })

  for (const standalone of [false, true]) {
    test(`the SQL (${standalone ? 'standalone' : 'member'}) never touches lyceo_server and never holds the password`, () => {
      const password = newPassword()
      const sql = localRoleSql({ verifier: scramVerifier(password), standalone })
      assert.ok(!sql.includes(password))
      // Every statement that changes a role names lyceo_local as the role being changed.
      const code = sql.replace(/--[^\n]*/g, '')
      for (const m of code.matchAll(/\b(alter|create|drop)\s+role\s+([a-z_0-9]+)/gi))
        assert.match(m[2], LOCAL_ROLE, m[0])
      // Whatever is granted is granted to lyceo_local, and no statement about a role hands out an attribute.
      const grants = [...code.matchAll(/\bgrant\b[^;]*?\bto\s+([a-z_0-9]+)/gi)]
      assert.ok(grants.length >= 1)
      for (const m of grants) assert.equal(m[1], 'lyceo_local', m[0])
      assert.doesNotMatch(code, /\brevoke\b/i)
      for (const m of code.matchAll(/\b(?:create|alter)\s+role\b[^;]*/gi))
        assert.doesNotMatch(m[0], /superuser|bypassrls|createrole|createdb|replication/i)
      assert.equal((code.match(/\bdo \$lyceo\$/g) ?? []).length, 1, 'one block: all of it or nothing')
      assert.match(code, /Nothing was changed/)
      assert.match(code, /has no lyceo_server role or no private schema/)
      // The connection limit is the server role's, never a guess that the pooler might outgrow.
      assert.match(
        code,
        /select case when rolconnlimit < 0 then 40 else rolconnlimit end into connections\s+from pg_roles where rolname = 'lyceo_server'/,
      )
      assert.equal(standalone, /grant usage on schema private to lyceo_local/.test(code))
      assert.equal(!standalone, /grant lyceo_server to lyceo_local with inherit true, set false/.test(code))
    })
  }

  test('only a harmless name and a real verifier get into the SQL', () => {
    const verifier = scramVerifier(newPassword())
    for (const role of [
      'lyceo_server',
      'postgres',
      'lyceo_local; drop role postgres',
      'LYCEO_LOCAL',
      'lyceo_local_',
      "lyceo_local'",
    ]) {
      assert.throws(() => localRoleSql({ role, verifier }), /must be lyceo_local/, role)
      assert.throws(() => removalSql(role), /must be lyceo_local/, role)
    }
    for (const bad of ['a password', "x'; drop role postgres; --", 'SCRAM-SHA-256$4096:salt', ''])
      assert.throws(() => localRoleSql({ verifier: bad }), /not a SCRAM-SHA-256 verifier/, bad)
    assert.match(localRoleSql({ role: 'lyceo_local_ana', verifier }), /create role lyceo_local_ana login inherit;/)
    assert.equal(removalSql(), 'drop role lyceo_local;')
    assert.match(
      removalSql('lyceo_local', true),
      /^revoke all on all functions in schema private from lyceo_local; revoke all on schema private from lyceo_local; drop role lyceo_local;$/,
    )
  })

  test('the login goes through the staging pooler, by name and project, encrypted', () => {
    const url = new URL(loginUrl({ ref: STAGING, host: HOST, password: 'p_w-1' }))
    assert.deepEqual(
      [url.protocol, url.username, url.host, url.pathname, url.search],
      ['postgresql:', `lyceo_local.${STAGING}`, `${HOST}:6543`, '/postgres', '?sslmode=require'],
    )
    assert.throws(() => loginUrl({ ref: 'short', host: HOST, password: 'p' }), /project ref/)
    assert.throws(() => loginUrl({ ref: STAGING, host: `db.${STAGING}.supabase.co`, password: 'p' }), /pooler/)
    assert.throws(() => loginUrl({ ref: STAGING, host: HOST, password: 'p', port: 5433 }), /6543/)
    assert.throws(() => loginUrl({ role: 'postgres', ref: STAGING, host: HOST, password: 'p' }), /lyceo_local/)
    assert.equal(sqlEditorUrl(STAGING), `https://supabase.com/dashboard/project/${STAGING}/sql/new`)
  })
})

describe('what staging must have, read from the migrations', () => {
  const dirOf = join('supabase', 'migrations')
  const migrations = readdirSync(dirOf)
    .filter((f) => /^\d{4}_.+\.sql$/.test(f))
    .map((name) => ({ name, text: readFileSync(join(dirOf, name), 'utf8') }))
  const expected = expectedOnStaging(migrations)

  test('the functions the server role is granted', () => {
    assert.ok(expected.functions.length >= 20)
    for (const f of [
      'usage_reserve',
      'usage_settle',
      'record_attempt',
      'session_item',
      'reveal_hint',
      'calendar_get',
      'account_deletions_pending',
      'delete_exam',
    ])
      assert.ok(expected.functions.includes(f), f)
  })

  test('the tables and columns, each with the migration that brings it', () => {
    const by = new Map(expected.relations.map((r) => [schemaObjectName(r), r.migration]))
    assert.equal(by.has('public.materials.constraint:materials_role_with_assessments'), false)
    assert.equal(by.get('public.materials.constraint:materials_role_with_review_problems'), '0019_review_problems.sql')
    assert.equal(by.get('public.materials'), '0002_learning_loop.sql')
    assert.equal(by.get('private.item_keys'), '0003_trusted_server.sql')
    assert.equal(by.get('public.lesson_sections'), '0007_learning_environment.sql')
    assert.equal(by.get('public.lesson_sections.status'), '0009_lesson_reliability.sql')
    assert.equal(by.get('public.users.technical_depth'), '0010_technical_depth.sql')
    assert.ok(
      new Set([...by.values(), ...(expected.functionRevisions ?? []).map((f) => f.migration)]).has(
        migrations
          .map((m) => m.name)
          .sort()
          .at(-1)!,
      ),
      'the newest migration is covered, including replacements that add no relation',
    )
    assert.deepEqual(expected.functionRevisions?.find((f) => f.name === 'record_attempt'), {
      migration: '0022_assessment_clarifications.sql', name: 'record_attempt', revision: 'lyceo:assessment-clarification-v1',
    })
    assert.equal(expected.functionRevisions?.find((f) => f.name === 'exam_practice_step')?.migration, '0021_exam_learning_evidence.sql')
    assert.deepEqual(expected.functionRevisions?.find((f) => f.name === 'delete_exam'), {
      migration: '0023_exam_deletion.sql', name: 'delete_exam', revision: 'lyceo:exam-deletion-v1',
    })
  })

  test('statements are read, not text: comments and function bodies are not, and a later drop takes back', () => {
    const made = expectedOnStaging([
      {
        name: '0001_a.sql',
        text: `-- create table public.in_a_comment (id int);
          create table if not exists public.kept (id int);
          create table public.gone (id int);
          alter table public.kept add column if not exists a int, add column b text;
          create function private.f(x int) returns void language plpgsql as $$ begin create table public.in_a_body (id int); end $$;
          create function private.g() returns int language sql as $fn$ select 1 $fn$;
          comment on function private.f(int) is 'lyceo:old';
          comment on function private.g() is 'lyceo:temporary';
          grant execute on function private.f(int),
                                    private.g() to lyceo_server;
          grant execute on function private.not_for_the_server() to authenticated;`,
      },
      {
        name: '0002_b.sql',
        text: `drop table public.gone; alter table public.kept drop column b;
          revoke execute on function private.g() from lyceo_server;
          comment on function private.f(int) is 'lyceo:updated';
          comment on function private.g() is null;
          alter table public.renamed rename to other;`,
      },
    ])
    assert.deepEqual(made.functions, ['f'])
    assert.deepEqual(made.functionRevisions, [{ migration: '0002_b.sql', name: 'f', revision: 'lyceo:updated' }])
    assert.deepEqual(
      made.relations.map((r) => [r.table, r.column ?? null, r.migration]),
      [
        ['kept', null, '0001_a.sql'],
        ['kept', 'a', '0001_a.sql'],
      ],
    )
  })
})

describe('asking Supabase with the public key', () => {
  const url = `https://${STAGING}.supabase.co`
  const origin = 'http://localhost:3000'
  const supabase = (options: { settings?: number; google?: boolean }) => {
    const seen: { url: string; method: string; headers: Record<string, string> }[] = []
    const send = (async (input: string | URL | Request, init?: RequestInit) => {
      seen.push({
        url: String(input),
        method: init?.method ?? 'GET',
        headers: (init?.headers ?? {}) as Record<string, string>,
      })
      return new Response(JSON.stringify({ external: { google: options.google ?? true, email: true } }), {
        status: options.settings ?? 200,
      })
    }) as typeof fetch
    return { send, seen }
  }
  const ask = async (options: Parameters<typeof supabase>[0]) => {
    const s = supabase(options)
    const results = await checkSupabaseApi(`${url}/`, SECRETS.publishable, origin, s.send)
    noSecretIn(JSON.stringify(results))
    return { results, seen: s.seen, by: Object.fromEntries(results.map((r) => [r.check, r.result])) }
  }

  test('one read of the public settings: the key is accepted and Google is on', async () => {
    const { results, seen } = await ask({})
    assert.deepEqual(
      results.map((r) => r.result),
      ['PASS', 'PASS', 'SKIP'],
    )
    assert.deepEqual(seen, [
      { url: `${url}/auth/v1/settings`, method: 'GET', headers: { apikey: SECRETS.publishable } },
    ])
  })

  test('the sign-in endpoint is never called (it would store a row on staging); the redirect is said, not checked', async () => {
    const { results, seen } = await ask({})
    assert.ok(!seen.some((s) => s.url.includes('/authorize')))
    const last = results.at(-1)!
    assert.equal(last.check, `signing in from ${origin} comes back to it`)
    assert.match(last.detail, /Redirect URLs must list http:\/\/localhost:3000\/\*\*/)
  })

  test('a key the project refuses, and Google turned off', async () => {
    const refused = await ask({ settings: 401 })
    assert.deepEqual(
      refused.results.map((r) => [r.check, r.result]),
      [['Supabase accepts the public key', 'FAIL']],
    )
    assert.equal((await ask({ google: false })).by['Google sign-in is on in this project'], 'FAIL')
  })
})

describe('asking the bucket with its own token', () => {
  // A stand-in for R2 that speaks just enough S3: list, delete, and the browser's preflight.
  let server: Server
  let endpoint = ''
  const behaviour = { list: 'ok', remove: 'ok', cors: ['http://localhost:3000'] as string[] }
  const seen: { method: string; path: string; signed: boolean }[] = []
  const xmlError = (code: string) =>
    `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${code}</Message></Error>`

  before(async () => {
    server = createServer((req, res) => {
      const path = (req.url ?? '').split('?')[0]
      seen.push({
        method: req.method ?? '',
        path,
        signed: /Credential=/.test(req.headers.authorization ?? '') || /X-Amz-Credential=/.test(req.url ?? ''),
      })
      const fail = (status: number, code: string) =>
        res.writeHead(status, { 'content-type': 'application/xml' }).end(xmlError(code))
      if (req.method === 'OPTIONS') {
        const origin = String(req.headers.origin)
        return res
          .writeHead(
            behaviour.cors.includes(origin) ? 204 : 403,
            behaviour.cors.includes(origin) ? { 'access-control-allow-origin': origin } : {},
          )
          .end()
      }
      if (req.method === 'GET') {
        if (behaviour.list !== 'ok') return fail(behaviour.list === 'NoSuchBucket' ? 404 : 403, behaviour.list)
        return res
          .writeHead(200, { 'content-type': 'application/xml' })
          .end(
            '<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>staging</Name><KeyCount>0</KeyCount><MaxKeys>1</MaxKeys><IsTruncated>false</IsTruncated></ListBucketResult>',
          )
      }
      if (req.method === 'DELETE')
        return behaviour.remove === 'ok' ? res.writeHead(204).end() : fail(403, behaviour.remove)
      res.writeHead(405).end()
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  after(() => server.close())

  const ask = async (set: Partial<typeof behaviour> = {}, tryWrite = false) => {
    Object.assign(behaviour, { list: 'ok', remove: 'ok', cors: ['http://localhost:3000'] }, set)
    seen.length = 0
    const results = await checkBucket(
      { bucket: 'staging', endpoint, accessKeyId: SECRETS.bucketId, secretAccessKey: SECRETS.bucketSecret },
      'http://localhost:3000',
      tryWrite,
    )
    assert.ok(
      !JSON.stringify(results).includes(SECRETS.bucketSecret) && !JSON.stringify(results).includes(SECRETS.bucketId),
    )
    return results
  }

  test('by default it only reads: a list of one, and the browser’s preflight', async () => {
    const results = await ask()
    assert.deepEqual(
      results.map((r) => r.result),
      ['PASS', 'SKIP', 'PASS'],
    )
    assert.match(results[1].detail, /not tried.*--can-write/)
    assert.deepEqual(
      seen.map((s) => s.method),
      ['GET', 'OPTIONS'],
    )
    assert.ok(seen.every((s) => s.signed))
    assert.equal(seen[1].path, '/staging/local-check/preflight')
  })

  test('asked whether the token may write, it requests the deletion of a name that doesn’t exist, and nothing else', async () => {
    const results = await ask({}, true)
    assert.deepEqual(
      results.map((r) => r.result),
      ['PASS', 'PASS', 'PASS'],
    )
    assert.deepEqual(
      seen.map((s) => s.method),
      ['GET', 'DELETE', 'OPTIONS'],
    )
    assert.match(seen[1].path, /^\/staging\/local-check\/[a-z0-9]+-does-not-exist$/)
    assert.ok(!seen.some((s) => s.method === 'PUT' || s.method === 'POST'), 'nothing is ever uploaded')
  })

  test('a token for another bucket, a wrong key, a bucket that isn’t there', async () => {
    const denied = await ask({ list: 'AccessDenied' }, true)
    assert.deepEqual(
      denied.map((r) => [r.result, r.detail]),
      [['FAIL', 'refused: the token is not allowed on this bucket']],
    )
    assert.equal(seen.length, 1, 'and nothing else is tried')
    assert.match((await ask({ list: 'InvalidAccessKeyId' }))[0].detail, /not what Cloudflare issued/)
    assert.match((await ask({ list: 'SignatureDoesNotMatch' }))[0].detail, /not what Cloudflare issued/)
    assert.match((await ask({ list: 'NoSuchBucket' }))[0].detail, /no bucket of that name/)
  })

  test('a read-only token is named as one, and uploads from an origin the bucket doesn’t list only warn', async () => {
    const readOnly = await ask({ remove: 'AccessDenied' }, true)
    assert.deepEqual(
      readOnly.map((r) => r.result),
      ['PASS', 'WARN', 'PASS'],
    )
    assert.match(readOnly[1].detail, /^read only: everything shows/)
    const noCors = await ask({ cors: ['https://lyceo.example'] })
    assert.deepEqual(
      noCors.map((r) => r.result),
      ['PASS', 'SKIP', 'WARN'],
    )
    assert.match(noCors[2].detail, /CORS policy/)
  })
})

describe('the commands, run the way a person runs them', () => {
  const node = (script: string, args: string[], input?: string) => {
    const ran = spawnSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', script, ...args], {
      encoding: 'utf8',
      input,
      // A shell with nothing of Lyceo's in it, so only the files decide.
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        TMPDIR: process.env.TMPDIR,
      } as unknown as NodeJS.ProcessEnv,
      timeout: 120_000,
    })
    return { code: ran.status, out: `${ran.stdout}${ran.stderr}` }
  }
  const mode = (file: string) => (statSync(file).mode & 0o777).toString(8)
  const d = dir()
  const env = join(d, '.env.local')
  const pulled = join(d, '.env.preview.local')
  const sqlFile = join(d, 'role.sql')
  const shown: string[] = []
  const run = (script: string, args: string[], input?: string) => {
    const ran = node(script, args, input)
    shown.push(ran.out)
    return ran
  }
  before(() => {
    writeFileSync(env, LOCAL_BEFORE, { mode: 0o644 })
    writeFileSync(pulled, PREVIEW)
  })

  test('merge shows the plan and writes nothing until told to', () => {
    const dry = run('scripts/local-env.ts', ['merge', '--from', pulled, '--into', env])
    assert.equal(dry.code, 0, dry.out)
    assert.match(dry.out, /from Preview\s+NEXT_PUBLIC_SUPABASE_URL/)
    assert.match(dry.out, /removed\s+NEXT_PUBLIC_SUPABASE_ANON_KEY/)
    assert.match(dry.out, /MISSING\s+LYCEO_SERVER_DATABASE_URL/)
    assert.match(dry.out, new RegExp(`Supabase project after this: ${STAGING}`))
    assert.match(dry.out, /Nothing was written/)
    assert.equal(readFileSync(env, 'utf8'), LOCAL_BEFORE)
    assert.deepEqual(readdirSync(d).sort(), ['.env.local', '.env.preview.local'])
  })

  test('merge --write keeps a copy, writes the file for its owner only, and is done after one run', () => {
    const wrote = run('scripts/local-env.ts', ['merge', '--from', pulled, '--into', env, '--write'])
    assert.equal(wrote.code, 0, wrote.out)
    const copies = readdirSync(d).filter((f) => f.startsWith('.env.local.backup-'))
    assert.equal(copies.length, 1)
    assert.equal(readFileSync(join(d, copies[0]), 'utf8'), LOCAL_BEFORE)
    assert.deepEqual([mode(env), mode(join(d, copies[0]))], ['600', '600'])
    assert.equal(readFileSync(env, 'utf8'), applyMerge(LOCAL_BEFORE, PREVIEW, planMerge(LOCAL_BEFORE, PREVIEW)))
    const again = run('scripts/local-env.ts', ['merge', '--from', pulled, '--into', env, '--write'])
    assert.match(again.out, /already is what this would write/)
    assert.equal(readdirSync(d).filter((f) => f.startsWith('.env.local.backup-')).length, 1)
  })

  test('the role script refuses another project, production, and a host that is not the pooler', () => {
    const before = readFileSync(env, 'utf8')
    const other = run('scripts/db/local-role.ts', ['--ref', PROD, '--host', HOST, '--into', env, '--sql-out', sqlFile])
    assert.equal(other.code, 3)
    assert.match(other.out, new RegExp(`points at project ${STAGING}, and you named ${PROD}`))
    const production = run('scripts/db/local-role.ts', [
      '--ref',
      STAGING,
      '--production-ref',
      STAGING,
      '--host',
      HOST,
      '--into',
      env,
      '--sql-out',
      sqlFile,
    ])
    assert.equal(production.code, 3)
    assert.match(production.out, /PRODUCTION project\. Nothing was changed\./)
    const direct = run('scripts/db/local-role.ts', [
      '--ref',
      STAGING,
      '--host',
      `db.${STAGING}.supabase.co`,
      '--into',
      env,
      '--sql-out',
      sqlFile,
    ])
    assert.equal(direct.code, 2)
    const empty = join(d, 'empty.env')
    writeFileSync(empty, 'ANTHROPIC_API_KEY=x\n')
    const unmerged = run('scripts/db/local-role.ts', [
      '--ref',
      STAGING,
      '--host',
      HOST,
      '--into',
      empty,
      '--sql-out',
      sqlFile,
    ])
    assert.equal(unmerged.code, 2)
    assert.match(unmerged.out, /doesn't say which Supabase project it uses/)
    assert.equal(readFileSync(env, 'utf8'), before)
    assert.ok(!readdirSync(d).includes('role.sql'))
  })

  let password = ''
  test('the role script stores the login, writes the SQL for a person to run, and shows neither secret', () => {
    const made = run('scripts/db/local-role.ts', [
      '--ref',
      STAGING,
      '--production-ref',
      PROD,
      '--host',
      HOST,
      '--into',
      env,
      '--sql-out',
      sqlFile,
    ])
    assert.equal(made.code, 0, made.out)
    const url = valuesOf(readFileSync(env, 'utf8')).get('LYCEO_SERVER_DATABASE_URL')!
    const login = describeDatabaseUrl(url)
    assert.deepEqual(login, {
      ok: true,
      role: 'lyceo_local',
      ref: STAGING,
      host: HOST,
      port: 6543,
      pooler: true,
      ssl: true,
    })
    password = decodeURIComponent(new URL(url).password)
    assert.match(password, /^[A-Za-z0-9_-]{43}$/)
    const sql = readFileSync(sqlFile, 'utf8')
    assert.deepEqual([mode(env), mode(sqlFile)], ['600', '600'])
    // The SQL is for the password in the file: its verifier, recomputed from the stored salt, is the one written.
    const [, iterations, salt] = /SCRAM-SHA-256\$(\d+):([A-Za-z0-9+/=]+)\$/.exec(sql)!
    assert.ok(sql.includes(scramVerifier(password, Buffer.from(salt, 'base64'), Number(iterations))))
    for (const [what, text] of [
      ['the output', made.out],
      ['the SQL', sql],
    ] as const) {
      assert.ok(!text.includes(password), `${what} holds the password`)
      assert.ok(!text.includes(url), `${what} holds the connection string`)
    }
    assert.ok(!made.out.includes('SCRAM-SHA-256$'), 'the verifier is not printed either')
    assert.match(made.out, new RegExp(`https://supabase\\.com/dashboard/project/${STAGING}/sql/new`))
    assert.match(made.out, /drop role lyceo_local;/)
    // Run again: a new password, and the SQL that goes with it.
    const second = run('scripts/db/local-role.ts', [
      '--ref',
      STAGING,
      '--host',
      HOST,
      '--into',
      env,
      '--sql-out',
      sqlFile,
      '--days',
      '30',
    ])
    assert.match(second.out, /replaces this machine’s earlier login/)
    assert.match(second.out, /stops working on \d{4}-\d{2}-\d{2}/)
    const next = decodeURIComponent(
      new URL(valuesOf(readFileSync(env, 'utf8')).get('LYCEO_SERVER_DATABASE_URL')!).password,
    )
    assert.notEqual(next, password)
    assert.ok(!second.out.includes(next))
    password = next
  })

  test('set takes a secret from a pipe or a prompt, never from the command line, and says only its length', () => {
    const id = run(
      'scripts/local-env.ts',
      ['set', 'LYCEO_MATERIALS_R2_ACCESS_KEY_ID', '--into', env],
      `${SECRETS.bucketId}\n`,
    )
    assert.equal(id.code, 0, id.out)
    assert.match(id.out, /LYCEO_MATERIALS_R2_ACCESS_KEY_ID is set in \.env\.local \(32 characters\)/)
    const secret = run(
      'scripts/local-env.ts',
      ['set', 'LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY', '--into', env],
      `  ${SECRETS.bucketSecret}  \n`,
    )
    assert.equal(secret.code, 0, secret.out)
    assert.doesNotMatch(secret.out, /another shape/)
    const stored = valuesOf(readFileSync(env, 'utf8'))
    assert.equal(stored.get('LYCEO_MATERIALS_R2_ACCESS_KEY_ID'), SECRETS.bucketId)
    assert.equal(stored.get('LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY'), SECRETS.bucketSecret)
    assert.equal(mode(env), '600')

    const before = readFileSync(env, 'utf8')
    assert.equal(
      run('scripts/local-env.ts', ['set', 'LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY', '--into', env], '\n').code,
      2,
    )
    assert.match(
      run('scripts/local-env.ts', ['set', 'NOT_A_LYCEO_VARIABLE', '--into', env], 'x\n').out,
      /is not a variable Lyceo reads/,
    )
    assert.match(
      run('scripts/local-env.ts', ['set', 'LYCEO_SERVER_DATABASE_URL', '--into', env], 'x\n').out,
      /npm run local:role/,
    )
    assert.equal(readFileSync(env, 'utf8'), before)
  })

  test('check reads the files as next dev will and finds the finished setup complete', () => {
    const checked = run('scripts/local-env.ts', [
      'check',
      '--dir',
      d,
      '--ref',
      STAGING,
      '--production-ref',
      PROD,
      '--from',
      pulled,
    ])
    assert.equal(checked.code, 0, checked.out)
    assert.doesNotMatch(checked.out, /^\s+(FAIL|WARN)\b/m)
    assert.match(checked.out, /PASS\s+learningLoopEnabled\(\)\s+true: localhost shows the new My Academy/)
    assert.match(
      checked.out,
      new RegExp(`PASS\\s+public and private connections reach the same project\\s+both are ${STAGING}`),
    )
    assert.match(checked.out, /Nothing to fix\. Now ask staging too/)
  })

  test('check on the file as it was says why localhost shows the old dashboard, and stops at production', () => {
    const old = dir()
    writeFileSync(join(old, '.env.local'), LOCAL_BEFORE, { mode: 0o600 })
    const checked = run('scripts/local-env.ts', ['check', '--dir', old, '--production-ref', PROD, '--live'])
    assert.equal(checked.code, 1)
    assert.match(checked.out, /FAIL\s+learningLoopEnabled\(\)\s+false: localhost shows the old dashboard/)
    assert.match(
      checked.out,
      /still missing: LYCEO_SERVER_DATABASE_URL, LYCEO_MATERIALS_BUCKET, LYCEO_MATERIALS_R2_ACCESS_KEY_ID, LYCEO_MATERIALS_R2_SECRET_ACCESS_KEY/,
    )
    assert.match(checked.out, /THIS IS THE PRODUCTION PROJECT/)
    // And with --live it goes no further than saying so.
    assert.match(checked.out, /FAIL\s+asking staging\s+not done: this is the production project/)
  })

  test('a directory with no .env.local, and a command that doesn’t exist', () => {
    const none = run('scripts/local-env.ts', ['check', '--dir', dir()])
    assert.equal(none.code, 1)
    assert.match(none.out, /FAIL\s+files next dev reads/)
    const usage = run('scripts/local-env.ts', ['help'])
    assert.equal(usage.code, 2)
    assert.match(usage.out, /npm run local:env -- merge --from/)
  })

  test('nothing any of these commands printed carries a value', () => {
    assert.ok(shown.length >= 15)
    noSecretIn(shown.join('\n'), [password])
  })
})
