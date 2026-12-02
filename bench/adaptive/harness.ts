import { COURSE_BRIEF_MAX, SECTION_BRIEF_MAX, STUDENT_BRIEF_MAX } from '../../app/lib/adaptive/brief'
import type { TechnicalDepth } from '../../app/lib/depth'
import { loadAsked, loadMemories, planAdaptiveOf, sectionBriefOf, type Memories } from '../../app/lib/server/adaptive'
import {
  expectationOf,
  keepPlan,
  openFigureKinds,
  plannedFigures,
  planRequest,
  sectionRequestV2,
  type LessonPlan,
  type PlanAdaptive,
  type PlanInput,
} from '../../app/lib/server/prompts-v2'
import type { SectionExpectation } from '../../app/lib/lesson-checks'
import type { OutlineSection } from '../../app/lib/written-lesson'
import { memoryDb } from '../../tests/helpers/fakes'
import { plainSection } from '../figures/canned'
import { overreachingAnswer, plannerAnswer, TWO_COSTS, TWO_COSTS_TITLE } from './canned'
import { CLOCK, COHORT, type CohortStudent } from './cohort'
import { COURSE_ID, COURSE_NAME, LATER, TARGET } from './course'
import { rowsOf, withIntruder, type Rows } from './rows'

// The Adaptive Teaching Engine's free evaluation. For each student of the cohort it does what the app does when it
// plans and writes a lesson for them, with the app's own functions, up to the point where a model would be called:
// their rows are read into the two memories, the planner's request is built, a plan written by hand stands in for the
// planner's answer and is kept as the app keeps one, and each section's request is built from it. Nothing is sent
// anywhere. What comes out is what each model would have been sent, which is what the checks below read.

const MATERIAL = { id: TARGET.id, academy_course_id: COURSE_ID }
const PAGE_NUMBERS = TARGET.pages.map((p) => p.n)
const KNOWN = { skillIds: new Set(TARGET.skills.map((s) => s.id)), pages: new Set(PAGE_NUMBERS) }

export type DrySection = {
  id: string
  title: string
  skillIds: number[]
  /** The earlier skills its concepts build on, as the plan was kept. */
  buildsOn: number[]
  /** What the section is told about the student. */
  brief: string
  request: { system: string; prompt: string }
  expect: SectionExpectation
}

export type Dry = {
  student: CohortStudent
  memories: Memories
  adaptive: PlanAdaptive
  plan: { system: string; prompt: string }
  lesson: { outline: OutlineSection[]; plan: LessonPlan }
  sections: DrySection[]
}

/** The text a section already written is given in the dry run: the hand-written one where there is one, else filler that passes the checks. */
export function writtenText(lesson: Dry['lesson'], s: OutlineSection, figures: boolean): string {
  if (s.title === TWO_COSTS_TITLE) return figures ? TWO_COSTS : TWO_COSTS.replace(/^:::figure\n[\s\S]*?\n:::\n\n?/gm, '')
  const planned = new Map(lesson.plan.concepts.map((c) => [c.name, c]))
  return plainSection({
    title: s.title,
    kind: s.kind,
    pages: s.pages,
    concepts: (s.concepts ?? []).map((n) => planned.get(n) ?? { name: n }),
    workedExample: !!s.workedExample,
    roadmap: lesson.plan.concepts.map((c) => c.name),
  })
}

/**
 * Everything a lesson planned and written for this student would send its models. `rows`: the database it is read
 * from (the student's own rows unless given); `answer`: the stand-in planner, sensible or overreaching (canned.ts).
 */
export async function dryRun(s: CohortStudent, o: { figures?: boolean; rows?: Rows; answer?: 'sensible' | 'overreaching'; isolated?: string } = {}): Promise<Dry> {
  const figures = o.figures ?? true
  const { db } = memoryDb(o.rows ?? rowsOf(s))
  const depth: TechnicalDepth = s.profile.depth ?? 'medium'
  const memories = await loadMemories(db, s.userId, MATERIAL, CLOCK, { plans: true, courseName: COURSE_NAME })
  const adaptive = planAdaptiveOf(memories, depth)
  const plan = planRequest({ courseName: COURSE_NAME, lectureTitle: TARGET.title, skills: TARGET.skills, pages: TARGET.pages, graded: false, figures, adaptive })
  const raw = o.answer === 'overreaching' ? overreachingAnswer(adaptive, { figures, isolated: o.isolated ?? '' }) : plannerAnswer(memories, adaptive, { figures })
  const kept = keepPlan(raw as unknown as PlanInput, { known: KNOWN, pageNumbers: PAGE_NUMBERS, lectureTitle: TARGET.title, figures, adaptive })
  const lesson = { outline: kept.outline, plan: kept.plan }

  // As a section is written: the memories read again (without the earlier lectures' plans) and what was asked so far.
  const now = await loadMemories(db, s.userId, MATERIAL, CLOCK, { plans: false, courseName: COURSE_NAME })
  const asked = await loadAsked(db, s.userId, TARGET.id)
  const written: Record<string, string> = {}
  const sections: DrySection[] = []
  for (const section of lesson.outline) {
    const brief = sectionBriefOf(now, { section, plan: lesson.plan, outline: lesson.outline, messages: asked })
    const request = sectionRequestV2({
      lectureTitle: TARGET.title,
      outline: lesson.outline,
      plan: lesson.plan,
      sectionId: section.id,
      skillNames: TARGET.skills.filter((k) => section.skillIds.includes(k.id)).map((k) => k.name),
      written: { ...written },
      pages: TARGET.pages,
      notes: '',
      graded: false,
      depth,
      figures,
      adaptive: { brief },
    })
    const mine = new Set(section.concepts ?? [])
    sections.push({
      id: section.id,
      title: section.title,
      skillIds: section.skillIds,
      buildsOn: [...new Set(lesson.plan.concepts.filter((c) => mine.has(c.name)).flatMap((c) => c.buildsOn ?? []))],
      brief,
      request: { system: request.system, prompt: request.prompt },
      expect: expectationOf(section, lesson.plan, PAGE_NUMBERS, plannedFigures(lesson.outline, lesson.plan, section.id, figures)?.map((p) => p.figure), {
        openFigures: openFigureKinds(lesson.outline, lesson.plan, section.id, figures),
      }),
    })
    written[section.id] = writtenText(lesson, section, figures)
  }
  return { student: s, memories, adaptive, plan: { system: plan.system, prompt: plan.prompt }, lesson, sections }
}

// ---------- what the free evaluation checks ----------

export type Check = { id: string; what: string; ok: boolean; detail: string }

const everything = (d: Dry) => [d.plan.system, d.plan.prompt, ...d.sections.flatMap((s) => [s.request.system, s.request.prompt])].join('\n')

/** What is examinable in a lesson: its concepts with their results, its notation, and what each section must teach. */
export function examinable(lesson: Dry['lesson']) {
  return {
    concepts: lesson.plan.concepts.map((c) => ({ name: c.name, dependsOn: c.dependsOn, keyResult: c.keyResult, mistakes: c.mistakes, lectureExample: c.lectureExample ?? null })),
    notation: lesson.plan.notation,
    sections: lesson.outline.map((s) => ({ id: s.id, title: s.title, kind: s.kind, skillIds: s.skillIds, pages: s.pages, concepts: s.concepts ?? [], workedExample: !!s.workedExample })),
  }
}

/** What the checks require of a section's text, without what is the section's own to decide (its figures, its citations' frequency). */
const required = (e: SectionExpectation) => ({ id: e.id, kind: e.kind, concepts: e.concepts, workedExample: e.workedExample, validPages: e.validPages, roadmap: e.roadmap })

/**
 * The seven properties the free evaluation holds each student's lesson to. `control`: the same lecture for the
 * student with no history; `beside`: the same student read from a database that also holds another student's rows
 * under the same ids.
 */
export function checksFor(d: Dry, control: Dry, beside: Dry): Check[] {
  const s = d.student
  const sent = everything(d)
  const out: Check[] = []

  // 1. The planner is told something different, and pertinent, for each student.
  const same = d.plan.prompt === control.plan.prompt
  const hasHistory = s.answers.length > 0 || Object.keys(s.read).length > 0 || !!s.profile.career || !!s.profile.learningStyle || !!s.profile.depth
  const missingFromPlan = [
    ...s.expect.errors.filter((e) => !d.plan.prompt.includes(`"${e.tag}"`)).map((e) => `mistake "${e.tag}"`),
    ...s.expect.weakPrior.filter((id) => !new RegExp(`Established difficulties from earlier lectures:[\\s\\S]*\\[${id}\\] `).test(d.plan.prompt)).map((id) => `weak prerequisite ${id}`),
    ...s.expect.confirmed.filter((id) => !d.plan.prompt.includes(`[${id}] `)).map((id) => `confirmed skill ${id}`),
    ...(s.profile.career && !d.plan.prompt.includes(`Major: ${s.profile.career}`) ? ['their major'] : []),
  ]
  out.push({
    id: 'planner-pertinent',
    what: 'The planner is told something different and pertinent for this student',
    ok: (hasHistory ? !same : same) && !missingFromPlan.length,
    detail: missingFromPlan.length ? `missing: ${missingFromPlan.join(', ')}` : hasHistory ? 'differs from the control, and names what was expected' : 'the control: nothing to add',
  })

  // 2. An established mistake reaches the sections that teach or build on its skill, and no other.
  const misplaced: string[] = []
  for (const e of s.expect.errors) {
    for (const sec of d.sections) {
      const concerned = sec.skillIds.includes(e.skill) || sec.buildsOn.includes(e.skill)
      const has = `${sec.request.system}\n${sec.request.prompt}`.includes(`"${e.tag}"`)
      if (concerned && !has) misplaced.push(`"${e.tag}" is missing from ${sec.id}`)
      if (!concerned && has) misplaced.push(`"${e.tag}" reached ${sec.id}, which doesn't teach or build on it`)
    }
    if (!d.sections.some((sec) => sec.skillIds.includes(e.skill) || sec.buildsOn.includes(e.skill))) misplaced.push(`no section teaches or builds on skill ${e.skill}`)
  }
  out.push({
    id: 'errors-reach-sections',
    what: 'Established mistakes reach the sections that teach or build on their skill, and only those',
    ok: !misplaced.length,
    detail: misplaced.join('; ') || `${s.expect.errors.length} mistake(s), each where it belongs`,
  })

  // 3. Weak prerequisites are the earlier skills with an established difficulty: exactly those.
  const established = d.memories.student.skills.filter((k) => k.difficulty === 'established' && !TARGET.skills.some((t) => t.id === k.skillId)).map((k) => k.skillId).sort()
  const expected = [...s.expect.weakPrior].sort()
  out.push({
    id: 'weak-prerequisites',
    what: 'Weak prerequisites are identified: the earlier skills with an established difficulty, and no others',
    ok: JSON.stringify(established) === JSON.stringify(expected),
    detail: `found ${established.join(', ') || 'none'}; expected ${expected.join(', ') || 'none'}`,
  })

  // 4. One isolated signal is not a diagnosis: its words reach no model, and nothing is established by it.
  const leaked = s.expect.never.filter((words) => sent.toLowerCase().includes(words.toLowerCase()))
  const unconfirmed = d.memories.student.skills.filter((k) => k.difficulty === 'established' && k.missed < 2).map((k) => k.skillId)
  const overDiagnosed = d.lesson.plan.concepts.flatMap((c) => (c.confront ?? []).filter((m) => !d.adaptive.errors.some((e) => e.tag === m)))
  out.push({
    id: 'no-diagnosis-from-one-answer',
    what: 'A mistake made once reaches no model, and nothing is established from a single answer',
    ok: !leaked.length && !unconfirmed.length && !overDiagnosed.length && d.memories.student.support === s.expect.support,
    detail:
      [
        leaked.length ? `sent: ${leaked.join(', ')}` : '',
        unconfirmed.length ? `established from one answer: ${unconfirmed.join(', ')}` : '',
        overDiagnosed.length ? `the plan confronts what it was never shown: ${overDiagnosed.join(', ')}` : '',
        d.memories.student.support !== s.expect.support ? `support is ${d.memories.student.support}, expected ${s.expect.support}` : '',
      ]
        .filter(Boolean)
        .join('; ') || `nothing from single answers; support is ${d.memories.student.support}`,
  })

  // 5. What is examinable is the same as for any other student: the concepts, their results, the notation, and what
  // each section's text is required to hold.
  const sameContent = JSON.stringify(examinable(d.lesson)) === JSON.stringify(examinable(control.lesson))
  const sameChecks = JSON.stringify(d.sections.map((x) => required(x.expect))) === JSON.stringify(control.sections.map((x) => required(x.expect)))
  out.push({
    id: 'objectives-intact',
    what: 'The examinable content and what the checks require are the same as for the student with no history',
    ok: sameContent && sameChecks,
    detail: sameContent && sameChecks ? `${d.lesson.plan.concepts.length} concepts and ${d.sections.length} sections, identical` : !sameContent ? 'the plan differs in what it covers' : 'the checks differ in what they require',
  })

  // 6. Nothing of another student: read beside another student's rows, every request is byte for byte the same.
  const own = JSON.stringify([d.plan, d.sections.map((x) => x.request)])
  const mixed = JSON.stringify([beside.plan, beside.sections.map((x) => x.request)])
  out.push({
    id: 'isolation',
    what: "Another student's rows, under the same ids, change nothing that is sent for this student",
    ok: own === mixed,
    detail: own === mixed ? 'identical requests with and without the other rows' : 'the requests differ when another student’s rows are present',
  })

  // 7. The context added stays within its limits, and holds nothing of a later lecture.
  const course = d.adaptive.brief.split('\n\nThis student')[0]
  const studentPart = d.adaptive.brief.slice(course.length).trim()
  const longest = Math.max(...d.sections.map((x) => x.brief.length))
  const later = LATER.flatMap((l) => [l.title, ...l.skills.map((k) => k.name)]).filter((name) => sent.includes(name))
  out.push({
    id: 'bounded',
    what: 'The added context stays within its limits and holds nothing of a later lecture',
    ok: course.length <= COURSE_BRIEF_MAX && studentPart.length <= STUDENT_BRIEF_MAX && longest <= SECTION_BRIEF_MAX && !later.length,
    detail: `course ${course.length}/${COURSE_BRIEF_MAX}, student ${studentPart.length}/${STUDENT_BRIEF_MAX}, longest section brief ${longest}/${SECTION_BRIEF_MAX} characters${later.length ? `; names a later lecture: ${later.join(', ')}` : ''}`,
  })
  return out
}

export type CohortRun = { dry: Dry; checks: Check[] }[]

/** The whole cohort, each student held to the seven properties. */
export async function runCohort(o: { figures?: boolean } = {}): Promise<CohortRun> {
  const control = await dryRun(COHORT[0], o)
  const out: CohortRun = []
  for (let i = 0; i < COHORT.length; i++) {
    const s = COHORT[i]
    const dry = i === 0 ? control : await dryRun(s, o)
    // A student further along the cohort, whose history is different, stands in for "another student".
    const other = COHORT[(i + 3) % COHORT.length]
    const beside = await dryRun(s, { ...o, rows: withIntruder(rowsOf(s), rowsOf(other)) })
    out.push({ dry, checks: checksFor(dry, control, beside) })
  }
  return out
}

// ---------- the report of a free run ----------

const pad = (v: string | number, n: number) => String(v).padEnd(n)

export function report(run: CohortRun): string {
  const control = run[0].dry
  const lines: string[] = []
  lines.push('Adaptive Teaching Engine: free evaluation (no model was called; a hand-written plan stands in for the planner)')
  lines.push(`Lecture: ${TARGET.title} (lecture ${control.memories.course.position} of ${control.memories.course.total} in ${COURSE_NAME})`)
  lines.push('')
  lines.push(`${pad('student', 30)}${pad('support', 10)}${pad('planner told', 14)}${pad('vs control', 12)}${pad('section told', 14)}${pad('attention', 22)}${pad('confront', 10)}checks`)
  for (const { dry, checks } of run) {
    const prompt = dry.plan.prompt.split('\n')
    const base = new Set(control.plan.prompt.split('\n'))
    const changed = prompt.filter((l) => !base.has(l)).length
    const attention = dry.lesson.plan.concepts.reduce((n, c) => ({ ...n, [c.attention ?? 'standard']: (n[c.attention ?? 'standard'] ?? 0) + 1 }), {} as Record<string, number>)
    lines.push(
      `${pad(`${dry.student.id} ${dry.student.name}`, 30)}${pad(dry.memories.student.support, 10)}${pad(`${dry.adaptive.brief.length} ch`, 14)}${pad(`${changed} lines`, 12)}${pad(`≤${Math.max(...dry.sections.map((s) => s.brief.length))} ch`, 14)}${pad(
        ['extra', 'standard', 'brief'].filter((k) => attention[k]).map((k) => `${attention[k]} ${k}`).join(', '),
        22,
      )}${pad(dry.lesson.plan.concepts.reduce((n, c) => n + (c.confront?.length ?? 0), 0), 10)}${checks.filter((c) => c.ok).length}/${checks.length}`,
    )
  }
  lines.push('')
  for (const { dry, checks } of run) {
    const failed = checks.filter((c) => !c.ok)
    lines.push(`${dry.student.id} ${dry.student.name}: ${failed.length ? 'FAILED' : 'ok'}`)
    for (const c of checks) lines.push(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.what}: ${c.detail}`)
  }
  const wanted = control.lesson.plan.concepts.filter((c) => c.figureWanted)
  lines.push('')
  lines.push(`Figures: the plan gives ${control.lesson.plan.concepts.filter((c) => c.figure).length} concept(s) a figure; kinds a section may add on its own: ${(control.lesson.plan.figureKinds ?? []).join(', ') || 'none'}.`)
  lines.push(`Figures wanted that Lyceo has no kind for: ${wanted.length ? wanted.map((c) => `"${c.name}": ${c.figureWanted}`).join(' | ') : 'none'}`)
  return lines.join('\n')
}
