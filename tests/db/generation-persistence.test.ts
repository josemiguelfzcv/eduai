import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { as, createTestDb, errorCode, makeUser, skipReason, type TestDb } from './harness'
import type { GenerationJobInput } from '../../app/lib/server/generation-jobs'
import type { GenerationPlanWrite, GenerationSectionWrite } from '../../app/lib/server/generation-persistence'

let db: TestDb
let owner: string
let other: string
let jobs: typeof import('../../app/lib/server/generation-jobs')
let persist: typeof import('../../app/lib/server/generation-persistence')
let trusted: typeof import('../../app/lib/server/trusted-db')
const oldFlag = process.env.LYCEO_GENERATION_JOBS
const oldDb = process.env.LYCEO_SERVER_DATABASE_URL
const outline = [
  { id: 's1', title: 'First idea', goal: 'Understand it', kind: 'concept' as const, skillIds: [], pages: [1], minutes: 5 },
  { id: 's2', title: 'Second idea', goal: 'Use it', kind: 'concept' as const, skillIds: [], pages: [1], minutes: 5 },
]
const plan: GenerationPlanWrite = { outline, model: 'gpt-6.2-sol', promptVersion: 'lesson-v2.4', plan: null, depth: 'high' }
const section: GenerationSectionWrite = {
  content: 'A complete checked explanation.', model: 'gpt-6.2-sol', status: 'complete', attempts: 1, problems: [], depth: 'high',
}

describe('generation persistence is atomic with its lease and returns canonical public content', { skip: skipReason, timeout: 15_000 }, () => {
  before(async () => {
    db = await createTestDb()
    process.env.LYCEO_SERVER_DATABASE_URL = db.serverUrl
    process.env.LYCEO_GENERATION_JOBS = 'on'
    jobs = await import('../../app/lib/server/generation-jobs')
    persist = await import('../../app/lib/server/generation-persistence')
    trusted = await import('../../app/lib/server/trusted-db')
    owner = await makeUser(db, 'persistence-owner@test.lyceo')
    other = await makeUser(db, 'persistence-other@test.lyceo')
  })
  after(async () => {
    await trusted?.closeTrustedDb()
    if (oldFlag === undefined) delete process.env.LYCEO_GENERATION_JOBS
    else process.env.LYCEO_GENERATION_JOBS = oldFlag
    if (oldDb === undefined) delete process.env.LYCEO_SERVER_DATABASE_URL
    else process.env.LYCEO_SERVER_DATABASE_URL = oldDb
    await db?.close()
  })
  async function target(planned: boolean, userId = owner) {
    const [m] = await as(db, { role: 'authenticated', sub: userId }, (tx) =>
      tx`insert into public.materials (kind, title) values ('pdf', 'Atomic persistence fixture') returning id`)
    const lessonId = planned ? Number((await as(db, { role: 'authenticated', sub: userId }, (tx) =>
      tx`insert into public.material_lessons (material_id, outline) values (${m.id}, ${tx.json(outline)}) returning id`))[0].id) : null
    const input: GenerationJobInput = {
      userId, materialId: Number(m.id), lessonId, task: planned ? 'lesson-section' : 'lesson-plan',
      sourceVersion: 'source-v1', planVersion: 'plan-v1', unitId: planned ? 's1' : undefined,
      snapshot: { prepared: true },
    }
    const claim = await jobs.claimGenerationJob(input)
    assert.equal(claim.kind, 'acquired')
    return { input, job: claim.job, lease: claim.lease, materialId: Number(m.id), lessonId }
  }
  const lost = (err: unknown) => err instanceof jobs.GenerationLeaseLostError
  const notOwned = (err: unknown) => (err as { status?: number }).status === 404
  const unavailable = (err: unknown) => (err as { status?: number }).status === 503
  async function expire(id: string) {
    await db.admin`update private.generation_jobs set lease_expires_at = clock_timestamp() - interval '1 second' where id = ${id}::uuid`
  }

  test('a plan derives ownership and target from its job and returns the canonical row on conflict', async () => {
    const first = await target(false)
    const elsewhere = await target(false, other)
    const input = { ...plan, userId: other, materialId: elsewhere.materialId } as GenerationPlanWrite
    const saved = await persist.saveGenerationPlan(first.lease, input)
    assert.ok(saved.id > 0)
    assert.deepEqual(saved.outline, outline)
    assert.equal(saved.depth, 'high')
    assert.deepEqual(saved.completed_sections, [])
    assert.equal(saved.current_section, null)
    const [row] = await db.admin`select user_id, material_id, model, prompt_version from public.material_lessons where id = ${saved.id}`
    assert.equal(row.user_id, owner)
    assert.equal(Number(row.material_id), first.materialId)
    assert.equal(row.model, plan.model)
    assert.equal(row.prompt_version, plan.promptVersion)
    assert.equal((await db.admin`select count(*)::int as n from public.material_lessons where material_id = ${elsewhere.materialId}`)[0].n, 0)
    const canonical = await persist.saveGenerationPlan(first.lease, { ...plan, outline: [outline[1]], depth: 'low' })
    assert.deepEqual(canonical, saved, 'a losing proposal is never returned as if it was saved')
  })

  test('a section replaces failed content but preserves complete content and an existing reading position', async () => {
    const f = await target(true)
    const failed = { ...section, content: 'A failed checked draft.', status: 'failed' as const, problems: [{ code: 'example-missing', message: 'Needs an example.', level: 'error' as const }] }
    assert.deepEqual(await persist.saveGenerationSection(f.lease, failed), { content: failed.content, status: 'failed' })
    assert.equal((await db.admin`select current_section from public.material_lessons where id = ${f.lessonId}`)[0].current_section, null)
    assert.deepEqual(await persist.saveGenerationSection(f.lease, { ...section, attempts: 2 }), { content: section.content, status: 'complete' })
    const [row] = await db.admin`select user_id, status, attempts, checked_at, depth from public.lesson_sections where lesson_id = ${f.lessonId} and section_id = 's1'`
    assert.equal(row.user_id, owner)
    assert.equal(row.attempts, 2)
    assert.equal(row.depth, 'high')
    assert.ok(row.checked_at)
    await as(db, { role: 'authenticated', sub: owner }, (tx) =>
      tx`update public.material_lessons set current_section = 's2' where id = ${f.lessonId}`)
    const kept = await persist.saveGenerationSection(f.lease, { ...failed, content: 'Must not overwrite complete content.' })
    assert.deepEqual(kept, { content: section.content, status: 'complete' })
    assert.equal((await db.admin`select current_section from public.material_lessons where id = ${f.lessonId}`)[0].current_section, 's2')
  })

  test('legacy null status can be replaced by a newly checked section', async () => {
    const f = await target(true)
    await as(db, { role: 'authenticated', sub: owner }, (tx) =>
      tx`insert into public.lesson_sections (lesson_id, section_id, content) values (${f.lessonId}, 's1', 'Old unchecked content')`)
    assert.deepEqual(await persist.saveGenerationSection(f.lease, section), { content: section.content, status: 'complete' })
  })

  test('a stale or null fence cannot write any public plan or section', async () => {
    for (const planned of [false, true]) {
      const f = await target(planned)
      await expire(f.job.id)
      const retry = await jobs.claimGenerationJob(f.input)
      assert.equal(retry.kind, 'acquired')
      if (planned) {
        await assert.rejects(persist.saveGenerationSection(f.lease, section), lost)
        assert.equal((await db.admin`select count(*)::int as n from public.lesson_sections where lesson_id = ${f.lessonId}`)[0].n, 0)
        const [nullFence] = await db.server`select private.generation_section_save(
          ${owner}::uuid, ${retry.job.id}::uuid, ${retry.lease.token}::uuid, null, ${db.server.json(section as never)}
        ) as value`
        assert.equal(nullFence.value, null)
        await persist.saveGenerationSection(retry.lease, section)
      } else {
        await assert.rejects(persist.saveGenerationPlan(f.lease, plan), lost)
        assert.equal((await db.admin`select count(*)::int as n from public.material_lessons where material_id = ${f.materialId}`)[0].n, 0)
        const [nullFence] = await db.server`select private.generation_plan_save(
          ${owner}::uuid, ${retry.job.id}::uuid, ${retry.lease.token}::uuid, null, ${db.server.json(plan as never)}
        ) as value`
        assert.equal(nullFence.value, null)
        await persist.saveGenerationPlan(retry.lease, plan)
      }
    }
  })

  test('an expired uncertain provider phase cannot publish a public result', async () => {
    const f = await target(true)
    await jobs.startGenerationProvider(f.lease)
    await expire(f.job.id)
    await assert.rejects(persist.saveGenerationSection(f.lease, section), lost)
    assert.equal((await jobs.readGenerationJob(owner, f.job.id)).status, 'unknown')
    assert.equal((await db.admin`select count(*)::int as n from public.lesson_sections where lesson_id = ${f.lessonId}`)[0].n, 0)
  })

  test('ownership and task are checked and browser roles receive no new privileges', async () => {
    const p = await target(false)
    const s = await target(true)
    await assert.rejects(persist.saveGenerationPlan({ ...p.lease, userId: other }, plan), notOwned)
    await assert.rejects(persist.saveGenerationSection({ ...s.lease, userId: other }, section), notOwned)
    assert.equal(await errorCode(() => db.server`select private.generation_plan_save(
      ${owner}::uuid, ${s.job.id}::uuid, ${s.lease.token}::uuid, ${s.lease.fence}, ${db.server.json(plan as never)}
    )`), '22023')
    assert.equal(await errorCode(() => db.server`select private.generation_section_save(
      ${owner}::uuid, ${p.job.id}::uuid, ${p.lease.token}::uuid, ${p.lease.fence}, ${db.server.json(section as never)}
    )`), '22023')
    for (const who of [{ role: 'anon' as const }, { role: 'authenticated' as const, sub: owner }, { role: 'service_role' as const }]) {
      assert.equal(await errorCode(() => as(db, who, (tx) => tx`select private.generation_plan_save(
        ${owner}::uuid, ${p.job.id}::uuid, ${p.lease.token}::uuid, ${p.lease.fence}, ${tx.json(plan as never)}
      )`)), '42501')
    }
    assert.equal(await errorCode(() => db.server`select * from public.lesson_sections`), '42501')
    await as(db, { role: 'authenticated', sub: owner }, (tx) =>
      tx`update public.material_lessons set outline = ${tx.json([outline[1]])} where id = ${s.lessonId}`)
    await assert.rejects(persist.saveGenerationSection(s.lease, section), notOwned, 'a unit removed from the outline cannot be written')
  })

  test('malformed or oversized payloads cannot create partial public rows', async () => {
    const p = await target(false)
    for (const invalid of [{ ...plan, outline: [] }, { ...plan, depth: 'ultra' }, { ...plan, model: 'x'.repeat(81) }, { ...plan, plan: [] }]) {
      assert.equal(await errorCode(() => db.server`select private.generation_plan_save(
        ${owner}::uuid, ${p.job.id}::uuid, ${p.lease.token}::uuid, ${p.lease.fence}, ${db.server.json(invalid as never)}
      )`), '22023')
    }
    const s = await target(true)
    for (const invalid of [
      { ...section, content: 'x'.repeat(60001) }, { ...section, attempts: 51 }, { ...section, attempts: 1.5 },
      { ...section, problems: [{ code: 'x', message: 'x'.repeat(301), level: 'error' }] },
      { ...section, status: 'generating' }, { ...section, depth: 'ultra' },
    ]) {
      assert.equal(await errorCode(() => db.server`select private.generation_section_save(
        ${owner}::uuid, ${s.job.id}::uuid, ${s.lease.token}::uuid, ${s.lease.fence}, ${db.server.json(invalid as never)}
      )`), '22023')
    }
    assert.equal((await db.admin`select count(*)::int as n from public.material_lessons where material_id = ${p.materialId}`)[0].n, 0)
    assert.equal((await db.admin`select count(*)::int as n from public.lesson_sections where lesson_id = ${s.lessonId}`)[0].n, 0)
  })

  test('a failed atomic write recovers the provider checkpoint without another provider phase', async () => {
    const f = await target(true)
    let providerCalls = 0
    await jobs.startGenerationProvider(f.lease)
    providerCalls++
    await jobs.checkpointGenerationJob(f.lease, { outcome: section }, { outcomeKnown: true })
    await db.admin.unsafe(`
      create function public.test_generation_write_failure() returns trigger language plpgsql as $$
      begin raise exception 'injected database interruption' using errcode = 'XX001'; end $$;
      create trigger test_generation_write_failure before insert on public.lesson_sections
        for each row execute function public.test_generation_write_failure();
    `)
    try {
      await assert.rejects(persist.saveGenerationSection(f.lease, section), unavailable)
      assert.equal((await db.admin`select count(*)::int as n from public.lesson_sections where lesson_id = ${f.lessonId}`)[0].n, 0)
      await jobs.failGenerationJob(f.lease, { safeToRetry: true, outcomeKnown: true })
    } finally {
      await db.admin.unsafe('drop trigger test_generation_write_failure on public.lesson_sections; drop function public.test_generation_write_failure();')
    }
    const retry = await jobs.claimGenerationJob<unknown, unknown, { outcome: GenerationSectionWrite }>(f.input)
    assert.equal(retry.kind, 'acquired')
    assert.ok(retry.job.checkpoint)
    const saved = await persist.saveGenerationSection(retry.lease, retry.job.checkpoint.outcome)
    await jobs.completeGenerationJob(retry.lease, saved)
    assert.equal(providerCalls, 1)
    assert.equal((await jobs.readGenerationJob(owner, f.job.id)).status, 'completed')
  })

  test('the job row remains locked during public persistence, so another revision cannot pass its fence early', async () => {
    const f = await target(true)
    await db.admin.unsafe(`
      create function public.test_generation_write_gate() returns trigger language plpgsql as $$
      begin perform pg_advisory_xact_lock(9913001::bigint); return new; end $$;
      create trigger test_generation_write_gate before insert on public.lesson_sections
        for each row execute function public.test_generation_write_gate();
    `)
    let release!: () => void
    let locked!: () => void
    const released = new Promise<void>((resolve) => { release = resolve })
    const entered = new Promise<void>((resolve) => { locked = resolve })
    const blocker = db.admin.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(9913001::bigint)`
      locked()
      await released
    })
    await entered
    const writing = persist.saveGenerationSection(f.lease, section)
    let competing: Promise<unknown> | undefined
    let settled = false
    try {
      const deadline = Date.now() + 2_000
      for (;;) {
        const [state] = await db.admin`select exists (
          select 1 from pg_stat_activity where datname = current_database()
            and query like '%generation_section_save%' and wait_event = 'advisory'
        ) as waiting`
        if (state.waiting) break
        if (Date.now() >= deadline) throw new Error('The controlled write did not reach its gate.')
        await delay(5)
      }
      // This would succeed if the lease check and public mutation were separate transactions.
      assert.equal(await errorCode(() => db.admin.begin((tx) =>
        tx`select id from private.generation_jobs where id = ${f.job.id}::uuid for update nowait`)), '55P03')
      competing = jobs.claimGenerationJob({ ...f.input, sourceVersion: 'new-source', planVersion: 'new-depth' })
        .then((value) => { settled = true; return value })
      await delay(25)
      assert.equal(settled, false)
      release()
      assert.deepEqual(await writing, { content: section.content, status: 'complete' })
      const claim = await competing as Awaited<ReturnType<typeof jobs.claimGenerationJob>>
      assert.equal(claim.kind, 'pending')
      assert.equal(claim.job.id, f.job.id)
      await jobs.completeGenerationJob(f.lease, { content: section.content })
    } finally {
      release()
      await Promise.allSettled([blocker, writing, ...(competing ? [competing] : [])])
      await db.admin.unsafe('drop trigger test_generation_write_gate on public.lesson_sections; drop function public.test_generation_write_gate();')
    }
  })
})
