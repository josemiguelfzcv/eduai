// Adopt only the four legacy migrations reviewed in staging database run 15.
// This never executes their SQL, changes their objects, or reads student rows.
// The manifest is provenance for adoption: applied_at is the adoption time,
// and 0018 is recorded together with the final constraint that supersedes it in 0019.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { collectMigrationAudit } from './migration-audit.mjs'

const PROJECT_REF = 'rbdzoezwgkslejozeepp'
const MIGRATION_ROLE = 'postgres'
const POSTGRES_MAJOR = 17
const LEGACY_NAMES = Object.freeze([
  '0011_notes.sql', '0018_material_types.sql', '0019_review_problems.sql', '0020_exam_pdf_checkpoints.sql',
])
const RELATIONS = Object.freeze([
  'private.exam_pdf_checkpoints', 'public.materials', 'public.note_ink', 'public.notes',
])
const manifest = JSON.parse(readFileSync(new URL('./verified-staging-legacy.json', import.meta.url), 'utf8'))
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const refuse = (message) => { throw new Error(`Legacy reconciliation refused: ${message}`) }

// Object property order is not catalog state. Preserve every value and array
// order; do not normalize owners, definitions, grants, whitespace, or names.
function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value !== null && typeof value === 'object')
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
  const serialized = JSON.stringify(value)
  if (serialized === undefined) refuse('the catalog contains a non-JSON value.')
  return serialized
}

function assertEnvironment(context) {
  if (context?.migration_role !== MIGRATION_ROLE) refuse('the migration role must be postgres.')
  const versionNumber = Number(context.postgres_version_num)
  const textVersion = String(context.postgres_version).match(/^(\d+)(?:\.(\d+))?(?:\s.*)?$/)
  const textMajor = Number(textVersion?.[1])
  const textPatch = Number(textVersion?.[2] ?? 0)
  if (!Number.isInteger(versionNumber) || Math.floor(versionNumber / 10000) !== POSTGRES_MAJOR
      || textMajor !== POSTGRES_MAJOR || textPatch >= 10000
      || versionNumber !== textMajor * 10000 + textPatch)
    refuse('the catalog must report a consistent PostgreSQL major version 17.')
}

function comparableAudit(audit) {
  // The observed patch remains in provenance. Only these two version fields
  // are excluded, after checking their major above. All deparsed definitions,
  // both function hashes, owners, privileges, and other metadata remain exact.
  return Object.fromEntries(Object.entries(audit).filter(([key]) =>
    key !== 'postgres_version' && key !== 'postgres_version_num'))
}

if (manifest.manifestVersion !== 1 || manifest.projectRef !== PROJECT_REF
    || manifest.migrationRole !== MIGRATION_ROLE || manifest.postgresMajor !== POSTGRES_MAJOR
    || manifest.auditRun !== 15 || !Array.isArray(manifest.migrations)
    || stableJson(manifest.migrations.map((migration) => migration.name)) !== stableJson(LEGACY_NAMES)
    || manifest.migrations.some((migration) => !/^[a-f0-9]{64}$/.test(migration.sha256)))
  refuse('the checked-in manifest does not describe the fixed reviewed scope.')
assertEnvironment(manifest.auditSnapshot)
const referenceSnapshot = stableJson(comparableAudit(manifest.auditSnapshot))
const fingerprint = sha256(referenceSnapshot)
if (fingerprint !== manifest.fingerprint) refuse('the checked-in audit fingerprint is inconsistent.')

/** Pure validation, also used by the local regression tests. No override exists. */
export function validateLegacyAudit(audit) {
  assertEnvironment(audit)
  if (stableJson(comparableAudit(audit)) !== referenceSnapshot)
    refuse('the current catalog differs from the exact reviewed snapshot in run 15.')
  return fingerprint
}

function assertTarget({ projectRef, migrationDir }) {
  if (projectRef !== PROJECT_REF) refuse('this adoption is limited to the reviewed staging project.')
  if (typeof migrationDir !== 'string' || !migrationDir) refuse('a migration directory is required.')
}

function verifyMigrationFiles(migrationDir) {
  for (const migration of manifest.migrations) {
    let contents
    try {
      contents = readFileSync(join(migrationDir, migration.name))
    } catch {
      refuse(`the reviewed source file ${migration.name} could not be read.`)
    }
    if (sha256(contents) !== migration.sha256)
      refuse(`the source SHA-256 for ${migration.name} differs from the reviewed file.`)
  }
}

async function prepareTransaction(tx) {
  await tx`select pg_catalog.set_config('search_path', 'pg_catalog', true),
    pg_catalog.set_config('lock_timeout', '5s', true),
    pg_catalog.set_config('statement_timeout', '15s', true)`
  const [context] = await tx`select current_user as migration_role,
    pg_catalog.current_setting('server_version') as postgres_version,
    pg_catalog.current_setting('server_version_num') as postgres_version_num`
  assertEnvironment(context)
}

async function alreadyRecorded(tx) {
  const rows = await tx`select name, sha256 from private.schema_migrations
    where name in ${tx(LEGACY_NAMES)} order by name`
  for (const row of rows) {
    const expected = manifest.migrations.find((migration) => migration.name === row.name)
    if (!expected || row.sha256 !== expected.sha256)
      refuse(`the ledger hash for ${row.name} conflicts with the reviewed source.`)
  }
  if (!rows.length) return false
  if (rows.length !== LEGACY_NAMES.length || new Set(rows.map((row) => row.name)).size !== LEGACY_NAMES.length)
    refuse('the legacy history is partial; expected none or all four reviewed entries.')
  return true
}

async function assertAdditionalCatalogGuards(tx) {
  // These two catalog-only checks cover properties absent from run 15 without
  // assuming that its limited snapshot measured them. No application row is read.
  const relations = await tx`
    select n.nspname || '.' || c.relname as object, c.relkind::text as kind,
      c.relispartition as partition,
      exists (select 1 from pg_catalog.pg_inherits i
        where i.inhrelid = c.oid or i.inhparent = c.oid) as inheritance,
      exists (select 1 from pg_catalog.pg_rewrite r where r.ev_class = c.oid) as rules
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where (n.nspname = 'public' and c.relname in ('materials', 'notes', 'note_ink'))
      or (n.nspname = 'private' and c.relname = 'exam_pdf_checkpoints')
    order by n.nspname, c.relname`
  if (relations.length !== RELATIONS.length || relations.some((relation) =>
    !RELATIONS.includes(relation.object) || relation.kind !== 'r' || relation.partition
      || relation.inheritance || relation.rules))
    refuse('the reviewed relations must be ordinary tables without inheritance, partitions or rewrite rules.')
  const collations = await tx`
    select n.nspname || '.' || c.relname as object, a.attname as column
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = c.oid
    where a.attnum > 0 and not a.attisdropped and a.attcollation <> 0
      and a.attcollation <> 'pg_catalog."default"'::pg_catalog.regcollation
      and ((n.nspname = 'public' and c.relname in ('materials', 'notes', 'note_ink'))
        or (n.nspname = 'private' and c.relname = 'exam_pdf_checkpoints'))
    order by n.nspname, c.relname, a.attnum`
  if (collations.length) refuse('a reviewed relation has a non-default column collation.')
}

const receipt = (recorded) => ({ alreadyRecorded: recorded, auditRun: manifest.auditRun, fingerprint })

/** Read-only preview. The write path repeats every check after taking its locks. */
export async function previewLegacyReconciliation(sql, options) {
  assertTarget(options)
  return sql.begin('read only', async (tx) => {
    await prepareTransaction(tx)
    verifyMigrationFiles(options.migrationDir)
    const recorded = await alreadyRecorded(tx)
    validateLegacyAudit(await collectMigrationAudit(tx, [...LEGACY_NAMES]))
    await assertAdditionalCatalogGuards(tx)
    return { names: recorded ? [] : [...LEGACY_NAMES], ...receipt(recorded) }
  })
}

/**
 * Insert the four verified ledger entries, or leave four matching entries intact.
 * The caller receives a receipt only after COMMIT. There is no upsert or SQL replay.
 * The normal migration runner must lock the ledger before reading or applying any
 * migration, too. This protocol cannot serialize external administrative function DDL.
 */
export async function reconcileLegacyHistory(sql, options) {
  assertTarget(options)
  return sql.begin(async (tx) => {
    await prepareTransaction(tx)
    // Re-read local sources inside this transaction; a preview is not permission
    // to adopt a different file later, even when the entries already exist.
    verifyMigrationFiles(options.migrationDir)
    await tx`lock table private.schema_migrations in share row exclusive mode`
    await tx`lock table private.exam_pdf_checkpoints, public.materials,
      public.note_ink, public.notes in share mode`
    const recorded = await alreadyRecorded(tx)
    if (recorded) return { adopted: [], ...receipt(true) }
    validateLegacyAudit(await collectMigrationAudit(tx, [...LEGACY_NAMES]))
    await assertAdditionalCatalogGuards(tx)
    for (const migration of manifest.migrations)
      await tx`insert into private.schema_migrations (name, sha256)
        values (${migration.name}, ${migration.sha256})`
    return { adopted: [...LEGACY_NAMES], ...receipt(false) }
  })
}
