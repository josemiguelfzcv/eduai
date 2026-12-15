// The one-project legacy reconciliation records audited history; it must never replay
// 0018 over a populated database whose material roles already include review_problems.
// These tests use only the disposable Supabase-shaped database from the DB harness.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, test } from 'node:test'
import postgres from 'postgres'
import { auditUntrackedMigrations } from '../../scripts/db/migration-audit.mjs'
import {
  previewLegacyReconciliation, reconcileLegacyHistory, validateLegacyAudit,
} from '../../scripts/db/reconcile-staging-legacy.mjs'
import { createTestDb, makeUser, MIGRATIONS, skipReason, TEST_URL, type TestDb, type Tx } from './harness'

const migrationDir = join(import.meta.dirname, '..', '..', 'supabase', 'migrations')
const manifestPath = join(import.meta.dirname, '..', '..', 'scripts', 'db', 'verified-staging-legacy.json')
const projectRef = 'rbdzoezwgkslejozeepp'
const options = { projectRef, migrationDir }
const legacy = [
  '0011_notes.sql', '0018_material_types.sql', '0019_review_problems.sql', '0020_exam_pdf_checkpoints.sql',
]
const checkpointSignature = 'private.exam_pdf_checkpoint(text,uuid,bigint,bigint,bigint,text,integer,integer,boolean,uuid,jsonb)'

async function sourceHash(name: string) {
  return createHash('sha256').update(await readFile(join(migrationDir, name))).digest('hex')
}

async function reviewedManifest() {
  return JSON.parse(await readFile(manifestPath, 'utf8'))
}

function fixtureAdmin(database: string) {
  const url = new URL(TEST_URL!)
  url.pathname = '/' + database
  // Match the migrator's one-connection pool: a nested transaction on the root
  // client would otherwise be hidden by the harness's larger administrative pool.
  return postgres(url.toString(), { max: 1, onnotice: () => {} })
}

describe('the reviewed legacy catalog fingerprint', () => {
  test('identifies the approved run and exact snapshot', async () => {
    const manifest = await reviewedManifest()
    assert.equal(manifest.auditRun, 15)
    assert.match(manifest.auditCommit, /^5eeb2a/)
    assert.equal(validateLegacyAudit(manifest.auditSnapshot), manifest.fingerprint)
  })

  test('accepts another coherent PostgreSQL 17 patch without changing the object fingerprint', async () => {
    const manifest = await reviewedManifest()
    const audit = structuredClone(manifest.auditSnapshot)
    audit.postgres_version = '17.13'
    audit.postgres_version_num = '170013'
    assert.equal(validateLegacyAudit(audit), manifest.fingerprint)
  })

  test('refuses another PostgreSQL major version', async () => {
    const { auditSnapshot } = await reviewedManifest()
    auditSnapshot.postgres_version = '18.1'
    auditSnapshot.postgres_version_num = '180001'
    assert.throws(() => validateLegacyAudit(auditSnapshot), /postgres|version|17/i)
  })

  test('refuses inconsistent server version metadata', async () => {
    const { auditSnapshot } = await reviewedManifest()
    auditSnapshot.postgres_version = '17.13'
    auditSnapshot.postgres_version_num = '170012'
    assert.throws(() => validateLegacyAudit(auditSnapshot), /postgres|version|coherent|consistent/i)
  })
})

async function ledger(db: TestDb) {
  // Include dates: a repeat must not silently replace a previously recorded entry.
  return [...await db.admin`select name, sha256, applied_at from private.schema_migrations order by name`]
}

async function audit(db: TestDb) {
  return auditUntrackedMigrations(db.admin, legacy)
}

async function applicationRows(db: TestDb) {
  // Only synthetic fixture records exist in these databases.
  const [row] = await db.admin`
    select
      (select coalesce(jsonb_agg(to_jsonb(n) order by n.id), '[]'::jsonb) from public.notes n) as notes,
      (select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]'::jsonb) from public.note_ink i) as ink,
      (select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]'::jsonb) from public.materials m) as materials,
      (select coalesce(jsonb_agg(to_jsonb(p) order by p.source_key), '[]'::jsonb)
        from private.exam_pdf_checkpoints p) as checkpoints`
  return row
}

async function seedPopulatedDatabase(db: TestDb) {
  const student = await makeUser(db, 'reconciliation-fixture@example.test')
  const [course] = await db.admin`insert into public.academy_courses(user_id, name)
    values (${student}, 'Synthetic reconciliation course') returning id`
  const [material] = await db.admin`insert into public.materials(user_id, academy_course_id, title, kind, role)
    values (${student}, ${course.id}, 'Keep this review material', 'pdf', 'review_problems') returning id`
  const noteId = randomUUID()
  await db.admin`insert into public.notes(id, user_id, topic, class_date, course_id)
    values (${noteId}, ${student}, 'Keep this synthetic note', '2026-12-14', ${course.id})`
  await db.admin`insert into public.note_ink(id, note_id, user_id, page, written_at, mark)
    values (${randomUUID()}, ${noteId}, ${student}, 1, 1,
      ${db.admin.json({ kind: 'ink', ink: 'forest', points: [[10, 20, 0.5]] })}::jsonb)`
  await db.admin`insert into private.exam_pdf_checkpoints
      (student_id, course_id, material_id, source_key, reader_version, first_page, result)
    values (${student}, ${course.id}, ${material.id}, ${'m/' + material.id}, 1, 1,
      ${db.admin.json({ synthetic: 'Keep this cached PDF batch' })}::jsonb)`
}

describe('audited staging legacy reconciliation', { skip: skipReason, concurrency: false }, () => {
  let db: TestDb | undefined
  const current = () => {
    assert.ok(db)
    return db
  }

  beforeEach(async () => {
    const opened = await createTestDb({ before: '0021_exam_learning_evidence.sql' })
    const admin = fixtureAdmin(opened.name)
    db = { ...opened, admin, close: async () => { await admin.end(); await opened.close() } }
    // The harness installs as migrator; Run 15 was installed as Supabase's postgres.
    // Match that reviewed identity explicitly, without relaxing the production guard.
    await db.admin.unsafe(`
      alter table public.notes owner to postgres;
      alter table public.note_ink owner to postgres;
      alter table public.materials owner to postgres;
      alter table private.exam_pdf_checkpoints owner to postgres;
      alter function ${checkpointSignature} owner to postgres;
      create table private.schema_migrations (
        name text primary key, sha256 text not null, applied_at timestamptz not null default now()
      );
      revoke all on private.schema_migrations from public;
      alter table private.schema_migrations enable row level security;
    `)
  })

  afterEach(async () => {
    await db?.close()
    db = undefined
  })

  test('preview is read-only; adoption writes only the four audited ledger entries', async () => {
    const db = current()
    await seedPopulatedDatabase(db)
    // A pre-existing, unrelated entry must keep its checksum and original timestamp.
    const oldName = '0000_secure_legacy_tables.sql'
    await db.admin`insert into private.schema_migrations(name, sha256, applied_at)
      values (${oldName}, ${await sourceHash(oldName)}, '2000-01-01T00:00:00Z')`
    const previousLedger = await ledger(db)
    const beforeCatalog = await audit(db)
    const beforeRows = await applicationRows(db)
    const transactionModes: string[] = []
    const observed = new Proxy(db.admin, {
      get(target, property, receiver) {
        if (property !== 'begin') return Reflect.get(target, property, receiver)
        return (mode: string, fn: (tx: Tx) => Promise<unknown>) => target.begin(mode, async (tx) => {
          const [row] = await tx`select current_setting('transaction_read_only') as mode`
          transactionModes.push(row.mode)
          return fn(tx)
        })
      },
    })
    const preview = await previewLegacyReconciliation(observed, options)
    assert.deepEqual(transactionModes, ['on'])
    assert.deepEqual(preview.names, legacy)
    assert.equal(preview.alreadyRecorded, false)
    const manifest = await reviewedManifest()
    assert.equal(preview.auditRun, 15)
    assert.equal(preview.fingerprint, manifest.fingerprint)
    assert.deepEqual(await ledger(db), previousLedger)
    assert.deepEqual(await audit(db), beforeCatalog)
    assert.deepEqual(await applicationRows(db), beforeRows)

    const result = await reconcileLegacyHistory(db.admin, options)
    assert.deepEqual(result.adopted, legacy)
    assert.equal(result.alreadyRecorded, false)
    assert.equal(result.auditRun, preview.auditRun)
    assert.equal(result.fingerprint, preview.fingerprint)
    const afterLedger = await ledger(db)
    assert.deepEqual(afterLedger.filter((row) => row.name === oldName), previousLedger)
    assert.deepEqual(afterLedger.filter((row) => legacy.includes(row.name)).map((row) => row.name), legacy)
    assert.equal(afterLedger.length, previousLedger.length + legacy.length)
    for (const name of legacy) {
      const row = afterLedger.find((entry) => entry.name === name)
      assert.equal(row?.sha256, await sourceHash(name))
    }
    assert.deepEqual(await audit(db), beforeCatalog)
    assert.deepEqual(await applicationRows(db), beforeRows)
  })

  test('an unapproved project cannot preview or adopt any history', async () => {
    const db = current()
    const wrongProject = { ...options, projectRef: 'aaaaaaaaaaaaaaaaaaaa' }
    await assert.rejects(previewLegacyReconciliation(db.admin, wrongProject), /project|staging/i)
    await assert.rejects(reconcileLegacyHistory(db.admin, wrongProject), /project|staging/i)
    assert.deepEqual(await ledger(db), [])
  })

  test('a connection using another migration role is refused before ledger writes', async () => {
    const db = current()
    const url = new URL(TEST_URL!)
    url.username = 'migrator'
    url.password = 'migrator'
    url.pathname = '/' + db.name
    const other = postgres(url.toString(), { max: 1, onnotice: () => {} })
    try {
      await assert.rejects(previewLegacyReconciliation(other, options), /postgres|migration role/i)
      await assert.rejects(reconcileLegacyHistory(other, options), /postgres|migration role/i)
      assert.deepEqual(await ledger(db), [])
    } finally { await other.end() }
  })

  test('a changed migration source is refused even if its only change is a SQL comment', async () => {
    const db = current()
    const changed = await mkdtemp(join(tmpdir(), 'lyceo-reconciliation-sources-'))
    try {
      await Promise.all(legacy.map((name) => copyFile(join(migrationDir, name), join(changed, name))))
      const path = join(changed, '0018_material_types.sql')
      await writeFile(path, await readFile(path, 'utf8') + '\n-- Synthetic change after the reviewed audit.\n')
      const changedOptions = { ...options, migrationDir: changed }
      await assert.rejects(previewLegacyReconciliation(db.admin, changedOptions), /hash|checksum|source|changed/i)
      await assert.rejects(reconcileLegacyHistory(db.admin, changedOptions), /hash|checksum|source|changed/i)
      assert.deepEqual(await ledger(db), [])
    } finally { await rm(changed, { recursive: true, force: true }) }
  })

  test('adoption rechecks the live catalog after an earlier successful preview', async () => {
    const db = current()
    const preview = await previewLegacyReconciliation(db.admin, options)
    assert.deepEqual(preview.names, legacy)
    await db.admin`alter table public.note_ink disable row level security`
    await assert.rejects(reconcileLegacyHistory(db.admin, options), /audit|catalog|fingerprint|schema|drift/i)
    assert.deepEqual(await ledger(db), [])
  })

  test('a changed checkpoint function body is not accepted under its old source hash', async () => {
    const db = current()
    const [row] = await db.admin`select pg_get_functiondef(${checkpointSignature}::regprocedure) as definition`
    const changed = row.definition.replace('  if ticket is null', '  -- Synthetic unreviewed function body.\n  if ticket is null')
    assert.notEqual(changed, row.definition)
    await db.admin.unsafe(changed)
    await assert.rejects(reconcileLegacyHistory(db.admin, options), /audit|catalog|fingerprint|schema|drift/i)
    assert.deepEqual(await ledger(db), [])
  })

  test('a failure during the final insert rolls back all four legacy entries', async () => {
    const db = current()
    await seedPopulatedDatabase(db)
    const beforeCatalog = await audit(db)
    const beforeRows = await applicationRows(db)
    await db.admin.unsafe(`
      create function private.reject_fixture_legacy_insert() returns trigger language plpgsql as $$
      begin
        if new.name = '0020_exam_pdf_checkpoints.sql' then
          raise exception 'fixture: final legacy ledger insert rejected';
        end if;
        return new;
      end $$;
      create trigger reject_fixture_legacy_insert before insert on private.schema_migrations
        for each row execute function private.reject_fixture_legacy_insert();
    `)
    await assert.rejects(reconcileLegacyHistory(db.admin, options), /fixture: final legacy ledger insert rejected/)
    assert.deepEqual(await ledger(db), [])
    assert.deepEqual(await audit(db), beforeCatalog)
    assert.deepEqual(await applicationRows(db), beforeRows)
  })

  test('a repeat is a no-op and preserves the original checksums and timestamps', async () => {
    const db = current()
    const first = await reconcileLegacyHistory(db.admin, options)
    const recorded = await ledger(db)
    const second = await reconcileLegacyHistory(db.admin, options)
    assert.deepEqual(second.adopted, [])
    assert.equal(second.alreadyRecorded, true)
    assert.equal(second.auditRun, first.auditRun)
    assert.equal(second.fingerprint, first.fingerprint)
    assert.deepEqual(await ledger(db), recorded)
    const preview = await previewLegacyReconciliation(db.admin, options)
    assert.deepEqual(preview.names, [])
    assert.equal(preview.alreadyRecorded, true)
    assert.deepEqual(await ledger(db), recorded)
  })

  test('a partial ledger is stopped instead of completing or replacing historical entries', async () => {
    const db = current()
    await db.admin`insert into private.schema_migrations(name, sha256, applied_at)
      values (${legacy[0]}, ${await sourceHash(legacy[0])}, '2000-01-01T00:00:00Z')`
    const partial = await ledger(db)
    await assert.rejects(previewLegacyReconciliation(db.admin, options), /partial|incomplete|history/i)
    await assert.rejects(reconcileLegacyHistory(db.admin, options), /partial|incomplete|history/i)
    assert.deepEqual(await ledger(db), partial)
  })

  test('an existing conflicting checksum is never overwritten', async () => {
    const db = current()
    for (const name of legacy) {
      const hash = name === legacy[1] ? '0'.repeat(64) : await sourceHash(name)
      await db.admin`insert into private.schema_migrations(name, sha256, applied_at)
        values (${name}, ${hash}, '2000-01-01T00:00:00Z')`
    }
    const conflicting = await ledger(db)
    await assert.rejects(reconcileLegacyHistory(db.admin, options), /hash|checksum|conflict|history/i)
    assert.deepEqual(await ledger(db), conflicting)
  })

  test('reconciled history advances the populated legacy database with only 0021 and 0022', async () => {
    const db = current()
    await seedPopulatedDatabase(db)
    await db.admin.unsafe(`
      alter table public.study_sessions owner to postgres;
      alter function private.exam_practice_step(uuid,bigint,bigint,text,integer,uuid,jsonb) owner to postgres;
      alter function private.record_attempt(uuid,bigint,text,jsonb) owner to postgres;
    `)
    const newMigrations = ['0021_exam_learning_evidence.sql', '0022_assessment_clarifications.sql']
    const names = MIGRATIONS.map((file) => basename(file)).filter((name) => name <= newMigrations[1])
    for (const name of names.filter((name) => name < newMigrations[0] && !legacy.includes(name))) {
      await db.admin`insert into private.schema_migrations(name, sha256, applied_at)
        values (${name}, ${await sourceHash(name)}, '2000-01-01T00:00:00Z')`
    }
    const oldLedger = await ledger(db)
    const beforeCatalog = await audit(db)
    const beforeRows = await applicationRows(db)
    const initialRecorded = new Set(oldLedger.map((row) => row.name))
    assert.deepEqual(names.filter((name) => !initialRecorded.has(name)), [...legacy, ...newMigrations])

    const adopted = await reconcileLegacyHistory(db.admin, options)
    assert.deepEqual(adopted.adopted, legacy)
    const recorded = new Set((await ledger(db)).map((row) => row.name))
    const plan = names.filter((name) => !recorded.has(name))
    assert.deepEqual(plan, newMigrations, '0018 must not be replayed over review_problems material')

    // This is the runner's existing migration transaction: original SQL and its
    // checksum commit together. No local bypass or simulated Supabase endpoint.
    for (const name of plan) {
      const sql = await readFile(join(migrationDir, name), 'utf8')
      const hash = await sourceHash(name)
      await db.admin.begin(async (tx) => {
        await tx.unsafe(sql)
        await tx`insert into private.schema_migrations(name, sha256) values (${name}, ${hash})`
      })
    }

    const finalLedger = await ledger(db)
    assert.deepEqual(finalLedger.map((row) => row.name), names)
    assert.deepEqual(finalLedger.filter((row) => initialRecorded.has(row.name)), oldLedger)
    for (const row of finalLedger) assert.equal(row.sha256, await sourceHash(row.name))
    assert.deepEqual(await audit(db), beforeCatalog)
    assert.deepEqual(await applicationRows(db), beforeRows)

    const tables = await db.admin`
      select c.relname as name, c.relrowsecurity as rls, pg_get_userbyid(c.relowner) as owner
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'private' and c.relname in
        ('exam_learning_sessions', 'exam_learning_skills', 'exam_learning_observations')
      order by c.relname`
    assert.deepEqual([...tables], [
      { name: 'exam_learning_observations', rls: true, owner: 'postgres' },
      { name: 'exam_learning_sessions', rls: true, owner: 'postgres' },
      { name: 'exam_learning_skills', rls: true, owner: 'postgres' },
    ])
    const markers = await db.admin`
      select p.proname as name, pg_get_userbyid(p.proowner) as owner,
        obj_description(p.oid, 'pg_proc') as marker
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private' and p.proname in ('exam_practice_step', 'record_attempt')
      order by p.proname`
    assert.deepEqual([...markers], [
      { name: 'exam_practice_step', owner: 'postgres', marker: 'lyceo:exam-learning-v1' },
      { name: 'record_attempt', owner: 'postgres', marker: 'lyceo:assessment-clarification-v1' },
    ])
  })

  test('two concurrent adoptions serialize to one commit and one harmless no-op', async () => {
    const db = current()
    const beforeCatalog = await audit(db)
    const other = fixtureAdmin(db.name)
    try {
      const results = await Promise.all([
        reconcileLegacyHistory(db.admin, options),
        reconcileLegacyHistory(other, options),
      ])
      assert.equal(results.filter((result) => !result.alreadyRecorded).length, 1)
      assert.equal(results.filter((result) => result.alreadyRecorded).length, 1)
      assert.deepEqual(results.find((result) => !result.alreadyRecorded)?.adopted, legacy)
      assert.deepEqual(results.find((result) => result.alreadyRecorded)?.adopted, [])
      assert.equal(results[0].fingerprint, results[1].fingerprint)
      const recorded = await ledger(db)
      assert.deepEqual(recorded.map((row) => row.name), legacy)
      for (const row of recorded) assert.equal(row.sha256, await sourceHash(row.name))
      assert.deepEqual(await audit(db), beforeCatalog)
    } finally { await other.end() }
  })
})
