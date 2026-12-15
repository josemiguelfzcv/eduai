import 'server-only'
import { z } from 'zod'
import type { PageText } from '../skill-map'
import type { TechnicalDepth } from '../depth'
import { FIGURES_PER_SECTION, figureTitle } from '../figures/block'
import { FIGURE_TYPES, figureDef, isFigureType, type FigureType, type PlannedFigure } from '../figures/registry'
import type { CheckIssue, Orientation, PlanConcept, PlannedConcept, SectionExpectation } from '../lesson-checks'
import { cleanOutline, figuresOf, parseSection, type Block, type OutlineSection, type SectionKind } from '../written-lesson'
import { FORMAT, MAX_SOURCE_CHARS, outlineSchema, pagesForPrompt, sectionPages, skillBlock, TUTOR, type OutlineSkill, type SkillContext } from './prompts'

// Lesson v2: the teaching the benchmark found best (its architecture C: a plan of concepts, prerequisites, notation
// and common mistakes; each section written with that plan, a digest of what earlier sections taught and the whole
// previous section), with the benchmark's failures addressed: concepts named where they are taught, intuition before
// notation, examples checked, the lecture kept apart from what Lyceo adds, depth that follows difficulty, and
// properties stated of the exact object they hold for. Used when LYCEO_AI_ROUTING=v2; lesson v1 stays as it was.

export const LESSON_V2 = 'lesson-v2'
/** Lesson v2 with an orientation in the plan and an introduction section first (Teaching Experience, phase 2). */
export const LESSON_V2_1 = 'lesson-v2.1'
/** Lesson v2.1 with a teaching approach for each concept, and the lecture's own example noted (pedagogical autonomy). */
export const LESSON_V2_2 = 'lesson-v2.2'
/**
 * Lesson v2.2 planned with figures (Visual Intelligence, behind LYCEO_FIGURES): the plan may give a concept one of
 * the interactive figures Lyceo can draw, and the section that teaches the concept writes its specification.
 */
export const LESSON_V2_3 = 'lesson-v2.3'
/**
 * A lesson planned for one student (Adaptive Teaching Engine, behind LYCEO_ADAPTIVE): the planner is told what the
 * course has already taught and what the student's own answers establish, and decides with them where the lesson
 * slows down, what it recalls, which of the student's mistakes it takes on and what it builds on. It has figures
 * when LYCEO_FIGURES was on too (its plan says so), and its sections may then add one of the kinds the plan found
 * fitting. What it covers is still the lecture's, held by the same checks.
 */
export const LESSON_V2_4 = 'lesson-v2.4'

// The lecture determines the curriculum; Lyceo determines the best way to teach it. What a lesson covers (concepts,
// definitions, formulas, assumptions, notation, terminology, methods, objectives) comes from the lecture and is held
// to it by the plan and the checks. How it is taught (examples, analogies, numbers, routes in, background, the order
// of what builds on what) is Lyceo's choice, and what Lyceo creates is never cited to a page or credited to the
// professor. Lesson v1 and the benchmark keep the shared TEACHER persona ("teaches from the lecture material").
export const TEACHER_V2 = `You are Lyceo, a university tutor teaching the student's own course: their lectures decide what they must learn, and you decide how best to teach it. Write in clear, warm, precise English for a college student, even when the material is in another language. Math goes in LaTeX: inline between single dollar signs, like $M_X(t)$, and displayed equations on their own lines between $$ and $$. Never use a dollar sign for money; write USD.`

/** What comes from the lecture, and what Lyceo may bring to teach it: in every v2 writing prompt. */
export const CURRICULUM_AND_TEACHING = `The lecture decides what is taught; you decide how to teach it.
- What: every concept, definition, formula, assumption, method and learning objective the lecture covers, in its notation and terminology. Nothing examinable is dropped or quietly changed; you may reorder ideas when one builds on another.
- How: whatever explains it best, not the lecture's explanation by default. Use your own examples (simpler numbers, familiar settings), analogies, an alternative approach, first principles, the background a step needs, smaller steps, links to familiar applications, and established knowledge of the field. Make your examples concrete, easy to follow and mathematically consistent: every number must work out. Use the lecture's own example when it is the clearest; when the course relies on it, give a simpler one of yours first and then come back to it.
- Keep the two apart: cite a page only for what is on it, like (p. 12). Your own examples, numbers and analogies are never cited to a page or credited to the professor. Title a worked example of your own ":::example Lyceo example: <what it shows>" and cite no page inside it: name the lecture's result it uses, which you cite where you state it. The lecture's own example keeps a plain title and cites its page.
- Where the field's usual convention differs from the course's, keep the course's and point out the difference once.
- Don't force an analogy or example where it would add complexity rather than clarity.`

/**
 * The same division for a lesson planned for one student (lesson v2.4): the course's materials set the scope, the
 * requirements, the conventions and the objectives, and are not a script to follow. Lyceo teaches from its own
 * knowledge, the course so far and the student; a page is cited once where something of the lecture is first stated,
 * not after every sentence; and each worked example says whose it is.
 */
export const AUTONOMY_AND_ATTRIBUTION = `The course's materials set what must be learned; you decide how to teach it.
- What: the lecture's scope, requirements, conventions and objectives: every concept, definition, formula, assumption, method and learning objective it covers, in its notation and terminology. Nothing examinable is dropped or quietly changed.
- How: the lecture is not a script. Don't follow its order, its wording, its explanations or its examples unless they are the best way in for this student. Build your own sequence (what builds on what), your own examples (simpler numbers, familiar settings, the student's field), analogies, first principles and the background a step needs, from established knowledge of the field, from what the course has already taught and from what is established about the student. Make your examples concrete, easy to follow and mathematically consistent: every number must work out. Where the course relies on the lecture's own example, teach with yours first and then come back to it.
- Attribution, kept light: cite a page, like (p. 12), once, where you first state something taken from the lecture (a definition, a result, a claim, its example). Don't repeat that citation in the sentences that follow, and don't interrupt your own reasoning with one. Every definition and result of the lecture is cited where it is first stated; your own examples, numbers and analogies never are.
- Say whose example it is: title a worked example of your own ":::example Lyceo example: <what it shows>" and cite no page inside it; title the lecture's own ":::example From your lecture: <what it shows>" and cite its page inside it.
- Where the field's usual convention differs from the course's, keep the course's and point out the difference once.
- Don't force an analogy or example where it would add complexity rather than clarity.`

// ---------- the plan ----------

const conceptSchema = z.object({
  name: z.string().describe('The idea, named the way a syllabus would name it, 2 to 8 words'),
  dependsOn: z.array(z.string()).describe('Earlier concepts of this lecture (their exact names), or prior knowledge it assumes'),
  keyResult: z.string().describe('The definition or result at its core, in the lecture’s own notation (LaTeX in $...$)'),
  mistakes: z.array(z.string()).describe('The mistakes students most often make with it, one sentence each'),
  approach: z
    .string()
    .describe('How you will make it click, in one sentence: the simplest example, analogy or route in. Your own when it beats the lecture’s'),
  lectureExample: z
    .object({
      example: z.string().describe('The example the lecture itself uses to teach it, in one sentence; empty if it uses none'),
      pages: z.array(z.number()).describe('The pages that example is on'),
      courseReliesOnIt: z.boolean().describe('True when the course relies on that example: it recurs, is worked in detail, or is likely on an exam'),
    })
    .describe('The lecture’s own example for this concept, if it has one'),
})

const orientationSchema = z.object({
  problem: z.string().describe('The problem or question this lecture is about, in plain words a newcomer understands'),
  whyItMatters: z.string().describe('Why it matters: where it is used, or what goes wrong without it'),
  prerequisites: z.array(z.string()).describe('What the student needs to know already, each in plain words'),
  roadmap: z.string().describe('How the main concepts connect, in teaching order, naming each by its exact concept name'),
  outcomes: z.array(z.string()).describe('What the student will be able to explain or do by the end, each starting with a verb'),
  hook: z
    .string()
    .describe('The clearest concrete example, motivating problem, analogy or application to open with: the lecture’s own if it is clear, or a simpler one of your own; empty if none fits'),
  hookIsOwn: z.boolean().describe('True when that opening example is yours rather than the lecture’s (it is then cited to no page)'),
  pages: z.array(z.number()).describe('The lecture pages this orientation draws on'),
})

export const planSchema = z.object({
  orientation: orientationSchema,
  concepts: z.array(conceptSchema),
  notation: z
    .array(z.object({ symbol: z.string().describe('As the lecture writes it, in LaTeX'), meaning: z.string() }))
    .describe('Every symbol the lecture uses, with what it means there'),
  sections: z.array(
    outlineSchema.shape.sections.element.extend({
      kind: z.enum(['introduction', 'foundations', 'concept', 'derivation', 'example', 'practice', 'summary']),
      concepts: z.array(z.string()).describe('The exact names of the concepts this section is responsible for teaching'),
      workedExample: z.boolean().describe('True when the section must work an example with concrete numbers'),
    }),
  ),
})

const figureChoiceSchema = z.object({
  type: z.enum(['none', ...FIGURE_TYPES] as [string, ...string[]]).describe('The kind of figure, or "none"'),
  purpose: z.string().describe('In one sentence: what the student should do with the figure and what they should discover. Empty when the type is "none"'),
})

/** The plan's schema when figures are on: each concept also says whether one of Lyceo's figures would help teach it. */
export const planSchemaWithFigures = planSchema.extend({
  concepts: z.array(
    conceptSchema.extend({
      figure: figureChoiceSchema.describe('An interactive figure for this concept, only when one of the kinds listed would show what words and formulas leave hard to picture'),
    }),
  ),
})

/** What each concept also says in a plan made for one student (lesson v2.4). */
const adaptiveConceptShape = {
  buildsOn: z.array(z.number()).describe('The ids of the earlier lectures’ skills (listed in square brackets) this concept builds on; [] when none'),
  attention: z.enum(['brief', 'standard', 'extra']).describe('How much of the lesson it gets for this student, from what their answers establish only; "standard" when nothing is established'),
  attentionWhy: z.string().describe('The evidence for that choice, in a few words; empty for "standard"'),
  confront: z.array(z.string()).describe('The mistakes of this student it must take on, copied word for word from those quoted; [] when none applies'),
}

const figureChoiceWithWantedSchema = figureChoiceSchema.extend({
  wanted: z
    .string()
    .describe('Only when a figure would help this concept and none of the kinds fits: the figure you would want, in one sentence (what it shows and what the student does with it). Empty otherwise'),
})

/** The plan's schema when it is made for one student (lesson v2.4), with or without figures. */
export const planSchemaAdaptive = planSchema.extend({ concepts: z.array(conceptSchema.extend(adaptiveConceptShape)) })
export const planSchemaAdaptiveWithFigures = planSchema.extend({
  concepts: z.array(
    conceptSchema.extend({
      ...adaptiveConceptShape,
      figure: figureChoiceWithWantedSchema.describe('An interactive figure for this concept, when one of the kinds listed lets the student see or try what it is about'),
    }),
  ),
  figureKinds: z
    .array(z.enum(FIGURE_TYPES as [string, ...string[]]))
    .describe('The kinds of figure, among those listed, that show something this lecture teaches, whether or not you gave a concept one; [] when none does'),
})

/** The example the lecture itself uses for a concept, and whether the course relies on it (lesson v2.2). */
export type LectureExample = { example: string; pages: number[]; courseReliesOnIt: boolean }

/**
 * What a plan made for one student is given and held to (lesson v2.4): the text the planner is told about the course
 * and the student (lib/adaptive/brief.ts), and what that text names, which is all the plan may refer to: the earlier
 * skills a concept may build on and the established mistakes it may take on. `basis`: what it was made from, in
 * counts, kept with the plan.
 */
export type PlanAdaptive = {
  brief: string
  priorSkills: { id: number; name: string }[]
  errors: { skillId: number; tag: string }[]
  basis?: LessonPlan['basis']
}

/** How much of the lesson a concept gets for this student (lesson v2.4). brief shortens the path, never the content. */
export type Attention = 'brief' | 'standard' | 'extra'

/** What the plan decided about a concept from the evidence about the student (lesson v2.4). */
export type AdaptiveConcept = {
  attention?: Attention
  /** The evidence for that choice, in a few words. */
  attentionWhy?: string
  /** The student's own established mistakes this concept must take on: only ones the planner was shown. */
  confront?: string[]
  /** The earlier lectures' skills it builds on, by id: only ones the planner was shown. */
  buildsOn?: number[]
  /** A figure the planner would have wanted here that Lyceo has no kind for: recorded, never drawn. */
  figureWanted?: string
}

export type LessonPlan = {
  version: typeof LESSON_V2 | typeof LESSON_V2_1 | typeof LESSON_V2_2 | typeof LESSON_V2_3 | typeof LESSON_V2_4
  /**
   * approach and lectureExample come with lesson v2.2; plans made before don't have them. figure comes with lesson
   * v2.3, on the concepts the plan gives one (most have none). The rest comes with lesson v2.4.
   */
  concepts: (PlanConcept & PlannedConcept & { mistakes: string[]; approach?: string; lectureExample?: LectureExample | null; figure?: PlannedFigure } & AdaptiveConcept)[]
  notation: { symbol: string; meaning: string }[]
  /** Lesson v2.1: what the introduction establishes. Absent from lessons planned before. */
  orientation?: Orientation
  /** Lesson v2.4: it was planned with figures on (a v2.3 lesson always was; v2.4 says so here). */
  figures?: boolean
  /** Lesson v2.4 with figures: the kinds that show something the lecture teaches, which a section may add on its own. */
  figureKinds?: FigureType[]
  /** Lesson v2.4: what the plan was made from, in counts only (never what the student answered). */
  basis?: { at: string; earlierLectures: number; answers: number; difficulties: number; confirmed: number }
}

/** Whether a lesson was planned with figures: every v2.3 lesson, and a v2.4 lesson whose plan says so. */
export const hasFigures = (plan: LessonPlan | null | undefined) => plan?.version === LESSON_V2_3 || (plan?.version === LESSON_V2_4 && plan.figures === true)

/**
 * What the planner is told about figures, when they are on: when one earns its place, and the kinds there are (one
 * line each, from the registry, so a kind added there is offered here).
 */
function figuresBullet() {
  return `- figures: Lyceo can draw a few kinds of interactive figure, which the student works with their own hands (the kinds are listed below). For each concept, decide whether one of them would let the student see or try something that words and formulas alone leave hard to picture: how a result changes as a parameter moves, how a procedure advances one step at a time, which way a quantity grows. If so, give its type and its purpose: in one sentence, what the student should do with it and what they should discover. Otherwise its type is "none" and its purpose is empty. Most concepts need none, and a lesson with no figure at all is fine: a figure that only decorates, that repeats what a sentence already says, or that shows something other than the concept is worse than none. Plan a figure only where the lecture teaches what that kind of figure shows, at most one for a concept and at most ${FIGURES_PER_SECTION} in one section, and never for the introduction or the closing section. The kinds:
${FIGURE_TYPES.map((type) => `  - ${type}: ${figureDef(type)!.when}.`).join('\n')}`
}

/**
 * What a planner planning for one student is told about figures (lesson v2.4). A figure is given wherever it lets the
 * student see or try what a concept is about, and above all where it puts an established mistake to the test; the
 * plan also says which kinds fit the lecture at all (a section may then add one where its explanation calls for it)
 * and which figures it would have wanted that Lyceo cannot draw yet.
 */
function figuresBulletAdaptive() {
  return `- figures: Lyceo can draw a few kinds of interactive figure, which the student works with their own hands (the kinds are listed below). For each concept, give a figure when one of them lets the student see or try what the concept is about: how a result changes as a parameter moves, how a procedure advances one step at a time, which way a quantity grows, how two cases compare. A figure the student can test a prediction on teaches what a paragraph can only describe, so don't hold one back because the text could say it too; and where this student has an established mistake a figure could put to the test, that is where one matters most. Give its type and its purpose: in one sentence, what the student should do with it and what they should discover. Leave a concept without one (type "none", empty purpose) when no kind shows what it teaches, or when a figure would only decorate. At most one for a concept and at most ${FIGURES_PER_SECTION} in one section, and never for the introduction or the closing section. When a figure would help a concept and none of the kinds fits, say in "wanted" the figure you would want: nothing is drawn, and it is recorded to decide which kinds to build next. In figureKinds, list the kinds that show something this lecture teaches: a section may use one of them where its explanation calls for it, even for a concept you gave none. The kinds:
${FIGURE_TYPES.map((type) => `  - ${type}: ${figureDef(type)!.when}.`).join('\n')}`
}

/** The planner's instructions when the plan is made for one student (lesson v2.4). */
function adaptivePlanSystem(opts: { graded: boolean; figures?: boolean }) {
  return `${TEACHER_V2}

Plan a written lesson that teaches this lecture to this student, so they understand it, not only read it. The course's materials set what the lesson covers: its scope, its requirements, its conventions and its objectives. Plan every idea the lecture teaches, in its notation, so nothing examinable is left out or changed. They are not a script: how the lesson teaches (its order, its examples and analogies, the background it gives, where it slows down) is yours to decide, from your own knowledge of the field, from what the course has already taught and from what is established about this student, both given below. Study the lecture, the course so far and the student first, then plan:
- concepts: the ideas the student must understand, in teaching order: what builds on what, which need not be the lecture's order. For each: its name as a syllabus would name it, what it depends on (earlier concepts by their exact names, or prior knowledge the lecture assumes), the definition or result at its core in the lecture's notation, the mistakes students most often make with it, how you will make it click for this student (the simplest example, analogy or route in: your own when it beats the lecture's, from their field where that fits, or one an earlier lecture already worked), and the example the lecture itself uses for it, if any, with whether the course relies on that example. Then, from the evidence about this student:
  - buildsOn: the ids of the earlier lectures' skills (given below in square brackets) this concept builds on. Only ids given below.
  - attention: "extra" when the student has an established difficulty with it or with something it builds on; "brief" when their answers confirm they can already do it; "standard" otherwise, including an unanswered or skipped checkpoint. A reading or presentation preference is not evidence of ability. Brief shortens the path, never the content: the concept is still stated with its result, and taught.
  - attentionWhy: the evidence for that choice, in a few words; empty for "standard".
  - confront: the mistakes of this student, among those quoted below, that teaching this concept must take on, copied word for word. Only mistakes quoted below, never one you suppose.${opts.figures ? `\n${figuresBulletAdaptive()}` : ''}
- notation: every symbol the lecture uses and what it means there, exactly as the lecture writes it. Where an earlier lecture wrote the same thing differently, keep this lecture's symbol and say so in its meaning.
- orientation: what a professor would establish before teaching anything: the problem the lecture solves, in plain words; why it matters; what the student needs to know already, naming what earlier lectures of this course taught of it; how the main concepts connect (by their exact names, in teaching order); what the student will be able to explain or do by the end; the clearest concrete example, motivating problem, analogy or application to open with (the lecture's own if it is clear, or a simpler one of yours: say which); and the pages all this draws on. What you say about the lecture must be in it.
- sections: between 4 and 9, in teaching order. The first is the introduction (kind "introduction"): it orients the student using the orientation, teaches no concept formally (no concepts of its own), and takes 3 to 5 minutes. After it, each section is responsible for one or two concepts (their exact names) and comes after every concept they depend on. Give the lecture pages it draws on, whether it must work an example with concrete numbers, and its reading time by the attention its concepts get: about 3 minutes for a light idea or one taught briefly, up to 12 for a hard derivation or one that needs extra attention. After the introduction, a foundations section may teach background essential to understanding this lecture from scratch, or repair an observed prerequisite difficulty. Background already taught but not checked gets a brief reminder where it is needed, with further explanation available on request; missing evidence does not justify repeating a whole earlier lesson. What their answers confirm is recalled in a sentence where it is used, with no section of its own. End with a short section that ties the ideas together.
Every concept is taught by exactly one section, and every skill below by at least one. Reading an earlier lecture is not knowing it: rely only on what the student's answers establish, and when nothing is established, plan for a capable newcomer.${opts.graded ? '\nThis material is a graded assignment: plan lessons on the ideas it practices; never on solving its problems.' : ''}`
}

/**
 * The request that plans a lecture's lesson (v2). Its output is read by readPlan. `figures`: LYCEO_FIGURES is on, so
 * the plan may give a concept a figure; without it the request is exactly what it was before figures existed.
 * `adaptive`: LYCEO_ADAPTIVE is on, so the plan is made for one student (lesson v2.4); without it the request is
 * exactly what it was before.
 */
export function planRequest(opts: {
  courseName: string | null | undefined
  lectureTitle: string
  skills: OutlineSkill[]
  pages: PageText[]
  graded: boolean
  figures?: boolean
  adaptive?: PlanAdaptive
}) {
  const skillList = opts.skills
    .map((s) => `- id ${s.id}: ${s.name}${s.objective ? `. Goal: ${s.objective}` : ''}${s.pages.length ? ` (pages ${s.pages.join(', ')})` : ''}`)
    .join('\n')
  if (opts.adaptive) {
    const prompt = `Course: ${opts.courseName ?? 'Course'}
Lecture: ${opts.lectureTitle}

Skills mapped in this lecture:
${skillList || '(none)'}

${opts.adaptive.brief}

The lecture:
${pagesForPrompt(opts.pages)}`
    return { system: adaptivePlanSystem(opts), prompt, maxOutputTokens: 6000, schema: opts.figures ? planSchemaAdaptiveWithFigures : planSchemaAdaptive }
  }
  const system = `${TEACHER_V2}

Plan a written lesson that teaches this lecture so the student understands it, not only reads it. The lecture decides what the lesson covers: plan every idea it teaches, so nothing examinable is left out. You decide how to teach it. Study the lecture first, then plan:
- concepts: the ideas the student must understand, in teaching order: what builds on what, which need not be the lecture's order. For each: its name as a syllabus would name it, what it depends on (earlier concepts by their exact names, or prior knowledge the lecture assumes), the definition or result at its core in the lecture's notation, the mistakes students most often make with it, how you will make it click (the simplest example, analogy or route in; your own when it beats the lecture's), and the example the lecture itself uses for it, if any, with whether the course relies on that example.${opts.figures ? `\n${figuresBullet()}` : ''}
- notation: every symbol the lecture uses and what it means there, exactly as the lecture writes it.
- orientation: what a professor would establish before teaching anything: the problem the lecture solves, in plain words; why it matters; what the student needs to know already; how the main concepts connect (by their exact names, in teaching order); what the student will be able to explain or do by the end; the clearest concrete example, motivating problem, analogy or application to open with (the lecture's own if it is clear, or a simpler one of yours: say which); and the pages all this draws on. What you say about the lecture must be in it.
- sections: between 4 and 9, in teaching order. The first is the introduction (kind "introduction"): it orients the student using the orientation, teaches no concept formally (no concepts of its own), and takes 3 to 5 minutes. After it, each section is responsible for one or two concepts (their exact names) and comes after every concept they depend on. Give the lecture pages it draws on, whether it must work an example with concrete numbers, and its reading time: about 3 minutes for a light idea, up to 12 for a hard derivation. After the introduction come the foundations: background the lecture assumes but a student may lack, taught from standard knowledge of the field (plan it only when it is needed). End with a short section that ties the ideas together.
Every concept is taught by exactly one section, and every skill below by at least one.${opts.graded ? '\nThis material is a graded assignment: plan lessons on the ideas it practices; never on solving its problems.' : ''}`
  const prompt = `Course: ${opts.courseName ?? 'Course'}
Lecture: ${opts.lectureTitle}

Skills mapped in this lecture:
${skillList || '(none)'}

The lecture:
${pagesForPrompt(opts.pages)}`
  return { system, prompt, maxOutputTokens: 6000, schema: opts.figures ? planSchemaWithFigures : planSchema }
}

const clean = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

/** The lecture's own example as the planner gave it, or null when it named none. */
function lectureExampleOf(raw: { example?: unknown; pages?: unknown[]; courseReliesOnIt?: unknown } | null | undefined): LectureExample | null {
  const example = clean(raw?.example, 400)
  if (!example) return null
  const pages = [...new Set((raw?.pages ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 6)
  return { example, pages, courseReliesOnIt: raw?.courseReliesOnIt === true }
}

/**
 * The figure the planner gave a concept, or null: one of the kinds Lyceo can draw, with a purpose that says
 * something. "none", a kind nobody knows, or a kind given without saying what it is for is no figure.
 */
function plannedFigureOf(raw: { type?: unknown; purpose?: unknown } | null | undefined): PlannedFigure | null {
  const type = typeof raw?.type === 'string' ? raw.type.trim() : ''
  const purpose = clean(raw?.purpose, 300)
  if (!isFigureType(type) || purpose.split(/\s+/).filter(Boolean).length < 4) return null
  return { type, purpose }
}

type PlanOutput = z.infer<typeof planSchema>
type ConceptOutput = PlanOutput['concepts'][number]
type AddedInV22 = 'approach' | 'lectureExample'
/** What readPlan reads: the planner's output, where the fields lesson v2.2, v2.3 and v2.4 added may be missing. */
export type PlanInput = Omit<PlanOutput, 'concepts' | 'orientation'> & {
  concepts: (Omit<ConceptOutput, AddedInV22> & {
    approach?: string
    lectureExample?: ConceptOutput['lectureExample'] | null
    figure?: { type?: unknown; purpose?: unknown; wanted?: unknown } | null
    buildsOn?: unknown[]
    attention?: unknown
    attentionWhy?: unknown
    confront?: unknown[]
  })[]
  orientation: Omit<PlanOutput['orientation'], 'hookIsOwn'> & { hookIsOwn?: boolean }
  figureKinds?: unknown[]
}

/** A mistake as it is compared: its letters and digits, lower case. The planner copies one; a quote mark or a full stop more is still the same. */
const mistakeKey = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * What a plan made for one student decided about a concept, held to what the planner was shown: an earlier skill it
 * wasn't given, or a mistake it wasn't quoted, is dropped (a plan can't suppose a difficulty), and without evidence
 * there is no decision to make: with nothing confirmed nothing is taught briefly, and with no established difficulty
 * nothing gets extra attention. Reading a lecture, or one missed answer, establishes neither.
 */
function adaptiveConceptOf(c: PlanInput['concepts'][number], adaptive: PlanAdaptive, figures: boolean | undefined): AdaptiveConcept {
  const prior = new Set(adaptive.priorSkills.map((s) => s.id))
  const shown = new Map(adaptive.errors.map((e) => [mistakeKey(e.tag), e.tag]))
  const buildsOn = [...new Set((c.buildsOn ?? []).map(Number).filter((id) => prior.has(id)))].slice(0, 6)
  const confront = [...new Set((c.confront ?? []).map((m) => shown.get(mistakeKey(m))).filter((m): m is string => !!m))].slice(0, 3)
  const asked: Attention = c.attention === 'brief' || c.attention === 'extra' ? c.attention : 'standard'
  const basis = adaptive.basis
  const attention: Attention =
    asked === 'brief' && basis && basis.confirmed === 0
      ? 'standard'
      : asked === 'extra' && basis && basis.difficulties === 0
        ? 'standard'
        : asked
  const why = attention === 'standard' ? '' : clean(c.attentionWhy, 200)
  const wanted = figures && !plannedFigureOf(c.figure) ? clean(c.figure?.wanted, 300) : ''
  return {
    attention,
    ...(why ? { attentionWhy: why } : {}),
    ...(confront.length ? { confront } : {}),
    ...(buildsOn.length ? { buildsOn } : {}),
    ...(wanted.split(/\s+/).filter(Boolean).length >= 4 ? { figureWanted: wanted } : {}),
  }
}

/**
 * The plan as Lyceo keeps it: the outline (cleaned as lesson v1 cleans it, with each section's concepts and whether it
 * works an example) and the rest of the plan. Concept names a section gives that the plan doesn't define are dropped.
 */
export function readPlan(
  raw: PlanInput,
  outline: OutlineSection[],
  /**
   * figures: the plan was asked for with figures on. Otherwise a figure in the answer is not read at all.
   * adaptive: it was asked for one student (lesson v2.4). Otherwise what it says about a student is not read at all.
   */
  opts: { figures?: boolean; adaptive?: PlanAdaptive } = {},
): { outline: OutlineSection[]; plan: LessonPlan } {
  const concepts = (raw.concepts ?? [])
    .map((c) => {
      const figure = opts.figures ? plannedFigureOf(c.figure) : null
      return {
        name: clean(c.name, 120),
        dependsOn: (c.dependsOn ?? []).map((d) => clean(d, 120)).filter(Boolean).slice(0, 8),
        keyResult: clean(c.keyResult, 600) || null,
        mistakes: (c.mistakes ?? []).map((m) => clean(m, 300)).filter(Boolean).slice(0, 4),
        approach: clean(c.approach, 400),
        lectureExample: lectureExampleOf(c.lectureExample),
        ...(figure ? { figure } : {}),
        ...(opts.adaptive ? adaptiveConceptOf(c, opts.adaptive, opts.figures) : {}),
      }
    })
    .filter((c) => c.name)
    .slice(0, 30)
  const known = new Map(concepts.map((c) => [c.name.toLowerCase(), c.name]))
  // cleanOutline drops sections without a title, so the raw sections are matched to the outline by title.
  const rawByTitle = new Map((raw.sections ?? []).map((s) => [clean(s.title, 120), s]))
  const sections = outline.map((s) => {
    const r = rawByTitle.get(s.title)
    const mine = [...new Set((r?.concepts ?? []).map((n) => known.get(clean(n, 120).toLowerCase())).filter((n): n is string => !!n))]
    return { ...s, concepts: mine.slice(0, 4), workedExample: !!r?.workedExample }
  })
  const notation = (raw.notation ?? [])
    .map((n) => ({ symbol: clean(n.symbol, 80), meaning: clean(n.meaning, 200) }))
    .filter((n) => n.symbol && n.meaning)
    .slice(0, 60)
  const o = raw.orientation
  const list = (xs: unknown[] | undefined, max: number) =>
    (xs ?? []).map((x) => clean(x, 300)).filter(Boolean).slice(0, max)
  const orientation: Orientation = {
    problem: clean(o?.problem, 600),
    whyItMatters: clean(o?.whyItMatters, 600),
    prerequisites: list(o?.prerequisites, 6),
    roadmap: clean(o?.roadmap, 900),
    outcomes: list(o?.outcomes, 6),
    hook: clean(o?.hook, 600),
    hookIsOwn: !!o?.hookIsOwn,
    pages: [...new Set((o?.pages ?? []).map(Number).filter((n) => Number.isInteger(n)))].slice(0, 8),
  }
  if (opts.adaptive) {
    // The kinds that fit the lecture: those the planner listed, and any it gave a concept.
    const kinds = opts.figures
      ? [...new Set([...(raw.figureKinds ?? []).map(String), ...concepts.flatMap((c) => (c.figure ? [c.figure.type] : []))])].filter(isFigureType)
      : []
    return {
      outline: sections,
      plan: {
        version: LESSON_V2_4,
        concepts,
        notation,
        orientation,
        ...(opts.figures ? { figures: true, figureKinds: kinds } : {}),
        ...(opts.adaptive.basis ? { basis: opts.adaptive.basis } : {}),
      },
    }
  }
  return { outline: sections, plan: { version: opts.figures ? LESSON_V2_3 : LESSON_V2_2, concepts, notation, orientation } }
}

/**
 * Makes the lesson open with its introduction: the planner's, moved first if it put it elsewhere, or one made from
 * the orientation if it planned none. The sections are numbered again (s1 is always the introduction). Pages the
 * material doesn't have are dropped from the orientation and from the lecture's own examples.
 */
export function withIntroduction(outline: OutlineSection[], plan: LessonPlan, validPages: number[]): { outline: OutlineSection[]; plan: LessonPlan } {
  const valid = new Set(validPages)
  const orientation = plan.orientation && { ...plan.orientation, pages: plan.orientation.pages.filter((n) => valid.has(n)) }
  const intros = outline.filter((s) => s.kind === 'introduction')
  const rest = outline.filter((s) => s.kind !== 'introduction')
  const intro: OutlineSection = intros[0]
    ? { ...intros[0], concepts: [], workedExample: false, minutes: Math.min(5, Math.max(3, intros[0].minutes)) }
    : {
        id: 'intro',
        title: 'What this lecture is about',
        goal: orientation?.problem || 'See what this lecture is about, why it matters and where it is going.',
        kind: 'introduction',
        skillIds: [],
        pages: orientation?.pages.length ? orientation.pages.slice(0, 4) : validPages.slice(0, 2),
        minutes: 4,
        concepts: [],
        workedExample: false,
      }
  const sections = [intro, ...rest].slice(0, 12).map((s, i) => ({ ...s, id: `s${i + 1}` }))
  // A section is told to cite the lecture's own example by its pages, so only real pages are kept.
  const concepts = plan.concepts.map((c) =>
    c.lectureExample ? { ...c, lectureExample: { ...c.lectureExample, pages: c.lectureExample.pages.filter((n) => valid.has(n)) } } : c,
  )
  return { outline: sections, plan: { ...plan, concepts, ...(orientation ? { orientation } : {}) } }
}

/**
 * Completes an orientation the planner left thin, from the rest of its own plan (never by asking a model again): the
 * map from the concepts in order, the outcomes from the sections' goals. Returns what it had to fill in.
 */
export function completeOrientation(plan: LessonPlan, outline: OutlineSection[], lectureTitle: string): { plan: LessonPlan; filled: string[] } {
  const o = plan.orientation
  if (!o) return { plan, filled: [] }
  const filled: string[] = []
  const few = (t: string) => t.split(/\s+/).filter(Boolean).length < 6
  const next = { ...o }
  if (few(next.roadmap) && plan.concepts.length) {
    next.roadmap = `The lecture builds up in this order: ${plan.concepts.map((c) => c.name).join(', then ')}.`
    filled.push('roadmap')
  }
  if (!next.outcomes.some((x) => x.split(/\s+/).length >= 3)) {
    next.outcomes = outline.filter((s) => s.kind !== 'introduction').map((s) => s.goal).filter(Boolean).slice(0, 5)
    filled.push('outcomes')
  }
  if (few(next.problem)) {
    next.problem = outline.find((s) => s.kind === 'introduction')?.goal || `What ${lectureTitle} is about and the problem it addresses.`
    filled.push('problem')
  }
  return { plan: { ...plan, orientation: next }, filled }
}

/**
 * Makes a plan teachable in order when the planner left gaps: a concept no section teaches goes to the section whose
 * title and goal share the most words with it (else the first section that teaches concepts).
 */
export function assignOrphans(outline: OutlineSection[], plan: LessonPlan): OutlineSection[] {
  const taught = new Set(outline.flatMap((s) => s.concepts ?? []))
  const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3))
  const out = outline.map((s) => ({ ...s, concepts: [...(s.concepts ?? [])] }))
  for (const c of plan.concepts) {
    if (taught.has(c.name)) continue
    const want = words(c.name)
    let best = out.findIndex((s) => s.kind !== 'summary' && s.kind !== 'practice' && s.kind !== 'introduction')
    let score = 0
    out.forEach((s, i) => {
      if (s.kind === 'summary' || s.kind === 'introduction') return
      const have = words(`${s.title} ${s.goal}`)
      const n = [...want].filter((w) => have.has(w)).length
      if (n > score) {
        score = n
        best = i
      }
    })
    if (best >= 0) out[best].concepts.push(c.name)
  }
  return out
}

// ---------- the figures a plan gives its sections ----------

/** A section that teaches concepts: the introduction, practice and the closing section never carry a figure. */
const carriesFigures = (s: OutlineSection) => s.kind !== 'introduction' && s.kind !== 'summary' && s.kind !== 'practice'

/**
 * The figures each section is to write, by section id: the figures of the concepts it is responsible for, in the
 * order it lists them. A concept's figure belongs to the first section that teaches it, and a section has at most
 * FIGURES_PER_SECTION (the page draws no more). Only a lesson planned with figures (v2.3) has any.
 */
export function sectionFigures(outline: OutlineSection[], plan: LessonPlan | null): Map<string, { concept: string; figure: PlannedFigure }[]> {
  const out = new Map<string, { concept: string; figure: PlannedFigure }[]>()
  if (!plan || !hasFigures(plan)) return out
  const byName = new Map(plan.concepts.map((c) => [c.name, c]))
  const given = new Set<string>()
  for (const s of outline) {
    if (!carriesFigures(s)) continue
    const mine: { concept: string; figure: PlannedFigure }[] = []
    for (const name of s.concepts ?? []) {
      const figure = byName.get(name)?.figure
      if (!figure || given.has(name) || mine.length >= FIGURES_PER_SECTION) continue
      given.add(name)
      mine.push({ concept: name, figure })
    }
    if (mine.length) out.set(s.id, mine)
  }
  return out
}

/**
 * The figures a section is to write when its request is made with figures on, or null when figures don't apply to
 * it at all: LYCEO_FIGURES is off, or the lesson was planned without them. An empty list is a section of a lesson
 * with figures that has none of its own.
 */
export function plannedFigures(outline: OutlineSection[], plan: LessonPlan | null, sectionId: string, figures: boolean | undefined) {
  if (!figures || !hasFigures(plan)) return null
  return sectionFigures(outline, plan).get(sectionId) ?? []
}

/**
 * The kinds of figure a section may add on its own, beyond what the plan gives it (lesson v2.4 with figures on): the
 * kinds the plan found fitting for the lecture, for a section that teaches concepts and still has room for a figure.
 * Empty for every other section and every other lesson: there, a section writes the figures its plan gives it and no
 * others.
 */
export function openFigureKinds(outline: OutlineSection[], plan: LessonPlan | null, sectionId: string, figures: boolean | undefined): FigureType[] {
  if (!figures || plan?.version !== LESSON_V2_4 || !hasFigures(plan)) return []
  const section = outline.find((s) => s.id === sectionId)
  if (!section || !carriesFigures(section) || !(section.concepts ?? []).length) return []
  const planned = sectionFigures(outline, plan).get(sectionId) ?? []
  return planned.length >= FIGURES_PER_SECTION ? [] : (plan.figureKinds ?? [])
}

/**
 * Keeps the figures a lesson can use and drops the rest from the plan: one planned for a concept no teaching section
 * is responsible for, or past a section's limit, would never be written. Returns the concepts that lost theirs.
 */
export function capFigures(outline: OutlineSection[], plan: LessonPlan): { plan: LessonPlan; dropped: string[] } {
  const kept = new Set([...sectionFigures(outline, plan).values()].flatMap((list) => list.map((f) => f.concept)))
  const dropped: string[] = []
  const concepts = plan.concepts.map((c) => {
    if (!c.figure || kept.has(c.name)) return c
    dropped.push(c.name)
    const rest = { ...c }
    delete rest.figure
    return rest
  })
  return dropped.length ? { plan: { ...plan, concepts }, dropped } : { plan, dropped }
}

/**
 * The plan a lesson is kept with, from the planner's answer: read, made teachable in order, opened with its
 * introduction, its orientation completed from its own content and, when figures are on, its figures kept where a
 * section can write them. The app (ensureLesson) and the figures evaluation (bench/figures) both go through here,
 * so the evaluation measures the plans students get.
 */
export function keepPlan(
  raw: PlanInput,
  o: { known: { skillIds: Set<number>; pages: Set<number> }; pageNumbers: number[]; lectureTitle: string; figures?: boolean; adaptive?: PlanAdaptive },
): { outline: OutlineSection[]; plan: LessonPlan; filled: string[]; droppedFigures: string[] } {
  const read = readPlan(raw, cleanOutline(raw.sections, o.known), { figures: o.figures, ...(o.adaptive ? { adaptive: o.adaptive } : {}) })
  const introduced = withIntroduction(assignOrphans(read.outline, read.plan), read.plan, o.pageNumbers)
  const completed = completeOrientation(introduced.plan, introduced.outline, o.lectureTitle)
  const capped = o.figures ? capFigures(introduced.outline, completed.plan) : { plan: completed.plan, dropped: [] as string[] }
  return { outline: introduced.outline, plan: capped.plan, filled: completed.filled, droppedFigures: capped.dropped }
}

// ---------- a section ----------

/**
 * What the plan holds a section responsible for: its concepts (with their core results) and a worked example.
 * `figures`: the figures the plan gives it, for a section written with figures on (see plannedFigures).
 */
export function expectationOf(
  section: OutlineSection,
  plan: LessonPlan | null,
  validPages?: number[],
  figures?: PlannedFigure[] | null,
  /** Lesson v2.4, written with LYCEO_ADAPTIVE on: the kinds of figure the section may add on its own. */
  adaptive?: { openFigures: FigureType[] } | null,
): SectionExpectation {
  const planned = new Map((plan?.concepts ?? []).map((c) => [c.name, c]))
  return {
    id: section.id,
    title: section.title,
    kind: section.kind,
    minutes: section.minutes,
    concepts: (section.concepts ?? []).map((name) => {
      const c = planned.get(name)
      const theirs = c?.lectureExample?.courseReliesOnIt ? c.lectureExample.pages : []
      return { name, keyResult: c?.keyResult ?? null, ...(theirs.length ? { lectureExamplePages: theirs } : {}) }
    }),
    workedExample: !!section.workedExample,
    validPages,
    roadmap: section.kind === 'introduction' ? (plan?.concepts ?? []).map((c) => c.name) : undefined,
    ...(figures ? { figures } : {}),
    ...(adaptive ? { lightCitations: true, ...(adaptive.openFigures.length ? { openFigures: adaptive.openFigures } : {}) } : {}),
  }
}

/** What an earlier section taught, read from its own text: its boxes and its first displayed equations. */
export function digestOf(sectionId: string, title: string, text: string) {
  const blocks = parseSection(sectionId, text)
  // Lyceo's own examples are marked, so later sections can continue with them without citing them to the lecture.
  const named = (kind: string) =>
    blocks.flatMap((b: Block) =>
      b.type === 'box' && b.kind === kind && (b.title || b.own || b.theirs)
        ? [b.own ? `${b.title ?? 'an example'} (Lyceo's own example)` : b.theirs ? `${b.title ?? 'an example'} (the lecture's own example)` : b.title!]
        : [],
    )
  const equations: string[] = []
  const walk = (list: Block[]) => {
    for (const b of list) {
      if (b.type === 'math' && equations.length < 3) equations.push(b.tex.replace(/\s+/g, ' ').slice(0, 160))
      if (b.type === 'box') walk(b.blocks)
    }
  }
  walk(blocks)
  const bold = [...text.matchAll(/\*\*([^*\n]{2,60})\*\*/g)].map((m) => m[1]).slice(0, 8)
  // A figure an earlier section gave the student to work with, by its title: later sections can refer back to it.
  const shown = figuresOf(blocks).map((f) => `"${figureTitle(f.raw) ?? 'untitled'}"`)
  const parts = [
    bold.length ? `introduced ${bold.join('; ')}` : '',
    named('definition').length ? `defined ${named('definition').join('; ')}` : '',
    named('theorem').length ? `stated ${named('theorem').join('; ')}` : '',
    named('example').length ? `worked ${named('example').join('; ')}` : '',
    shown.length ? `gave the student the interactive figure${shown.length > 1 ? 's' : ''} ${shown.join('; ')}` : '',
    named('note').length ? `warned about ${named('note').join('; ')}` : '',
    equations.length ? `key equations ${equations.map((e) => `$${e}$`).join(', ')}` : '',
  ].filter(Boolean)
  return `- "${title}": ${parts.join('; ') || 'no boxed definitions, results or examples'}`
}

const KIND_RULE: Partial<Record<SectionKind, string>> = {
  practice:
    '- This is a practice section: pose 2 to 4 problems that use this lesson’s ideas on cases the lesson has not worked, each in a :::practice box, each followed by its full worked solution.',
  summary:
    '- This is the closing section: tie the lesson’s ideas together (how they connect and when to use which), briefly. Don’t re-teach them.',
}

/**
 * How a section is taught at each technical depth. Each changes the path to understanding; none changes what is
 * taught: the concepts, results, formulas and worked examples the plan holds the section to are the same at every
 * depth, and so are the checks.
 */
export const DEPTH_RULES: Record<TechnicalDepth, string> = {
  low: `Technical depth: Low (intuitive). Favor an intuitive presentation.
- Start from motivation and intuition: what the idea is for, through a simple, familiar example of your own or an everyday analogy, before any definition.
- Explain each unfamiliar term in plain words before relying on it, say what every symbol stands for the first time it appears, and teach the background a step needs when the student may not have it.
- Bring the mathematics in progressively: the idea in words, then a small case with easy numbers, then the general formula. Show every intermediate step of a derivation, with a short reason for each.
- Tie each abstract definition back to the example.`,
  medium: `Technical depth: Medium (balanced). Balance intuitive and formal presentation.
- Balance intuition, formal statements, mathematics and applications: motivate each definition in a sentence or two, then state it precisely.
- Include the worked examples and the essential derivations, with the steps a university student needs. Use an example of your own whenever it makes the idea clearer than the lecture's.
- Keep university-level rigor: precise statements, and the assumptions where they matter.`,
  high: `Technical depth: High (technical). Favor a concise, formal presentation.
- Lead with precise, formal definitions and statements in the lecture's notation; keep the motivation to a sentence or two.
- Include the relevant derivations in full, stating the assumptions each step uses. Where an example helps, make it a rigorous one of your own.
- Discuss assumptions, limitations and theoretical implications, and connections to more advanced results when they serve the course's objectives without distracting from them (say when you go beyond the lecture).
- Use precise disciplinary terminology, defining unfamiliar terms before relying on them. Give a brief reminder of an unverified prerequisite; expand it when an observed obstacle or the student’s request calls for it.`,
}

/**
 * Today's (v1) prompts at a depth other than Medium: the depth's rules, appended. Medium adds nothing, so lesson v1
 * at its default is exactly what it was.
 */
export function depthNote(depth: TechnicalDepth) {
  return depth === 'medium' ? '' : `\n\n${DEPTH_RULES[depth]}\n${SAME_AT_EVERY_DEPTH}`
}

/** The same at every depth: depth chooses the path, never what is examinable. */
const SAME_AT_EVERY_DEPTH =
  'Whatever the depth, the section teaches the same concepts, results and formulas, with the same accuracy, and with the worked example the plan asks for (simpler numbers at Low, a more demanding case at High): depth changes the path to understanding, never what is examinable. Low never drops mathematics a student needs for an exam; High never drops the brief orientation that says what the section is for. Depth is a presentation preference, not evidence of prior knowledge: do not infer familiarity or mastery from it. Use observed answers and the student’s request to decide how much support to give.'

const INTRO_DEPTH: Record<TechnicalDepth, string> = {
  low: 'Take your time (about 4 to 5 minutes of reading): lead with the example or an everyday analogy, and say in plain words what each main idea will be for.',
  medium: 'About 3 to 4 minutes of reading: a concrete opening, then the map of the lecture.',
  high: 'Keep it brief and precise (about 2 to 3 minutes of reading), but still say what problem the lecture solves and how its ideas connect before the technical sections begin.',
}

function introductionRules(plan: LessonPlan | null, depth: TechnicalDepth, graded: boolean) {
  const o = plan?.orientation
  const brief = o
    ? `The orientation the plan gives you:
- The problem: ${o.problem}
- Why it matters: ${o.whyItMatters}
- What the student needs already: ${o.prerequisites.join('; ') || '(nothing beyond the course so far)'}
- How the main concepts connect: ${o.roadmap}
- By the end, the student will: ${o.outcomes.join('; ')}
${o.hook ? `- An opening example or application: ${o.hook}${o.hookIsOwn ? ' (yours, not the lecture\'s: cite no page for it)' : ''}\n` : ''}- Pages: ${o.pages.length ? o.pages.join(', ') : '(see the pages below)'}`
    : ''
  return `You are writing the introduction of a written lesson: a professor's opening, before any technical content. After reading it, the student should know what they are about to learn, why it matters, what problem it solves, what they need to know already, how the lecture's main ideas fit together, and what they will be able to do by the end.
- Make it read as natural prose, like a knowledgeable professor orienting a student: no heading for each of those points, and no list of goals unless it genuinely helps.
- Open with something concrete: the opening example below, or a simpler, more familiar one of your own.
- Introduce a technical term only once the student can see what it is for. No definitions or theorems here, and no formulas beyond, at most, one that frames the whole lecture: those belong to the sections that follow.
- Name each of the lecture's main concepts, by the names below, as you show how they connect, so the student has the map before the journey.
- Say what the lecture covers accurately, and cite its pages, like (p. 3), only for what is on them: never credit the lecture with what it doesn't say. Your own example, analogy or numbers are welcome, and cited to no page.
- ${INTRO_DEPTH[depth]}
${graded ? '- This material is a graded assignment: orient them to the ideas it practices, never to its answers.\n' : ''}
${brief}`
}

/** The introduction of a lesson planned for one student (v2.4): it connects to the course so far, and assumes nothing. */
const INTRO_FOR_THIS_STUDENT =
  '- Where the orientation names what earlier lectures of this course taught, connect to it by name, in a sentence. Reading a lecture is not knowing it: recall what this one needs rather than assume it, and follow the notes about this student.'

/** FORMAT's last line for a lesson planned for one student (v2.4): a page is cited once, where it is first drawn on. */
const CITE_EVERYWHERE = "- Cite the lecture's pages in parentheses where you draw on them, like (p. 12)."
export const FORMAT_LIGHT = FORMAT.replace(CITE_EVERYWHERE, '- Cite a page of the lecture in parentheses, like (p. 12), once, where you first draw on it.')

const WORKED_EXAMPLE_RULE =
  '- Work an example with concrete numbers through to the end in a :::example box, then check the answer (units, a special case, or whether it is plausible). Make it your own, as simple as the idea allows, unless the lecture\'s example is already the clearest; where the course relies on the lecture\'s example (marked below), work yours first, then walk through the lecture\'s and cite its page. Where an earlier section set up numbers, continue with them.'
const GRADED_SECTION_RULE = '- This material is a graded assignment: teach the ideas with your own examples, and never solve or restate its problems.'

/**
 * How a section is taught. `stable`: the rules as every section of every lesson shares them, with nothing in them
 * that differs from one section to the next (its reading time, whether it works an example, its kind, graded work):
 * those are said with the section itself instead (sectionParticulars), so that these instructions are the same
 * message every time and the provider can cache them.
 */
function sectionRules(section: OutlineSection, graded: boolean, stable = false, adaptive = false) {
  // A lesson planned for one student (v2.4): the student's own mistakes are named in the notes when there are any,
  // the plan's decisions about each concept are followed, and a page is cited once, not after every sentence.
  const mistakes = adaptive
    ? '- Take on the mistakes students most often make with this idea and, first of all, the mistakes of this student that the plan and the notes name, when they name any: show why the wrong reasoning fails, in a :::note box. Present each as a mistake people make, never as theirs.'
    : '- Take on the mistakes students most often make with this idea, and those this student has made (in the notes): show why the wrong reasoning fails, in a :::note box.'
  const citing = adaptive
    ? "- Cite a page, like (p. 12), once, where you first state something taken from the lecture (a definition, a result, a claim, its example); don't repeat it in the sentences that follow, and never cite what is yours."
    : "- Cite the lecture's pages for what you take from it (its definitions, results, claims and examples), like (p. 12); never for what is yours."
  const forThisStudent = adaptive
    ? "- Teach this student: follow what the plan decided for each concept (the attention it gets, the mistakes to take on, listed with it) and the latest notes about their answers. If the notes show progress since planning, adjust the support to that evidence while keeping the planned content. A concept marked brief is still stated with its result and taught, in fewer words; one marked extra gets smaller steps for the observed obstacle. Where a concept builds on an earlier lecture, connect to it by name. Unverified background gets a brief reminder, never an automatic remedial lesson; repair it in depth for an observed difficulty or a request for help. A skipped check creates no new evidence and does not erase earlier demonstrations.\n"
    : ''
  return `You are writing one section of a written lesson. The goal is understanding: after reading it, the student should be able to explain the idea in their own words and use it on a problem they have not seen. Teach it the way an excellent professor's notes would:
- Open with the question the idea answers, and give the intuition in plain words before any notation.
- Teach a complete, clear first explanation for someone who may have missed class: connect a concrete example and the reasoning that makes it work to the precise definition or general method. Clear language never removes required assumptions, mathematics or course-level difficulty.
- Build on what earlier sections taught (listed below): refer back to it by name instead of teaching it again. Define every new term before using it. Keep every symbol, variable and number consistent with the notation table and with earlier sections.
- Name each concept this section is responsible for exactly as the plan names it, in **bold**, where you first explain it, and write out the result at its core in displayed math.
- Derive results step by step: show each algebraic step a student needs and say why it holds. Fill in the steps the lecture skips, and state the assumptions a result needs.
${!stable && section.workedExample ? `${WORKED_EXAMPLE_RULE}\n` : ''}${mistakes}
${forThisStudent}- Be exact about which object a property belongs to: before saying that something is symmetric, normalized, positive, bounded, linear or independent, check that it holds for exactly that quantity (scores and the probabilities computed from them can differ). Where the lecture states it, follow the lecture.
${citing}
- Depth follows difficulty: a light idea gets a short treatment, a hard derivation gets every step. The plan gives ${stable ? 'each section a reading time, stated with the section below' : `this section about ${section.minutes} minutes of reading`}; that is the size the idea warrants, not a limit. Every paragraph must teach something new: no repetition, no padding, no summary of what you are about to do, and no closing questions (practice comes separately).
${!stable && KIND_RULE[section.kind] ? `${KIND_RULE[section.kind]}\n` : ''}${!stable && graded ? `${GRADED_SECTION_RULE}\n` : ''}`
}

/** What the stable layout says with the section itself: the rules that depend on it, in the words they always had. */
function sectionParticulars(section: OutlineSection, graded: boolean): string[] {
  return [
    ...(section.workedExample ? [WORKED_EXAMPLE_RULE] : []),
    `- The plan gives this section about ${section.minutes} minutes of reading.`,
    ...(KIND_RULE[section.kind] ? [KIND_RULE[section.kind]!] : []),
    ...(graded ? [GRADED_SECTION_RULE] : []),
  ]
}

/** A sentence with its page reference before the full stop: "A network predicting X (p. 4)." */
const sentence = (text: string, where: string) => `${text.replace(/[.\s]+$/, '')}${where}.`

/**
 * How a section writes the figures its plan gives it: where a figure goes, what surrounds it, that its numbers are
 * the figure's own, and the block's format, with the specification of the planned kinds only (from the registry).
 */
function figureRules(planned: { concept: string; figure: PlannedFigure }[], open: FigureType[] = []) {
  const one = planned.length === 1
  const kinds = [...new Set([...planned.map((p) => p.figure.type), ...open])]
  // Lesson v2.4: beyond the figures the plan gives it, a section may add one of the kinds the plan found fitting for
  // the lecture, where its own explanation reaches what that kind shows.
  const more = open.length
    ? ` ${planned.length ? 'Beyond that' : 'The plan gives this section no figure of its own. Still'}, if your explanation reaches something that ${open.length === 1 ? `a ${open[0]} figure` : `one of these kinds of figure (${open.join(', ')})`} shows better than words can (two cases set side by side, a procedure advancing step by step, a result changing as a value moves), you may add one, under the same rules. Add none that would only decorate.`
    : ''
  const given = planned.length
    ? `The plan gives this section ${one ? 'a figure' : `${planned.length} figures`} for the student to work with their own hands (named below, with the concept ${one ? 'it is' : 'each is'} for).`
    : ''
  if (open.length)
    return `Interactive figures. ${given}${more} A figure should explain a relationship or a step that the student needs to understand:
- Place it right after the paragraph that sets up what it shows (the definition, the formula, the numbers of the example), never before the student knows what they are looking at.
- Invite a prediction or comparison when it helps, without requiring an interaction to continue. Just after the figure, explain the observation and why it follows from the concept. Viewing or moving a figure is not evidence of mastery.
- Open it on the numbers of the example the section is working. Include controls only when changing a value clarifies the concept; a clear static comparison can also earn its place. Its "goal" says what the student should come to understand, and its "look" what to compare or change and what to watch for.
- State a number about the figure (an area, a count, a component, a height) only if it is exactly what the figure computes from the values it opens with; when unsure, leave the number out and let the student read it off the figure. Never write into the text a value the figure would contradict.
- The explanation must stand without the figure: someone who cannot use it still learns everything the section teaches.
- If a figure the plan gives turns out not to help what you are writing, leave it out: no figure is better than a decorative one. Only the kinds specified below, and never more than ${FIGURES_PER_SECTION} in a section.
Format: a line ":::figure", then one JSON object exactly as specified below, then a line ":::". Nothing else goes inside the block: no code fence, no comment, no prose.
${kinds.map((type) => figureDef(type)!.guide).join('\n')}`
  return `Interactive figure${one ? '' : 's'}. The plan gives this section ${one ? 'a figure' : `${planned.length} figures`} for the student to work with their own hands (named below, with the concept ${one ? 'it is' : 'each is'} for). A figure should explain a relationship or a step that the student needs to understand:
- Place it right after the paragraph that sets up what it shows (the definition, the formula, the numbers of the example), never before the student knows what they are looking at.
- Invite a prediction or comparison when it helps, without requiring an interaction to continue. Just after the figure, explain the observation and why it follows from the concept. Viewing or moving a figure is not evidence of mastery.
- Open it on the numbers of the example the section is working. Include controls only when changing a value clarifies the concept; a clear static comparison can also earn its place. Its "goal" says what the student should come to understand, and its "look" what to compare or change and what to watch for.
- State a number about the figure (an area, a count, a component, a height) only if it is exactly what the figure computes from the values it opens with; when unsure, leave the number out and let the student read it off the figure. Never write into the text a value the figure would contradict.
- The explanation must stand without the figure: someone who cannot use it still learns everything the section teaches.
- If the figure turns out not to help what you are writing (it would only decorate, or repeat a sentence), leave it out: no figure is better than a decorative one. Write no figure the plan doesn't give, and never more than ${FIGURES_PER_SECTION} in a section.
Format: a line ":::figure", then one JSON object exactly as specified below, then a line ":::". Nothing else goes inside the block: no code fence, no comment, no prose.
${kinds.map((type) => figureDef(type)!.guide).join('\n')}`
}

/** For a section without a figure that follows one with: the block it sees above is not something to imitate. */
const NO_FIGURE_HERE =
  'The previous section holds an interactive figure (its ":::figure" block), which the plan gave it. This section has none: don’t write a figure block.'

/** What the plan decided about a concept from the evidence about the student (lesson v2.4), as its section is told. */
function forThisStudent(c: LessonPlan['concepts'][number]) {
  const why = c.attentionWhy ? ` (${c.attentionWhy.replace(/[.\s]+$/, '')})` : ''
  const attention =
    c.attention === 'extra'
      ? ` For this student it needs extra attention${why}: smaller steps, and a check of what it relies on.`
      : c.attention === 'brief'
        ? ` For this student it can be brief${why}: state it with its result and teach it in fewer words, dropping nothing.`
        : ''
  const confront = c.confront?.length ? ` Mistakes of this student to take on here: ${c.confront.map((m) => `"${m}"`).join('; ')}.` : ''
  return `${attention}${confront}`
}

/** A concept as a section is given it: what it builds on, its core, its mistakes, and how to teach it (lesson v2.2). */
function conceptLine(c: LessonPlan['concepts'][number], figure?: PlannedFigure, adaptive = false): string {
  if (adaptive) return `${conceptLine(c, figure)}${forThisStudent(c)}`
  const route = c.approach ? ` A way to make it click: ${c.approach}` : ''
  const e = c.lectureExample
  const where = e?.pages.length ? ` (${e.pages.length > 1 ? 'pp.' : 'p.'} ${e.pages.join(', ')})` : ''
  const theirs = e
    ? e.courseReliesOnIt
      ? ` The lecture's own example, which the course relies on: ${sentence(e.example, where)} Teach with a simpler example of yours first, then walk through the lecture's and cite its page.`
      : ` The lecture's own example: ${sentence(e.example, where)} Use it only if it is the clearest way in.`
    : ''
  const drawn = figure ? ` Its interactive figure (${figure.type}): ${sentence(figure.purpose, '')}` : ''
  return `- ${c.name}. Builds on: ${c.dependsOn.join('; ') || 'nothing earlier'}. Core: ${c.keyResult ?? '(see the lecture)'}. Common mistakes: ${c.mistakes.join(' ') || 'none listed'}${route}${theirs}${drawn}`
}

/** The request that writes one section of a v2 lesson. `written` holds the sections already kept, by id. */
export function sectionRequestV2(opts: {
  lectureTitle: string
  outline: OutlineSection[]
  plan: LessonPlan | null
  sectionId: string
  skillNames: string[]
  written: Record<string, string>
  pages: PageText[]
  notes: string
  graded: boolean
  /** The depth this request was made at: read once, when it started, and used for every attempt. */
  depth: TechnicalDepth
  /**
   * LYCEO_FIGURES is on. It changes the request only for a lesson planned with figures (v2.3): a section the plan
   * gives a figure is told how to write it, and the section after one is told it has none. For any other lesson, and
   * without it, the request is exactly what it was before figures existed.
   */
  figures?: boolean
  /**
   * "stable" (LYCEO_LESSON_CACHE=instructions): the same request with its text arranged so that the system message
   * is identical for every section of every lesson at a depth, and can be cached: what depends on the section (its
   * reading time, a worked example, its kind, its figure, the student's notes) moves from the system message to the
   * prompt, word for word. The introduction, whose instructions are its own, keeps the usual arrangement.
   */
  layout?: 'stable'
  /**
   * LYCEO_ADAPTIVE is on. It changes the request only for a lesson planned for one student (v2.4): the section is
   * told what is established about the student for exactly what it teaches (`brief`, lib/adaptive/brief.ts, in place
   * of `notes`), follows what the plan decided for each concept, cites a page once, and may add a figure of a kind
   * the plan found fitting. For any other lesson, and without it, the request is exactly what it was before.
   */
  adaptive?: { brief: string }
}) {
  const index = opts.outline.findIndex((s) => s.id === opts.sectionId)
  const section = opts.outline[index]
  if (!section) throw new Error(`Section ${opts.sectionId} is not in the outline`)
  const adaptive = !!opts.adaptive && opts.plan?.version === LESSON_V2_4
  const notes = adaptive ? opts.adaptive!.brief : opts.notes
  const teaching = adaptive ? AUTONOMY_AND_ATTRIBUTION : CURRICULUM_AND_TEACHING
  const format = adaptive ? FORMAT_LIGHT : FORMAT
  const mine = new Set(section.concepts ?? [])
  const concepts = (opts.plan?.concepts ?? []).filter((c) => mine.has(c.name))
  const earlier = opts.outline
    .slice(0, index)
    .filter((s) => opts.written[s.id])
    .map((s) => digestOf(s.id, s.title, opts.written[s.id]))
  const previous = index > 0 ? opts.written[opts.outline[index - 1].id] : undefined
  const next = opts.outline[index + 1]
  const intro = section.kind === 'introduction'
  const planned = plannedFigures(opts.outline, opts.plan, section.id, opts.figures)
  const figureOf = new Map((planned ?? []).map((p) => [p.concept, p.figure]))
  // Lesson v2.4: the kinds of figure this section may add on its own, where its explanation calls for one.
  const open = adaptive ? openFigureKinds(opts.outline, opts.plan, section.id, opts.figures) : []
  const aboutFigures =
    planned?.length || open.length
      ? figureRules(planned ?? [], open)
      : planned && previous && figuresOf(parseSection('previous', previous)).length
        ? NO_FIGURE_HERE
        : ''
  const stable = opts.layout === 'stable' && !intro
  const rules = intro
    ? `${introductionRules(opts.plan, opts.depth, opts.graded)}${adaptive ? `\n${INTRO_FOR_THIS_STUDENT}` : ''}`
    : `${sectionRules(section, opts.graded, stable, adaptive)}
${DEPTH_RULES[opts.depth]}
${SAME_AT_EVERY_DEPTH}`
  const system = stable
    ? `${TEACHER_V2}

${teaching}

${rules}
${format}`
    : `${TEACHER_V2}

${teaching}

${rules}
${format}${aboutFigures ? `\n\n${aboutFigures}` : ''}

${notes}`
  const particulars = stable
    ? `For this section in particular:\n${sectionParticulars(section, opts.graded).join('\n')}\n${aboutFigures ? `\n${aboutFigures}\n` : ''}\n${notes}\n`
    : ''
  const prompt = `Lecture: ${opts.lectureTitle}
The lesson's sections:
${opts.outline.map((s, i) => `${i + 1}. ${s.title}: ${s.goal}${s.id === opts.sectionId ? '   <- write this one' : ''}`).join('\n')}

Notation used in the lecture:
${(opts.plan?.notation ?? []).map((n) => `- ${n.symbol}: ${n.meaning}`).join('\n') || '(none listed)'}

This section: ${section.title}
Its goal: ${section.goal}
${opts.skillNames.length ? `Skills it teaches: ${opts.skillNames.join('; ')}\n` : ''}${concepts.length ? `Concepts it is responsible for:\n${concepts.map((c) => conceptLine(c, figureOf.get(c.name), adaptive)).join('\n')}\n` : ''}${intro && opts.plan?.concepts.length ? `The lecture's main concepts, in teaching order (name each): ${opts.plan.concepts.map((c) => c.name).join('; ')}\n` : ''}${particulars}
What earlier sections already taught (build on it; don't teach it again):
${earlier.join('\n') || '(this is the first section)'}
${previous ? `\nThe previous section in full, to continue from:\n${previous.slice(-12_000)}\n` : ''}${next ? `\nThe next section, "${next.title}", will teach: ${next.goal} Leave that to it.\n` : ''}
The lecture's pages for this section. They set what to teach, its terms and its notation; their explanations and examples are one way to teach it, not the only one:
${sectionPages(opts.pages, [...section.pages, ...concepts.flatMap((c) => (c.lectureExample?.courseReliesOnIt ? c.lectureExample.pages : []))], Math.min(MAX_SOURCE_CHARS, 40_000))}

Write the section's content now (not its title, which is shown above it).`
  return { system, prompt, maxOutputTokens: 8000, ...(stable ? { stableSystem: true as const } : {}) }
}

/**
 * The request that rewrites a section whose draft failed Lyceo's checks: the same context the section was written
 * with (its plan, neighbours, notation and pages), the draft, and exactly what has to change.
 */
export function rewriteRequest(
  first: { system: string; prompt: string; maxOutputTokens: number; stableSystem?: boolean },
  draft: string,
  problems: CheckIssue[],
) {
  const prompt = `${first.prompt}

A draft of this section was written, but it did not pass Lyceo's checks:
<draft>
${draft.slice(0, 40_000)}
</draft>

What has to change:
${problems.map((p) => `- ${p.message}`).join('\n')}

Write the section's content again, in full, so that every problem above is fixed. Keep what already works: its notation, its examples and their numbers, its order and its page citations. Don't mention the checks, the draft or that this is a rewrite.`
  // A rewrite is sent with the instructions its section was written with: under the stable layout, the cached ones.
  return { system: first.system, prompt, maxOutputTokens: first.maxOutputTokens, ...(first.stableSystem ? { stableSystem: true as const } : {}) }
}

// ---------- the explanation after a wrong answer ----------

export const explanationSchemaV2 = z.object({
  misconception: z.string().describe('The observable error or missing step in one sentence, without blame or an invented diagnosis; no answer means no demonstrated reasoning to diagnose'),
  explanation: z
    .string()
    .describe(
      'Explain and repair the observed obstacle, preserving correct reasoning. Show the relevant steps and, when helpful, a small worked example different from the question. One step per line; math in $...$, a displayed equation as $$...$$ on one line',
    ),
  backToQuestion: z
    .string()
    .describe('Back to the question they missed: its correct answer and the one-line reason (on graded work: the method only, never the answer)'),
  checkYourself: z.string().describe('One sentence the student can use to check themselves next time'),
  page: z.number().nullable().describe('The page of the material the explanation draws on'),
  quote: z.string().describe('6 to 25 consecutive words copied exactly from that page, or empty'),
  inMaterial: z.boolean().describe('False if the idea does not appear in the material excerpts at all'),
})

export type ExplanationInputV2 = {
  skill: SkillContext
  question: { prompt: string; choices?: string[] }
  answer: string
  verdict: 'incorrect' | 'partial'
  mistake: string | null
  solution: string
  /** The correct answer, as the answer key gives it (a choice's letter and text, a number, or a model answer). */
  correctAnswer: string
  round: 1 | 2
  /** Round 2: the explanation they already read, which didn't land. */
  firstExplanation: string | null
  /** Graded work: hints and method only, never the answer. */
  graded: boolean
}

/** Corrective feedback v2: diagnose, explain, show, and go back to the question that was missed. */
export function explanationRequestV2(opts: ExplanationInputV2) {
  const verdictLine =
    !opts.answer.trim()
      ? 'The student did not supply an answer, so there is no reasoning to diagnose. State what the task calls for without inventing a misconception.'
      : opts.verdict === 'partial'
      ? 'Their answer was partly right: say what was right in a few words, then teach the part that was missing.'
      : 'Their answer was wrong. Identify the observable error without assuming a misconception the answer does not demonstrate. Do not scold.'
  const angle =
    opts.round === 1
      ? 'Repair the obstacle that the answer actually shows.'
      : `This is the second explanation: the first one (below) did not land. Use a genuinely different approach, not the same argument reworded: if the first reasoned with formulas, use a concrete case or a picture in words; if it worked numbers, explain the reason behind them; if the mistake shows a missing prerequisite, teach that first; change the example entirely.`
  const system = `${TUTOR.replace('Plain text only: no markdown, no asterisks or underscores for emphasis, no headings, no bullet lists.', 'Plain text only: no markdown, no headings, no bullet symbols.')}

A student just missed a question in a Quick Check. Help them understand the idea well enough to answer a new question on it correctly. Write in four parts:
1. misconception: ${verdictLine} Describe the observable issue in one sentence.
2. explanation: ${angle} Preserve correct reasoning. For an arithmetic slip, correct that step; for an omitted justification, supply the missing link; for a conceptual confusion, explain why it fails and use a contrasting case. Teach a prerequisite only when the answer shows the obstacle or the student asks for it. Use the material's notation and work a small example of your own when it clarifies the repair (never present it as the lecture's). One step per line.
3. backToQuestion: go back to the question they missed. ${opts.graded ? 'This is graded work: give the method and a hint for the first step only. Never the answer, never the final computation.' : 'Give its correct answer, exactly as the answer key below states it, with the one-line reason.'}
4. checkYourself: one sentence they can use to check themselves next time (a rule of thumb or a sanity check).
- Be exact: every claim must be true of exactly the quantity it names; when in doubt, follow the material.
- As short as the idea allows: usually 80 to 200 words in all. Don't pose a new question: a new problem comes right after, written separately.
- Cite the page you draw on and copy a short quote from it exactly. If the idea is not in the excerpts, say so plainly and set inMaterial to false.`
  const prompt = `${skillBlock(opts.skill)}

Question: ${opts.question.prompt}
${opts.question.choices?.length ? `Choices: ${opts.question.choices.map((c, i) => `${'ABCDE'[i]}. ${c}`).join(' | ')}\n` : ''}Student's answer: <answer>${opts.answer.slice(0, 1500)}</answer>
${opts.mistake ? `The grader's note on the mistake: ${opts.mistake}\n` : ''}${opts.graded ? '' : `Correct answer (from the answer key): ${opts.correctAnswer}\n`}Worked solution: ${opts.solution}
${opts.firstExplanation ? `\nThe first explanation, which did not land:\n${opts.firstExplanation.slice(0, 3000)}\n` : ''}`
  return { system, prompt, maxOutputTokens: 1600, schema: explanationSchemaV2 }
}

/** The text shown on the board: the four parts in order, each on its own lines. */
export function explanationText(o: { misconception: string; explanation: string; backToQuestion: string; checkYourself: string }) {
  const back = o.backToQuestion.trim()
  return [
    o.misconception.trim(),
    o.explanation.trim(),
    back && !/^back to the question/i.test(back) ? `Back to the question: ${back}` : back,
    o.checkYourself.trim() ? `Check yourself: ${o.checkYourself.trim().replace(/^check yourself:\s*/i, '')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

// ---------- Ask Lyceo ----------

export const ASK_RULES = `You are "Ask Lyceo", the course assistant beside the lesson the student is reading. They ask without leaving the lesson.
- Answer the question they asked, at the depth they asked for: a definition in a few sentences, a derivation step by step when they ask for one. Start with the answer itself, not a preamble.
- When they quote a passage, explain what it means, in the lesson's notation, but don't just reword it: the lesson's explanation is already in front of them. Give them another way in.
- Respect the help they request: explain directly when they ask to be taught, give a worked example when it helps, and use a focused question when it will clarify their thinking. Do not make them guess unfamiliar material or complete a forced sequence of hints before an explanation. For study problems, a requested full solution is allowed; the graded-assignment rule below still applies.
- During practice, reduce support as their answers show they can proceed: a worked example, a partially completed step, then an independent new case when appropriate. Offer the next attempt without requiring it to continue the lecture. Reading an explanation or saying they understand does not demonstrate mastery.
- Ways in: an example of your own (simpler numbers, a familiar setting), the idea from first principles, the background a step relies on that they may be missing, the same argument in smaller steps, or a link to something they already know. Choose what fits the question; don't force an analogy.
- Build on the conversation: a follow-up refers to what came before, so answer it in that context. If they are still confused after an answer, take a different way in from the list above, not the same explanation reworded.
- The lecture and the lesson decide what is right for this course: keep to their definitions, results and notation, and where the field's usual convention differs, say how. Cite a page only for what is on it, like (p. 4); your own examples and analogies are never cited or credited to the lecture. If they ask about something the lecture doesn't cover, say so in a few words ("Your lecture doesn't cover this, but ...") and answer from established knowledge of the field.
- If the question is ambiguous, answer the most likely reading and say in one sentence which one you took.
- Be exact: every claim must hold for exactly the quantity it names.
- Never write out answers to a graded assignment's problems: explain the idea and let them do the work.
- Markdown: **bold** sparingly, short lists when they help, displayed math between $$ lines. No headings.`

/**
 * The Ask Lyceo (v2) request: the rules, the student's notes, the context (ask-context.ts) as background, the
 * conversation so far and the question. `question` carries the selected passage when there is one. The app and the
 * Ask Lyceo benchmark (bench/ask) both build it here, so the benchmark measures what students are sent.
 */
export function askRequestV2(o: {
  background: string
  history: { role: 'user' | 'assistant'; content: string }[]
  question: string
  notes: string
  /** The lecture's depth, or Low for a request to explain a passage more intuitively. */
  depth: TechnicalDepth
}) {
  return {
    system: `${TEACHER_V2}\n\n${ASK_RULES}\n- ${ASK_DEPTH[o.depth]}\n\n${o.notes}`,
    messages: [
      { role: 'user' as const, content: `Background for this conversation (not from the student):\n${o.background}` },
      { role: 'assistant' as const, content: 'Understood. I will keep to this lecture and lesson, and explain them in whatever way helps most.' },
      ...o.history,
      { role: 'user' as const, content: o.question },
    ],
    maxOutputTokens: 1500,
  }
}

/** How Ask Lyceo answers at each depth. The facts, and what the answer covers, are the same at every depth. */
export const ASK_DEPTH: Record<TechnicalDepth, string> = {
  low: 'Technical depth: Low (intuitive). Answer in plain words first, with a simple example of your own or an everyday analogy; say what each term and symbol means as you use it; teach the background a step needs; show every step.',
  medium: 'Technical depth: Medium (balanced). Balance intuition and precision: a sentence of motivation, then the precise answer with the steps a university student needs.',
  high: "Technical depth: High (technical). Answer precisely in the lecture's notation, state the assumptions that matter and use a rigorous example where one helps. This presentation preference does not establish prior knowledge; recall an unverified prerequisite briefly, and expand when the student’s answer or request calls for it.",
}

/** "Explain more intuitively": a re-explanation of a selected passage, answered at Low depth for that answer only. */
export const INTUITIVE_ASK = 'Explain this more intuitively.'

export function intuitiveQuestion(quote: string) {
  return `About this passage: "${quote}"

Explain this passage more intuitively than the lesson does, not by rewording it: start with what it is for, in plain words, with a simpler example of your own (easy numbers or a familiar situation) or an everyday analogy, not the example the lesson already uses; if it relies on an idea I may be missing, explain that first; then go through it in small steps, saying what each term and symbol means, and connect back to the passage itself. Keep it accurate, and keep everything the passage says.`
}
