import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tracked, trackedStreamCall } from '../app/lib/server/ai'
import { onUsage, recordUsage, tokensFromSdk, type UsageRecord } from '../app/lib/server/usage'
import { currentUsageContext, providerIds, withUsageContext } from '../app/lib/server/usage-context'

process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL
const budget = { promptChars: 400, maxOutputTokens: 100 }
const usage = { inputTokens: 100, outputTokens: 20 }
const base = { task: 'test', provider: 'openai' as const, model: 'gpt-6.2-sol', latencyMs: 1, ok: true }

test('explicit ledger opt-in prevents provider calls without a configured database; opt-out preserves compatibility', async () => {
  const flag = process.env.LYCEO_USAGE_ATTEMPTS
  let calls = 0
  const run = async () => { calls++; return { usage } }
  try {
    process.env.LYCEO_USAGE_ATTEMPTS = '1'
    await assert.rejects(tracked('test', 'gpt-6.2-sol', 'u', budget, run), { status: 503 })
    assert.equal(calls, 0)
    delete process.env.LYCEO_USAGE_ATTEMPTS
    await tracked('test', 'gpt-6.2-sol', 'u', budget, run)
    assert.equal(calls, 1)
  } finally {
    if (flag === undefined) delete process.env.LYCEO_USAGE_ATTEMPTS
    else process.env.LYCEO_USAGE_ATTEMPTS = flag
  }
})

test('missing usage remains unknown while measured zero and local-cache zero remain known', () => {
  assert.equal(tokensFromSdk({}), undefined)
  assert.equal(tokensFromSdk({ inputTokens: 10 }), undefined)
  assert.equal(tokensFromSdk({ inputTokens: -1, outputTokens: 0 }), undefined)
  const missing = recordUsage({ ...base, ok: false })
  const zero = recordUsage({ ...base, tokens: tokensFromSdk({ inputTokens: 0, outputTokens: 0 }) })
  const cached = recordUsage({ ...base, cached: true })
  assert.equal(missing.costUsd, null)
  assert.equal(missing.costStatus, 'unknown')
  assert.equal(zero.costUsd, 0)
  assert.equal(zero.costStatus, 'known')
  assert.equal(cached.costUsd, 0)
})

test('concurrent attribution is isolated; nested attribution inherits and restores its parent', async () => {
  let release!: () => void
  const wait = new Promise<void>((r) => { release = r })
  const first = withUsageContext({ materialId: 1, lessonId: 10 }, async () => {
    await wait
    const nested = await withUsageContext({ sectionId: 's1' }, async () => recordUsage(base))
    assert.equal(currentUsageContext().sectionId, undefined)
    return nested
  })
  const second = await withUsageContext({ materialId: 2, lessonId: 20 }, async () => {
    release()
    await Promise.resolve()
    return recordUsage(base)
  })
  assert.equal((await first).materialId, 1)
  assert.equal((await first).sectionId, 's1')
  assert.equal(second.materialId, 2)
  assert.equal(second.sectionId, undefined)
  assert.deepEqual(currentUsageContext(), {})
})

test('rewrites in one job receive distinct invocation IDs and preserve provider IDs', async () => {
  const records: UsageRecord[] = []
  const stop = onUsage((r) => records.push(r))
  try {
    await withUsageContext({ materialId: 7, jobId: 'job', jobAttemptId: 'lease' }, async () => {
      for (const id of ['req_1', 'req_2'])
        await tracked('lesson-section', 'gpt-6.2-sol', 'student', budget, async () => ({
          usage, response: { id: `resp_${id}`, headers: { 'x-request-id': id } },
        }))
    })
  } finally { stop() }
  assert.equal(records.length, 2)
  assert.notEqual(records[0].attemptId, records[1].attemptId)
  assert.equal(records[0].jobId, records[1].jobId)
  assert.equal(records[1].providerRequestId, 'req_2')
  assert.equal(records[1].providerResponseId, 'resp_req_2')
  assert.equal(records[0].costUsd, 0.0004, 'existing Standard pricing stays unchanged')
})

test('an output/parse failure keeps its known usage; a transport failure with no usage remains unknown', async () => {
  const records: UsageRecord[] = []
  const stop = onUsage((r) => records.push(r))
  try {
    await assert.rejects(tracked('plan', 'gpt-6.2-sol', 'u', budget, async () => {
      throw Object.assign(new Error('invalid output'), { usage, response: { id: 'resp_known' } })
    }))
    await assert.rejects(tracked('plan', 'gpt-6.2-sol', 'u', budget, async () => {
      throw Object.assign(new Error('transport'), { responseHeaders: { 'request-id': 'req_failed' } })
    }))
  } finally { stop() }
  assert.equal(records[0].ok, false)
  assert.equal(records[0].costUsd, 0.0004)
  assert.equal(records[1].costUsd, null)
  assert.equal(records[1].providerRequestId, 'req_failed')
})

test('stream failure preserves already-reported consumption and response metadata', async () => {
  const records: UsageRecord[] = []
  const stop = onUsage((r) => records.push(r))
  try {
    await assert.rejects(trackedStreamCall({
      task: 'section', model: 'gpt-6.2-sol', userId: 'u', ...budget,
      start: () => ({
        textStream: (async function* () { yield 'partial'; throw new Error('connection ended') })(),
        usage: Promise.resolve(usage), finishReason: Promise.resolve('error'),
        response: Promise.resolve({ id: 'resp_stream', headers: { 'x-request-id': 'req_stream' } }),
      }),
    }))
  } finally { stop() }
  assert.equal(records.length, 1)
  assert.equal(records[0].costUsd, 0.0004)
  assert.equal(records[0].providerRequestId, 'req_stream')
})

test('a failed stream does not wait for missing usage or leave rejected metadata unhandled', { timeout: 1000 }, async () => {
  const records: UsageRecord[] = []
  const stop = onUsage((r) => records.push(r))
  try {
    await assert.rejects(trackedStreamCall({
      task: 'section', model: 'gpt-6.2-sol', userId: 'u', ...budget,
      start: () => ({
        textStream: (async function* () { yield 'partial'; throw new Error('transport ended') })(),
        usage: new Promise(() => {}),
        finishReason: Promise.reject(new Error('no finish event')),
        response: Promise.reject(new Error('no response metadata')),
      }),
    }), /transport ended/)
  } finally { stop() }
  assert.equal(records.length, 1)
  assert.equal(records[0].costUsd, null)
  assert.equal(records[0].costStatus, 'unknown')
})

test('transport metadata never includes bodies or unsafe identifiers', () => {
  assert.deepEqual(providerIds({ responseHeaders: { 'x-request-id': 'request-1' }, requestBody: 'secret' }), { providerRequestId: 'request-1' })
  assert.deepEqual(providerIds({ id: 'contains secret spaces', responseHeaders: { authorization: 'secret' } }), {})
})
