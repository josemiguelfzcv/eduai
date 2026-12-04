import { createHash } from 'node:crypto'
import { checkPlan, checkSection, citedPages, drawnFigures, words } from '../../app/lib/lesson-checks'
import { STATE_LABEL } from '../../app/lib/mastery'
import type { TechnicalDepth } from '../../app/lib/depth'
import { loadAsked, loadMemories, planAdaptiveOf, sectionBriefOf } from '../../app/lib/server/adaptive'
import { loadLearning } from '../../app/lib/server/learning-data'
import { studentNotesText } from '../../app/lib/server/prompts'
import {
  expectationOf,
  keepPlan,
  openFigureKinds,
  plannedFigures,
  planRequest,
  rewriteRequest,
  sectionRequestV2,
  type LessonPlan,
  type PlanAdaptive,
  type PlanInput,
} from '../../app/lib/server/prompts-v2'
import { writeCheckedSection } from '../../app/lib/server/section-writer'
import { parseSection, type Block, type OutlineSection } from '../../app/lib/written-lesson'
import { memoryDb } from '../../tests/helpers/fakes'
import { CANNED_PLANS, FIGURE_SECTIONS, plainSection } from '../figures/canned'
import type { FakeAnswer } from '../teach/fake'
import { BudgetExceededError } from '../teach/ledger'
import { callModel, StopRunError, type CallContext, type CallRecord } from '../teach/models'
import { expectedUsd, outputRoom, worstCaseUsd } from '../teach/pricing'
import { plannerAnswer, TWO_COSTS, TWO_COSTS_TITLE } from './canned'
import { CLOCK, student, type CohortStudent } from './cohort'
import { COURSE_ID, COURSE_NAME, EARLIER, TARGET } from './course'
import { dryRun, type CohortRun, type Dry, type DrySection } from './harness'
import { rowsOf } from './rows'

// The Adaptive Teaching Engine's evaluation with real models: the same lecture taught to several students of the
// cohort twice, as lessons are planned and written today (one plan for everybody, the notes there always were) and
// as the engine plans and writes them (LYCEO_ADAPTIVE). Everything up to a model call is the app's own code, on the
// students' rows; each call goes through the benchmark's ledger, which reserves its worst case before it is made.
//
// It measures what a count can: what was kept and checked, how long and how often cited, whose the examples are, the
// figures drawn and whether the plan gave them, how much of the text repeats the lecture's own words, whether a
// student's established mistakes and the earlier lectures are in it, and what each call cost and took. (How far one
// student's text is from another's is not counted: two answers to the same request differ as much.) Whether a lesson
// teaches well, and teaches this
// student, is for a reader: each student's two lessons are written out under names that don't say which is which
// (lessons/<student>-A and -B; key.json holds the answer), to be read before the report (README.md).

/** The most this evaluation may ever spend, across every paid run, and what is kept free under it. No flag raises it. */
export const ADAPTIVE_CEILING_USD = 2
export const ADAPTIVE_MARGIN_USD = 0.1
export const ADAPTIVE_LIMITS = { capUsd: ADAPTIVE_CEILING_USD, marginUsd: ADAPTIVE_MARGIN_USD }
export const LESSON_MODEL = 'gpt-6.2-sol'

/** The students a reduced run teaches: the control, a weak prerequisite, a recurring error, and too little evidence. */
export const DEFAULT_STUDENTS = ['S0', 'S2', 'S3', 'S8']
/** A lesson is written, in order, until sections have taught these skills: tracing a search, and what decides its cost. */
export const TARGET_SKILLS = [2, 3]
export const MAX_SECTIONS = 5

export type Arm = 'baseline' | 'adaptive'
type Lesson = { outline: OutlineSection[]; plan: LessonPlan }
type Ctx = CallContext & { runId: string; model: string; records: CallRecord[] }

export type Usage = { costUsd: number; latencyMs: number; inputTokens: number; outputTokens: number; reasoningTokens: number }

export type PlanMeasure = {
  student: string
  arm: Arm
  status: string
  concepts: number
  sections: number
  /** Sections of background before the lecture's own ideas. */
  foundations: number
  minutes: number
  /** Whether the concepts come in the order of the lecture's pages (a plan that reorders them does not). */
  followsPages: boolean
  attention: { brief: number; extra: number }
  confront: number
  buildsOn: number
  figures: string[]
  figureKinds: string[]
  wanted: string[]
  problems: string[]
  promptChars: number
  /** What the request said about the course and the student, in characters. */
  briefChars: number
} & Usage

export type SectionMeasure = {
  student: string
  arm: Arm
  section: string
  title: string
  kind: string
  skillIds: number[]
  status: 'complete' | 'failed' | 'not-written'
  attempts: number
  warnings: string[]
  words: number
  citations: number
  /** Page citations for every hundred words of teaching. */
  citationsPer100: number
  ownExamples: number
  lectureExamples: number
  figures: string[]
  /** Figures drawn that the plan did not give this section. */
  figuresAdded: string[]
  /** How much of the section's text, in runs of five words, is found word for word in the lecture's pages (0 to 1). */
  copied: number
  /** The student's established mistakes that a warning box of this section takes up, in the grader's words. */
  takenUp: string[]
  /** The earlier lectures of the course that the section names, by their titles. */
  connects: string[]
  promptChars: number
  briefChars: number
  content: string
} & Usage

export type AdaptiveEvaluation = {
  runId: string
  model: string
  dryRun: boolean
  figures: boolean
  students: string[]
  plans: PlanMeasure[]
  sections: SectionMeasure[]
  lessons: Record<string, Lesson & { sections: Record<string, string> }>
  /** For each lesson written, the student's established mistakes and whether a warning box of the lesson takes each up. */
  mistakes: { arm: Arm; student: string; tag: string; inNote: boolean }[]
  stopped: string | null
}

const PAGE_NUMBERS = TARGET.pages.map((p) => p.n)
const KNOWN = { skillIds: new Set(TARGET.skills.map((s) => s.id)), pages: new Set(PAGE_NUMBERS) }
const MATERIAL = { id: TARGET.id, academy_course_id: COURSE_ID }
const INPUT = { courseName: COURSE_NAME, lectureTitle: TARGET.title, skills: TARGET.skills, pages: TARGET.pages, graded: false }

const sumOf = (records: CallRecord[], prefix: string): Usage => {
  const mine = records.filter((r) => r.callId.startsWith(prefix))
  const total = (pick: (r: CallRecord) => number) => mine.reduce((n, r) => n + pick(r), 0)
  return {
    costUsd: total((r) => r.costUsd ?? r.worstUsd),
    latencyMs: total((r) => r.latencyMs),
    inputTokens: total((r) => (r.tokens?.input ?? 0) + (r.tokens?.cacheWrite ?? 0) + (r.tokens?.cacheRead ?? 0)),
    outputTokens: total((r) => r.tokens?.output ?? 0),
    reasoningTokens: total((r) => r.tokens?.reasoning ?? 0),
  }
}

// ---------- what a count can say about a text ----------

const runsOf = (text: string, n = 5) => {
  const w = words(text)
  const out = new Set<string>()
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' '))
  return out
}
const LECTURE_RUNS = runsOf(TARGET.pages.map((p) => p.text).join('\n'))

/** How much of a text, in runs of five words, is in the lecture's pages word for word. */
export function copiedShare(text: string): number {
  const mine = runsOf(text)
  if (!mine.size) return 0
  return [...mine].filter((r) => LECTURE_RUNS.has(r)).length / mine.size
}

/** The earlier lectures a text names: each by its title, whatever the case. */
export function namedLectures(text: string): string[] {
  const said = words(text).join(' ')
  return EARLIER.filter((l) => said.includes(words(l.title).join(' '))).map((l) => l.title)
}

const boxes = (blocks: Block[]): Extract<Block, { type: 'box' }>[] =>
  blocks.flatMap((b) => (b.type === 'box' ? [b, ...boxes(b.blocks), ...(b.aside ? boxes([b.aside]) : [])] : []))
const textOf = (blocks: Block[]): string =>
  blocks
    .map((b) => (b.type === 'paragraph' || b.type === 'heading' ? b.text : b.type === 'list' ? b.items.join(' ') : b.type === 'box' ? `${b.title ?? ''} ${textOf(b.blocks)}` : ''))
    .join(' ')

/** Whether a warning box of the section takes up a mistake: most of the words the grader named it with are in one. */
export function takenUpInNote(content: string, tag: string): boolean {
  const want = words(tag).filter((w) => w.length >= 4)
  if (!want.length) return false
  return boxes(parseSection('m', content))
    .filter((b) => b.kind === 'note')
    .some((b) => {
      const have = new Set(words(textOf([b])))
      return want.filter((w) => have.has(w) || have.has(w.replace(/s$/, ''))).length / want.length >= 0.6
    })
}

// ---------- the two ways a lesson is planned and written ----------

/** The notes a section has always been given about the student: their profile, and each of its skills' state. */
async function legacyNotes(s: CohortStudent, section: OutlineSection): Promise<string> {
  const { db } = memoryDb(rowsOf(s))
  const learning = await loadLearning(db, { courseId: COURSE_ID, userId: s.userId, ...CLOCK })
  const skills = section.skillIds.flatMap((id) => {
    const skill = learning.skills.get(id)
    const st = learning.states.get(id)
    return skill && st ? [{ name: skill.name, label: STATE_LABEL[st.state], reason: st.reason }] : []
  })
  return studentNotesText(s.profile.career || s.profile.learningStyle ? { career: s.profile.career, learningStyle: s.profile.learningStyle } : null, skills)
}

async function planLesson(s: CohortStudent, arm: Arm, figures: boolean, ctx: Ctx): Promise<{ measure: PlanMeasure; lesson: Lesson | null }> {
  let adaptive: PlanAdaptive | undefined
  if (arm === 'adaptive') {
    const memories = await loadMemories(memoryDb(rowsOf(s)).db, s.userId, MATERIAL, CLOCK, { plans: true, courseName: COURSE_NAME })
    adaptive = planAdaptiveOf(memories, s.profile.depth ?? 'medium')
  }
  const req = planRequest({ ...INPUT, figures, ...(adaptive ? { adaptive } : {}) })
  const callId = `${ctx.runId}:${arm}:${arm === 'adaptive' ? s.id : 'all'}:plan`
  const out = await callModel({ callId, step: 'outline', model: ctx.model, system: req.system, prompt: req.prompt, maxOutputTokens: req.maxOutputTokens, schema: req.schema }, ctx)
  const base = { student: arm === 'adaptive' ? s.id : 'all', arm, status: out.status, promptChars: req.system.length + req.prompt.length, briefChars: adaptive?.brief.length ?? 0, ...sumOf(ctx.records, callId) }
  const empty = { concepts: 0, sections: 0, foundations: 0, minutes: 0, followsPages: false, attention: { brief: 0, extra: 0 }, confront: 0, buildsOn: 0, figures: [], figureKinds: [], wanted: [] }
  if (out.status !== 'ok' || !out.object) return { measure: { ...base, ...empty, problems: [out.error ?? out.status] }, lesson: null }
  const kept = keepPlan(out.object as PlanInput, { known: KNOWN, pageNumbers: PAGE_NUMBERS, lectureTitle: TARGET.title, figures, ...(adaptive ? { adaptive } : {}) })
  const checked = checkPlan({ concepts: kept.plan.concepts, sections: kept.outline.map((x) => ({ ...x, concepts: x.concepts ?? [] })), orientation: kept.plan.orientation ?? null, validPages: PAGE_NUMBERS })
  // The first page each teaching section draws on, in the plan's order: rising means the lecture's own order.
  const firstPages = kept.outline.filter((x) => x.kind !== 'introduction' && x.kind !== 'summary' && x.pages.length).map((x) => Math.min(...x.pages))
  return {
    measure: {
      ...base,
      concepts: kept.plan.concepts.length,
      sections: kept.outline.length,
      foundations: kept.outline.filter((x) => x.kind === 'foundations').length,
      minutes: kept.outline.reduce((n, x) => n + x.minutes, 0),
      followsPages: firstPages.every((p, i) => i === 0 || p >= firstPages[i - 1]),
      attention: { brief: kept.plan.concepts.filter((c) => c.attention === 'brief').length, extra: kept.plan.concepts.filter((c) => c.attention === 'extra').length },
      confront: kept.plan.concepts.reduce((n, c) => n + (c.confront?.length ?? 0), 0),
      buildsOn: kept.plan.concepts.reduce((n, c) => n + (c.buildsOn?.length ?? 0), 0),
      figures: kept.plan.concepts.flatMap((c) => (c.figure ? [c.figure.type] : [])),
      figureKinds: kept.plan.figureKinds ?? [],
      wanted: kept.plan.concepts.flatMap((c) => (c.figureWanted ? [`${c.name}: ${c.figureWanted}`] : [])),
      problems: checked.errors.map((e) => e.code),
    },
    lesson: kept.outline.length ? { outline: kept.outline, plan: kept.plan } : null,
  }
}

async function writeOne(s: CohortStudent, arm: Arm, lesson: Lesson, section: OutlineSection, written: Record<string, string>, figures: boolean, ctx: Ctx): Promise<SectionMeasure> {
  const depth: TechnicalDepth = s.profile.depth ?? 'medium'
  const { db } = memoryDb(rowsOf(s))
  let brief: string | null = null
  if (arm === 'adaptive') {
    const [memories, asked] = await Promise.all([loadMemories(db, s.userId, MATERIAL, CLOCK, { plans: false, courseName: COURSE_NAME }), loadAsked(db, s.userId, TARGET.id)])
    brief = sectionBriefOf(memories, { section, plan: lesson.plan, outline: lesson.outline, messages: asked })
  }
  const notes = brief === null ? await legacyNotes(s, section) : ''
  const first = sectionRequestV2({
    lectureTitle: TARGET.title,
    outline: lesson.outline,
    plan: lesson.plan,
    sectionId: section.id,
    skillNames: TARGET.skills.filter((k) => section.skillIds.includes(k.id)).map((k) => k.name),
    written: { ...written },
    pages: TARGET.pages,
    notes,
    graded: false,
    depth,
    figures,
    ...(brief !== null ? { adaptive: { brief } } : {}),
  })
  const planned = plannedFigures(lesson.outline, lesson.plan, section.id, figures)
  const expect = expectationOf(section, lesson.plan, PAGE_NUMBERS, planned?.map((p) => p.figure), arm === 'adaptive' ? { openFigures: openFigureKinds(lesson.outline, lesson.plan, section.id, figures) } : null)
  const prefix = `${ctx.runId}:${arm}:${s.id}:${section.id}:`
  // A call the ledger refused, or one whose cost couldn't be accounted for, ends the whole run, not only this section.
  let stop: Error | null = null
  const outcome = await writeCheckedSection({
    expect,
    first,
    rewrite: (draft, problems) => rewriteRequest(first, draft, problems),
    call: async (req, attempt) => {
      const out = await callModel({ callId: `${prefix}${attempt}`, step: 'section', model: ctx.model, system: req.system, prompt: req.prompt, maxOutputTokens: req.maxOutputTokens }, ctx).catch((err) => {
        if (err instanceof BudgetExceededError || err instanceof StopRunError) stop = err
        throw err
      })
      if (out.status === 'failed') throw new Error(out.error ?? 'the call failed')
      return { text: out.text, finishReason: out.finishReason ?? (out.status === 'truncated' ? 'length' : 'stop') }
    },
    classify: () => 'provider',
    emit: () => {},
    save: async () => {},
    budgetMs: 20 * 60_000,
  })
  if (stop) throw stop
  const content = outcome?.content ?? ''
  const blocks = parseSection(section.id, content)
  const count = checkSection(content, expect).words
  const cited = (content.match(/\(\s*(?:see |cf\. )?pp?\.\s*\d/gi) ?? []).length
  const drawn = drawnFigures(blocks).map((f) => f.spec.type as string)
  const given = (planned ?? []).map((p) => p.figure.type as string)
  const added = [...drawn]
  for (const type of given) {
    const at = added.indexOf(type)
    if (at >= 0) added.splice(at, 1)
  }
  return {
    student: s.id,
    arm,
    section: section.id,
    title: section.title,
    kind: section.kind,
    skillIds: section.skillIds,
    status: outcome?.status ?? 'not-written',
    attempts: outcome?.attempts ?? ctx.records.filter((r) => r.callId.startsWith(prefix)).length,
    warnings: (outcome?.warnings ?? []).map((w) => w.code),
    words: count,
    citations: cited,
    citationsPer100: count ? Number(((100 * cited) / count).toFixed(2)) : 0,
    ownExamples: boxes(blocks).filter((b) => b.own).length,
    lectureExamples: boxes(blocks).filter((b) => b.kind === 'example' && (b.theirs || (!b.own && citedPages(textOf([b])).length > 0))).length,
    figures: drawn,
    figuresAdded: added,
    copied: Number(copiedShare(content).toFixed(3)),
    // Every established mistake of the student is looked for in every section, in both arms: where a lesson takes
    // one up is the plan's to decide, and a count that depended on the plan could not compare the two.
    takenUp: s.expect.errors.map((e) => e.tag).filter((tag) => takenUpInNote(content, tag)),
    connects: namedLectures(content),
    promptChars: first.system.length + first.prompt.length,
    briefChars: (brief ?? notes).length,
    ...sumOf(ctx.records, prefix),
    content,
  }
}

/**
 * The evaluation: for each student, the lesson as the engine plans and writes it; then one plan as lessons are
 * planned today and, for each student of `baseline`, its sections as they are written today. A lesson is written in
 * order until its sections have taught the target skills (or MAX_SECTIONS are written), so a run that reaches its
 * budget has measured whole students first.
 */
export async function evaluateAdaptive(o: { ctx: Ctx; students?: string[]; baseline?: string[]; figures?: boolean; dryRun: boolean; log?: (line: string) => void }): Promise<AdaptiveEvaluation> {
  const { ctx } = o
  const figures = o.figures ?? true
  const students = (o.students ?? DEFAULT_STUDENTS).map(student)
  const baseline = o.baseline ?? students.map((s) => s.id)
  const strangers = baseline.filter((id) => !students.some((s) => s.id === id))
  if (strangers.length) throw new Error(`The baseline is written for students the engine also teaches: ${strangers.join(', ')} ${strangers.length > 1 ? 'are' : 'is'} not among ${students.map((s) => s.id).join(', ')}`)
  if (new Set(students.map((s) => s.id)).size !== students.length) throw new Error('A student is named twice')
  const log = o.log ?? (() => {})
  const out: AdaptiveEvaluation = { runId: ctx.runId, model: ctx.model, dryRun: o.dryRun, figures, students: students.map((s) => s.id), plans: [], sections: [], lessons: {}, mistakes: [], stopped: null }
  const usd = (n: number) => `USD ${n.toFixed(4)}`
  const teach = async (s: CohortStudent, arm: Arm, lesson: Lesson) => {
    const written: Record<string, string> = {}
    out.lessons[`${s.id}-${arm}`] = { ...lesson, sections: written }
    const taught = new Set<number>()
    for (const section of lesson.outline.slice(0, MAX_SECTIONS)) {
      const result = await writeOne(s, arm, lesson, section, written, figures, ctx)
      out.sections.push(result)
      log(`${s.id} ${arm.padEnd(8)} ${section.id.padEnd(3)} ${result.status.padEnd(9)} calls ${result.attempts}  ${result.words} words  figures ${result.figures.length}${result.figuresAdded.length ? ` (${result.figuresAdded.length} added)` : ''}  ${usd(result.costUsd)}  ${(result.latencyMs / 1000).toFixed(1)} s`)
      if (result.status !== 'complete') break
      written[section.id] = result.content
      section.skillIds.forEach((id) => taught.add(id))
      if (TARGET_SKILLS.every((id) => taught.has(id))) break
    }
  }
  try {
    // Student by student, so a run that reaches its budget has measured whole pairs. The plan of today's lessons is
    // made once, when the first student needs it: it is the same for everybody, which is what is being compared.
    let today: Lesson | null | undefined
    for (const s of students) {
      const planned = await planLesson(s, 'adaptive', figures, ctx)
      out.plans.push(planned.measure)
      log(`${s.id} adaptive plan ${planned.measure.status.padEnd(9)} ${planned.measure.concepts} concepts, ${planned.measure.sections} sections, ${planned.measure.attention.extra} extra, ${planned.measure.attention.brief} brief, confronts ${planned.measure.confront}  ${usd(planned.measure.costUsd)}`)
      if (planned.lesson) await teach(s, 'adaptive', planned.lesson)
      if (!baseline.includes(s.id)) continue
      if (today === undefined) {
        const plain = await planLesson(s, 'baseline', figures, ctx)
        out.plans.push(plain.measure)
        log(`all baseline plan ${plain.measure.status.padEnd(9)} ${plain.measure.concepts} concepts, ${plain.measure.sections} sections  ${usd(plain.measure.costUsd)}`)
        today = plain.lesson
      }
      if (today) await teach(s, 'baseline', today)
    }
  } catch (err) {
    // The ledger refused a call, or a call's cost couldn't be accounted for: what was measured so far is reported.
    if (!(err instanceof BudgetExceededError) && !(err instanceof StopRunError)) throw err
    out.stopped = err instanceof BudgetExceededError ? `the budget was reached: ${err.message}` : err.message
    log(`Stopped: ${out.stopped}`)
  }
  for (const arm of ['adaptive', 'baseline'] as Arm[])
    for (const id of out.students) {
      const mine = out.sections.filter((x) => x.arm === arm && x.student === id && x.status === 'complete')
      if (!mine.length) continue
      for (const e of student(id).expect.errors) out.mistakes.push({ arm, student: id, tag: e.tag, inNote: mine.some((x) => x.takenUp.includes(e.tag)) })
    }
  return out
}

// ---------- the report ----------

/**
 * The lessons that ended before a section taught every target skill, and why: a section failed its checks, the run
 * stopped in the middle of the lesson, the plan put those skills further on than a lesson is written here
 * (MAX_SECTIONS), or the plan gave them to none of its sections.
 */
export function shortLessons(e: Pick<AdaptiveEvaluation, 'students' | 'sections' | 'stopped'>): { arm: Arm; student: string; sections: number; missing: number[]; why: 'failed' | 'budget' | 'further on' | 'not planned' }[] {
  const lastWritten = e.sections[e.sections.length - 1]
  return (['adaptive', 'baseline'] as Arm[]).flatMap((arm) =>
    e.students.flatMap((id) => {
      const mine = e.sections.filter((x) => x.arm === arm && x.student === id)
      if (!mine.length) return []
      const taught = new Set(mine.filter((x) => x.status === 'complete').flatMap((x) => x.skillIds))
      const missing = TARGET_SKILLS.filter((skill) => !taught.has(skill))
      if (!missing.length) return []
      const last = mine[mine.length - 1]
      const why =
        last.status !== 'complete'
          ? ('failed' as const)
          : e.stopped && last === lastWritten
            ? ('budget' as const)
            : mine.length >= MAX_SECTIONS
              ? ('further on' as const)
              : ('not planned' as const)
      return [{ arm, student: id, sections: mine.length, missing, why }]
    }),
  )
}

const sum = (list: Usage[]) => list.reduce((n, x) => ({ costUsd: n.costUsd + x.costUsd, latencyMs: n.latencyMs + x.latencyMs, inputTokens: n.inputTokens + x.inputTokens, outputTokens: n.outputTokens + x.outputTokens, reasoningTokens: n.reasoningTokens + x.reasoningTokens }), { costUsd: 0, latencyMs: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0 })

const tally = (codes: string[]) => {
  const count = new Map<string, number>()
  for (const c of codes) count.set(c, (count.get(c) ?? 0) + 1)
  return [...count].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([code, n]) => `${code} ×${n}`).join(', ') || 'none'
}

export function summaryOf(e: AdaptiveEvaluation) {
  const arm = (a: Arm) => {
    const sections = e.sections.filter((x) => x.arm === a)
    const kept = sections.filter((x) => x.status === 'complete')
    const mean = (pick: (x: SectionMeasure) => number) => (kept.length ? Number((kept.reduce((n, x) => n + pick(x), 0) / kept.length).toFixed(3)) : 0)
    const lessons = e.students.flatMap((id) => {
      const mine = sections.filter((x) => x.student === id)
      const plan = e.plans.find((p) => p.arm === a && (p.student === id || p.student === 'all'))
      return mine.length ? [sum([...(plan ? [plan] : []), ...mine])] : []
    })
    const perLesson = (pick: (u: Usage) => number) => (lessons.length ? lessons.reduce((n, u) => n + pick(u), 0) / lessons.length : 0)
    return {
      plans: e.plans.filter((p) => p.arm === a).length,
      sections: sections.length,
      kept: kept.length,
      rewrites: sections.reduce((n, x) => n + Math.max(0, x.attempts - 1), 0),
      words: mean((x) => x.words),
      citationsPer100: mean((x) => x.citationsPer100),
      ownExamples: kept.reduce((n, x) => n + x.ownExamples, 0),
      lectureExamples: kept.reduce((n, x) => n + x.lectureExamples, 0),
      copied: mean((x) => x.copied),
      figures: kept.reduce((n, x) => n + x.figures.length, 0),
      figuresAdded: kept.reduce((n, x) => n + x.figuresAdded.length, 0),
      mistakesTakenUp: `${e.mistakes.filter((m) => m.arm === a && m.inNote).length} of ${e.mistakes.filter((m) => m.arm === a).length}`,
      connects: kept.filter((x) => x.connects.length).length,
      failed: sections.filter((x) => x.status === 'failed').length,
      warnings: tally(kept.flatMap((x) => x.warnings)),
      planProblems: tally(e.plans.filter((p) => p.arm === a).flatMap((p) => p.problems)),
      // One lesson against one lesson: each student's sections with the plan they were written from. Today's plan is
      // made once here because it is the same for everybody; in the app every lesson has its own, as the engine's do.
      lessonCostUsd: perLesson((u) => u.costUsd),
      lessonSeconds: perLesson((u) => u.latencyMs / 1000),
      sectionCostUsd: kept.length ? kept.reduce((n, x) => n + x.costUsd, 0) / kept.length : 0,
      sectionSeconds: kept.length ? kept.reduce((n, x) => n + x.latencyMs, 0) / kept.length / 1000 : 0,
      ...sum([...e.plans.filter((p) => p.arm === a), ...sections]),
    }
  }
  const adaptive = arm('adaptive')
  const baseline = arm('baseline')
  return { adaptive, baseline, spentUsd: adaptive.costUsd + baseline.costUsd }
}

export function adaptiveReport(e: AdaptiveEvaluation, o: { ledgerUsd: number | null }): string {
  const s = summaryOf(e)
  const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`
  const lines: string[] = []
  lines.push(`# Adaptive Teaching Engine: ${e.dryRun ? 'dry run (hand-written answers, no model)' : `evaluation on ${e.model}`}`)
  lines.push('')
  lines.push(`Run ${e.runId}. Lecture: ${TARGET.title} (${COURSE_NAME}). Students: ${e.students.join(', ')}. Figures ${e.figures ? 'on' : 'off'}.${e.stopped ? ` **Stopped early: ${e.stopped}**` : ''}`)
  lines.push(e.dryRun ? 'Nothing here says anything about a model: every answer was written by hand.' : `Spent in this run: USD ${s.spentUsd.toFixed(4)}.${o.ledgerUsd === null ? '' : ` The ledger stands at USD ${o.ledgerUsd.toFixed(4)} of USD ${ADAPTIVE_CEILING_USD}.`}`)
  lines.push('')
  lines.push('## The two arms')
  lines.push('')
  lines.push(row(['', 'baseline (today)', 'adaptive']))
  lines.push(row(['---', '---', '---']))
  const both = (label: string, pick: (x: ReturnType<typeof summaryOf>['adaptive']) => string | number) => lines.push(row([label, pick(s.baseline), pick(s.adaptive)]))
  both('Plans', (x) => x.plans)
  both('Sections kept / written', (x) => `${x.kept} / ${x.sections}`)
  both('Rewrites', (x) => x.rewrites)
  both('Sections that failed their checks', (x) => x.failed)
  both('Problems in a plan', (x) => x.planProblems)
  both('Warnings on kept sections', (x) => x.warnings)
  both('Words per section', (x) => x.words)
  both('Citations per 100 words', (x) => x.citationsPer100)
  both('Examples of Lyceo’s own / of the lecture', (x) => `${x.ownExamples} / ${x.lectureExamples}`)
  both('Text found word for word in the lecture', (x) => `${(x.copied * 100).toFixed(1)}%`)
  both('Figures drawn (added by a section)', (x) => `${x.figures} (${x.figuresAdded})`)
  both('Established mistakes taken up in a warning box', (x) => x.mistakesTakenUp)
  both('Sections that name an earlier lecture', (x) => x.connects)
  both('Cost of one section (mean)', (x) => `USD ${x.sectionCostUsd.toFixed(4)}`)
  both('Time for one section (mean)', (x) => `${x.sectionSeconds.toFixed(1)} s`)
  both('Cost of one lesson as far as it was written, with its plan (mean)', (x) => `USD ${x.lessonCostUsd.toFixed(4)}`)
  both('Time for one lesson as far as it was written, with its plan (mean)', (x) => `${x.lessonSeconds.toFixed(0)} s`)
  both('Cost of the arm (today’s plan is made once for everybody)', (x) => `USD ${x.costUsd.toFixed(4)}`)
  both('Time of the arm', (x) => `${(x.latencyMs / 1000).toFixed(0)} s`)
  both('Tokens in / out (reasoning)', (x) => `${x.inputTokens} / ${x.outputTokens} (${x.reasoningTokens})`)
  lines.push('')
  lines.push('## Plans')
  lines.push('')
  lines.push(row(['arm', 'student', 'status', 'concepts', 'sections', 'foundations', 'minutes', 'lecture’s order', 'extra / brief', 'confronts', 'builds on', 'figures', 'told (chars)', 'cost', 'time']))
  lines.push(row(Array(15).fill('---')))
  for (const p of e.plans)
    lines.push(row([p.arm, p.student, p.status, p.concepts, p.sections, p.foundations, p.minutes, p.followsPages ? 'yes' : 'no', `${p.attention.extra} / ${p.attention.brief}`, p.confront, p.buildsOn, p.figures.join(', ') || 'none', p.briefChars, `USD ${p.costUsd.toFixed(4)}`, `${(p.latencyMs / 1000).toFixed(1)} s`]))
  const wanted = new Map<string, string[]>()
  for (const p of e.plans) for (const w of p.wanted) wanted.set(w, [...(wanted.get(w) ?? []), p.student])
  if (wanted.size) lines.push('', 'Figures a plan wanted that Lyceo has no kind for:', ...[...wanted].map(([w, who]) => `- ${w} (${who.join(', ')})`))
  lines.push('')
  lines.push('## Sections')
  lines.push('')
  lines.push(row(['arm', 'student', 'section', 'skills', 'status', 'calls', 'words', 'cites/100', 'own / lecture examples', 'copied', 'figures (added)', 'mistakes taken up', 'earlier lectures named', 'told (chars)', 'cost', 'time']))
  lines.push(row(Array(16).fill('---')))
  for (const x of e.sections)
    lines.push(
      row([x.arm, x.student, `${x.section} ${x.title}`, x.skillIds.join(', ') || 'none', x.status, x.attempts, x.words, x.citationsPer100, `${x.ownExamples} / ${x.lectureExamples}`, `${(x.copied * 100).toFixed(1)}%`, `${x.figures.join(', ') || 'none'}${x.figuresAdded.length ? ` (${x.figuresAdded.join(', ')})` : ''}`, x.takenUp.join('; ') || 'none', x.connects.length || 'none', x.briefChars, `USD ${x.costUsd.toFixed(4)}`, `${(x.latencyMs / 1000).toFixed(1)} s`]),
    )
  lines.push('')
  const short = shortLessons(e)
  if (short.length) {
    const why = {
      failed: 'its last section failed its checks',
      budget: 'the run stopped there',
      'further on': `its plan teaches that further on than the ${MAX_SECTIONS} sections a lesson is written here`,
      'not planned': 'its plan gives that to none of its sections',
    }
    lines.push('## Lessons that ended before the section the run is about')
    lines.push('')
    for (const l of short) lines.push(`- ${l.student} ${l.arm}: ${l.sections} section${l.sections === 1 ? '' : 's'} written, none of them teaching skill${l.missing.length === 1 ? '' : 's'} ${l.missing.join(', ')}: ${why[l.why]}.`)
    lines.push('')
  }
  if (e.mistakes.length) {
    lines.push('## The student’s established mistakes, and whether the lesson takes them up')
    lines.push('')
    lines.push('A mistake counts as taken up when most of the words the grader named it with are in a warning box of a section that was written. It is a count of words, not a judgement: read the box.')
    lines.push('')
    lines.push(row(['arm', 'student', 'mistake', 'in a warning box']))
    lines.push(row(['---', '---', '---', '---']))
    for (const m of e.mistakes) lines.push(row([m.arm, m.student, m.tag, m.inNote ? 'yes' : 'no']))
    lines.push('')
  }
  lines.push('## What to read, and what to look for')
  lines.push('')
  lines.push('The numbers above cannot say whether a lesson teaches well. Each student’s two lessons are in lessons/<student>-A.json and -B.json (the reading preview opens them: /dev/reading, "Open a generated lesson"); key.json says which was written how. Best read before this report, without knowing.')
  lines.push('')
  for (const id of e.students) lines.push(`- **${id} ${student(id).name}.** ${student(id).expect.shouldChange}`)
  lines.push('')
  lines.push('For every lesson: is everything said true and in the lecture’s notation; are the examples its own and do their numbers work out; is it clear; does it go as deep as the idea needs; is each figure where it helps; and, for this student, did it change what should change and nothing else.')
  return `${lines.join('\n')}\n`
}

/**
 * Which of a student's lessons is "A" and which "B": decided by the run and the student, not by how the lesson was
 * written, so a reader who opens them doesn't know which is the engine's.
 */
export function versionKey(e: Pick<AdaptiveEvaluation, 'runId' | 'students' | 'lessons'>): Record<string, Partial<Record<'A' | 'B', Arm>>> {
  const key: Record<string, Partial<Record<'A' | 'B', Arm>>> = {}
  for (const id of e.students) {
    // Only a lesson with something written has a file, and so a letter.
    const arms = (['adaptive', 'baseline'] as Arm[]).filter((arm) => Object.keys(e.lessons[`${id}-${arm}`]?.sections ?? {}).length > 0)
    if (!arms.length) continue
    const swap = createHash('sha256').update(`${e.runId}:${id}`).digest()[0] % 2 === 1
    const order = swap ? [...arms].reverse() : arms
    key[id] = Object.fromEntries(order.map((arm, i) => [i === 0 ? 'A' : 'B', arm]))
  }
  return key
}

/** Each lesson as the reading preview opens it, and as text, under the name that doesn't say how it was written. */
export function adaptiveLessonFiles(e: AdaptiveEvaluation): { name: string; content: string }[] {
  const key = versionKey(e)
  return Object.entries(key).flatMap(([id, versions]) =>
    (Object.entries(versions) as ['A' | 'B', Arm][]).flatMap(([letter, arm]) => {
      const lesson = e.lessons[`${id}-${arm}`]
      const sections = lesson.outline.filter((s) => lesson.sections[s.id]).map((s) => ({ id: s.id, title: s.title, text: lesson.sections[s.id] }))
      if (!sections.length) return []
      const title = `${TARGET.title}: ${id}, version ${letter} (first ${sections.length} of ${lesson.outline.length} sections)`
      const json = { lyceoGeneratedLesson: 1, id: `generated-${id}-${letter}`, subject: 'Computer Science', course: COURSE_NAME, title, runId: e.runId, model: e.dryRun ? 'none (hand-written answers)' : e.model, sections }
      const text = [`# ${title}`, `${COURSE_NAME}. ${e.dryRun ? 'Hand-written answers (dry run).' : `Written by ${e.model}, run ${e.runId}.`}`, ...sections.flatMap((s) => [`## ${s.title}`, s.text])].join('\n\n')
      return [
        { name: `${id}-${letter}.json`, content: `${JSON.stringify(json, null, 2)}\n` },
        { name: `${id}-${letter}.md`, content: `${text}\n` },
      ]
    }),
  )
}

// ---------- what a run could cost ----------

/** Output a call usually writes, reasoning included, from the app's own usage on GPT-6.2 Sol (an estimate, not a bound). */
const USUAL_OUTPUT = { plan: 3900, section: 1800 }

export type CostLine = { what: string; calls: number; worstUsd: number; expectedUsd: number }

/**
 * What the evaluation could cost, from the requests the free run builds (harness.ts): for each student the engine's
 * plan and its sections up to the ones that teach `skills`; then one plan as lessons are planned today and the same
 * sections for each student of `baseline`. Sizes are those of the hand-written plan: a model's own plan may have a
 * section more or fewer.
 */
export function costPlan(
  run: CohortRun,
  model: string,
  o: { students?: string[]; baseline?: string[]; skills?: number[]; maxSections?: number } = {},
): { lines: CostLine[]; worstUsd: number; expectedUsd: number; calls: number } {
  const chosen = run.filter((r) => !o.students || o.students.includes(r.dry.student.id))
  const baseline = o.baseline ? run.filter((r) => o.baseline!.includes(r.dry.student.id)) : chosen
  const skills = o.skills ?? TARGET_SKILLS
  const upTo = (d: Dry) => {
    const taught = new Set<number>()
    const out: DrySection[] = []
    for (const s of d.sections.slice(0, o.maxSections ?? MAX_SECTIONS)) {
      out.push(s)
      s.skillIds.forEach((id) => taught.add(id))
      if (skills.every((id) => taught.has(id))) break
    }
    return out
  }
  const sizes = (list: { chars: number; limit: number; output: number }[]) => ({
    calls: list.length,
    worstUsd: list.reduce((n, s) => n + worstCaseUsd(model, { promptChars: s.chars, images: 0, maxOutputTokens: outputRoom(model, s.limit) }), 0),
    expectedUsd: list.reduce((n, s) => n + expectedUsd(model, { promptChars: s.chars, images: 0, outputTokens: s.output }), 0),
  })
  const planOf = (r: CohortRun[number]) => ({ chars: r.dry.plan.system.length + r.dry.plan.prompt.length + 7000, limit: 6000, output: USUAL_OUTPUT.plan })
  const sectionsOf = (list: CohortRun) => list.flatMap((r) => upTo(r.dry).map((s) => ({ chars: s.request.system.length + s.request.prompt.length, limit: 8000, output: USUAL_OUTPUT.section })))
  const adaptive = sectionsOf(chosen)
  const today = sectionsOf(baseline)
  const per = (n: number, of: number) => (of ? Math.round(n / of) : 0)
  const lines: CostLine[] = [
    { what: `adaptive: a plan for each of ${chosen.length} students`, ...sizes(chosen.map(planOf)) },
    { what: `adaptive: about ${per(adaptive.length, chosen.length)} sections for each`, ...sizes(adaptive) },
    { what: 'baseline: one plan, as lessons are planned today', ...sizes(baseline.slice(0, 1).map(planOf)) },
    { what: `baseline: the same sections for ${baseline.length} students`, ...sizes(today) },
    // One section in six is rewritten once, from the app's own record.
    { what: 'rewrites (about one section in six)', ...sizes([...adaptive, ...today].filter((_, i) => i % 6 === 0)) },
  ]
  return { lines, worstUsd: lines.reduce((n, l) => n + l.worstUsd, 0), expectedUsd: lines.reduce((n, l) => n + l.expectedUsd, 0), calls: lines.reduce((n, l) => n + l.calls, 0) }
}

// ---------- hand-written answers, for the dry run and the tests ----------

/**
 * Answers for bench/teach/fake.ts's stand-in providers: the hand-written plan (made for the student a request is
 * about, when it is about one) and the hand-written text of the section it asks for. No model is involved: a dry run
 * measures the harness, never a model.
 */
export async function cannedAdaptiveAnswers(students: string[], figures: boolean): Promise<FakeAnswer> {
  const dries = await Promise.all(students.map((id) => dryRun(student(id), { figures })))
  const plain = { ...CANNED_PLANS['binary-search-trees'], sections: (CANNED_PLANS['binary-search-trees'].sections as { title: string }[]).map((x) => (x.title === 'Why the shape of the tree decides the cost' ? { ...x, title: TWO_COSTS_TITLE } : x)) }
  return (system, prompt) => {
    if (!prompt.includes(`Lecture: ${TARGET.title}\n`)) return null
    if (system.includes('Plan a written lesson')) {
      const mine = dries.find((d) => prompt.includes(d.adaptive.brief))
      const object = mine ? plannerAnswer(mine.memories, mine.adaptive, { figures }) : plain
      return { text: JSON.stringify(object), object }
    }
    const title = /^This section: (.+)$/m.exec(prompt)?.[1]
    if (!title) return null
    const withFigures = system.includes('Interactive figure') || prompt.includes('Interactive figure')
    const strip = (text: string) => (withFigures ? text : text.replace(/^:::figure\n[\s\S]*?\n:::\n\n?/gm, ''))
    if (title === TWO_COSTS_TITLE) return { text: strip(TWO_COSTS) }
    const search = FIGURE_SECTIONS['binary-search-trees'][title]
    if (search) return { text: strip(search) }
    const lesson = dries[0].lesson
    const section = lesson.outline.find((x) => x.title === title)
    if (!section) return null
    const planned = new Map(lesson.plan.concepts.map((c) => [c.name, c]))
    return {
      text: plainSection({ title: section.title, kind: section.kind, pages: section.pages, concepts: (section.concepts ?? []).map((n) => planned.get(n) ?? { name: n }), workedExample: !!section.workedExample, roadmap: lesson.plan.concepts.map((c) => c.name) }),
    }
  }
}
