// Gives this machine its own login on STAGING's database, lyceo_local, without touching lyceo_server (whose password
// only Vercel and GitHub hold; scripts/db/server-role.mjs rotates that one, and this script never does).
//
//   npm run local:role -- --ref <staging project ref> --host <pooler host> [--copy]
//       [--into .env.local] [--days <n>] [--standalone] [--role lyceo_local_<name>]
//       [--production-ref <ref>] [--sql-out <file>] [--print-sql]
//
// All of it happens on this machine, and it opens no connection to anything:
//   1. a random password is made, and the SCRAM-SHA-256 verifier Postgres would store for it;
//   2. the connection string goes into .env.local as LYCEO_SERVER_DATABASE_URL (a copy of the file is saved first);
//   3. the SQL that creates the role (or gives an existing lyceo_local this new password) is written to a private
//      file and, with --copy, put on the clipboard.
// What is left to a person: pasting that SQL into the STAGING project's SQL editor and running it. The SQL carries
// the verifier, never the password, and neither is printed here.
//
// --ref and --host are both in the staging project: Connect > Transaction pooler.
// Run it again to change the password: the old one stops working when the new SQL runs.
import { spawnSync } from 'node:child_process'
import { copyFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { assignment, valuesOf, withAssignment } from '../local/env-file'
import { backup, readText, writePrivate } from '../local/files'
import {
  LOCAL_ROLE,
  localRoleSql,
  loginUrl,
  newPassword,
  POOLER_HOST,
  PROJECT_REF,
  removalSql,
  scramVerifier,
  SERVER_ROLE,
  sqlEditorUrl,
} from '../local/role'
import { describeDatabaseUrl, refOfSupabaseUrl } from '../local/staging'

const argv = process.argv.slice(2)
const flag = (name: string) => argv.includes(`--${name}`)
const option = (name: string) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined
}
function stop(message: string, code = 2): never {
  console.error(message)
  process.exit(code)
}

const ref = option('ref') ?? ''
const host = option('host') ?? ''
const role = option('role') ?? 'lyceo_local'
const standalone = flag('standalone')
const productionRef = option('production-ref') ?? process.env.PRODUCTION_SUPABASE_REF?.trim()
const into = resolve(option('into') ?? '.env.local')
const days = option('days')

if (!PROJECT_REF.test(ref) || !POOLER_HOST.test(host))
  stop(
    [
      'Usage: npm run local:role -- --ref <staging project ref> --host <aws-...pooler.supabase.com> [--copy]',
      'Both are in the staging project: Connect > Transaction pooler.',
    ].join('\n'),
  )
if (!LOCAL_ROLE.test(role)) stop('--role must be lyceo_local or lyceo_local_<name> (lowercase letters and digits).')
if (days !== undefined && !(Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 3650))
  stop('--days is a whole number of days, from 1 to 3650.')
if (productionRef && productionRef === ref) stop('That is the PRODUCTION project. Nothing was changed.', 3)

// The file must already point at the same project: a server login for one project beside the public address of
// another is the mix-up this refuses to create.
const before = readText(into)
const current = valuesOf(before)
const publicRef = refOfSupabaseUrl(current.get('NEXT_PUBLIC_SUPABASE_URL'))
if (!publicRef)
  stop(
    `${basename(into)} doesn't say which Supabase project it uses (NEXT_PUBLIC_SUPABASE_URL).\n` +
      'Bring it in line with Preview first: npm run local:env -- merge --from <pulled file> --write\nNothing was changed.',
  )
if (publicRef !== ref)
  stop(
    `${basename(into)} points at project ${publicRef}, and you named ${ref}.\n` +
      'The server login has to be for the same project the browser uses. Nothing was changed.',
    3,
  )

const password = newPassword()
const validUntil = days ? new Date(Date.now() + Number(days) * 86_400_000) : null
const sql = localRoleSql({ role, verifier: scramVerifier(password), validUntil, standalone })
const url = loginUrl({ role, ref, host, password })

// What this replaces, said by name.
const previous = describeDatabaseUrl(current.get('LYCEO_SERVER_DATABASE_URL'))
const replaced = !previous.ok
  ? null
  : previous.role === SERVER_ROLE
    ? `It replaces a ${SERVER_ROLE} login that was in the file (still in the copy). ${SERVER_ROLE} itself is not touched.`
    : previous.role === role
      ? 'It replaces this machine’s earlier login: that password stops working when you run the new SQL.'
      : `It replaces a login as ${previous.role} that was in the file (still in the copy).`

const copy = backup(into)
writePrivate(
  into,
  withAssignment(
    before,
    'LYCEO_SERVER_DATABASE_URL',
    assignment('LYCEO_SERVER_DATABASE_URL', url),
    'This machine’s own credentials for staging',
  ),
)
if (valuesOf(readFileSync(into, 'utf8')).get('LYCEO_SERVER_DATABASE_URL') !== url) {
  if (copy) copyFileSync(copy, into)
  stop('The file did not read back what was written, so it was put back as it was. Nothing was changed.', 1)
}

const sqlFile = resolve(option('sql-out') ?? join(tmpdir(), `${role}-${ref}.sql`))
writePrivate(sqlFile, sql)

let copied = false
if (flag('copy'))
  for (const [command, args] of [
    ['pbcopy', []],
    ['wl-copy', []],
    ['xclip', ['-selection', 'clipboard']],
  ] as const) {
    const ran = spawnSync(command, args, { input: sql, stdio: ['pipe', 'ignore', 'ignore'] })
    if (!ran.error && ran.status === 0) {
      copied = true
      break
    }
  }

const lines = [
  '',
  `${role} for the staging project ${ref}${standalone ? ' (standalone: its own grants, no tie to lyceo_server)' : ''}`,
  '',
  `  1. Done here: ${basename(into)} holds LYCEO_SERVER_DATABASE_URL (${role}.${ref} at ${host}:6543).`,
  ...(replaced ? [`     ${replaced}`] : []),
  `     ${copy ? `The file as it was: ${basename(copy)}` : 'There was no file before.'}`,
  '',
  `  2. Yours to do: run the SQL in the STAGING project's SQL editor.`,
  `       ${sqlEditorUrl(ref)}`,
  copied
    ? '     It is on your clipboard: check the project is staging, paste, Run.'
    : flag('copy')
      ? `     No clipboard tool was found. Copy it yourself:  pbcopy < ${sqlFile}`
      : `     Copy it:  pbcopy < ${sqlFile}`,
  `     The file: ${sqlFile}`,
  '     It carries the password’s verifier, not the password, and it never alters lyceo_server.',
  `     It answers with two rows, ${role} and ${SERVER_ROLE}: neither is a superuser or bypasses RLS, both can call`,
  '     the same number of private functions, and both touch 0 tables. If it stops with an error, nothing was',
  '     changed: the message says why.',
  ...(standalone
    ? []
    : [
        '     Should the error be about permission to grant lyceo_server, run this script again with --standalone',
        '     and use the SQL it writes then.',
      ]),
  ...(validUntil
    ? [
        `     The password stops working on ${validUntil.toISOString().slice(0, 10)}; run this script again before then.`,
      ]
    : []),
  '',
  '  3. Then:  npm run local:env -- check --live',
  `     and afterwards:  rm ${sqlFile}`,
  '',
  `To take this login away later, in the same SQL editor:  ${removalSql(role, standalone)}`,
  '',
]
console.log(lines.join('\n'))
if (flag('print-sql')) console.log(sql)
