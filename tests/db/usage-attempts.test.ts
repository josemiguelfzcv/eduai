import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { as, createTestDb, errorCode, makeUser, skipReason, type TestDb } from './harness'

let db: TestDb
let a: string
let b: string
let material: number
let lesson: number
let modules: { budget: typeof import('../../app/lib/server/budget'); trusted: typeof import('../../app/lib/server/trusted-db') }
const totals = async (user: string) => {
  const [row] = await db.admin`select reserved_usd::float as reserved, spent_usd::float as spent from private.usage_days
    where bucket = ${user} and day = (now() at time zone 'utc')::date`
  return row ?? { reserved: 0, spent: 0 }
}
const reserve = async (user: string, estimate = 0.1) => {
  const [row] = await db.server`select private.usage_reserve(${user}::uuid, 'test', 'openai', 'gpt-6.2-sol', ${estimate}, 'test') as id`
  return Number(row.id)
}
const reconcile = (user: string, id: number, cost: number, key: string) =>
  db.server`select private.usage_reconcile(${user}::uuid, ${id}::bigint, ${cost}, ${key}, false) as changed`

describe('attributed usage and reconciliation', { skip: skipReason }, () => {
  before(async () => {
    db = await createTestDb()
    a = await makeUser(db, 'usage-owner@test.lyceo')
    b = await makeUser(db, 'usage-other@test.lyceo')
    const [m] = await as(db, { role: 'authenticated', sub: a }, (tx) => tx`insert into public.materials(kind,title) values('pdf','Material') returning id`)
    material = Number(m.id)
    const [l] = await as(db, { role: 'authenticated', sub: a }, (tx) => tx`
      insert into public.material_lessons(material_id,outline) values(${material}, '[{"id":"s1"}]'::jsonb) returning id`)
    lesson = Number(l.id)
    process.env.LYCEO_SERVER_DATABASE_URL = db.serverUrl
    process.env.LYCEO_USAGE_ATTEMPTS = '1'
    modules = { budget: await import('../../app/lib/server/budget'), trusted: await import('../../app/lib/server/trusted-db') }
  })
  after(async () => {
    await modules?.trusted.closeTrustedDb()
    delete process.env.LYCEO_SERVER_DATABASE_URL
    delete process.env.LYCEO_USAGE_ATTEMPTS
    await db?.close()
  })

  test('unknown failure holds budget separately; known zero releases it; late reconciliation charges once', async () => {
    const user = await makeUser(db, 'unknown@test.lyceo')
    const id = await reserve(user)
    await db.server`select private.usage_settle(${id}, false, null)`
    const [row] = await db.admin`select status,cost_usd::float as cost,budget_reserved_usd::float as pending from private.ai_usage where id=${id}`
    assert.deepEqual(row, { status: 'failed', cost: null, pending: 0.1 })
    assert.deepEqual(await totals(user), { reserved: 0.1, spent: 0 })
    const zero = await reserve(user)
    await db.server`select private.usage_settle(${zero}, false, 0)`
    assert.deepEqual(await totals(user), { reserved: 0.1, spent: 0 })
    const results = await Promise.all(Array.from({ length: 5 }, () => reconcile(user, id, 0.037, 'invoice-1')))
    assert.equal(results.filter((r) => r[0].changed).length, 1)
    assert.deepEqual(await totals(user), { reserved: 0, spent: 0.037 })
    assert.equal(await errorCode(() => reconcile(user, id, 0.04, 'invoice-1')), '22023')
    await reconcile(user, id, 0.02, 'invoice-correction')
    assert.deepEqual(await totals(user), { reserved: 0, spent: 0.02 })
    const [trail] = await db.admin`select count(*)::integer as n from private.usage_reconciliations where usage_id=${id}`
    assert.equal(trail.n, 2)
    assert.equal((await db.server`select private.usage_settle(${id}, true, 0) as changed`)[0].changed, false)
  })

  test('unknown costs continue to enforce limits without occupying in-flight slots', async () => {
    const user = await makeUser(db, 'unknown-limit@test.lyceo')
    await db.admin`update private.usage_limits set daily_usd=.15,max_in_flight=1 where scope='student'`
    try {
      const id = await reserve(user)
      await db.server`select private.usage_settle(${id}, false, null)`
      assert.equal(await errorCode(() => reserve(user)), 'LY001')
      const small = await reserve(user, 0.01)
      await db.server`select private.usage_settle(${small}, true, 0)`
      await reconcile(user, id, 0, 'confirmed-not-billed')
      const next = await reserve(user)
      await db.server`select private.usage_settle(${next}, true, 0.01)`
    } finally { await db.admin`update private.usage_limits set daily_usd=1.5,max_in_flight=4 where scope='student'` }
  })

  test('provider evidence with extra decimals is idempotent and corrections use the stored precision', async () => {
    const user = await makeUser(db, 'precise-cost@test.lyceo')
    const id = await reserve(user, 0.2)
    await db.server`select private.usage_settle(${id}, false, null)`
    assert.equal((await reconcile(user, id, 0.1234567, 'precise-provider-record'))[0].changed, true)
    assert.equal((await reconcile(user, id, 0.1234567, 'precise-provider-record'))[0].changed, false)
    assert.equal((await reconcile(user, id, 0.1234569, 'precise-provider-record'))[0].changed, false)
    assert.deepEqual(await totals(user), { reserved: 0, spent: 0.123457 })
    assert.equal(await errorCode(() => reconcile(user, id, 0.1234564, 'precise-provider-record')), '22023')
    assert.equal((await reconcile(user, id, 0.1000004, 'rounded-correction'))[0].changed, true)
    assert.equal((await reconcile(user, id, 0.10000049, 'rounded-correction'))[0].changed, false)
    assert.deepEqual(await totals(user), { reserved: 0, spent: 0.1 })
    await reconcile(user, id, 0.1000006, 'one-microdollar-correction')
    assert.deepEqual(await totals(user), { reserved: 0, spent: 0.100001 })
    const [row] = await db.admin`select cost_usd::float as cost,budget_reserved_usd::float as pending from private.ai_usage where id=${id}`
    assert.deepEqual(row, { cost: 0.100001, pending: 0 })
    const [trail] = await db.admin`select count(*)::integer as n from private.usage_reconciliations where usage_id=${id}`
    assert.equal(trail.n, 3)
  })

  test('provider evidence can reconcile an orphaned reservation and its original day', async () => {
    const user = await makeUser(db, 'orphaned@test.lyceo')
    const id = await reserve(user, 0.2)
    // Simulate recovery after midnight without moving any other invocation's daily totals.
    await db.admin.begin(async (tx) => {
      await tx`update private.ai_usage set day = day - 1, created_at = created_at - interval '1 day' where id=${id}`
      await tx`update private.usage_days set reserved_usd = reserved_usd - .2
        where bucket in (${user}, 'everyone') and day = (now() at time zone 'utc')::date`
      for (const bucket of [user, 'everyone']) {
        await tx`insert into private.usage_days(bucket,day,reserved_usd,spent_usd)
          values(${bucket}, (now() at time zone 'utc')::date - 1, .2, 0)
          on conflict(bucket,day) do update set reserved_usd = private.usage_days.reserved_usd + .2`
      }
    })
    const currentDay = await totals(user)
    await reconcile(user, id, 0.03, 'provider-response')
    const [originalDay] = await db.admin`select reserved_usd::float as reserved, spent_usd::float as spent
      from private.usage_days where bucket=${user} and day=(now() at time zone 'utc')::date - 1`
    assert.deepEqual(originalDay, { reserved: 0, spent: 0.03 })
    assert.deepEqual(await totals(user), currentDay)
  })

  test('attribution reaches the ledger and ownership checks run before reservation', async () => {
    const { withUsageContext } = await import('../../app/lib/server/usage-context')
    const [{ claimed }] = await db.server`select private.generation_job_claim(${a}::uuid,${material}::bigint,${lesson}::bigint,
      'lesson-section','source','plan','s1','{}'::jsonb,360) as claimed`
    const attemptId = randomUUID()
    const r = await withUsageContext({ materialId: material, lessonId: lesson, sectionId: 's1',
      jobId: claimed.job.id, jobAttemptId: claimed.token, attemptId }, () => modules.budget.reserveUsage({
        task: 'lesson-section', provider: 'openai', model: 'gpt-6.2-sol', userId: a, estimateUsd: 0.1,
      }))
    assert.ok(r?.attempts)
    await modules.budget.settleUsage(r, { ok: false, costUsd: null, providerRequestId: 'req-known', providerResponseId: 'resp-known' })
    const [row] = await db.admin`select material_id::integer as material,lesson_id::integer as lesson,section_id,attempt_id,
      job_id,job_attempt_id,provider_request_id,provider_response_id from private.ai_usage where id=${r!.id}`
    assert.deepEqual(row, { material, lesson, section_id: 's1', attempt_id: attemptId, job_id: claimed.job.id,
      job_attempt_id: claimed.token, provider_request_id: 'req-known', provider_response_id: 'resp-known' })
    assert.equal(await errorCode(() => db.server`select private.usage_reserve_attributed(${b}::uuid,'test','openai','gpt-6.2-sol',.1,'test',null,${material}::bigint)`), '42501')
    assert.equal(await errorCode(() => reconcile(b, r!.id, 0, 'wrong-owner')), '42501')
    assert.equal(await modules.budget.reconcileUsage({ userId: a, reservationId: r!.id, costUsd: 0.04, reconciliationKey: 'provider-record', ok: false }), true)
  })

  test('API roles cannot reconcile or read records; trusted server has no table access', async () => {
    for (const who of [{ role: 'anon' as const }, { role: 'authenticated' as const, sub: a }, { role: 'service_role' as const }]) {
      assert.equal(await errorCode(() => as(db, who, (tx) => tx`select private.usage_reconcile(${a}::uuid,1,0,'x',false)`)), '42501')
    }
    assert.equal(await errorCode(() => db.server`select * from private.usage_reconciliations`), '42501')
  })

  test('flag off avoids new functions and preserves an unknown reservation for migration/recovery', async () => {
    const user = await makeUser(db, 'legacy-path@test.lyceo')
    delete process.env.LYCEO_USAGE_ATTEMPTS
    try {
      const r = await modules.budget.reserveUsage({ task: 'test', provider: 'openai', model: 'gpt-6.2-sol', userId: user, estimateUsd: 0.1 })
      assert.equal(r?.attempts, undefined)
      await modules.budget.settleUsage(r, { ok: false, costUsd: null })
      const [row] = await db.admin`select status,cost_usd from private.ai_usage where id=${r!.id}`
      assert.deepEqual(row, { status: 'reserved', cost_usd: null })
      assert.deepEqual(await totals(user), { reserved: 0.1, spent: 0 })
    } finally { process.env.LYCEO_USAGE_ATTEMPTS = '1' }
  })

  test('the application remains compatible with a database that has not applied 0012', async () => {
    const legacy = await createTestDb({ before: '0012_usage_attempts.sql' })
    await modules.trusted.closeTrustedDb()
    process.env.LYCEO_SERVER_DATABASE_URL = legacy.serverUrl
    delete process.env.LYCEO_USAGE_ATTEMPTS
    try {
      const user = await makeUser(legacy, 'before-migration@test.lyceo')
      const unknown = await modules.budget.reserveUsage({ task: 'test', provider: 'openai', model: 'gpt-6.2-sol', userId: user, estimateUsd: 0.1 })
      await modules.budget.settleUsage(unknown, { ok: false, costUsd: null })
      const known = await modules.budget.reserveUsage({ task: 'test', provider: 'openai', model: 'gpt-6.2-sol', userId: user, estimateUsd: 0.1 })
      await modules.budget.settleUsage(known, { ok: true, costUsd: 0.02 })
      const [row] = await legacy.admin`select reserved_usd::float as reserved, spent_usd::float as spent
        from private.usage_days where bucket=${user} and day=(now() at time zone 'utc')::date`
      assert.deepEqual(row, { reserved: 0.1, spent: 0.02 })
      const [missing] = await legacy.admin`select count(*)::integer as n from information_schema.columns
        where table_schema='private' and table_name='ai_usage' and column_name='attempt_id'`
      assert.equal(missing.n, 0)
    } finally {
      await modules.trusted.closeTrustedDb()
      process.env.LYCEO_SERVER_DATABASE_URL = db.serverUrl
      process.env.LYCEO_USAGE_ATTEMPTS = '1'
      await legacy.close()
    }
  })
})
