import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { as, createTestDb, errorCode, makeUser, skipReason, type TestDb } from './harness'
import type { GenerationJobInput } from '../../app/lib/server/generation-jobs'

let db: TestDb
let owner: string
let other: string
let materialId: number
let lessonId: number
let jobs: typeof import('../../app/lib/server/generation-jobs')
let trusted: typeof import('../../app/lib/server/trusted-db')
const oldFlag = process.env.LYCEO_GENERATION_JOBS
const oldDb = process.env.LYCEO_SERVER_DATABASE_URL

describe('durable generation jobs against real Postgres', { skip: skipReason }, () => {
  before(async () => {
    db = await createTestDb()
    process.env.LYCEO_SERVER_DATABASE_URL = db.serverUrl
    process.env.LYCEO_GENERATION_JOBS = 'on'
    jobs = await import('../../app/lib/server/generation-jobs')
    trusted = await import('../../app/lib/server/trusted-db')
    owner = await makeUser(db, 'generation-owner@test.lyceo')
    other = await makeUser(db, 'generation-other@test.lyceo')
  })
  beforeEach(async () => {
    const target = await material(owner)
    materialId = target.materialId
    lessonId = target.lessonId
  })
  after(async () => {
    await trusted?.closeTrustedDb()
    if (oldFlag === undefined) delete process.env.LYCEO_GENERATION_JOBS
    else process.env.LYCEO_GENERATION_JOBS = oldFlag
    if (oldDb === undefined) delete process.env.LYCEO_SERVER_DATABASE_URL
    else process.env.LYCEO_SERVER_DATABASE_URL = oldDb
    await db?.close()
  })

  async function material(userId: string) {
    const [m] = await as(db, { role: 'authenticated', sub: userId }, (tx) =>
      tx`insert into public.materials (kind, title) values ('pdf', 'A generation fixture') returning id`)
    const outline = [{ id: 's1', title: 'First', kind: 'concept', skillIds: [], pages: [1], minutes: 5 },
      { id: 's2', title: 'Second', kind: 'concept', skillIds: [], pages: [1], minutes: 5 }]
    const [l] = await as(db, { role: 'authenticated', sub: userId }, (tx) =>
      tx`insert into public.material_lessons (material_id, outline) values (${m.id}, ${tx.json(outline)}) returning id`)
    return { materialId: Number(m.id), lessonId: Number(l.id) }
  }
  function input(version: string, snapshot: unknown = { prompt: 'frozen request', depth: 'high' }): GenerationJobInput {
    return { userId: owner, materialId, lessonId, task: 'lesson-section',
      sourceVersion: version, planVersion: 'plan-v1', unitId: 's1', snapshot }
  }
  async function acquired(o: GenerationJobInput) {
    const claim = await jobs.claimGenerationJob(o)
    assert.equal(claim.kind, 'acquired')
    if (claim.kind !== 'acquired') throw new Error('Expected lease')
    return claim
  }
  async function expire(id: string) {
    await db.admin`update private.generation_jobs set lease_expires_at = clock_timestamp() - interval '1 second' where id = ${id}::uuid`
  }
  const lost = (err: unknown) => err instanceof jobs.GenerationLeaseLostError
  const notOwned = (err: unknown) => (err as { status?: number }).status === 404

  test('concurrent requests get one owner/provider phase and replay one persisted result', async () => {
    const claims = await Promise.all(Array.from({ length: 12 }, (_, i) =>
      jobs.claimGenerationJob(input('concurrent', { requestNumber: i, prompt: 'unchanged' }))))
    const winners = claims.filter((c) => c.kind === 'acquired')
    assert.equal(winners.length, 1)
    const winner = winners[0]
    assert.equal(new Set(claims.filter((c) => c.kind !== 'disabled').map((c) => c.job.id)).size, 1)
    assert.equal(claims.filter((c) => c.kind === 'pending').length, 11)
    assert.ok(claims.every((c) => c.kind === 'disabled' || JSON.stringify(c.job.snapshot) === JSON.stringify(winner.job.snapshot)))
    let providerCalls = 0
    await jobs.startGenerationProvider(winner.lease)
    providerCalls++
    await jobs.checkpointGenerationJob(winner.lease, { section: 'Validated explanation' }, { outcomeKnown: true })
    await jobs.completeGenerationJob(winner.lease, { content: 'Validated explanation', status: 'complete' })
    const replay = await jobs.claimGenerationJob(input('concurrent', { requestNumber: 999 }))
    assert.equal(replay.kind, 'completed')
    assert.equal(providerCalls, 1)
    assert.deepEqual(replay.job.result, { content: 'Validated explanation', status: 'complete' })
    assert.deepEqual(replay.job.snapshot, winner.job.snapshot)
    assert.equal('lease_token' in replay.job, false)
    await assert.rejects(jobs.completeGenerationJob(winner.lease, { content: 'Late overwrite' }), lost)
    assert.deepEqual((await jobs.readGenerationJob(owner, winner.job.id)).result, replay.job.result)
  })

  test('completed source, plan, task and unit versions keep distinct identities', async () => {
    const base = input('identity')
    const identities: GenerationJobInput[] = [
      base, { ...base, sourceVersion: 'identity-new-source' },
      { ...base, planVersion: 'plan-v2' }, { ...base, unitId: 's2' },
      { ...base, task: 'unit-check' },
      { ...base, task: 'lesson-plan', lessonId: undefined, unitId: undefined },
      { ...base, task: 'material-map', lessonId: undefined, unitId: undefined },
    ]
    const ids: string[] = []
    for (const value of identities) {
      const entry = await acquired(value)
      ids.push(entry.job.id)
      await jobs.completeGenerationJob(entry.lease, { alreadyGenerated: true })
    }
    assert.equal(new Set(ids).size, identities.length)
  })

  test('concurrent different revisions still acquire one lane, and unknown cannot be bypassed with a new version', async () => {
    const claims = await Promise.all(Array.from({ length: 10 }, (_, i) => jobs.claimGenerationJob({
      ...input('revision-' + i, { requestedDepth: i }), planVersion: 'depth-policy-' + i,
    })))
    const winners = claims.filter((c) => c.kind === 'acquired')
    assert.equal(winners.length, 1)
    const first = winners[0]
    assert.equal(new Set(claims.filter((c) => c.kind !== 'disabled').map((c) => c.job.id)).size, 1)
    await jobs.startGenerationProvider(first.lease)
    await jobs.failGenerationJob(first.lease, { safeToRetry: false, outcomeKnown: true, checkpoint: { phase: 'persisting' } })
    const changed = await jobs.claimGenerationJob({ ...input('yet-another-source'), planVersion: 'new-depth' })
    assert.equal(changed.kind, 'unknown')
    assert.equal(changed.job.id, first.job.id)
    assert.deepEqual(changed.job.checkpoint, { phase: 'persisting' })
  })

  test('a safely expired preparation permits a new explicit revision, while preserving the old snapshot', async () => {
    const first = await acquired(input('old-preparation', { depth: 'low' }))
    await expire(first.job.id)
    const next = await acquired({ ...input('new-preparation', { depth: 'high' }), planVersion: 'higher-depth' })
    assert.notEqual(next.job.id, first.job.id)
    assert.deepEqual(next.job.snapshot, { depth: 'high' })
    const old = await jobs.readGenerationJob(owner, first.job.id)
    assert.equal(old.status, 'retryable')
    assert.deepEqual(old.snapshot, { depth: 'low' })
    await assert.rejects(jobs.startGenerationProvider(first.lease), lost)
  })

  test('expiry before provider start safely recovers the frozen snapshot and fences every stale writer', async () => {
    const first = await acquired(input('before-provider', { original: true }))
    await jobs.checkpointGenerationJob(first.lease, { prepared: 'keep this' })
    await expire(first.job.id)
    const next = await acquired(input('before-provider', { original: false, newer: 'must not replace snapshot' }))
    assert.equal(next.job.id, first.job.id)
    assert.equal(next.lease.fence, first.lease.fence + 1)
    assert.notEqual(next.lease.token, first.lease.token)
    assert.deepEqual(next.job.snapshot, { original: true })
    assert.deepEqual(next.job.checkpoint, { prepared: 'keep this' })
    for (const action of [
      () => jobs.startGenerationProvider(first.lease),
      () => jobs.heartbeatGenerationJob(first.lease),
      () => jobs.checkpointGenerationJob(first.lease, { stale: true }),
      () => jobs.completeGenerationJob(first.lease, { stale: true }),
      () => jobs.failGenerationJob(first.lease, { safeToRetry: true }),
    ]) await assert.rejects(action(), lost)
    const [nullFence] = await db.server`select private.generation_job_start(
      ${owner}::uuid, ${next.job.id}::uuid, ${next.lease.token}::uuid, null
    ) as ok`
    assert.equal(nullFence.ok, false, 'SQL null must never bypass fencing')
    await jobs.startGenerationProvider(next.lease)
    await assert.rejects(jobs.startGenerationProvider(next.lease), lost, 'same owner cannot begin twice')
  })

  test('expiry after provider start keeps a partial checkpoint unknown and cannot auto spend again', async () => {
    const first = await acquired(input('during-provider'))
    await jobs.startGenerationProvider(first.lease)
    await jobs.checkpointGenerationJob(first.lease, { partialText: 'Not a completed response' })
    await expire(first.job.id)
    const again = await jobs.claimGenerationJob(input('during-provider'))
    assert.equal(again.kind, 'unknown')
    const read = await jobs.readGenerationJob(owner, first.job.id)
    assert.equal(read.status, 'unknown')
    assert.equal(read.providerInFlight, true)
    assert.deepEqual(read.checkpoint, { partialText: 'Not a completed response' })
    for (let i = 0; i < 3; i++) assert.equal((await jobs.claimGenerationJob(input('during-provider'))).kind, 'unknown')
    await assert.rejects(jobs.heartbeatGenerationJob(first.lease), lost)
    await assert.rejects(jobs.completeGenerationJob(first.lease, { late: true }), lost)
    await assert.rejects(jobs.failGenerationJob(first.lease, { safeToRetry: true, outcomeKnown: true }), lost)
  })

  test('a checkpoint explicitly known complete survives a crash without another provider phase', async () => {
    const first = await acquired(input('known-checkpoint'))
    let calls = 0
    await jobs.startGenerationProvider(first.lease)
    calls++
    await jobs.checkpointGenerationJob(first.lease, { content: 'Ready for lesson_sections', checked: true }, { outcomeKnown: true })
    assert.equal((await jobs.readGenerationJob(owner, first.job.id)).providerInFlight, false)
    await expire(first.job.id)
    const recovered = await acquired(input('known-checkpoint', { ignored: true }))
    assert.deepEqual(recovered.job.checkpoint, { content: 'Ready for lesson_sections', checked: true })
    // The caller persists the recovered artifact; no new startGenerationProvider is needed.
    await jobs.completeGenerationJob(recovered.lease, recovered.job.checkpoint)
    assert.equal(calls, 1)
    assert.equal((await jobs.readGenerationJob(owner, first.job.id)).status, 'completed')
  })

  test('known validation failure exposes its result and retries with its best draft and original inputs', async () => {
    const first = await acquired(input('known-failure', { prompt: 'original' }))
    await jobs.startGenerationProvider(first.lease)
    const failed = await jobs.failGenerationJob(first.lease, {
      safeToRetry: true, outcomeKnown: true, result: { status: 'failed', reason: 'checks' },
      checkpoint: { bestDraft: 'Complete provider response, needs repair' }, errorCode: 'section-checks',
    })
    assert.equal(failed.status, 'retryable')
    assert.equal(failed.providerInFlight, false)
    assert.deepEqual((await jobs.readGenerationJob(owner, first.job.id)).result, { status: 'failed', reason: 'checks' })
    const retry = await acquired(input('known-failure', { prompt: 'new inputs must not take over' }))
    assert.deepEqual(retry.job.snapshot, { prompt: 'original' })
    assert.deepEqual(retry.job.checkpoint, failed.checkpoint)
    assert.equal(retry.job.result, null)
  })

  test('a crash during a non-atomic write blocks every revision even after the provider returned', async () => {
    const first = await acquired(input('write-interrupted'))
    await jobs.startGenerationProvider(first.lease)
    await jobs.checkpointGenerationJob(first.lease, { phase: 'verified', ideas: ['checked'] }, { outcomeKnown: true })
    await jobs.checkpointGenerationJob(first.lease, { phase: 'persisting', ideas: ['checked'] }, { retrySafe: false })
    // A later checkpoint that omits retrySafe must not accidentally remove the write guard.
    await jobs.checkpointGenerationJob(first.lease, { phase: 'persisting', progress: 1 })
    await expire(first.job.id)
    const different = await jobs.claimGenerationJob({ ...input('changed-during-write'), planVersion: 'another-policy' })
    assert.equal(different.kind, 'unknown')
    assert.equal(different.job.id, first.job.id)
    assert.equal(different.job.providerInFlight, false)
    assert.equal(different.job.retryRequiresReview, true)
    assert.deepEqual(different.job.checkpoint, { phase: 'persisting', progress: 1 })
    await assert.rejects(jobs.checkpointGenerationJob(first.lease, { phase: 'persisted' }, { retrySafe: true }), lost)
  })

  test('only an explicit completed-write checkpoint clears the write guard for safe recovery', async () => {
    const first = await acquired(input('write-completed'))
    await jobs.checkpointGenerationJob(first.lease, { phase: 'persisting' }, { retrySafe: false })
    await assert.rejects(jobs.startGenerationProvider(first.lease), lost, 'no paid phase while a write is uncertain')
    await jobs.checkpointGenerationJob(first.lease, { phase: 'persisted', result: 'mapped' }, { retrySafe: true })
    await expire(first.job.id)
    const recovered = await acquired(input('write-completed'))
    assert.equal(recovered.job.retryRequiresReview, false)
    assert.deepEqual(recovered.job.checkpoint, { phase: 'persisted', result: 'mapped' })
    await jobs.completeGenerationJob(recovered.lease, { status: 'mapped' })
  })

  test('safeToRetry and a known provider outcome cannot clear uncertain persistence', async () => {
    const first = await acquired(input('write-failure'))
    await jobs.checkpointGenerationJob(first.lease, { phase: 'persisting' }, { retrySafe: false })
    const failed = await jobs.failGenerationJob(first.lease, {
      safeToRetry: true, outcomeKnown: true, errorCode: 'write-interrupted',
    })
    assert.equal(failed.status, 'unknown')
    assert.equal(failed.providerInFlight, false)
    assert.equal(failed.retryRequiresReview, true)
    assert.equal((await jobs.claimGenerationJob({ ...input('new-after-write-failure'), planVersion: 'new' })).kind, 'unknown')
  })

  test('safeToRetry alone cannot erase provider uncertainty', async () => {
    const first = await acquired(input('unsafe-retry'))
    await jobs.startGenerationProvider(first.lease)
    const failed = await jobs.failGenerationJob(first.lease, { safeToRetry: true, errorCode: 'connection-lost' })
    assert.equal(failed.status, 'unknown')
    assert.equal((await jobs.claimGenerationJob(input('unsafe-retry'))).kind, 'unknown')
  })

  test('only an explicit current-fence resolution permits a retry of unknown work', async () => {
    const first = await acquired(input('explicit-resolution'))
    await jobs.startGenerationProvider(first.lease)
    await jobs.failGenerationJob(first.lease, { safeToRetry: false, checkpoint: { partial: true } })
    await assert.rejects(jobs.resolveUnknownGenerationJob({
      userId: owner, jobId: first.job.id, expectedFence: first.lease.fence + 1,
      action: 'retry-confirmed', reason: 'Reviewed uncertain provider request and explicitly accepted possible repeated cost.',
    }), lost)
    const [nullFence] = await db.server`select private.generation_job_resolve(
      ${owner}::uuid, ${first.job.id}::uuid, null, 'retry-confirmed', null, 'Must not bypass null fence.'
    ) as value`
    assert.equal(nullFence.value, null)
    const resolved = await jobs.resolveUnknownGenerationJob({
      userId: owner, jobId: first.job.id, expectedFence: first.lease.fence, action: 'retry-confirmed',
      reason: 'Reviewed uncertain provider request and explicitly accepted possible repeated cost.',
    })
    assert.equal(resolved.status, 'retryable')
    const retry = await acquired(input('explicit-resolution'))
    assert.ok(retry.lease.fence > first.lease.fence)
    assert.notEqual(retry.lease.token, first.lease.token)
    assert.deepEqual(retry.job.checkpoint, { partial: true })
    await assert.rejects(jobs.completeGenerationJob(first.lease, { late: true }), lost)
    await assert.rejects(jobs.resolveUnknownGenerationJob({
      userId: owner, jobId: first.job.id, expectedFence: first.lease.fence, action: 'retry-confirmed',
      reason: 'A stale repeated confirmation is rejected.',
    }), lost)
  })

  test('reconciliation can complete unknown work without another provider call', async () => {
    const first = await acquired(input('reconciled'))
    await jobs.startGenerationProvider(first.lease)
    await jobs.failGenerationJob(first.lease, { safeToRetry: false })
    const done = await jobs.resolveUnknownGenerationJob({
      userId: owner, jobId: first.job.id, expectedFence: first.lease.fence, action: 'completed',
      result: { content: 'Recovered and validated provider result' }, reason: 'Provider result was recovered and checked.',
    })
    assert.equal(done.status, 'completed')
    assert.equal((await jobs.claimGenerationJob(input('reconciled'))).kind, 'completed')
  })

  test('heartbeat renews a live lease and cannot revive expired paid work', async () => {
    const first = await acquired(input('heartbeat'))
    await db.admin`update private.generation_jobs set lease_expires_at = clock_timestamp() + interval '30 seconds' where id = ${first.job.id}::uuid`
    const beforePulse = await jobs.readGenerationJob(owner, first.job.id)
    await jobs.heartbeatGenerationJob(first.lease)
    const afterPulse = await jobs.readGenerationJob(owner, first.job.id)
    assert.ok(Date.parse(afterPulse.leaseExpiresAt!) > Date.parse(beforePulse.leaseExpiresAt!) + 200_000)
    await jobs.startGenerationProvider(first.lease)
    await expire(first.job.id)
    await assert.rejects(jobs.heartbeatGenerationJob(first.lease), lost)
    assert.equal((await jobs.readGenerationJob(owner, first.job.id)).status, 'unknown')
  })

  test('every read/write checks ownership; browser and server have no direct table access', async () => {
    const first = await acquired(input('ownership'))
    await assert.rejects(jobs.claimGenerationJob({ ...input('ownership'), userId: other }), notOwned)
    await assert.rejects(jobs.readGenerationJob(other, first.job.id), notOwned)
    await assert.rejects(jobs.startGenerationProvider({ ...first.lease, userId: other }), notOwned)
    const foreign = await material(other)
    await assert.rejects(jobs.claimGenerationJob({ ...input('wrong-lesson'), lessonId: foreign.lessonId }), notOwned)
    for (const who of [{ role: 'anon' as const }, { role: 'authenticated' as const, sub: owner }, { role: 'service_role' as const }]) {
      assert.equal(await errorCode(() => as(db, who, (tx) => tx`select * from private.generation_jobs`)), '42501')
      assert.equal(await errorCode(() => as(db, who, (tx) =>
        tx`select private.generation_job_read(${owner}::uuid, ${first.job.id}::uuid)`)), '42501')
    }
    assert.equal(await errorCode(() => db.server`select * from private.generation_jobs`), '42501')
    // Explicit section identity also has to exist in the owned lesson.
    assert.equal(await errorCode(() => db.server`select private.generation_job_claim(
      ${owner}::uuid, ${materialId}::bigint, ${lessonId}::bigint, 'lesson-section',
      'wrong-unit', 'v1', 'not-in-outline', '{}'::jsonb, 360
    )`), '22023')
  })

  test('deleting a material, lesson or account removes private snapshots/checkpoints/results', async () => {
    const mat = await material(owner)
    const m = await acquired({ ...input('delete-material'), ...mat })
    await db.server`select private.material_forget(${owner}::uuid, ${mat.materialId}::bigint)`
    assert.equal((await db.admin`select count(*)::int as n from private.generation_jobs where id = ${m.job.id}::uuid`)[0].n, 0)
    await assert.rejects(jobs.readGenerationJob(owner, m.job.id), notOwned)

    const les = await material(owner)
    const l = await acquired({ ...input('delete-lesson'), ...les })
    await as(db, { role: 'authenticated', sub: owner }, (tx) => tx`delete from public.material_lessons where id = ${les.lessonId}`)
    assert.equal((await db.admin`select count(*)::int as n from private.generation_jobs where id = ${l.job.id}::uuid`)[0].n, 0)

    const departing = await makeUser(db, 'generation-delete@test.lyceo')
    const account = await material(departing)
    const u = await acquired({ ...input('delete-account'), ...account, userId: departing })
    await as(db, { role: 'authenticated', sub: departing }, (tx) => tx`select public.delete_my_account()`)
    assert.equal((await db.admin`select count(*)::int as n from private.generation_jobs where id = ${u.job.id}::uuid`)[0].n, 0)
  })
})
