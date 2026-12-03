import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { verifyIdeas, type ProposedIdea, type VerifiedIdea } from '../../app/lib/skill-map'
import { claimGenerationJob, checkpointGenerationJob, GenerationLeaseLostError, startGenerationProvider } from '../../app/lib/server/generation-jobs'
import { generationVersion, GenerationWorkError } from '../../app/lib/server/generation-work'
import type { MaterialRow } from '../../app/lib/server/learning-data'
import { materialMapJob, runMaterialMap, type MaterialMapOperations } from '../../app/lib/server/material-map-work'
import { withFallback } from '../../app/lib/server/model-call'
import { route } from '../../app/lib/server/model-routing'
import { ModelConfigError } from '../../app/lib/server/models'
import { markMaterialMapped } from '../../app/lib/server/records'
import { closeTrustedDb } from '../../app/lib/server/trusted-db'
import { as, createTestDb, makeUser, skipReason, type TestDb } from './harness'

// Durable claims and checkpoints use real local Postgres. The provider and the nontransactional map writer are
// injected boundaries: counts show whether the application authorized either operation more than once.

let db: TestDb
let userId: string
let courseId: number
const pages = [{ n: 1, text: 'A probability distribution assigns probabilities to outcomes of an experiment. It explains how likely each possible outcome is.' }]
const proposed: ProposedIdea[] = [{
  name: 'Probability distributions', objective: 'Compute probabilities from a distribution.',
  facets: ['conceptual', 'application'], pages: [1],
  quote: 'A probability distribution assigns probabilities to outcomes of an experiment.', sameAsExistingId: null,
}]
type View = { id: number; title: string; status: string }

async function fixture() {
  const [row] = await as(db, { role: 'authenticated', sub: userId }, (tx) => tx`
    insert into public.materials(kind,title,academy_course_id)
    values('pdf','Probability',${courseId}) returning id`)
  const id = Number(row.id)
  await db.admin`update public.materials set status='extracted' where id=${id}`
  const read = async () => {
    const [material] = await as(db, { role: 'authenticated', sub: userId }, (tx) => tx`
      select id::integer, title, kind, academy_course_id::integer, status, policy, failure, created_at::text
      from public.materials where id=${id}`)
    return material as MaterialRow
  }
  const material = await read()
  const request = { title: material.title, courseName: 'Probability', pages, existing: [], graded: false, userId }
  const input = materialMapJob(material, request)
  const calls = { propose: 0, write: 0, mark: 0, view: 0, ideas: [] as VerifiedIdea[][], requests: [] as typeof request[] }
  const operations: MaterialMapOperations<View> = {
    read,
    propose: async (first) => {
      calls.propose++
      calls.requests.push(first as typeof request)
      return proposed
    },
    write: async (_material, ideas) => {
      calls.write++
      calls.ideas.push(ideas)
      const [job] = await db.admin`select checkpoint,provider_in_flight from private.generation_jobs where material_id=${id}`
      assert.equal(job.checkpoint.phase, 'persisting', 'the write guard is durable before the first mutation')
      assert.equal(job.provider_in_flight, false, 'known provider cost and uncertain map persistence are separate')
    },
    markMapped: async () => { calls.mark++; await markMaterialMapped(userId, id) },
    view: async () => { calls.view++; const current = await read(); return { id, title: current.title, status: current.status } },
  }
  const job = async () => {
    const [record] = await db.admin`select * from private.generation_jobs where material_id=${id}`
    return record
  }
  const checkpoint = (phase: 'verified' | 'persisting' | 'persisted') => ({
    version: 1, requestVersion: generationVersion(request), phase, ideas: verifyIdeas(proposed, pages, []),
  })
  return { id, input, request, operations, calls, job, checkpoint }
}

describe('material mapping uses one durable operation', { skip: skipReason }, () => {
  before(async () => {
    db = await createTestDb()
    userId = await makeUser(db, 'material-map-owner@test.lyceo')
    const [course] = await as(db, { role: 'authenticated', sub: userId }, (tx) => tx`
      insert into public.academy_courses(name) values('Probability') returning id`)
    courseId = Number(course.id)
    process.env.LYCEO_SERVER_DATABASE_URL = db.serverUrl
    process.env.LYCEO_GENERATION_JOBS = '1'
  })
  after(async () => {
    await closeTrustedDb()
    delete process.env.LYCEO_SERVER_DATABASE_URL
    delete process.env.LYCEO_GENERATION_JOBS
    await db?.close()
  })

  test('parallel requests and a reload call the provider and writer once; every caller reads a fresh material view', async () => {
    const f = await fixture()
    const results = await Promise.all(Array.from({ length: 6 }, () => runMaterialMap(f.input, f.operations, { waitMs: 10_000 })))
    assert.ok(results.every((v) => v.status === 'mapped' && v.id === f.id))
    assert.equal(f.calls.propose, 1)
    assert.equal(f.calls.write, 1)
    assert.equal(f.calls.mark, 1)
    assert.equal(f.calls.view, 6)
    assert.deepEqual(f.calls.requests[0], f.request)
    assert.deepEqual(f.calls.ideas[0], verifyIdeas(proposed, pages, []))
    const record = await f.job()
    assert.equal(record.status, 'completed')
    assert.equal(record.checkpoint.phase, 'persisted')
    assert.deepEqual(record.result, { mapped: true, materialId: f.id })
    await db.admin`update public.materials set title='Renamed after mapping' where id=${f.id}`
    const reload = await runMaterialMap(f.input, f.operations)
    assert.equal(reload.title, 'Renamed after mapping')
    assert.equal(f.calls.propose, 1)
    assert.equal(f.calls.write, 1)
  })

  test('a crash after verification resumes the frozen ideas without another provider request', async () => {
    const f = await fixture()
    const claim = await claimGenerationJob(f.input)
    assert.equal(claim.kind, 'acquired')
    if (claim.kind !== 'acquired') throw new Error('Expected a new claim')
    await startGenerationProvider(claim.lease)
    await checkpointGenerationJob(claim.lease, f.checkpoint('verified'), { outcomeKnown: true })
    await db.admin`update private.generation_jobs set lease_expires_at=clock_timestamp()-interval '1 second' where id=${claim.job.id}::uuid`
    const laterRequest = { ...f.input, snapshot: { ...f.input.snapshot, request: {
      ...f.request, existing: [{ id: 9876, name: 'A skill added meanwhile', objective: null }],
    } } }
    const result = await runMaterialMap(laterRequest, f.operations)
    assert.equal(result.status, 'mapped')
    assert.equal(f.calls.propose, 0)
    assert.equal(f.calls.write, 1)
    assert.deepEqual(f.calls.ideas[0], f.checkpoint('verified').ideas)
    assert.deepEqual((await f.job()).snapshot.request, f.request, 'the first request remains the recovery input')
  })

  test('a failure after the map is persisted retries only the mapped marker', async () => {
    const f = await fixture()
    const mark = f.operations.markMapped
    let failed = false
    f.operations.markMapped = async () => {
      if (!failed) { failed = true; throw new Error('Status update unavailable') }
      await mark()
    }
    await assert.rejects(runMaterialMap(f.input, f.operations), /Status update unavailable/)
    assert.equal((await f.job()).checkpoint.phase, 'persisted')
    assert.equal((await f.job()).status, 'retryable')
    const recovered = await runMaterialMap(f.input, f.operations)
    assert.equal(recovered.status, 'mapped')
    assert.equal(f.calls.propose, 1)
    assert.equal(f.calls.write, 1)
    assert.equal(f.calls.mark, 1)
  })

  test('a partial map write cannot be repeated, although the provider result is known', async () => {
    const f = await fixture()
    const write = f.operations.write
    f.operations.write = async (material, ideas) => { await write(material, ideas); throw new Error('Connection lost after a mutation') }
    await assert.rejects(runMaterialMap(f.input, f.operations), (err: unknown) => err instanceof GenerationWorkError && !err.retryable)
    const record = await f.job()
    assert.equal(record.status, 'unknown')
    assert.equal(record.provider_in_flight, false)
    assert.equal(record.checkpoint.phase, 'persisting')
    await assert.rejects(runMaterialMap(f.input, f.operations), GenerationWorkError)
    assert.equal(f.calls.propose, 1)
    assert.equal(f.calls.write, 1)
    assert.equal(f.calls.mark, 0)
  })

  test('a crash during persistence blocks another source revision before it can write or call a model', async () => {
    const f = await fixture()
    const claim = await claimGenerationJob(f.input)
    assert.equal(claim.kind, 'acquired')
    if (claim.kind !== 'acquired') throw new Error('Expected a new claim')
    await startGenerationProvider(claim.lease)
    await checkpointGenerationJob(claim.lease, f.checkpoint('persisting'), { outcomeKnown: true, retrySafe: false })
    await db.admin`update private.generation_jobs set lease_expires_at=clock_timestamp()-interval '1 second' where id=${claim.job.id}::uuid`
    await db.admin`update public.materials set title='A changed title' where id=${f.id}`
    const material = await f.operations.read()
    const changed = materialMapJob(material, { ...f.request, title: material.title })
    assert.notEqual(changed.sourceVersion, f.input.sourceVersion)
    await assert.rejects(runMaterialMap(changed, f.operations), GenerationWorkError)
    const records = await db.admin`select status,provider_in_flight from private.generation_jobs where material_id=${f.id}`
    assert.deepEqual(records.map((r) => ({ ...r })), [{ status: 'unknown', provider_in_flight: false }])
    assert.equal(f.calls.propose, 0)
    assert.equal(f.calls.write, 0)
  })

  test('an uncertain provider error stays unknown; a configuration refusal may safely be retried', async () => {
    const uncertain = await fixture()
    uncertain.operations.propose = async () => { uncertain.calls.propose++; throw new Error('No response after request was sent') }
    await assert.rejects(runMaterialMap(uncertain.input, uncertain.operations), GenerationWorkError)
    await assert.rejects(runMaterialMap(uncertain.input, uncertain.operations), GenerationWorkError)
    assert.equal(uncertain.calls.propose, 1)
    assert.equal(uncertain.calls.write, 0)
    assert.equal((await uncertain.job()).provider_in_flight, true)

    const refused = await fixture()
    const propose = refused.operations.propose
    refused.operations.propose = async () => { throw new ModelConfigError('No provider configured') }
    await assert.rejects(runMaterialMap(refused.input, refused.operations), ModelConfigError)
    assert.equal((await refused.job()).status, 'retryable')
    assert.equal((await refused.job()).provider_in_flight, false)
    refused.operations.propose = propose
    assert.equal((await runMaterialMap(refused.input, refused.operations)).status, 'mapped')
    assert.equal(refused.calls.propose, 1)
  })

  test('the worker signal reaches the provider boundary, stays out of snapshots, and lease loss is not a free refusal', async () => {
    const f = await fixture()
    const requestWithSignal = { ...f.request, signal: new AbortController().signal }
    const input = materialMapJob(f.input.snapshot.material, requestWithSignal)
    assert.equal('signal' in input.snapshot.request, false)
    const controller = new AbortController()
    const observed: { signal?: AbortSignal } = {}
    f.operations.propose = async (_request, signal) => {
      f.calls.propose++
      assert.ok(signal)
      assert.notEqual(signal, requestWithSignal.signal, 'execution uses the live worker, not a request object’s old signal')
      observed.signal = signal
      controller.abort(new GenerationLeaseLostError())
      signal.throwIfAborted()
      return proposed
    }
    await assert.rejects(runMaterialMap(input, f.operations, { signal: controller.signal }), GenerationWorkError)
    assert.equal(observed.signal?.aborted, true)
    const record = await f.job()
    assert.equal('signal' in record.snapshot.request, false)
    assert.equal(record.status, 'unknown')
    assert.equal(record.provider_in_flight, true)
    await assert.rejects(runMaterialMap(input, f.operations), GenerationWorkError)
    assert.equal(f.calls.propose, 1)
    assert.equal(f.calls.write, 0)
  })

  test('a fallback setup error cannot turn an uncertain primary request into a safe retry', async () => {
    const f = await fixture()
    const routing = route('skill-map', { LYCEO_AI_ROUTING: 'v2', LYCEO_AI_FALLBACK: 'legacy' })
    f.operations.propose = async () => {
      f.calls.propose++
      const done = await withFallback<ProposedIdea[]>(routing, async (model) => {
        if (model === routing.model) throw new Error('Primary request outcome is unknown')
        throw new ModelConfigError('Fallback setup failed')
      }, { OPENAI_API_KEY: 'test-key', ANTHROPIC_API_KEY: 'test-key' })
      return done.value
    }
    await assert.rejects(runMaterialMap(f.input, f.operations), GenerationWorkError)
    assert.equal((await f.job()).status, 'unknown')
    assert.equal((await f.job()).provider_in_flight, true)
    await assert.rejects(runMaterialMap(f.input, f.operations), GenerationWorkError)
    assert.equal(f.calls.propose, 1)
    assert.equal(f.calls.write, 0)
  })

  test('a malformed checkpoint cannot trigger a new provider call or persist unverified references', async () => {
    const f = await fixture()
    const claim = await claimGenerationJob(f.input)
    assert.equal(claim.kind, 'acquired')
    if (claim.kind !== 'acquired') throw new Error('Expected a new claim')
    const invalid = f.checkpoint('verified')
    invalid.ideas[0].existingSkillId = 9999
    await checkpointGenerationJob(claim.lease, invalid, { outcomeKnown: true })
    await db.admin`update private.generation_jobs set lease_expires_at=clock_timestamp()-interval '1 second' where id=${claim.job.id}::uuid`
    await assert.rejects(runMaterialMap(f.input, f.operations), GenerationWorkError)
    assert.equal((await f.job()).status, 'unknown')
    assert.equal(f.calls.propose, 0)
    assert.equal(f.calls.write, 0)
  })

  test('changing graded policy during generation prevents saving a map made under the old policy', async () => {
    const f = await fixture()
    const propose = f.operations.propose
    f.operations.propose = async (request) => {
      const ideas = await propose(request)
      await db.admin`update public.materials set policy='graded' where id=${f.id}`
      return ideas
    }
    await assert.rejects(runMaterialMap(f.input, f.operations), GenerationWorkError)
    assert.equal((await f.job()).status, 'unknown')
    assert.equal((await f.job()).checkpoint.phase, 'verified')
    assert.equal(f.calls.propose, 1)
    assert.equal(f.calls.write, 0)
  })

  test('jobs off keeps the legacy persistence error and does not claim a durable checkpoint', async () => {
    const f = await fixture()
    const original = new Error('Legacy map write failed')
    const propose = f.operations.propose
    f.operations.propose = async (request, signal) => {
      assert.ok(signal)
      assert.equal(signal.aborted, false)
      return propose(request, signal)
    }
    f.operations.write = async () => { f.calls.write++; throw original }
    delete process.env.LYCEO_GENERATION_JOBS
    try {
      await assert.rejects(runMaterialMap(f.input, f.operations), (err: unknown) => err === original)
      assert.equal(f.calls.propose, 1)
      assert.equal(f.calls.write, 1)
      assert.equal(f.calls.mark, 0)
      assert.equal(await f.job(), undefined)
    } finally { process.env.LYCEO_GENERATION_JOBS = '1' }
  })
})
