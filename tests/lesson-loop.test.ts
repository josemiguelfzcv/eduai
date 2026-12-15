import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { answersInFlight, answersSettled, trackAnswer } from '../app/lib/answers-in-flight'
import {
  CHECK_BEING_WRITTEN_MS,
  CHECK_RESUMABLE_MS,
  UNIT_CHECK_MAX,
  UNIT_CHECK_MIN,
  checkedSkillIds,
  sameSkills,
  sectionToRequest,
  unitCheckOf,
  unitCheckStart,
  unitSkillIds,
  type CheckSession,
} from '../app/lib/lesson-loop'
import { skillState } from '../app/lib/mastery'
import { loopEnabled, unitChecks } from '../app/lib/server/lesson-loop'
import type { UnitCheckContext } from '../app/lib/server/unit-check'
import { planQuestions } from '../app/lib/study'
import type { OutlineSection } from '../app/lib/written-lesson'

// The Continuous Adaptive Learning Loop (behind LYCEO_LOOP), as far as it is decided without a server or a browser:
// which section a lesson asks for, what a unit's Quick Check asks about, which of the student's sessions is a unit's
// check, and what a request to start one does. tests/loop-acceptance.test.ts runs the loop end to end.

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const set = (...ids: string[]) => new Set(ids)
const NOW = Date.parse('2026-12-02T15:00:00Z')
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString()

describe('LYCEO_LOOP', () => {
  test('is off unless it says on', () => {
    for (const value of [undefined, '', 'off', '0', 'false', 'no', 'yes', 'loop']) assert.equal(loopEnabled({ LYCEO_LOOP: value }), false, String(value))
    for (const value of ['on', 'ON', ' on ', '1', 'true', 'True']) assert.equal(loopEnabled({ LYCEO_LOOP: value }), true, value)
  })

  test('is documented where the other settings are, empty by default', () => {
    assert.match(read('.env.example'), /^LYCEO_LOOP=$/m)
    assert.match(read('scripts/local/staging.ts'), /LYCEO_LOOP: \{ origin: 'settings' \}/)
  })
})

describe('which section a lesson asks for', () => {
  const s1 = { id: 's1' }
  const s2 = { id: 's2' }
  const ask = (o: Partial<Parameters<typeof sectionToRequest>[0]>) =>
    sectionToRequest({ loop: false, current: s1, next: s2, finished: set(), failed: set(), inFlight: set(), problem: false, ...o })

  test('the section being read is written if it is not yet, with the loop and without it', () => {
    for (const loop of [false, true]) {
      assert.deepEqual(ask({ loop }), { id: 's1', shown: true })
      // Asked once: while it is being written, a second request is never made (a re-render, a double click).
      assert.equal(ask({ loop, inFlight: set('s1') }), null)
      // A section that failed waits for the student to retry; a lesson showing a problem asks for nothing.
      assert.equal(ask({ loop, failed: set('s1') }), null)
      assert.equal(ask({ loop, problem: true }), null)
      assert.equal(ask({ loop, current: undefined }), null)
    }
  })

  test('without the loop the next section is prepared while the student reads, as it always was', () => {
    assert.deepEqual(ask({ finished: set('s1') }), { id: 's2', shown: false })
    assert.equal(ask({ finished: set('s1'), inFlight: set('s2') }), null)
    assert.equal(ask({ finished: set('s1', 's2') }), null)
    assert.equal(ask({ finished: set('s1'), failed: set('s2') }), null)
    assert.equal(ask({ finished: set('s1'), next: undefined }), null)
  })

  test('with the loop nothing is written ahead: a unit that is written asks for nothing more', () => {
    assert.equal(ask({ loop: true, finished: set('s1') }), null)
    // Only going on changes that: the next unit becomes the one being read, and is asked for then.
    assert.deepEqual(ask({ loop: true, current: s2, next: { id: 's3' }, finished: set('s1') }), { id: 's2', shown: true })
    // A lesson taken up again where everything read is written asks for nothing at all.
    assert.equal(ask({ loop: true, current: s2, next: { id: 's3' }, finished: set('s1', 's2') }), null)
  })
})

describe('what a unit’s Quick Check asks about', () => {
  const section = (skillIds: number[]) => ({ skillIds }) as Pick<OutlineSection, 'skillIds'>

  test('the skills its section teaches, and nothing when it teaches none', () => {
    assert.deepEqual(unitSkillIds(section([3, 3, 4])), [3, 4])
    assert.deepEqual(unitSkillIds(section([3, 4, 5]), new Set([4, 5, 9])), [4, 5])
    // An introduction, or a closing section that only ties ideas together: no objective to check, so no check.
    assert.deepEqual(unitSkillIds(section([])), [])
    assert.deepEqual(unitSkillIds(section([7]), new Set([1])), [])
  })

  test('at most three of them, always the same ones', () => {
    assert.deepEqual([UNIT_CHECK_MIN, UNIT_CHECK_MAX], [2, 3])
    assert.deepEqual(checkedSkillIds(section([9, 2, 7, 4, 1])), [9, 2, 7])
    assert.deepEqual(checkedSkillIds(section([9, 2])), [9, 2])
  })

  test('two or three questions, every one on a skill of the unit, and the session is named by exactly those skills', () => {
    const skill = (id: number) => ({ facets: ['conceptual', 'procedural'] as const, state: skillState({ id, facets: ['conceptual', 'procedural'] }, [], '2026-12-02') })
    for (const [taught, questions] of [
      [[5], 2],
      [[5, 6], 2],
      [[5, 6, 7], 3],
      [[5, 6, 7, 8, 9], 3],
    ] as const) {
      const checked = checkedSkillIds(section([...taught]))
      const plan = planQuestions(checked.map((id) => ({ ...skill(id), facets: [...skill(id).facets] })), { min: UNIT_CHECK_MIN, max: UNIT_CHECK_MAX })
      assert.equal(plan.length, questions, `${taught.length} skills`)
      assert.ok(plan.every((q) => taught.includes(q.skillId as never)))
      // What the session is started with (the plan's own skills) is what the unit's check is found by afterwards.
      assert.ok(sameSkills([...new Set(plan.map((q) => q.skillId))], checked))
    }
  })
})

describe('which session is a unit’s Quick Check', () => {
  const session = (o: Partial<CheckSession> & { id: number }): CheckSession => ({ status: 'completed', skillIds: [1, 2], startedAt: at(10), questions: 2, ...o })
  const written = at(30)

  test('one on exactly the unit’s skills, started once the unit was written', () => {
    assert.deepEqual(unitCheckOf([session({ id: 1 })], [2, 1], written, NOW), { status: 'done', sessionId: 1 })
    // Another set of skills (a Quick Check from My Academy, filled with other skills) is not the unit's.
    assert.equal(unitCheckOf([session({ id: 1, skillIds: [1, 2, 3] })], [1, 2], written, NOW), null)
    assert.equal(unitCheckOf([session({ id: 1, skillIds: [1] })], [1, 2], written, NOW), null)
    // Nor is one taken before the unit existed.
    assert.equal(unitCheckOf([session({ id: 1, startedAt: at(45) })], [1, 2], written, NOW), null)
    // A unit that teaches nothing checkable has no check, whatever sessions exist.
    assert.equal(unitCheckOf([session({ id: 1, skillIds: [] })], [], written, NOW), null)
  })

  test('unfinished, it is the one to go back to for 48 hours; finished, it is done; stopped or empty, it is none', () => {
    assert.deepEqual(unitCheckOf([session({ id: 2, status: 'active' })], [1, 2], written, NOW), { status: 'active', sessionId: 2 })
    // An unfinished one comes before an older finished one.
    assert.deepEqual(unitCheckOf([session({ id: 1, startedAt: at(20) }), session({ id: 2, status: 'active', startedAt: at(5) })], [1, 2], written, NOW), { status: 'active', sessionId: 2 })
    const old = new Date(NOW - CHECK_RESUMABLE_MS - 1000).toISOString()
    assert.equal(unitCheckOf([session({ id: 3, status: 'active', startedAt: old })], [1, 2], null, NOW), null)
    // One that never got its questions (they are being written, or could not be) and one that was stopped say nothing.
    assert.equal(unitCheckOf([session({ id: 4, status: 'active', questions: 0 })], [1, 2], written, NOW), null)
    assert.equal(unitCheckOf([session({ id: 5, status: 'stopped' })], [1, 2], written, NOW), null)
  })

  test('skipping leaves no trace: a unit with no session has no check, and is not counted as done', () => {
    assert.equal(unitCheckOf([], [1, 2], written, NOW), null)
  })

  test('for a lesson, only its written units are looked at', () => {
    const outline = [
      { id: 's1', skillIds: [] },
      { id: 's2', skillIds: [1, 2] },
      { id: 's3', skillIds: [3] },
      { id: 's4', skillIds: [4] },
    ] as unknown as OutlineSection[]
    const checks = unitChecks({
      outline,
      complete: new Set(['s1', 's2', 's3']),
      active: new Set([1, 2, 3, 4]),
      sessions: [session({ id: 11 }), session({ id: 12, skillIds: [3], status: 'active' }), session({ id: 13, skillIds: [4] })],
      writtenAt: new Map([['s2', written], ['s3', written]]),
      now: NOW,
    })
    assert.deepEqual(checks, { s2: { status: 'done', sessionId: 11 }, s3: { status: 'active', sessionId: 12 } })
  })
})

describe('a request to start a unit’s Quick Check', () => {
  const session = (o: Partial<CheckSession> & { id: number }): CheckSession => ({ status: 'active', skillIds: [3], startedAt: at(1), questions: 2, ...o })
  const written = at(30)

  test('writes questions only for a unit that has none', () => {
    assert.deepEqual(unitCheckStart([], [3], written, NOW), { kind: 'write' })
    // A Quick Check on other skills, or from before the unit, does not stand in for it.
    assert.deepEqual(unitCheckStart([session({ id: 1, skillIds: [3, 4] }), session({ id: 2, startedAt: at(60) })], [3], written, NOW), { kind: 'write' })
  })

  test('a double click, a reload or a retry opens the one the unit already has', () => {
    assert.deepEqual(unitCheckStart([session({ id: 7 })], [3], written, NOW), { kind: 'reuse', sessionId: 7, done: false })
    assert.deepEqual(unitCheckStart([session({ id: 8, status: 'completed' })], [3], written, NOW), { kind: 'reuse', sessionId: 8, done: true })
  })

  test('while another request is writing its questions it waits, and stops waiting if that one never finished', () => {
    assert.deepEqual(unitCheckStart([session({ id: 9, questions: 0 })], [3], written, NOW), { kind: 'wait' })
    const stale = new Date(NOW - CHECK_BEING_WRITTEN_MS - 1000).toISOString()
    assert.deepEqual(unitCheckStart([session({ id: 9, questions: 0, startedAt: stale })], [3], at(60), NOW), { kind: 'write' })
    // One that failed was stopped by its own request: it holds nothing.
    assert.deepEqual(unitCheckStart([session({ id: 9, questions: 0, status: 'stopped' })], [3], written, NOW), { kind: 'write' })
  })
})

describe('answers on their way', () => {
  test('nothing waits when none is', async () => {
    assert.equal(answersInFlight(), 0)
    await answersSettled()
  })

  test('the next unit waits until an answer still being kept is kept', async () => {
    const order: string[] = []
    let keep!: () => void
    const answer = trackAnswer(new Promise<string>((resolve) => (keep = () => (order.push('answer kept'), resolve('correct')))))
    assert.equal(answersInFlight(), 1)
    const next = answersSettled().then(() => order.push('next unit asked for'))
    await new Promise((r) => setTimeout(r, 5))
    assert.deepEqual(order, [])
    keep()
    assert.equal(await answer, 'correct')
    await next
    assert.deepEqual(order, ['answer kept', 'next unit asked for'])
    assert.equal(answersInFlight(), 0)
  })

  test('an answer that fails holds nothing back', async () => {
    const failed = trackAnswer(Promise.reject(new Error('offline')))
    await answersSettled()
    await assert.rejects(failed, /offline/)
    assert.equal(answersInFlight(), 0)
  })
})

describe('the questions of a unit’s Quick Check', () => {
  process.env.ANTHROPIC_API_KEY ??= 'test-key'
  const skills = new Map([
    [1, { id: 1, name: 'State and check the ordering property of a binary search tree', objective: null, excerpts: [{ materialId: 7, page: 5, text: 'In a binary search tree every key in the left subtree is smaller than the node, and every key in the right subtree is larger.', quote: null }] }],
    [2, { id: 2, name: 'Trace a search and count its comparisons', objective: 'Follow a search node by node', excerpts: [] }],
  ])
  const plan = [
    { skillId: 1, difficulty: 1 as const, facet: 'conceptual' as const },
    { skillId: 2, difficulty: 2 as const, facet: 'procedural' as const },
  ]
  const context: UnitCheckContext = {
    materialId: 7, sectionId: 's3', title: 'Searching a binary search tree',
    goal: 'Trace the next search step using the ordering rule', skillIds: [1, 2], pages: [5],
    content: 'Compare the target with the current node. Search left for a smaller target and right for a larger one.',
  }

  test('general checks retain their scope and choose formats for the objective rather than grading convenience', async () => {
    const { questionsRequest } = await import('../app/lib/server/learning')
    const plain = questionsRequest({ plan, skills, graded: false })
    assert.equal(plain.maxOutputTokens, 2200)
    assert.match(plain.system, /never for grading convenience/)
    assert.match(plain.system, /Prefer a written explanation, reasoning step or application/)
    assert.match(plain.system, /A choice alone cannot demonstrate a derivation or an explanation/)
    assert.doesNotMatch(plain.prompt, /Saved unit:|unit-content/)
    assert.match(plain.prompt, /Skill 1: State and check the ordering property/)
    const graded = questionsRequest({ plan, skills, graded: true })
    assert.equal(graded.prompt, plain.prompt)
    assert.match(graded.system, /never reproduce, solve or closely paraphrase its problems/)
    assert.deepEqual(questionsRequest({ plan, skills, graded: false, unit: false }), plain)
  })

  test('a unit check receives its saved teaching and objective, while requiring a fresh demonstration', async () => {
    const { questionsRequest, UNIT_CHECK_RULE } = await import('../app/lib/server/learning')
    const plain = questionsRequest({ plan, skills, graded: false })
    const unit = questionsRequest({ plan, skills, graded: false, unit: context })
    assert.equal(unit.system, `${plain.system}\n${UNIT_CHECK_RULE}`)
    assert.equal(unit.maxOutputTokens, plain.maxOutputTokens)
    assert.ok(unit.prompt.includes(context.goal))
    assert.ok(unit.prompt.includes(context.content))
    assert.match(unit.prompt, /Material 7, section s3, pages 5/)
    assert.match(UNIT_CHECK_RULE, /Prefer an open response/)
    assert.match(UNIT_CHECK_RULE, /without requiring later material or copying the worked example/)
    assert.match(UNIT_CHECK_RULE, /ask only about what it taught/)
  })

  test('a planned question outside the server-resolved unit is rejected before generation', async () => {
    const { questionsRequest } = await import('../app/lib/server/learning')
    assert.throws(() => questionsRequest({ plan, skills, graded: false, unit: { ...context, skillIds: [1] } }), /outside the taught section/)
  })

  test('only a unit’s request names one, and the route asks for exactly the unit’s skills', () => {
    const route = read('app/api/sessions/route.ts')
    assert.match(route, /if \(unit\) chosen = unit\.skillIds\.map\(/)
    assert.match(route, /unit \? \{ min: UNIT_CHECK_MIN, max: UNIT_CHECK_MAX \}/)
    assert.match(route, /\.\.\.\(unit \? \{ unit: unit\.context \} : \{\}\)/)
    assert.match(route, /sourcesForUnit\(learning\.sources, unit\.context\)/)
    // A request that names no unit takes the path it always took.
    assert.match(route, /body\.unit === undefined \|\| body\.unit === null\s+\? null/)
  })
})
