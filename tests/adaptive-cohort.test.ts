import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SECTION_BRIEF_MAX } from '../app/lib/adaptive/brief'
import { loadAsked, loadMemories } from '../app/lib/server/adaptive'
import { CLOCK, COHORT, ISOLATED, student, WRONG_HALF, WRONG_SUBTREE } from '../bench/adaptive/cohort'
import { COURSE_ID, COURSE_NAME, LATER, LATER_SKILL_IDS, PRIOR_SKILL_IDS, TARGET } from '../bench/adaptive/course'
import { checksFor, dryRun, report, runCohort, type Check, type Dry } from '../bench/adaptive/harness'
import { rowsOf, withIntruder, type Rows } from '../bench/adaptive/rows'
import { memoryDb } from './helpers/fakes'

// The free evaluation of the Adaptive Teaching Engine: the cohort S0 to S8, each read from their rows through the
// app's own loaders and request builders, and held to seven properties. No model is called. A check that could not
// fail would prove nothing, so each one is also shown failing on a lesson that breaks it.

process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const MATERIAL = { id: TARGET.id, academy_course_id: COURSE_ID }
const check = (checks: Check[], id: string) => checks.find((c) => c.id === id)!
const clone = (d: Dry): Dry => structuredClone({ ...d, student: d.student })
const withRequest = (d: Dry, sectionId: string, change: (prompt: string) => string): Dry => {
  const out = clone(d)
  const s = out.sections.find((x) => x.id === sectionId)!
  s.request.prompt = change(s.request.prompt)
  s.request.system = change(s.request.system)
  return out
}

describe('the cohort', () => {
  test('nine students, each a history of raw answers, none of them a person', () => {
    assert.deepEqual(COHORT.map((s) => s.id), ['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'])
    assert.equal(new Set(COHORT.map((s) => s.userId)).size, COHORT.length)
    for (const s of COHORT) for (const a of s.answers) assert.ok([...PRIOR_SKILL_IDS, ...TARGET.skills.map((k) => k.id)].includes(a.skill), `${s.id} answers skill ${a.skill}`)
    // The histories differ where the evaluation needs them to.
    assert.equal(student('S0').answers.length, 0)
    assert.ok(student('S3').answers.filter((a) => a.tag === WRONG_SUBTREE).length >= 3)
    assert.equal(student('S8').answers.filter((a) => a.verdict === 'incorrect').length, 1)
  })

  test('every student’s lesson holds the seven properties', async () => {
    const run = await runCohort()
    assert.equal(run.length, COHORT.length)
    for (const { dry, checks } of run) {
      assert.equal(checks.length, 7)
      assert.deepEqual(checks.filter((c) => !c.ok).map((c) => `${c.id}: ${c.detail}`), [], dry.student.id)
    }
    const text = report(run)
    assert.match(text, /S3 Recurring error\s+more/)
    assert.match(text, /Figures wanted that Lyceo has no kind for: "Deleting a key"/)
  })

  test('and holds them with figures off too', async () => {
    for (const { dry, checks } of await runCohort({ figures: false })) assert.deepEqual(checks.filter((c) => !c.ok).map((c) => c.id), [], dry.student.id)
  })
})

describe('each check can fail', () => {
  const load = async (id: string) => {
    const control = await dryRun(COHORT[0])
    const dry = await dryRun(student(id))
    return { control, dry, ok: (d: Dry, beside = d) => checksFor(d, control, beside) }
  }

  test('the planner told nothing more than for the control, or not told an expected mistake', async () => {
    const { control, dry, ok } = await load('S3')
    assert.equal(check(ok(dry), 'planner-pertinent').ok, true)
    assert.equal(check(ok({ ...dry, plan: control.plan }), 'planner-pertinent').ok, false)
    const silent = { ...dry, plan: { ...dry.plan, prompt: dry.plan.prompt.replaceAll(WRONG_SUBTREE, 'something') } }
    assert.match(check(ok(silent), 'planner-pertinent').detail, /missing: mistake "descends into the wrong subtree"/)
  })

  test('a mistake that does not reach the section that teaches its skill, or reaches one that doesn’t', async () => {
    const { dry, ok } = await load('S3')
    assert.equal(check(ok(dry), 'errors-reach-sections').ok, true)
    assert.match(check(ok(withRequest(dry, 's3', (t) => t.replaceAll(WRONG_SUBTREE, 'something'))), 'errors-reach-sections').detail, /is missing from s3/)
    assert.match(check(ok(withRequest(dry, 's5', (t) => `${t}\n"${WRONG_SUBTREE}"`)), 'errors-reach-sections').detail, /reached s5/)
  })

  test('a weak prerequisite that is not found, or one found that is not there', async () => {
    const { dry, ok } = await load('S2')
    assert.equal(check(ok(dry), 'weak-prerequisites').ok, true)
    const missed = clone(dry)
    missed.memories.student.skills.find((k) => k.skillId === 101)!.difficulty = 'weak'
    assert.equal(check(ok(missed), 'weak-prerequisites').ok, false)
    const invented = clone(dry)
    invented.memories.student.skills.find((k) => k.skillId === 104)!.difficulty = 'established'
    assert.match(check(ok(invented), 'weak-prerequisites').detail, /found 101, 104; expected 101/)
  })

  test('a mistake made once that reaches a model, or a plan that confronts what it was never shown', async () => {
    const { dry, ok } = await load('S8')
    assert.equal(check(ok(dry), 'no-diagnosis-from-one-answer').ok, true)
    assert.match(check(ok(withRequest(dry, 's3', (t) => `${t}\nMistakes: "${ISOLATED}"`)), 'no-diagnosis-from-one-answer').detail, /sent: confuses depth with levels/)
    const supposed = clone(dry)
    supposed.lesson.plan.concepts[1].confront = ['a mistake the planner supposed']
    assert.match(check(ok(supposed), 'no-diagnosis-from-one-answer').detail, /confronts what it was never shown/)
    const escalated = clone(dry)
    escalated.memories.student.support = 'more'
    assert.equal(check(ok(escalated), 'no-diagnosis-from-one-answer').ok, false)
  })

  test('a lesson that covers something else than the control’s, or is held to something else', async () => {
    const { dry, ok } = await load('S1')
    assert.equal(check(ok(dry), 'objectives-intact').ok, true)
    const dropped = clone(dry)
    dropped.lesson.plan.concepts.pop()
    assert.equal(check(ok(dropped), 'objectives-intact').ok, false)
    const changed = clone(dry)
    changed.lesson.plan.concepts[1].keyResult = 'Something else.'
    assert.equal(check(ok(changed), 'objectives-intact').ok, false)
    const lenient = clone(dry)
    lenient.sections[2].expect.concepts = []
    assert.match(check(ok(lenient), 'objectives-intact').detail, /the checks differ/)
  })

  test('another student’s rows that change what is sent', async () => {
    const { dry, ok } = await load('S2')
    const other = student('S3')
    const beside = await dryRun(student('S2'), { rows: withIntruder(rowsOf(student('S2')), rowsOf(other)) })
    assert.equal(check(ok(dry, beside), 'isolation').ok, true)
    // The same rows as if they were the student's own (as a query that didn't ask for its owner would read them).
    const leaked: Rows = Object.fromEntries(Object.entries(rowsOf(other)).map(([table, rows]) => [table, rows.map((r) => ('user_id' in r ? { ...r, user_id: student('S2').userId } : r))]))
    const mixed = await dryRun(student('S2'), { rows: withIntruder(rowsOf(student('S2')), { session_events: leaked.session_events, lesson_messages: leaked.lesson_messages }) })
    assert.equal(check(ok(dry, mixed), 'isolation').ok, false)
    assert.ok(mixed.adaptive.brief.includes(WRONG_SUBTREE))
  })

  test('a brief longer than its limit, or anything of a later lecture', async () => {
    const { dry, ok } = await load('S5')
    assert.equal(check(ok(dry), 'bounded').ok, true)
    const long = clone(dry)
    long.sections[2].brief = 'x'.repeat(SECTION_BRIEF_MAX + 1)
    assert.equal(check(ok(long), 'bounded').ok, false)
    assert.match(check(ok(withRequest(dry, 's2', (t) => `${t}\n${LATER[0].title}`)), 'bounded').detail, /names a later lecture: Hash tables/)
  })
})

describe('the memories are read from the student’s own rows', () => {
  const read = (rows: Rows, userId: string) => loadMemories(memoryDb(rows).db, userId, MATERIAL, CLOCK, { plans: true, courseName: COURSE_NAME })

  test('another student’s rows under the same ids are not read: answers, lessons, profile, questions', async () => {
    const me = student('S7')
    const other = student('S2')
    const alone = await read(rowsOf(me), me.userId)
    const beside = await read(withIntruder(rowsOf(me), rowsOf(other)), me.userId)
    assert.deepEqual(beside, alone)
    assert.equal(JSON.stringify(beside).includes(WRONG_HALF), false)
    // And read as the other student, the same database gives the other student's memories.
    const theirs = await read(withIntruder(rowsOf(me), rowsOf(other)), other.userId)
    assert.deepEqual(theirs, await read(rowsOf(other), other.userId))
    assert.ok(JSON.stringify(theirs).includes(WRONG_HALF))
    const asked = await loadAsked(memoryDb(withIntruder(rowsOf(me), rowsOf(student('S3')))).db, me.userId, TARGET.id)
    assert.deepEqual(asked, [])
    assert.equal((await loadAsked(memoryDb(rowsOf(student('S3'))).db, student('S3').userId, TARGET.id)).length, 2)
  })

  test('a student with no rows at all has memories with nothing in them, and nothing fails', async () => {
    const m = await read(rowsOf(student('S3')), '00000000-0000-4000-8000-00000000ffff')
    assert.deepEqual([m.student.answers, m.student.skills, m.course.earlier, m.lectureSkillIds], [0, [], [], []])
  })

  test('a material outside any course has no course to remember', async () => {
    const me = student('S1')
    const m = await loadMemories(memoryDb(rowsOf(me)).db, me.userId, { id: TARGET.id, academy_course_id: null }, CLOCK, { plans: true })
    assert.deepEqual([m.course.position, m.course.earlier, m.student.skills, m.student.profile.major], [null, [], [], 'Computer Science'])
  })

  test('later lectures and their skills are in the student’s memory of the course, and in nothing a lesson is told', async () => {
    const d = await dryRun(student('S1'))
    assert.ok(d.memories.student.skills.some((k) => LATER_SKILL_IDS.includes(k.skillId)))
    assert.equal(d.memories.course.earlier.some((l) => LATER.some((x) => x.id === l.id)), false)
    assert.equal(d.adaptive.priorSkills.some((p) => LATER_SKILL_IDS.includes(p.id)), false)
  })

  test('before the plan column exists, earlier lectures are known by their titles and skills', async () => {
    const me = student('S7')
    const m = await loadMemories(memoryDb(rowsOf(me), { unmigrated: true }).db, me.userId, MATERIAL, CLOCK, { plans: true, courseName: COURSE_NAME })
    assert.deepEqual(m.course.earlier.map((l) => [l.title, l.concepts.length, l.read]), [['Binary search on sorted arrays', 0, 'read'], ['Binary trees and recursion', 0, 'read']])
  })
})

describe('the evaluation as a command', () => {
  test('npm run bench:adaptive exists, and its free run passes every check', async () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    assert.match(pkg.scripts['bench:adaptive'], /bench\/adaptive\/run\.ts$/)
    const lines: string[] = []
    const log = console.log
    console.log = (line?: unknown) => void lines.push(String(line ?? ''))
    try {
      const { main } = await import('../bench/adaptive/run')
      await main(['dry'])
      await main(['show', 'S3', 's3'])
      await assert.rejects(main(['show', 'S99']), /S99/)
    } finally {
      console.log = log
    }
    const said = lines.join('\n')
    assert.match(said, /All 63 checks passed for 9 students\./)
    assert.match(said, /=== s3 "The ordering rule, and the search it allows": what the section is told ===/)
    assert.match(said, /descends into the wrong subtree/)
    assert.equal(process.exitCode ?? 0, 0)
  })
})
