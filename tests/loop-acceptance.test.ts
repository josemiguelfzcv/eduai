import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { answersSettled, trackAnswer } from '../app/lib/answers-in-flight'
import { sectionToRequest } from '../app/lib/lesson-loop'
import { loadLearning } from '../app/lib/server/learning-data'
import { lectureView, writeSection } from '../app/lib/server/lessons'
import { unitCheckRequest } from '../app/lib/server/unit-check'
import type { OutlineSection } from '../app/lib/written-lesson'
import { CLOCK, student, WRONG_SUBTREE } from '../bench/adaptive/cohort'
import { COURSE_ID, TARGET } from '../bench/adaptive/course'
import { dryRun, writtenText, type Dry } from '../bench/adaptive/harness'
import { rowsOf } from '../bench/adaptive/rows'
import { events, fakeModels, memoryDb } from './helpers/fakes'

// The acceptance tests of Phase 0 of the Continuous Adaptive Learning Loop (LYCEO_LOOP), with simulated models and a
// database in memory: the real server code plans nothing here and writes every section through the real path, and
// the page is its own rule (sectionToRequest) deciding what to ask for, in the order LessonView asks. Nothing calls
// a model, and nothing here says anything about one.
//
// The lesson is the cohort's: an introduction and a bridge that teach no skill (s1, s2), three units that do (s3:
// skills 1 and 2, s4: skill 3, s5: skill 4) and a closing section (s6).

process.env.ANTHROPIC_API_KEY = 'test-key'
process.env.OPENAI_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const realFetch = globalThis.fetch
const realLog = console.log
const realWarn = console.warn
beforeEach(() => {
  process.env.LYCEO_AI_ROUTING = 'v2'
  process.env.LYCEO_AI_FALLBACK = 'none'
  console.log = () => {}
})
afterEach(() => {
  globalThis.fetch = realFetch
  console.log = realLog
  console.warn = realWarn
  for (const key of ['LYCEO_AI_ROUTING', 'LYCEO_AI_FALLBACK', 'LYCEO_ADAPTIVE', 'LYCEO_LOOP', 'LYCEO_FIGURES']) delete process.env[key]
})

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
type Tables = Record<string, Record<string, unknown>[]>

/** When the units read so far were written, the Quick Check that follows, and the moment the lecture is opened at. */
const WRITTEN = '2026-12-02T14:00:00Z'
const CHECK_AT = '2026-12-02T14:10:00Z'
const NOW = Date.parse('2026-12-02T14:30:00Z')
const S3 = 'The ordering rule, and the search it allows'
const HEADING = 'What their answers show about what this lesson already taught:'

const on = () => {
  process.env.LYCEO_LOOP = 'on'
  process.env.LYCEO_ADAPTIVE = 'on'
}

/** A student with no answers in the course, the lesson planned for them, and the sections given already written. */
const seed = async (done: string[], current: string | null = null) => {
  const s = student('S0')
  const d = await dryRun(s, { figures: false })
  const rows = rowsOf(s)
  rows.material_lessons.push({ id: 107, user_id: s.userId, material_id: TARGET.id, outline: d.lesson.outline, plan: d.lesson.plan, current_section: current, completed_sections: [], position: null, opened_at: '2026-12-02T13:55:00Z', depth: 'medium' })
  rows.lesson_sections = done.map((id) => ({ lesson_id: 107, section_id: id, user_id: s.userId, content: text(d, id), status: 'complete', attempts: 1, problems: [], depth: 'medium', created_at: WRITTEN }))
  return { s, d, ...memoryDb(rows) }
}
const text = (d: Dry, id: string) => writtenText(d.lesson, d.lesson.outline.find((x) => x.id === id)!, false)
/** What the simulated model answers, in the order the sections are asked for: text written by hand that passes Lyceo's checks. */
const replies = (d: Dry, ids: string[]) => ids.map((id) => ({ text: text(d, id) }))
const course = (tables: Tables) => ({
  materialIds: new Set(tables.materials.filter((m) => m.academy_course_id === COURSE_ID).map((m) => Number(m.id))),
  active: new Set(tables.skills.filter((k) => k.status === 'active').map((k) => Number(k.id))),
})

/**
 * The lesson page, as far as what it asks the server for. It decides with LessonView's own rule (sectionToRequest)
 * and waits in LessonView's own order (an answer still being kept, then the request); the server it asks is the real
 * one. `asked`: every section the page asked for, in order.
 */
function page(o: { db: never; userId: string; outline: OutlineSection[]; loop: boolean; finished?: string[]; current?: string | null }) {
  const state = { current: o.current ?? o.outline[0].id, finished: new Set(o.finished ?? []), failed: new Set<string>(), inFlight: new Set<string>() }
  const asked: string[] = []
  /** The page's effect, run until it has nothing left to ask for. */
  const settle = async () => {
    for (let turn = 0; turn < 12; turn++) {
      const index = o.outline.findIndex((x) => x.id === state.current)
      const ask = sectionToRequest({ loop: o.loop, current: o.outline[index], next: o.outline[index + 1], finished: state.finished, failed: state.failed, inFlight: state.inFlight, problem: false })
      if (!ask) return
      state.inFlight.add(ask.id)
      if (o.loop) await answersSettled()
      asked.push(ask.id)
      const res = await writeSection(o.db, o.userId, TARGET.id, ask.id, CLOCK)
      // A unit already kept comes back as JSON; one being written, as the events of its writing.
      const ok = (res.headers.get('content-type') ?? '').startsWith('application/json') ? res.ok : (await events(res)).at(-1)?.type === 'complete'
      state.inFlight.delete(ask.id)
      ;(ok ? state.finished : state.failed).add(ask.id)
    }
    throw new Error('the page never came to rest')
  }
  /** "Continue": the next unit becomes the one being read. */
  const goOn = () => {
    state.current = o.outline[o.outline.findIndex((x) => x.id === state.current) + 1].id
  }
  return { state, asked, settle, goOn }
}

type Answer = { skill: number; verdict: 'correct' | 'incorrect'; tag?: string; explained?: boolean }
/** A unit's Quick Check as the session routes keep it: the session, its questions, and each answer as it was recorded. */
function startCheck(tables: Tables, userId: string, o: { id: number; skills: number[]; questions?: number; status?: string; startedAt?: string }) {
  tables.study_sessions.push({
    id: o.id, user_id: userId, academy_course_id: COURSE_ID, mode: 'quick_check', status: o.status ?? 'active', skill_ids: o.skills,
    items: Array.from({ length: o.questions ?? 2 }, (_, i) => ({ id: `q${i + 1}`, type: 'question', skill_id: o.skills[i % o.skills.length] })),
    active_seconds: 0, started_at: o.startedAt ?? CHECK_AT, last_active_at: o.startedAt ?? CHECK_AT, ended_at: null, summary: null,
  })
}
function answer(tables: Tables, userId: string, sessionId: number, answers: Answer[]) {
  answers.forEach((a, i) =>
    tables.session_events.push({
      id: 9000 + tables.session_events.length, user_id: userId, skill_id: a.skill, study_session_id: sessionId, item_id: `q${i + 1}`, created_at: `2026-12-02T14:1${i + 1}:00Z`, verdict: a.verdict,
      attempt_mode: a.explained ? 'assisted' : 'independent', difficulty: 2, facet: 'procedural', grader: 'rule', double_graded: null, needs_review: false, hints_used: 0,
      explained_before: !!a.explained, teaching_round: a.explained ? 1 : 0, error_tag: a.tag ?? null, answer: '',
    }),
  )
}
const finish = (tables: Tables, sessionId: number) => Object.assign(tables.study_sessions.find((x) => x.id === sessionId)!, { status: 'completed', ended_at: '2026-12-02T14:15:00Z' })
/** What the mastery policy makes of every skill of the course, and every answer and session kept. */
const record = async (db: never, tables: Tables) => ({
  states: JSON.stringify([...(await loadLearning(db, { courseId: COURSE_ID, ...CLOCK })).states]),
  events: JSON.stringify(tables.session_events),
  sessions: JSON.stringify(tables.study_sessions),
})

describe('1. opening and studying a unit does not generate the next one', () => {
  test('the first unit is written when the lesson is opened; the second only when the student goes on', async () => {
    const { s, d, db, tables } = await seed([])
    on()
    const seen = fakeModels({ openai: replies(d, ['s1', 's2']) })
    const view = await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)
    assert.deepEqual(view.loop, { checkable: ['s3', 's4', 's5'], checks: {} })
    assert.equal(seen.length, 0, 'opening the lecture writes nothing by itself')

    const p = page({ db, userId: s.userId, outline: d.lesson.outline, loop: !!view.loop })
    await p.settle()
    assert.deepEqual([p.asked, seen.length], [['s1'], 1])
    // Studying it: the page's effect runs again and again (a scroll, a question beside the lesson, a new render),
    // and the lecture is read from the server again.
    for (let i = 0; i < 5; i++) await p.settle()
    await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)
    assert.deepEqual([p.asked, seen.length, tables.lesson_sections.map((r) => r.section_id)], [['s1'], 1, ['s1']])

    // Going on is what asks for the next unit, and for that one alone.
    p.goOn()
    await p.settle()
    assert.deepEqual([p.asked, seen.length, tables.lesson_sections.map((r) => r.section_id)], [['s1', 's2'], 2, ['s1', 's2']])
  })

  test('the page itself decides with that rule, and going on is the only thing that moves it forward', () => {
    const view = read('app/components/learn/LessonView.tsx')
    assert.match(view, /const ask = sectionToRequest\(\{\s+loop: looping,/)
    assert.match(view, /if \(ask\) write\(ask\.id, ask\.shown\)/)
    assert.doesNotMatch(view, /write\(next\.id/)
    assert.equal(view.match(/setCurrent\(next\.id\)/g)?.length, 1)
    assert.match(view, /const goOn = \(\) => \{[\s\S]{0,260}setCurrent\(next\.id\)/)
    // The Quick Check of a unit is taken where the unit ends, and asks for no section: only going on does.
    for (const file of ['app/components/learn/useUnitCheck.ts', 'app/components/learn/UnitCheck.tsx', 'app/components/learn/UnitEnd.tsx'])
      assert.doesNotMatch(read(file), /\/sections\/|writeSection|sectionToRequest/, file)
  })
})

describe('2. completing a Quick Check updates the evidence before anything further is generated', () => {
  test('the answers are kept when the request for the next unit reaches the model, even if the student goes on at once', async () => {
    const { s, d, db, tables } = await seed(['s1', 's2', 's3'], 's3')
    on()
    const seen = fakeModels({ openai: replies(d, ['s4']) })
    // How many answers were kept at the moment each request reached the model.
    const keptWhenAsked: number[] = []
    const model = globalThis.fetch
    globalThis.fetch = ((...args: Parameters<typeof fetch>) => (keptWhenAsked.push(tables.session_events.length), model(...args))) as typeof fetch

    const p = page({ db, userId: s.userId, outline: d.lesson.outline, loop: true, finished: ['s1', 's2', 's3'], current: 's3' })
    await p.settle()
    assert.equal(seen.length, 0, 'a unit that is written asks for nothing')

    // The unit's Quick Check asks about what the unit taught, and about nothing else of the course.
    const check = await unitCheckRequest(db, s.userId, COURSE_ID, course(tables), { materialId: TARGET.id, sectionId: 's3' }, NOW)
    assert.ok('context' in check)
    assert.deepEqual(check.skillIds, [1, 2])
    assert.equal(check.context.content, tables.lesson_sections.find((s) => s.lesson_id === 107 && s.section_id === 's3')?.content)
    startCheck(tables, s.userId, { id: 900, skills: [1, 2] })
    // Its last answer is still being graded and kept when the student returns to the lesson and goes on.
    let keep!: () => void
    void trackAnswer(
      new Promise<void>((resolve) => {
        keep = () => {
          answer(tables, s.userId, 900, [{ skill: 1, verdict: 'correct' }, { skill: 2, verdict: 'correct' }])
          finish(tables, 900)
          resolve()
        }
      }),
    )
    p.goOn()
    const going = p.settle()
    await new Promise((r) => setTimeout(r, 10))
    assert.equal(seen.length, 0, 'the next unit is not asked for while an answer is still being kept')
    keep()
    await going

    assert.deepEqual([p.asked, seen.length, keptWhenAsked], [['s4'], 1, [2]])
    assert.ok(seen[0].text.includes(HEADING))
    assert.match(seen[0].text, new RegExp(`State and check the ordering property of a binary search tree \\(this lesson, \\\\"${S3}\\\\"\\): one right answer so far, not yet confirmed\\.`))
    // Back on the lecture, the unit shows its check as done: it is not offered, or written, again.
    assert.deepEqual((await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)).loop?.checks, { s3: { status: 'done', sessionId: 900 } })
    assert.deepEqual(await unitCheckRequest(db, s.userId, COURSE_ID, course(tables), { materialId: TARGET.id, sectionId: 's3' }, NOW), { sessionId: 900, done: true })
  })

  test('the server keeps an answer before it tells the browser, and the page waits for answers before it asks', () => {
    const route = read('app/api/sessions/[id]/answer/route.ts')
    assert.equal(route.match(/NextResponse\.json\(/g)?.length, 1)
    assert.ok(route.indexOf('await recordAttempt(') > 0 && route.indexOf('await recordAttempt(') < route.indexOf('NextResponse.json('))
    const view = read('app/components/learn/LessonView.tsx')
    assert.ok(view.indexOf('if (looping) await answersSettled()') > 0 && view.indexOf('if (looping) await answersSettled()') < view.indexOf('await postEvents('))
    // Every answer is noted while it is on its way, whether it is given inside the lesson or on the Quick Check's own page.
    assert.match(read('app/components/learn/useUnitCheck.ts'), /await trackAnswer\(\s+postJSON</)
    assert.match(read('app/sessions/[id]/page.tsx'), /await trackAnswer\(\s+postJSON</)
  })

  test('if the student closes Lyceo after answering, nothing more of the lesson is written', async () => {
    const { s, d, db, tables } = await seed(['s1', 's2', 's3'], 's3')
    on()
    const seen = fakeModels({ openai: replies(d, ['s4']) })
    startCheck(tables, s.userId, { id: 900, skills: [1, 2] })
    answer(tables, s.userId, 900, [{ skill: 1, verdict: 'correct' }, { skill: 2, verdict: 'incorrect', tag: WRONG_SUBTREE }])
    finish(tables, 900)
    // They come back another time: the lecture opens on the unit they were on, with its check done.
    const view = await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)
    const p = page({ db, userId: s.userId, outline: d.lesson.outline, loop: !!view.loop, finished: Object.keys(view.lesson!.sections), current: view.lesson!.currentSection })
    await p.settle()
    assert.deepEqual([view.lesson!.currentSection, p.asked, seen.length, tables.lesson_sections.length], ['s3', [], 0, 3])
  })
})

describe('3. two students who answered differently are written different next units', () => {
  const next = async (answers: Answer[] | null) => {
    const { s, d, db, tables } = await seed(['s1', 's2', 's3'], 's3')
    on()
    const seen = fakeModels({ openai: replies(d, ['s4']) })
    if (answers) {
      startCheck(tables, s.userId, { id: 900, skills: [1, 2], questions: answers.length })
      answer(tables, s.userId, 900, answers)
      finish(tables, 900)
    }
    const p = page({ db, userId: s.userId, outline: d.lesson.outline, loop: true, finished: ['s1', 's2', 's3'], current: 's3' })
    p.goOn()
    await p.settle()
    assert.equal(seen.length, 1)
    return seen[0]
  }
  const line = (skill: string, rest: string) => new RegExp(`- ${skill} \\(this lesson, \\\\"${S3}\\\\"\\): ${rest}`)
  const TRACE = 'Trace a search and count its comparisons'

  test('the same lesson, the same unit, the same model: what differs is what their answers show', async () => {
    const right = await next([{ skill: 1, verdict: 'correct' }, { skill: 2, verdict: 'correct' }])
    const missed = await next([{ skill: 1, verdict: 'correct' }, { skill: 2, verdict: 'incorrect', tag: WRONG_SUBTREE }, { skill: 2, verdict: 'incorrect', tag: WRONG_SUBTREE, explained: true }])
    assert.notEqual(right.text, missed.text)
    assert.equal(right.body.model, missed.body.model)

    assert.match(right.text, line(TRACE, "one right answer so far, not yet confirmed\\. Recall it in a sentence or two before relying on it: don't assume it is known or missing\\."))
    assert.doesNotMatch(right.text, /descends into the wrong subtree|confirmed difficulty/)
    // Missed, explained, and missed again in the same Quick Check: an established difficulty, with its mistake.
    assert.match(
      missed.text,
      line(TRACE, 'confirmed difficulty \\(missed 2 of their last 2 answers, also after an explanation\\)\\. Mistakes: \\\\"descends into the wrong subtree\\\\" \\(twice, once after an explanation\\)\\. Teach what this section needs of it again before relying on it\\.'),
    )
    // The skill they both answered right is said the same way to both.
    const STATE = 'State and check the ordering property of a binary search tree'
    assert.match(right.text, line(STATE, 'one right answer so far'))
    assert.match(missed.text, line(STATE, 'one right answer so far'))
  })

  test('a miss that was put right is said as that, and one wrong answer is never taught to', async () => {
    const recovered = await next([{ skill: 1, verdict: 'correct' }, { skill: 2, verdict: 'incorrect', tag: WRONG_SUBTREE }, { skill: 2, verdict: 'correct', explained: true }])
    assert.match(recovered.text, line(TRACE, 'missed once, then answered right with a hint or after an explanation: not yet confirmed\\.'))
    assert.doesNotMatch(recovered.text, /descends into the wrong subtree/)
    const once = await next([{ skill: 1, verdict: 'correct' }, { skill: 2, verdict: 'incorrect', tag: WRONG_SUBTREE }])
    assert.match(once.text, line(TRACE, 'one answer so far, not all right: too little to conclude\\.'))
    assert.doesNotMatch(once.text, /descends into the wrong subtree/)
    assert.equal(new Set([recovered.text, once.text]).size, 2)
  })
})

describe('4. skipping a Quick Check changes nothing about what the student is taken to know', () => {
  test('no answer, no session, no change of any skill: only the place in the lesson and the next unit are kept', async () => {
    const { s, d, db, tables, log } = await seed(['s1', 's2', 's3'], 's3')
    on()
    const seen = fakeModels({ openai: replies(d, ['s4']) })
    const before = await record(db, tables)
    const p = page({ db, userId: s.userId, outline: d.lesson.outline, loop: true, finished: ['s1', 's2', 's3'], current: 's3' })
    await p.settle()
    log.length = 0

    // "Continue without checking": the page saves where the student is (the progress route) and goes on.
    await (db as unknown as { from: (t: string) => { update: (r: unknown) => { eq: (k: string, v: unknown) => { eq: (k: string, v: unknown) => PromiseLike<unknown> } } } })
      .from('material_lessons')
      .update({ current_section: 's4', completed_sections: ['s3'] })
      .eq('material_id', TARGET.id)
      .eq('user_id', s.userId)
    p.goOn()
    await p.settle()

    assert.deepEqual(await record(db, tables), before)
    assert.deepEqual([...new Set(log.map((l) => l.table))].sort(), ['lesson_sections', 'material_lessons'])
    // Nothing was recorded against them and nothing was assumed for them: the next unit is told nothing about it,
    // and the unit they skipped is not shown as checked.
    assert.equal(seen.length, 1)
    assert.equal(seen[0].text.includes(HEADING), false)
    assert.match(seen[0].text, /This section's skills:\\n- No answers yet: Explain how the order of insertion decides the height and the cost\./)
    assert.deepEqual((await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)).loop?.checks, {})
  })

  test('the next unit of a student who skipped is asked for exactly as it is with the loop off', async () => {
    const ask = async (loop: boolean) => {
      const { s, d, db } = await seed(['s1', 's2', 's3'], 's3')
      process.env.LYCEO_ADAPTIVE = 'on'
      if (loop) process.env.LYCEO_LOOP = 'on'
      else delete process.env.LYCEO_LOOP
      const seen = fakeModels({ openai: replies(d, ['s4']) })
      await events(await writeSection(db, s.userId, TARGET.id, 's4', CLOCK))
      return seen[0].body
    }
    assert.deepEqual(await ask(true), await ask(false))
  })
})

describe('5. reloading or taking a lecture up again regenerates nothing that exists', () => {
  test('every unit written comes back with the lecture, and the page asks for none of them', async () => {
    const { s, d, db, tables } = await seed(['s1', 's2', 's3'], 's3')
    on()
    const kept = JSON.stringify(tables.lesson_sections)
    const seen = fakeModels({ openai: [{ text: 'never asked for' }] })
    for (let reload = 0; reload < 3; reload++) {
      const view = await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)
      assert.deepEqual(Object.keys(view.lesson!.sections), ['s1', 's2', 's3'])
      assert.equal(view.lesson!.sections.s3, text(d, 's3'))
      const p = page({ db, userId: s.userId, outline: d.lesson.outline, loop: !!view.loop, finished: Object.keys(view.lesson!.sections), current: view.lesson!.currentSection })
      await p.settle()
      assert.deepEqual(p.asked, [])
    }
    // Asked for all the same (another tab, a retry that arrives late), a written unit is answered from what is kept.
    for (const id of ['s1', 's2', 's3']) {
      const res = await writeSection(db, s.userId, TARGET.id, id, CLOCK)
      assert.match(res.headers.get('content-type') ?? '', /^application\/json/)
      assert.deepEqual(await res.json(), { content: text(d, id) })
    }
    assert.equal(seen.length, 0)
    assert.equal(JSON.stringify(tables.lesson_sections), kept)
  })

  // That a unit's Quick Check is itself written once (a double click, a reload, a retry) is in unit-check.test.ts.
})

describe('6. with LYCEO_LOOP off, everything is as it was', () => {
  test('the lecture says nothing of units, and the next section is prepared while the student reads', async () => {
    for (const value of [undefined, 'off', 'yes']) {
      const { s, d, db } = await seed([])
      if (value) process.env.LYCEO_LOOP = value
      else delete process.env.LYCEO_LOOP
      process.env.LYCEO_ADAPTIVE = 'on'
      const seen = fakeModels({ openai: replies(d, ['s1', 's2']) })
      const view = await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)
      assert.equal('loop' in view, false, String(value))
      const p = page({ db, userId: s.userId, outline: d.lesson.outline, loop: !!view.loop })
      await p.settle()
      assert.deepEqual([p.asked, seen.length], [['s1', 's2'], 2], String(value))
    }
  })

  test('a section is told nothing of what the lesson already taught, whatever the student answered', async () => {
    const ask = async (loop: string | undefined, adaptive: boolean) => {
      const { s, d, db, tables } = await seed(['s1', 's2', 's3'], 's3')
      startCheck(tables, s.userId, { id: 900, skills: [1, 2], questions: 3 })
      answer(tables, s.userId, 900, [{ skill: 1, verdict: 'correct' }, { skill: 2, verdict: 'incorrect', tag: WRONG_SUBTREE }, { skill: 2, verdict: 'incorrect', tag: WRONG_SUBTREE, explained: true }])
      finish(tables, 900)
      if (loop) process.env.LYCEO_LOOP = loop
      else delete process.env.LYCEO_LOOP
      if (adaptive) process.env.LYCEO_ADAPTIVE = 'on'
      else delete process.env.LYCEO_ADAPTIVE
      const seen = fakeModels({ openai: replies(d, ['s4']) })
      await events(await writeSection(db, s.userId, TARGET.id, 's4', CLOCK))
      return seen[0]
    }
    const off = await ask(undefined, true)
    assert.equal(off.text.includes(HEADING), false)
    assert.deepEqual((await ask('off', true)).body, off.body)
    // The loop tells a section about the student only where the lesson is written for them (LYCEO_ADAPTIVE).
    const alone = await ask('on', false)
    assert.equal(alone.text.includes(HEADING), false)
    assert.deepEqual(alone.body, (await ask(undefined, false)).body)
    assert.ok((await ask('on', true)).text.includes(HEADING))
  })
})
