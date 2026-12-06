import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, test } from 'node:test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CANNED_PLANS, plainSection } from '../../bench/figures/canned'
import { materialById } from '../../bench/figures/materials'
import { events, fakeModels, memoryDb } from '../helpers/fakes'
import { CLOCK, NOW, seedFor } from '../helpers/figure-lessons'
import { as, createTestDb, makeUser, skipReason, type TestDb } from './harness'

// Course reads and provider responses are deterministic stand-ins. Public plan/section writes, ownership, leases,
// checkpoints and the usage ledger execute against real PostgreSQL. Reload those persisted rows before reopening.
const ENV = ['LYCEO_SERVER_DATABASE_URL', 'LYCEO_GENERATION_JOBS', 'LYCEO_USAGE_ATTEMPTS', 'LYCEO_USAGE_LOG',
  'LYCEO_AI_ROUTING', 'LYCEO_AI_FALLBACK', 'LYCEO_ADAPTIVE', 'LYCEO_FIGURES', 'LYCEO_LOOP',
  'LYCEO_LESSON_CACHE', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'] as const
const oldEnv = Object.fromEntries(ENV.map((key) => [key, process.env[key]]))
const realFetch = globalThis.fetch
const normal = materialById('normal-distribution')
const outline = [
  { id: 's1', title: 'The density and its two parameters', goal: 'Explain the normal density.', kind: 'concept', skillIds: [], pages: [4, 5], minutes: 5 },
  { id: 's2', title: 'Standardizing a normal variable', goal: 'Standardize a score.', kind: 'concept', skillIds: [], pages: [7, 8], minutes: 5 },
]
const BODY = plainSection({ ...outline[0], concepts: [{ name: 'The normal distribution' }], workedExample: false })
let sql: TestDb
let lessons: typeof import('../../app/lib/server/lessons')
let trusted: typeof import('../../app/lib/server/trusted-db')
let serial = 0
const removeFaults = new Set<() => Promise<void>>()

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}

/** Pause the first fake response after the fake provider has observed the request. Never reaches the network. */
function holdFirstResponse() {
  const fake = globalThis.fetch
  const entered = deferred()
  const released = deferred()
  let first = true
  globalThis.fetch = async (...args) => {
    const response = await fake(...args)
    if (first) {
      first = false
      entered.resolve()
      await released.promise
    }
    return response
  }
  return { entered: entered.promise, release: released.resolve }
}

/** Pause a follower after its initial section reads, while it is still preparing its provider request. */
function holdStudentNotes(db: SupabaseClient) {
  const entered = deferred()
  const released = deferred()
  let held = false
  const delayed = {
    from(name: string) {
      const query = db.from(name) as unknown as Record<string, unknown>
      let columns: unknown
      const proxy: Record<string, unknown> = new Proxy(query, {
        get(target, property: string) {
          const member = target[property]
          if (typeof member !== 'function') return member
          return (...args: unknown[]) => {
            if (property === 'select') columns = args[0]
            const value = member.apply(target, args)
            if (!held && name === 'users' && columns === 'career, learning_style' && property === 'maybeSingle') {
              held = true
              entered.resolve()
              return Promise.resolve(value).then(async (result) => { await released.promise; return result })
            }
            return value === target ? proxy : value
          }
        },
      })
      return proxy
    },
  } as unknown as SupabaseClient
  return { db: delayed, entered: entered.promise, release: released.resolve }
}

/** Local-only trigger: fail the actual SQL write after the provider checkpoint, then remove it before retrying. */
async function rejectPersistence(table: 'material_lessons' | 'lesson_sections', id: number) {
  assert.ok(Number.isSafeInteger(id) && id > 0)
  const key = table === 'material_lessons' ? 'material_id' : 'lesson_id'
  await sql.admin.unsafe(`create or replace function private.test_reject_generation_save() returns trigger
    language plpgsql as $$ begin
      if pg_catalog.to_jsonb(new)->>TG_ARGV[0] = TG_ARGV[1] then
        raise exception 'Injected persistence interruption' using errcode='XX000';
      end if;
      return new;
    end $$`)
  // Both identifiers and the trigger arguments come only from the fixed union and this fixture's validated ID.
  await sql.admin.unsafe(`create trigger test_generation_persistence_fault before insert or update on public.${table}
    for each row execute function private.test_reject_generation_save('${key}', '${id}')`)
  const remove = async () => {
    await sql.admin.unsafe(`drop trigger if exists test_generation_persistence_fault on public.${table}`)
    removeFaults.delete(remove)
  }
  removeFaults.add(remove)
  return remove
}

async function fixture(planned: boolean) {
  const userId = await makeUser(sql, `lesson-work-${++serial}@test.lyceo`)
  const who = { role: 'authenticated' as const, sub: userId }
  const [course] = await as(sql, who, (tx) => tx`insert into public.academy_courses(name) values(${normal.course}) returning id`)
  const courseId = Number(course.id)
  const [material] = await as(sql, who, (tx) => tx`
    insert into public.materials(kind,title,academy_course_id) values('pdf',${normal.title},${courseId}) returning id`)
  const materialId = Number(material.id)
  const lessonId = planned
    ? Number((await as(sql, who, (tx) => tx`insert into public.material_lessons(material_id,outline,depth)
      values(${materialId},${tx.json(outline)},'medium') returning id`))[0].id)
    : null
  const seed = seedFor(normal)
  seed.materials[0] = { ...seed.materials[0], id: materialId, user_id: userId, academy_course_id: courseId }
  seed.academy_courses[0] = { id: courseId, name: normal.course, user_id: userId }
  seed.users[0] = { ...seed.users[0], id: userId }
  const mem = memoryDb({ ...seed,
    skills: seed.skills.map((row) => ({ ...row, user_id: userId, academy_course_id: courseId, facets: ['conceptual'], created_at: NOW })),
    skill_sources: seed.skill_sources.map((row, i) => ({ ...row, id: i + 1, user_id: userId, material_id: materialId })),
    material_lessons: lessonId === null ? [] : [{
      id: lessonId, material_id: materialId, user_id: userId, outline,
      current_section: null, completed_sections: [], position: null, opened_at: NOW, plan: null, depth: 'medium',
    }],
  })
  return { ...mem, userId, courseId, materialId, lessonId }
}

async function refreshPublic(f: Awaited<ReturnType<typeof fixture>>) {
  const rows = await sql.admin`select * from public.material_lessons where material_id=${f.materialId}`
  const sections = await sql.admin`select s.* from public.lesson_sections s
    join public.material_lessons l on l.id=s.lesson_id where l.material_id=${f.materialId} order by s.section_id`
  const plain = (row: Record<string, unknown>) => JSON.parse(JSON.stringify(row)) as Record<string, unknown>
  f.tables.material_lessons = rows.map((row) => ({ ...plain(row), id: Number(row.id), material_id: Number(row.material_id) }))
  f.tables.lesson_sections = sections.map((row) => ({ ...plain(row), lesson_id: Number(row.lesson_id) }))
  return { lessons: f.tables.material_lessons, sections: f.tables.lesson_sections }
}

const adaptiveAnswer = () => {
  const plan = structuredClone(CANNED_PLANS[normal.id])
  plan.concepts = (plan.concepts as Record<string, unknown>[]).map((concept) => ({
    ...concept, buildsOn: [], attention: 'standard', attentionWhy: '', confront: [],
  }))
  return JSON.stringify(plan)
}

async function jobFor(materialId: number) {
  const rows = await sql.admin`select id,status,snapshot,checkpoint,result,provider_in_flight
    from private.generation_jobs where material_id=${materialId}`
  assert.equal(rows.length, 1, 'one durable job for this material and operation')
  return rows[0]
}

async function ledgerFor(materialId: number) {
  return sql.admin`select task,material_id::integer as material_id,lesson_id::integer as lesson_id,section_id,
    job_id,job_attempt_id,attempt_id,cost_usd::float as cost_usd,budget_reserved_usd::float as pending
    from private.ai_usage where material_id=${materialId} order by id`
}

describe('lesson generation integrates durable work, public persistence and cost attribution', { skip: skipReason, timeout: 15_000 }, () => {
  before(async () => {
    sql = await createTestDb()
    process.env.LYCEO_SERVER_DATABASE_URL = sql.serverUrl
    process.env.LYCEO_GENERATION_JOBS = '1'
    process.env.LYCEO_USAGE_ATTEMPTS = '1'
    process.env.LYCEO_USAGE_LOG = 'off'
    process.env.LYCEO_AI_ROUTING = 'v2'
    process.env.LYCEO_AI_FALLBACK = 'none'
    process.env.OPENAI_API_KEY = 'test-key-never-sent'
    process.env.ANTHROPIC_API_KEY = 'test-key-never-sent'
    lessons = await import('../../app/lib/server/lessons')
    trusted = await import('../../app/lib/server/trusted-db')
  })
  beforeEach(() => {
    process.env.LYCEO_AI_FALLBACK = 'none'
    process.env.ANTHROPIC_API_KEY = 'test-key-never-sent'
    delete process.env.LYCEO_ADAPTIVE
    delete process.env.LYCEO_FIGURES
    delete process.env.LYCEO_LOOP
    delete process.env.LYCEO_LESSON_CACHE
  })
  afterEach(async () => {
    globalThis.fetch = realFetch
    await Promise.all([...removeFaults].map((remove) => remove()))
  })
  after(async () => {
    await trusted?.closeTrustedDb()
    await sql?.close()
    for (const key of ENV) {
      if (oldEnv[key] === undefined) delete process.env[key]
      else process.env[key] = oldEnv[key]
    }
  })

  test('concurrent section requests share one invocation, one saved section and the same completed content', async () => {
    const f = await fixture(true)
    const seen = fakeModels({ openai: [{ text: BODY }] })
    const gate = holdFirstResponse()
    const first = events(await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK))
    await gate.entered
    const secondResponse = await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK)
    const second = events(secondResponse)
    gate.release()
    const [a, b] = await Promise.all([first, second])
    assert.deepEqual(a.at(-1), { type: 'complete', content: BODY })
    assert.deepEqual(b.at(-1), a.at(-1))
    assert.equal(seen.length, 1, 'one successful fake provider request, without internal retries')
    const kept = await refreshPublic(f)
    assert.equal(kept.sections.length, 1)
    assert.equal(kept.sections[0].content, BODY)
    assert.equal(kept.sections[0].status, 'complete')
    assert.equal(kept.sections[0].user_id, f.userId)
    assert.equal((await jobFor(f.materialId)).status, 'completed')
    const usage = await ledgerFor(f.materialId)
    assert.equal(usage.length, 1)
    assert.equal(usage[0].lesson_id, f.lessonId)
    assert.equal(usage[0].section_id, 's1')
    assert.ok(usage[0].job_id && usage[0].job_attempt_id && usage[0].attempt_id)
    assert.ok(usage[0].cost_usd > 0)
  })

  test('disconnecting finishes only the requested section; reopening reuses it without a new invocation', async () => {
    const f = await fixture(true)
    const seen = fakeModels({ openai: [{ text: BODY }] })
    const gate = holdFirstResponse()
    const tasks: Promise<void>[] = []
    const response = await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK, { waitUntil: (task) => { tasks.push(task) } })
    await gate.entered
    assert.equal(tasks.length, 1, 'the route can register already-started work with its lifetime')
    const cancelled = response.body!.cancel()
    gate.release()
    await cancelled
    await Promise.all(tasks)
    const kept = await refreshPublic(f)
    const reopened = await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK)
    assert.deepEqual(await reopened.json(), { content: BODY })
    assert.equal(seen.length, 1)
    assert.deepEqual(kept.sections.map((row) => row.section_id), ['s1'], 'no advance into the next adaptive unit')
    assert.equal((await ledgerFor(f.materialId)).length, 1)
    assert.equal((await jobFor(f.materialId)).status, 'completed')
  })

  test('a new revision rechecks persisted content when its preparation overlapped the previous owner', async () => {
    const f = await fixture(true)
    const seen = fakeModels({ openai: [{ text: BODY }] })
    const provider = holdFirstResponse()
    const first = events(await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK))
    await provider.entered
    // A depth change applies forward. A paid section already under way may finish at the depth it started with.
    await sql.admin`update public.material_lessons set depth='high' where id=${f.lessonId!}`
    f.tables.material_lessons[0].depth = 'high'
    const follower = holdStudentNotes(f.db)
    const preparing = lessons.writeSection(follower.db, f.userId, f.materialId, 's1', CLOCK)
    await follower.entered
    provider.release()
    try {
      assert.deepEqual((await first).at(-1), { type: 'complete', content: BODY })
      const kept = await refreshPublic(f)
      assert.equal(kept.lessons[0].depth, 'high')
      assert.equal(kept.sections[0].depth, 'medium')
    } finally { follower.release() }
    const second = await events(await preparing)
    assert.deepEqual(second.at(-1), { type: 'complete', content: BODY })
    assert.equal(seen.length, 1, 'stale preparation must not spend again under a new revision')
    assert.equal((await ledgerFor(f.materialId)).length, 1)
    const jobs = await sql.admin`select status,snapshot->>'depth' as depth from private.generation_jobs
      where material_id=${f.materialId} order by created_at`
    assert.deepEqual(jobs.map((job) => job.depth), ['medium', 'high'])
    assert.ok(jobs.every((job) => job.status === 'completed'))
    assert.equal((await refreshPublic(f)).sections.length, 1)
  })

  test('a section persistence failure recovers its complete checkpoint without calling the model again', async () => {
    const f = await fixture(true)
    const removeFault = await rejectPersistence('lesson_sections', f.lessonId!)
    const seen = fakeModels({ openai: [{ text: BODY }] })
    const first = await events(await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK))
    assert.equal(first.at(-1)?.type, 'failed')
    assert.equal((await refreshPublic(f)).sections.length, 0)
    const failed = await jobFor(f.materialId)
    assert.equal(failed.status, 'retryable')
    assert.equal(failed.checkpoint.kind, 'section-outcome')
    assert.equal(failed.checkpoint.outcome.status, 'complete')
    await removeFault()
    const again = await events(await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK))
    assert.deepEqual(again.at(-1), { type: 'complete', content: BODY })
    const kept = await refreshPublic(f)
    assert.equal(kept.sections.length, 1)
    assert.equal(kept.sections[0].content, BODY)
    assert.equal(seen.length, 1)
    assert.equal((await ledgerFor(f.materialId)).length, 1)
    assert.equal((await jobFor(f.materialId)).status, 'completed')
  })

  test('an uncertain provider outcome blocks another attempt and keeps its cost unknown', async () => {
    const f = await fixture(true)
    const seen = fakeModels({ openai: [{ text: BODY }] })
    const fake = globalThis.fetch
    globalThis.fetch = async (...args) => {
      await fake(...args)
      throw new DOMException('The response was lost after dispatch', 'AbortError')
    }
    const first = await events(await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK))
    assert.equal(first.at(-1)?.type, 'failed')
    assert.equal((first.at(-1) as { retryable: boolean }).retryable, false)
    const afterFailure = seen.length
    assert.ok(afterFailure >= 1)
    assert.equal((await jobFor(f.materialId)).status, 'unknown')
    const retry = await events(await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK))
    assert.equal(retry.at(-1)?.type, 'failed')
    assert.equal((retry.at(-1) as { retryable: boolean }).retryable, false)
    assert.equal(seen.length, afterFailure, 'reopening never starts another provider invocation')
    const usage = await ledgerFor(f.materialId)
    assert.equal(usage.length, 1, 'ledger counts observed invocations, independently of SDK HTTP retries')
    assert.equal(usage[0].cost_usd, null)
    assert.ok(usage[0].pending > 0)
    assert.equal((await refreshPublic(f)).sections.length, 0)
  })

  test('concurrent planners share one result and keep the first owner’s memory snapshot', async () => {
    process.env.LYCEO_ADAPTIVE = 'on'
    const f = await fixture(false)
    const seen = fakeModels({ openai: [{ text: adaptiveAnswer() }] })
    const gate = holdFirstResponse()
    const first = lessons.ensureLesson(f.db, f.userId, f.materialId, undefined, CLOCK)
    await gate.entered
    const original = structuredClone((await jobFor(f.materialId)).snapshot)
    assert.match(original.adaptive.brief, /Major: Computer Science/)
    f.tables.users[0].career = 'Economics'
    const second = lessons.ensureLesson(f.db, f.userId, f.materialId, undefined, CLOCK)
    gate.release()
    const [a, b] = await Promise.all([first, second])
    assert.deepEqual(b, a)
    assert.equal(seen.length, 1)
    const kept = await refreshPublic(f)
    assert.equal(kept.lessons.length, 1)
    assert.equal(kept.lessons[0].id, a.id)
    assert.deepEqual(kept.lessons[0].outline, a.outline)
    assert.deepEqual(kept.lessons[0].plan, a.plan)
    assert.equal(kept.lessons[0].user_id, f.userId)
    const completed = await jobFor(f.materialId)
    assert.equal(completed.status, 'completed')
    assert.deepEqual(completed.snapshot, original)
    assert.equal((await ledgerFor(f.materialId)).length, 1)
    assert.doesNotMatch(seen[0].text, /Major: Economics/)
  })

  test('a planner persistence failure reuses its paid output and frozen memory on a safe retry', async () => {
    process.env.LYCEO_ADAPTIVE = 'on'
    const f = await fixture(false)
    const removeFault = await rejectPersistence('material_lessons', f.materialId)
    const seen = fakeModels({ openai: [{ text: adaptiveAnswer() }] })
    await assert.rejects(lessons.ensureLesson(f.db, f.userId, f.materialId, undefined, CLOCK), /couldn.t save this lesson/)
    assert.equal((await refreshPublic(f)).lessons.length, 0)
    const failed = await jobFor(f.materialId)
    assert.equal(failed.status, 'retryable')
    assert.equal(failed.checkpoint.kind, 'plan-output')
    const original = structuredClone(failed.snapshot)
    f.tables.users[0].career = 'Economics'
    await removeFault()
    const kept = await lessons.ensureLesson(f.db, f.userId, f.materialId, undefined, CLOCK)
    assert.ok(kept.outline.length > 0)
    assert.equal(seen.length, 1)
    const completed = await jobFor(f.materialId)
    assert.equal(completed.status, 'completed')
    assert.deepEqual(completed.snapshot, original)
    const persisted = await refreshPublic(f)
    assert.equal(persisted.lessons.length, 1)
    assert.equal(persisted.lessons[0].id, kept.id)
    assert.deepEqual(persisted.lessons[0].outline, kept.outline)
    assert.deepEqual(persisted.lessons[0].plan, kept.plan)
    assert.equal((await ledgerFor(f.materialId)).length, 1)
  })

  test('a fallback configuration failure cannot clear a prior provider uncertainty for plans or sections', async () => {
    process.env.LYCEO_AI_FALLBACK = 'legacy'
    delete process.env.ANTHROPIC_API_KEY
    for (const planned of [false, true]) {
      const f = await fixture(planned)
      const seen = fakeModels({ openai: [{ status: 400, error: 'Provider returned no usage evidence' }] })
      const attempt = async () => {
        if (!planned) {
          await assert.rejects(lessons.ensureLesson(f.db, f.userId, f.materialId, undefined, CLOCK),
            (err: unknown) => (err as { status?: number }).status === 409 && (err as { retryable?: boolean }).retryable === false)
        } else {
          const result = await events(await lessons.writeSection(f.db, f.userId, f.materialId, 's1', CLOCK))
          assert.equal(result.at(-1)?.type, 'failed')
          assert.equal((result.at(-1) as { retryable: boolean }).retryable, false)
        }
      }
      await attempt()
      const dispatched = seen.length
      assert.ok(dispatched >= 1)
      assert.equal((await jobFor(f.materialId)).status, 'unknown')
      await attempt()
      assert.equal(seen.length, dispatched, 'the latest fallback error must not permit another paid attempt')
      const usage = await ledgerFor(f.materialId)
      assert.equal(usage.length, 1)
      assert.equal(usage[0].cost_usd, null)
      assert.ok(usage[0].pending > 0)
      const persisted = await refreshPublic(f)
      assert.equal(persisted.sections.length, 0)
      assert.equal(persisted.lessons.length, planned ? 1 : 0)
    }
  })
})
