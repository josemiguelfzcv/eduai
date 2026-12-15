import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { loadLearning, materialInfos } from '../app/lib/server/learning-data'

type Row = Record<string, unknown>
type Filter = { column: string; values: unknown[] }
type Read = { table: string; filters: Filter[]; from: number; returned: number[] }

/** A strict read-only PostgREST stand-in: filtering, stable ordering, requested ranges and a smaller server cap. */
function pagedDb(tables: Record<string, Row[]>, cap: number, fail?: { table: string; from: number }) {
  const reads: Read[] = []
  const from = (table: string) => {
    const filters: Filter[] = []
    const ordering: { column: string; ascending: boolean }[] = []
    let start = 0
    let end = Infinity
    let limit = Infinity
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => (filters.push({ column, values: [value] }), query),
      in: (column: string, values: unknown[]) => (filters.push({ column, values }), query),
      order: (column: string, options?: { ascending: boolean }) => (ordering.push({ column, ascending: options?.ascending !== false }), query),
      range: (a: number, b: number) => ((start = a), (end = b), query),
      limit: (n: number) => ((limit = n), query),
      then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(() => {
        if (fail?.table === table && fail.from === start) return { data: null, error: { message: 'Evidence page could not be read.' } }
        const matched = (tables[table] ?? []).filter((r) => filters.every((f) => f.values.includes(r[f.column])))
        matched.sort((a, b) => {
          for (const o of ordering) {
            const x = a[o.column] as string | number
            const y = b[o.column] as string | number
            if (x !== y) return (x < y ? -1 : 1) * (o.ascending ? 1 : -1)
          }
          return 0
        })
        const data = matched.slice(start, Math.min(end + 1, start + limit, start + cap))
        reads.push({ table, filters: structuredClone(filters), from: start, returned: data.map((r) => Number(r.id)) })
        return { data, error: null }
      }).then(resolve, reject),
    }
    return query
  }
  return { db: { from } as never, reads }
}

const created = '2026-11-01T12:00:00Z'
const skill = (id: number, over: Row = {}): Row => ({
  id, user_id: 'u1', academy_course_id: 1, name: `Skill ${id}`, objective: null, facets: ['procedural'],
  status: 'active', merged_into: null, confirmed_at: null, created_at: created, ...over,
})
const material: Row = { id: 11, user_id: 'u1', academy_course_id: 1, title: 'Lecture', kind: 'pdf', status: 'mapped', policy: 'study', failure: null, created_at: created }
const source = (id: number, skillId: number): Row => ({ id, user_id: 'u1', skill_id: skillId, material_id: 11, lesson_id: null, locator: {}, quote: null, origin: 'extracted' })
const event = (id: number, skillId = 1, over: Row = {}): Row => ({
  id, user_id: 'u1', skill_id: skillId, study_session_id: 1, item_id: `q${id}`, created_at: created,
  verdict: 'correct', attempt_mode: 'independent', difficulty: 2, facet: 'procedural', grader: 'rule',
  double_graded: null, needs_review: false, hints_used: 0, explained_before: false, teaching_round: 0,
  error_tag: null, answer: '1', solution: 'A worked answer.', ...over,
})
const clock = { courseId: 1, userId: 'u1', tz: null, today: '2026-11-03' }

describe('complete course evidence', () => {
  test('latest answers beyond 5000 are included, with course and owner filtering before pagination', async () => {
    const history = Array.from({ length: 5000 }, (_, i) => event(i + 1, 1, { attempt_mode: 'assisted', hints_used: 1 }))
    history.push(event(5001), event(5002, 2, { created_at: '2026-11-02T12:00:00Z' }))
    const otherCourse = Array.from({ length: 200 }, (_, i) => event(6000 + i, 3))
    const { db, reads } = pagedDb({
      skills: [skill(1), skill(2, { status: 'merged', merged_into: 1 }), skill(3, { academy_course_id: 2 }), skill(4, { user_id: 'u2' })],
      materials: [material], skill_sources: [source(1, 1), source(2, 2), source(3, 3)], study_sessions: [],
      session_events: [...otherCourse, event(7000, 4, { user_id: 'u2' }), ...history].reverse(),
    }, 37)
    const l = await loadLearning(db, clock)
    assert.equal(l.events.length, 5002)
    assert.equal(l.events.at(-1)?.id, 5002)
    assert.equal(l.states.get(1)?.state, 'confirmed')
    assert.equal(l.states.get(1)?.proofs, 2)
    assert.equal(l.answers.at(-1)?.skillId, 1, 'the merged skill contributes to its active successor')
    assert.deepEqual(l.sources.map((s) => s.skill_id), [1, 2])
    const evidenceReads = reads.filter((r) => r.table === 'session_events')
    assert.ok(evidenceReads.length > 2)
    assert.deepEqual(evidenceReads.slice(0, 3).map((r) => r.from), [0, 37, 74], 'advance by the actual server page size')
    for (const read of evidenceReads) {
      assert.ok(read.filters.some((f) => f.column === 'user_id' && f.values[0] === 'u1'))
      assert.deepEqual(read.filters.find((f) => f.column === 'skill_id')?.values, [1, 2])
      assert.ok(read.returned.every((id) => id <= 5002))
    }
  })

  test('skills and sources are also paginated and id filters remain bounded', async () => {
    const skills = Array.from({ length: 205 }, (_, i) => skill(i + 1))
    const { db, reads } = pagedDb({
      skills, materials: [material], study_sessions: [],
      skill_sources: skills.map((s) => source(Number(s.id), Number(s.id))),
      session_events: skills.map((s) => event(Number(s.id), Number(s.id))),
    }, 41)
    const l = await loadLearning(db, clock)
    assert.equal(l.skills.size, 205)
    assert.equal(l.sources.length, 205)
    assert.equal(l.answers.length, 205)
    assert.equal(l.states.get(205)?.proofs, 1)
    assert.ok(reads.filter((r) => r.table === 'skills').length > 1)
    for (const read of reads.filter((r) => r.table === 'session_events' || r.table === 'skill_sources'))
      assert.ok((read.filters.find((f) => f.column === 'skill_id')?.values.length ?? Infinity) <= 200)
  })

  test('long merge chains retain evidence and cycles cannot loop or confirm an unrelated skill', async () => {
    const { db } = pagedDb({
      skills: [skill(1), ...Array.from({ length: 5 }, (_, i) => skill(i + 2, { status: 'merged', merged_into: i + 1 })),
        skill(7, { status: 'merged', merged_into: 8 }), skill(8, { status: 'merged', merged_into: 7 })],
      materials: [material], study_sessions: [], skill_sources: [source(1, 6), source(2, 7)],
      session_events: [event(1, 6), event(2, 6, { created_at: '2026-11-02T12:00:00Z' }), event(3, 7)],
    }, 2)
    const l = await loadLearning(db, clock)
    assert.equal(l.states.get(1)?.proofs, 2)
    assert.equal(l.states.get(1)?.state, 'confirmed')
    assert.deepEqual(materialInfos(l)[0].skillIds, [1])
  })

  test('a failed later page fails the read instead of returning a partial knowledge state', async () => {
    const { db } = pagedDb({ skills: [skill(1)], materials: [], study_sessions: [], skill_sources: [], session_events: [event(1), event(2)] }, 1,
      { table: 'session_events', from: 1 })
    await assert.rejects(loadLearning(db, clock), /Evidence page could not be read/)
  })
})
