import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { FIGURE_SECTIONS } from '../bench/figures/canned'
import { checkSection, lightenCitations, repairSection } from '../app/lib/lesson-checks'
import { ensureLesson, writeSection } from '../app/lib/server/lessons'
import { FORMAT } from '../app/lib/server/prompts'
import { AUTONOMY_AND_ATTRIBUTION, CURRICULUM_AND_TEACHING, digestOf, FORMAT_LIGHT, sectionRequestV2 } from '../app/lib/server/prompts-v2'
import { parseSection } from '../app/lib/written-lesson'
import { plannerAnswer } from '../bench/adaptive/canned'
import { CLOCK, COHORT, student, WRONG_SUBTREE } from '../bench/adaptive/cohort'
import { TARGET } from '../bench/adaptive/course'
import { dryRun, type Dry } from '../bench/adaptive/harness'
import { rowsOf } from '../bench/adaptive/rows'
import { events, fakeModels, memoryDb } from './helpers/fakes'

// The Personalized Section Writer (behind LYCEO_ADAPTIVE): a section of a lesson planned for a student is told what
// is established about them for exactly what it teaches, as of the moment it is written, and follows what the plan
// decided. The defects of the old notes are gone from it: mistakes the prompt asked for and never received, a fixed
// pace, an empty field, instructions written for the narrated lesson. A section already written is never touched.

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
})
afterEach(() => {
  globalThis.fetch = realFetch
  console.log = realLog
  console.warn = realWarn
  delete process.env.LYCEO_AI_ROUTING
  delete process.env.LYCEO_AI_FALLBACK
  delete process.env.LYCEO_ADAPTIVE
  delete process.env.LYCEO_FIGURES
  delete process.env.LYCEO_LESSON_CACHE
})

const request = (d: Dry, id: string) => d.sections.find((s) => s.id === id)!.request
const whole = (r: { system: string; prompt: string }) => `${r.system}\n${r.prompt}`
/** The same lesson's section as it is asked for without the adaptive option (the flag is off). */
const legacy = (d: Dry, id: string, notes: string) =>
  sectionRequestV2({
    lectureTitle: TARGET.title,
    outline: d.lesson.outline,
    plan: d.lesson.plan,
    sectionId: id,
    skillNames: TARGET.skills.filter((k) => d.lesson.outline.find((s) => s.id === id)!.skillIds.includes(k.id)).map((k) => k.name),
    written: {},
    pages: TARGET.pages,
    notes,
    graded: false,
    depth: 'medium',
    figures: true,
  })

describe('what a section of a lesson planned for a student is asked', () => {
  test('it is told what is established about the student for what it teaches, and what the plan decided', async () => {
    const d = await dryRun(student('S3'))
    const r = request(d, 's3')
    assert.ok(r.system.includes(d.sections[2].brief))
    assert.match(r.prompt, /- Binary search tree\. Builds on: .* For this student it needs extra attention \(an established difficulty in what it teaches or builds on\): smaller steps, and a check of what it relies on\. Mistakes of this student to take on here: "descends into the wrong subtree"\./)
    // A concept nothing is established about is given as it always was.
    assert.doesNotMatch(request(d, 's5').prompt, /For this student|Mistakes of this student/)
  })

  test('a concept their answers confirm can be brief, and is still stated and taught', async () => {
    const d = await dryRun(student('S1'))
    assert.match(request(d, 's3').prompt, /For this student it can be brief \(their answers confirm it\): state it with its result and teach it in fewer words, dropping nothing\./)
    // What the checks require of the section is what they require for anybody.
    assert.deepEqual(d.sections[2].expect.concepts, (await dryRun(COHORT[0])).sections[2].expect.concepts)
  })

  test('the defects of the old notes are gone: no promise of mistakes that never come, no fixed pace, no narrated lesson', async () => {
    for (const s of COHORT) {
      const d = await dryRun(s)
      for (const sec of d.sections) {
        const text = whole(sec.request)
        assert.doesNotMatch(text, /those this student has made \(in the notes\)/, `${s.id} ${sec.id}`)
        assert.doesNotMatch(text, /Use a normal pace|4 to 7 segments|Lean on the board|out loud|Concepts they needed help with recently/, `${s.id} ${sec.id}`)
        assert.doesNotMatch(text, /Not checked yet\.|You missed/, `${s.id} ${sec.id}`)
      }
    }
    const taught = request(await dryRun(student('S3')), 's3').system
    assert.match(taught, /the mistakes of this student that the plan and the notes name, when they name any/)
    assert.match(taught, /Present each as a mistake people make, never as theirs\./)
  })

  test('the lecture is not a script, a page is cited once, and each example says whose it is', async () => {
    const d = await dryRun(student('S0'))
    const r = request(d, 's3')
    assert.ok(r.system.includes(AUTONOMY_AND_ATTRIBUTION))
    assert.equal(r.system.includes(CURRICULUM_AND_TEACHING), false)
    assert.match(r.system, /the lecture is not a script\. Don't follow its order, its wording, its explanations or its examples unless they are the best way in for this student\./)
    assert.match(r.system, /once, where you first state something taken from the lecture/)
    assert.match(r.system, /":::example Lyceo example: <what it shows>".*":::example From your lecture: <what it shows>"/)
    assert.ok(r.system.includes(FORMAT_LIGHT))
    assert.notEqual(FORMAT_LIGHT, FORMAT)
    assert.match(FORMAT_LIGHT, /once, where you first draw on it\.$/)
  })

  test('the introduction connects to the course so far without assuming it, and is told about the student too', async () => {
    const d = await dryRun(student('S7'))
    const intro = request(d, 's1').system
    assert.match(intro, /Where the orientation names what earlier lectures of this course taught, connect to it by name/)
    assert.match(intro, /Reading a lecture is not knowing it/)
    assert.ok(intro.includes(d.sections[0].brief))
  })

  test('with the flag off, the same lesson is asked for exactly as any lesson always was', async () => {
    const d = await dryRun(student('S3'))
    const notes = 'About this student:\n- Pace: Use a normal pace.'
    const off = legacy(d, 's3', notes)
    assert.ok(off.system.includes(CURRICULUM_AND_TEACHING))
    assert.ok(off.system.includes(notes))
    assert.match(off.system, /those this student has made \(in the notes\)/)
    assert.doesNotMatch(whole(off), /For this student|Mistakes of this student|not a script|descends into the wrong subtree/)
    // And the adaptive option does nothing to a lesson that was not planned for a student.
    const plain = { ...d.lesson.plan, version: 'lesson-v2.3' as const }
    const args = { lectureTitle: TARGET.title, outline: d.lesson.outline, plan: plain, sectionId: 's3', skillNames: [], written: {}, pages: TARGET.pages, notes, graded: false, depth: 'medium' as const, figures: true }
    assert.deepEqual(sectionRequestV2({ ...args, adaptive: { brief: 'ABOUT THE STUDENT' } }), sectionRequestV2(args))
  })

  test('under the cached layout the instructions are one message for every section and every student', async () => {
    const systems = new Set<string>()
    for (const s of [student('S0'), student('S3'), student('S5')]) {
      const d = await dryRun(s)
      for (const sec of d.sections.slice(1)) {
        const r = sectionRequestV2({
          lectureTitle: TARGET.title,
          outline: d.lesson.outline,
          plan: d.lesson.plan,
          sectionId: sec.id,
          skillNames: [],
          written: {},
          pages: TARGET.pages,
          notes: '',
          graded: false,
          depth: 'medium',
          figures: true,
          layout: 'stable',
          adaptive: { brief: sec.brief },
        })
        systems.add(r.system)
        // What is about this section and this student is said with the section, in the prompt.
        assert.ok(r.prompt.includes(sec.brief), `${s.id} ${sec.id}`)
        assert.equal(r.system.includes('About this student'), false)
      }
    }
    assert.equal(systems.size, 1)
  })
})

describe('a page is cited once', () => {
  test('a citation that repeats the one before it in the same paragraph is taken out; the first one stays', () => {
    const text = 'A node holds a key (p. 5). Its left subtree holds smaller keys (p. 5). Its right subtree holds larger ones (p. 5).\n\nA search starts at the root (p. 6) and compares (p. 6), as the definition allows (p. 5).'
    assert.equal(
      lightenCitations(text),
      'A node holds a key (p. 5). Its left subtree holds smaller keys. Its right subtree holds larger ones.\n\nA search starts at the root (p. 6) and compares, as the definition allows (p. 5).',
    )
  })

  test('a new paragraph, a box and a heading each start again; code, formulas and figures are left as written', () => {
    const text = [
      'First (p. 5).',
      '',
      'Second (p. 5).',
      ':::note Watch out',
      'Inside the box (p. 5), again (p. 5).',
      ':::',
      '```',
      'pages = (p. 5) (p. 5)',
      '```',
      '$$',
      'f(p. 5) (p. 5)',
      '$$',
      ':::figure',
      '{"title": "(p. 5) (p. 5)"}',
      ':::',
      '- an item (pp. 5-6)',
      '- another item (pp. 5-6)',
    ].join('\n')
    const out = lightenCitations(text).split('\n')
    assert.deepEqual([out[0], out[2], out[4]], ['First (p. 5).', 'Second (p. 5).', 'Inside the box (p. 5), again.'])
    assert.deepEqual([out[7], out[10], out[13]], ['pages = (p. 5) (p. 5)', 'f(p. 5) (p. 5)', '{"title": "(p. 5) (p. 5)"}'])
    assert.deepEqual([out[15], out[16]], ['- an item (pp. 5-6)', '- another item'])
  })

  test('only a lesson planned for a student is repaired this way', () => {
    const text = 'One (p. 5). Two (p. 5).'
    assert.equal(repairSection(text, 'A title'), text)
    assert.equal(repairSection(text, 'A title', { lightCitations: true }), 'One (p. 5). Two.')
    assert.equal(repairSection(text, 'A title', { lightCitations: false }), text)
  })

  test('every page a section drew on is still cited after it', async () => {
    const d = await dryRun(student('S0'))
    const expect = d.sections[2].expect
    assert.equal(expect.lightCitations, true)
    const written = FIGURE_SECTIONS['binary-search-trees']['The ordering rule, and the search it allows']
    const repaired = repairSection(`${written}\n\nThe rule holds at every node (p. 5), and the search uses it at every step (p. 5).`, expect.title, expect)
    assert.equal(checkSection(repaired, expect).ok, true)
    assert.match(repaired, /holds at every node \(p\. 5\), and the search uses it at every step\./)
    for (const page of [5, 6]) assert.match(repaired, new RegExp(`\\(p\\. ${page}\\)`))
  })
})

describe('whose example it is', () => {
  test('an example titled "From your lecture" is read as the lecture’s own, its label kept apart from its title', () => {
    const [box] = parseSection('s', ':::example From your lecture: The tree searched for 60\nThe search compares with 50, 70 and 60 (p. 6).\n:::')
    assert.equal(box.type, 'box')
    if (box.type !== 'box') return
    assert.deepEqual([box.kind, box.theirs, box.own, box.title], ['example', true, undefined, 'The tree searched for 60'])
    const [own] = parseSection('s', ':::example Lyceo example: Seven keys\nText.\n:::')
    assert.deepEqual(own.type === 'box' ? [own.own, own.theirs, own.title] : null, [true, undefined, 'Seven keys'])
    const [plain] = parseSection('s', ':::example The exam scores\nText.\n:::')
    assert.deepEqual(plain.type === 'box' ? [plain.own, plain.theirs, plain.title] : null, [undefined, undefined, 'The exam scores'])
  })

  test('later sections are told whose each earlier example was', () => {
    const digest = digestOf('s3', 'A section', ':::example From your lecture: The tree searched for 60\nText (p. 6).\n:::\n\n:::example Lyceo example: Seven keys\nText.\n:::')
    assert.match(digest, /worked The tree searched for 60 \(the lecture's own example\); Seven keys \(Lyceo's own example\)/)
  })
})

describe('writing a section, end to end', () => {
  const SEARCH = FIGURE_SECTIONS['binary-search-trees']['The ordering rule, and the search it allows']
  const seed = async (id: string, done: string[]) => {
    const s = student(id)
    const d = await dryRun(s)
    const rows = rowsOf(s)
    rows.material_lessons.push({ id: 107, user_id: s.userId, material_id: TARGET.id, outline: d.lesson.outline, plan: d.lesson.plan, current_section: null, completed_sections: [], position: null, opened_at: '2026-12-01T10:00:00Z', depth: s.profile.depth ?? 'medium' })
    rows.lesson_sections = done.map((sid) => ({ lesson_id: 107, section_id: sid, user_id: s.userId, content: `Section ${sid}, already written.`, status: 'complete', attempts: 1, problems: [], depth: 'medium' }))
    return { s, d, ...memoryDb(rows) }
  }

  test('flag on: the section is asked for with what is established about the student, and kept once', async () => {
    const { s, db, tables } = await seed('S3', ['s1', 's2'])
    const client = db as unknown as { from: (table: string) => Record<string, (...args: unknown[]) => unknown> }
    const from = client.from
    let historyReads = 0
    client.from = (table) => {
      const q = from(table)
      if (table !== 'session_events') return q
      let continuedPage = false
      const gt = q.gt
      const then = q.then
      q.gt = (key, value) => { if (key === 'id') continuedPage = true; return gt(key, value) }
      q.then = (resolve, reject) => { if (!continuedPage) historyReads++; return then(resolve, reject) }
      return q
    }
    process.env.LYCEO_ADAPTIVE = 'on'
    process.env.LYCEO_FIGURES = 'on'
    console.log = () => {}
    const seen = fakeModels({ openai: [{ text: SEARCH }] })
    const out = await events(await writeSection(db, s.userId, TARGET.id, 's3', CLOCK))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.equal(seen.length, 1)
    assert.match(seen[0].text, /About this student \(their own choices, and what their own answers establish/)
    assert.ok(seen[0].text.includes(WRONG_SUBTREE))
    assert.match(seen[0].text, /Questions they asked while reading this lesson/)
    assert.doesNotMatch(seen[0].text, /Use a normal pace/)
    assert.equal(tables.lesson_sections.filter((r) => r.section_id === 's3' && r.status === 'complete').length, 1)
    assert.equal(historyReads, 1, 'the public view and section memory share one scoped history read')
    // Asked again, it is returned as it was kept: nothing is written twice.
    const again = await writeSection(db, s.userId, TARGET.id, 's3', CLOCK)
    assert.equal(seen.length, 1)
    assert.match(JSON.stringify(await again.json()), /Binary search tree/)
  })

  test('answers given since the lesson was planned are in the next section, and no section already written is touched', async () => {
    const { s, db, tables } = await seed('S0', ['s1', 's2', 's3'])
    const before = JSON.stringify(tables.lesson_sections)
    // Planned with no history at all. Then, part-way through, a Quick Check on the skill the next section teaches.
    const missed = (n: number, day: string) => ({
      id: 5000 + n, user_id: s.userId, skill_id: 3, study_session_id: 900, item_id: `late${n}`, created_at: `${day}T15:0${n}:00Z`, verdict: 'incorrect', attempt_mode: 'independent',
      difficulty: 2, facet: 'conceptual', grader: 'rule', double_graded: null, needs_review: false, hints_used: 0, explained_before: false, teaching_round: 0, error_tag: 'says every tree is balanced', answer: '',
    })
    tables.session_events.push(missed(1, '2026-12-01'), missed(2, '2026-12-02'))
    process.env.LYCEO_ADAPTIVE = 'on'
    console.log = () => {}
    const seen = fakeModels({ openai: [{ text: 'filler' }] })
    await events(await writeSection(db, s.userId, TARGET.id, 's4', CLOCK))
    assert.match(seen[0].text, /Explain how the order of insertion decides the height and the cost: confirmed difficulty \(missed 2 of their last 2 answers\)\. Mistakes: \\"says every tree is balanced\\" \(twice\)\./)
    // The plan was made before those answers: it decided nothing about them, and it is not planned again.
    assert.doesNotMatch(seen[0].text, /For this student it needs extra attention/)
    assert.equal(JSON.stringify(tables.lesson_sections.filter((r) => ['s1', 's2', 's3'].includes(String(r.section_id)))), before)
    assert.equal(tables.material_lessons.filter((l) => l.material_id === TARGET.id).length, 1)
  })

  test('flag off: a lesson planned for a student is written like any other, with the notes there always were', async () => {
    const { s, db } = await seed('S3', ['s1', 's2'])
    console.log = () => {}
    const seen = fakeModels({ openai: [{ text: SEARCH }] })
    await events(await writeSection(db, s.userId, TARGET.id, 's3', CLOCK))
    assert.match(seen[0].text, /Use a normal pace: 4 to 7 segments/)
    assert.doesNotMatch(seen[0].text, /descends into the wrong subtree|not a script|For this student/)
  })

  test('flag on, a lesson planned before: nothing about it changes', async () => {
    const { s, d, db, tables } = await seed('S3', ['s1', 's2'])
    const lesson = tables.material_lessons.find((l) => l.material_id === TARGET.id)!
    lesson.plan = { ...d.lesson.plan, version: 'lesson-v2.3' }
    process.env.LYCEO_ADAPTIVE = 'on'
    process.env.LYCEO_FIGURES = 'on'
    console.log = () => {}
    const seen = fakeModels({ openai: [{ text: SEARCH }] })
    await events(await writeSection(db, s.userId, TARGET.id, 's3', CLOCK))
    assert.match(seen[0].text, /Use a normal pace: 4 to 7 segments/)
    assert.doesNotMatch(seen[0].text, /descends into the wrong subtree|not a script/)
  })
})

describe('what is known about the student never stands between them and their lesson', () => {
  /** The memory profile can't be read; the public view's separate preferred-depth query still succeeds. */
  const withoutMemories = (db: unknown) => {
    const client = db as { from: (table: string) => Record<string, (...args: unknown[]) => unknown> }
    const real = client.from
    client.from = (table: string) => {
      const q = real(table)
      if (table !== 'users') return q
      const select = q.select
      q.select = (columns: unknown) => {
        if (typeof columns === 'string' && columns.includes('career'))
          q.maybeSingle = async () => ({ data: null, error: { code: 'XX000', message: 'the memory profile cannot be read' } })
        return select(columns)
      }
      return q
    }
  }

  test('if it cannot be read, the section is written for a capable newcomer, and the log says so', async () => {
    const s = student('S3')
    const d = await dryRun(s)
    const rows = rowsOf(s)
    rows.material_lessons.push({ id: 107, user_id: s.userId, material_id: TARGET.id, outline: d.lesson.outline, plan: d.lesson.plan, current_section: null, completed_sections: [], position: null, opened_at: '2026-12-01T10:00:00Z', depth: 'low' })
    rows.lesson_sections = ['s1', 's2'].map((id) => ({ lesson_id: 107, section_id: id, user_id: s.userId, content: `Section ${id}.`, status: 'complete', attempts: 1, problems: [], depth: 'low' }))
    const { db, tables } = memoryDb(rows)
    withoutMemories(db)
    process.env.LYCEO_ADAPTIVE = 'on'
    const warned: string[] = []
    console.warn = (line: unknown) => void warned.push(String(line))
    console.log = () => {}
    const seen = fakeModels({ openai: [{ text: FIGURE_SECTIONS['binary-search-trees']['The ordering rule, and the search it allows'] }] })
    const out = await events(await writeSection(db, s.userId, TARGET.id, 's3', CLOCK))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.match(seen[0].text, /About this student: no choices of their own and no answers in this course yet\. Teach it for a capable newcomer, and assume nothing\./)
    // What the plan decided when it was made is still the plan's; what could not be read now is simply not said.
    assert.doesNotMatch(seen[0].text, /This section's skills:|confirmed difficulty|Questions they asked/)
    assert.ok(warned.some((w) => w.includes('"event":"lesson_adaptive_unavailable"') && w.includes('"step":"section"')))
    assert.equal(tables.lesson_sections.filter((r) => r.section_id === 's3' && r.status === 'complete').length, 1)
  })

  test('and the lesson is planned as it would be without it', async () => {
    const s = student('S3')
    const { db } = memoryDb(rowsOf(s))
    withoutMemories(db)
    process.env.LYCEO_ADAPTIVE = 'on'
    const warned: string[] = []
    console.warn = (line: unknown) => void warned.push(String(line))
    console.log = () => {}
    const d = await dryRun(s)
    const seen = fakeModels({ openai: [{ text: JSON.stringify(plannerAnswer(d.memories, d.adaptive, { figures: false })) }] })
    const lesson = await ensureLesson(db, s.userId, TARGET.id, undefined, CLOCK)
    assert.equal(lesson.plan?.version, 'lesson-v2.2')
    assert.doesNotMatch(seen[0].text, /This student|The course so far/)
    assert.ok(warned.some((w) => w.includes('"event":"lesson_adaptive_unavailable"') && w.includes('"step":"plan"')))
  })
})
