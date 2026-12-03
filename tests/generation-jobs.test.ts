import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import {
  claimGenerationJob, generationJobsEnabled, generationVersion, startGenerationHeartbeat,
  type GenerationJobInput, type GenerationLease,
} from '../app/lib/server/generation-jobs'

const savedFlag = process.env.LYCEO_GENERATION_JOBS
const savedDb = process.env.LYCEO_SERVER_DATABASE_URL
afterEach(() => {
  if (savedFlag === undefined) delete process.env.LYCEO_GENERATION_JOBS
  else process.env.LYCEO_GENERATION_JOBS = savedFlag
  if (savedDb === undefined) delete process.env.LYCEO_SERVER_DATABASE_URL
  else process.env.LYCEO_SERVER_DATABASE_URL = savedDb
})
const input: GenerationJobInput = {
  userId: '00000000-0000-4000-8000-000000000001', materialId: 7, task: 'lesson-plan',
  sourceVersion: 'source-v1', snapshot: { prompt: 'Source stays private', depth: 'high' },
}
const lease: GenerationLease = {
  jobId: '00000000-0000-4000-8000-000000000002', userId: input.userId,
  token: '00000000-0000-4000-8000-000000000003', fence: 1,
}

test('durable jobs are opt-in and the disabled path does not need database configuration', async () => {
  for (const value of [undefined, '', 'off', 'false', '0', 'yes']) assert.equal(generationJobsEnabled({ LYCEO_GENERATION_JOBS: value }), false)
  for (const value of ['on', 'true', '1', ' ON ']) assert.equal(generationJobsEnabled({ LYCEO_GENERATION_JOBS: value }), true)
  delete process.env.LYCEO_GENERATION_JOBS
  delete process.env.LYCEO_SERVER_DATABASE_URL
  assert.deepEqual(await claimGenerationJob(input), { kind: 'disabled' })
})

test('enabling jobs without trusted storage fails closed with a student-facing message', async () => {
  process.env.LYCEO_GENERATION_JOBS = 'on'
  delete process.env.LYCEO_SERVER_DATABASE_URL
  await assert.rejects(claimGenerationJob(input), (err: { status?: number; message: string }) =>
    err.status === 503 && !/\b(database|postgres|lease|job|uuid|secret)\b|Source stays private/i.test(err.message))
})

test('generation versions preserve values and sequence while ignoring irrelevant object key order', () => {
  const a = generationVersion({ source: ['page one', 'page two'], settings: { depth: 'high', model: 'teacher' } })
  const b = generationVersion({ settings: { model: 'teacher', depth: 'high' }, source: ['page one', 'page two'] })
  assert.equal(a, b)
  assert.match(a, /^[a-f0-9]{64}$/)
  assert.notEqual(a, generationVersion({ source: ['page two', 'page one'], settings: { depth: 'high', model: 'teacher' } }))
  assert.notEqual(a, generationVersion({ source: ['page one', 'page two'], settings: { depth: 'low', model: 'teacher' } }))
  assert.throws(() => generationVersion({ silentlyLost: () => true }), TypeError)
  assert.throws(() => generationVersion({ lossyNumber: Infinity }), TypeError)
  assert.throws(() => generationVersion(new Map([['source', 'cannot silently become empty JSON']])), TypeError)
})

test('invalid identities or lossy/oversized snapshots fail before a provider or database operation', async () => {
  process.env.LYCEO_GENERATION_JOBS = 'on'
  delete process.env.LYCEO_SERVER_DATABASE_URL
  for (const invalid of [
    { ...input, materialId: 0 },
    { ...input, leaseMs: 29_999 },
    { ...input, task: 'lesson-section' as const },
    { ...input, snapshot: { text: 'x'.repeat(2_000_001) } },
    { ...input, snapshot: { callback: () => 'cannot persist this' } },
    { ...input, snapshot: [] },
  ]) await assert.rejects(claimGenerationJob(invalid), TypeError)
})

test('heartbeat does not overlap slow pulses and stop suppresses a late failure', async () => {
  let pulses = 0
  let lost = 0
  let reject!: (error: Error) => void
  const waiting = new Promise<void>((_resolve, fail) => { reject = fail })
  const stop = startGenerationHeartbeat(lease, {
    intervalMs: 5,
    pulse: async () => { pulses++; await waiting },
    onLost: () => { lost++ },
  })
  await delay(35)
  assert.equal(pulses, 1)
  stop()
  reject(new Error('storage failed after worker completed'))
  await delay(15)
  assert.equal(lost, 0)
  assert.equal(pulses, 1)
})

test('heartbeat reports a lost lease once so a worker can abort, and an aborted worker schedules nothing', async () => {
  const controller = new AbortController()
  let pulses = 0
  let lost = 0
  const reason = new Error('fence lost')
  const stop = startGenerationHeartbeat(lease, {
    intervalMs: 5,
    pulse: async () => { pulses++; throw reason },
    onLost: (err) => { assert.equal(err, reason); lost++; controller.abort(err) },
    signal: controller.signal,
  })
  await delay(35)
  stop()
  assert.equal(pulses, 1)
  assert.equal(lost, 1)
  assert.equal(controller.signal.aborted, true)
  const none = startGenerationHeartbeat(lease, {
    intervalMs: 5, signal: controller.signal,
    pulse: async () => { pulses++ }, onLost: () => { lost++ },
  })
  await delay(15)
  none()
  assert.equal(pulses, 1)
})
