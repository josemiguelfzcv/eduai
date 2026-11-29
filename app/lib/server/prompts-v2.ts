import 'server-only'
import { z } from 'zod'
import type { PageText } from '../skill-map'
import type { TechnicalDepth } from '../depth'
import type { CheckIssue, Orientation, PlanConcept, PlannedConcept } from '../lesson-checks'
import { parseSection, type Block, type OutlineSection, type SectionKind } from '../written-lesson'
import { FORMAT, MAX_SOURCE_CHARS, outlineSchema, pagesForPrompt, sectionPages, skillBlock, TEACHER, TUTOR, type OutlineSkill, type SkillContext } from './prompts'

// Lesson v2: the teaching the benchmark found best (its architecture C: a plan of concepts, prerequisites, notation
// and common mistakes; each section written with that plan, a digest of what earlier sections taught and the whole
// previous section), with the benchmark's failures addressed: concepts named where they are taught, intuition before
// notation, examples checked, the lecture kept apart from what Lyceo adds, depth that follows difficulty, and
// properties stated of the exact object they hold for. Used when LYCEO_AI_ROUTING=v2; lesson v1 stays as it was.

export const LESSON_V2 = 'lesson-v2'
/** Lesson v2 with an orientation in the plan and an introduction section first (Teaching Experience, phase 2). */
export const LESSON_V2_1 = 'lesson-v2.1'

// ---------- the plan ----------

const conceptSchema = z.object({
  name: z.string().describe('The idea, named the way a syllabus would name it, 2 to 8 words'),
  dependsOn: z.array(z.string()).describe('Earlier concepts of this lecture (their exact names), or prior knowledge it assumes'),
  keyResult: z.string().describe('The definition or result at its core, in the lecture’s own notation (LaTeX in $...$)'),
  mistakes: z.array(z.string()).describe('The mistakes students most often make with it, one sentence each'),
})

const orientationSchema = z.object({
  problem: z.string().describe('The problem or question this lecture is about, in plain words a newcomer understands'),
  whyItMatters: z.string().describe('Why it matters: where it is used, or what goes wrong without it, as the lecture supports'),
  prerequisites: z.array(z.string()).describe('What the student needs to know already, each in plain words'),
  roadmap: z.string().describe('How the main concepts connect, in teaching order, naming each by its exact concept name'),
  outcomes: z.array(z.string()).describe('What the student will be able to explain or do by the end, each starting with a verb'),
  hook: z
    .string()
    .describe('A concrete example, motivating problem, analogy or application the lecture uses or supports; empty if none fits'),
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

export type LessonPlan = {
  version: typeof LESSON_V2 | typeof LESSON_V2_1
  concepts: (PlanConcept & PlannedConcept & { mistakes: string[] })[]
  notation: { symbol: string; meaning: string }[]
  /** Lesson v2.1: what the introduction establishes. Absent from lessons planned before. */
  orientation?: Orientation
}

/** The request that plans a lecture's lesson (v2). Its output is read by readPlan. */
export function planRequest(opts: {
  courseName: string | null | undefined
  lectureTitle: string
  skills: OutlineSkill[]
  pages: PageText[]
  graded: boolean
}) {
  const skillList = opts.skills
    .map((s) => `- id ${s.id}: ${s.name}${s.objective ? `. Goal: ${s.objective}` : ''}${s.pages.length ? ` (pages ${s.pages.join(', ')})` : ''}`)
    .join('\n')
  const system = `${TEACHER}

Plan a written lesson that teaches this lecture so the student understands it, not only reads it. Study the lecture first, then plan:
- concepts: the ideas the student must understand, in teaching order. For each: its name as a syllabus would name it, what it depends on (earlier concepts by their exact names, or prior knowledge the lecture assumes), the definition or result at its core in the lecture's notation, and the mistakes students most often make with it.
- notation: every symbol the lecture uses and what it means there, exactly as the lecture writes it.
- orientation: what a professor would establish before teaching anything: the problem the lecture solves, in plain words; why it matters; what the student needs to know already; how the main concepts connect (by their exact names, in teaching order); what the student will be able to explain or do by the end; a concrete example, motivating problem, analogy or application to open with, from the lecture or supported by it; and the pages all this draws on. Only what the lecture supports.
- sections: between 4 and 9, in teaching order. The first is the introduction (kind "introduction"): it orients the student using the orientation, teaches no concept formally (no concepts of its own), and takes 3 to 5 minutes. After it, each section is responsible for one or two concepts (their exact names) and comes after every concept they depend on. Give the lecture pages it draws on, whether it must work an example with concrete numbers, and its reading time: about 3 minutes for a light idea, up to 12 for a hard derivation. After the introduction come the foundations the lecture assumes, if any; end with a short section that ties the ideas together.
Every concept is taught by exactly one section, and every skill below by at least one. Only plan what the material supports.${opts.graded ? '\nThis material is a graded assignment: plan lessons on the ideas it practices; never on solving its problems.' : ''}`
  const prompt = `Course: ${opts.courseName ?? 'Course'}
Lecture: ${opts.lectureTitle}

Skills mapped in this lecture:
${skillList || '(none)'}

The lecture:
${pagesForPrompt(opts.pages)}`
  return { system, prompt, maxOutputTokens: 6000, schema: planSchema }
}

const clean = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

/**
 * The plan as Lyceo keeps it: the outline (cleaned as lesson v1 cleans it, with each section's concepts and whether it
 * works an example) and the rest of the plan. Concept names a section gives that the plan doesn't define are dropped.
 */
export function readPlan(
  raw: z.infer<typeof planSchema>,
  outline: OutlineSection[],
): { outline: OutlineSection[]; plan: LessonPlan } {
  const concepts = (raw.concepts ?? [])
    .map((c) => ({
      name: clean(c.name, 120),
      dependsOn: (c.dependsOn ?? []).map((d) => clean(d, 120)).filter(Boolean).slice(0, 8),
      keyResult: clean(c.keyResult, 600) || null,
      mistakes: (c.mistakes ?? []).map((m) => clean(m, 300)).filter(Boolean).slice(0, 4),
    }))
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
    pages: [...new Set((o?.pages ?? []).map(Number).filter((n) => Number.isInteger(n)))].slice(0, 8),
  }
  return { outline: sections, plan: { version: LESSON_V2_1, concepts, notation, orientation } }
}

/**
 * Makes the lesson open with its introduction: the planner's, moved first if it put it elsewhere, or one made from
 * the orientation if it planned none. The sections are numbered again (s1 is always the introduction). Pages the
 * material doesn't have are dropped from the orientation.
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
  return { outline: sections, plan: { ...plan, ...(orientation ? { orientation } : {}) } }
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

// ---------- a section ----------

/** What an earlier section taught, read from its own text: its boxes and its first displayed equations. */
export function digestOf(sectionId: string, title: string, text: string) {
  const blocks = parseSection(sectionId, text)
  const named = (kind: string) => blocks.flatMap((b: Block) => (b.type === 'box' && b.kind === kind && b.title ? [b.title] : []))
  const equations: string[] = []
  const walk = (list: Block[]) => {
    for (const b of list) {
      if (b.type === 'math' && equations.length < 3) equations.push(b.tex.replace(/\s+/g, ' ').slice(0, 160))
      if (b.type === 'box') walk(b.blocks)
    }
  }
  walk(blocks)
  const bold = [...text.matchAll(/\*\*([^*\n]{2,60})\*\*/g)].map((m) => m[1]).slice(0, 8)
  const parts = [
    bold.length ? `introduced ${bold.join('; ')}` : '',
    named('definition').length ? `defined ${named('definition').join('; ')}` : '',
    named('theorem').length ? `stated ${named('theorem').join('; ')}` : '',
    named('example').length ? `worked ${named('example').join('; ')}` : '',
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
  low: `Technical depth: Low (intuitive). The student is meeting this material for the first time.
- Start from motivation and intuition: what the idea is for, through a concrete example or an everyday analogy, before any definition.
- Explain each unfamiliar term in plain words before relying on it, and say what every symbol stands for the first time it appears.
- Bring the mathematics in progressively: the idea in words, then a small case with numbers, then the general formula. Show every intermediate step of a derivation, with a short reason for each.
- Tie each abstract definition back to the example.`,
  medium: `Technical depth: Medium (balanced). The student has some familiarity with the area.
- Balance intuition, formal statements and applications: motivate each definition in a sentence or two, then state it precisely.
- Include the worked examples and the essential derivations, with the steps a university student needs.
- Keep university-level rigor: precise statements, and the assumptions where they matter.`,
  high: `Technical depth: High (technical). The student is comfortable with the foundations.
- Lead with precise, formal definitions and statements in the lecture's notation; keep the motivation to a sentence or two.
- Include the relevant derivations in full, stating the assumptions each step uses.
- Discuss assumptions, limitations and theoretical implications, and connections to more advanced results where the lecture supports them (say when you go beyond it).
- Use precise disciplinary terminology without re-explaining standard background, but don't skip steps that aren't standard.`,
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
  'Whatever the depth, the section teaches the same concepts, results and formulas, with the same accuracy and the same worked examples: depth changes the path to understanding, never what is examinable. Low never drops mathematics a student needs for an exam; High never drops the brief orientation that says what the section is for.'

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
${o.hook ? `- An opening example or application: ${o.hook}\n` : ''}- Pages: ${o.pages.length ? o.pages.join(', ') : '(see the pages below)'}`
    : ''
  return `You are writing the introduction of a written lesson: the professor's opening, before any technical content. After reading it, the student should know what they are about to learn, why it matters, what problem it solves, what they need to know already, how the lecture's main ideas fit together, and what they will be able to do by the end.
- Make it read as natural prose, like a knowledgeable professor orienting a student: no heading for each of those points, and no list of goals unless it genuinely helps.
- Open with something concrete: the example, motivating problem, analogy or application below, or one the lecture supports.
- Introduce a technical term only once the student can see what it is for. No definitions or theorems here, and no formulas beyond, at most, one that frames the whole lecture: those belong to the sections that follow.
- Name each of the lecture's main concepts, by the names below, as you show how they connect, so the student has the map before the journey.
- Stay with what the lecture supports, and cite its pages, like (p. 3). Don't invent claims, numbers or sources.
- ${INTRO_DEPTH[depth]}
${graded ? '- This material is a graded assignment: orient them to the ideas it practices, never to its answers.\n' : ''}
${brief}`
}

function sectionRules(section: OutlineSection, graded: boolean) {
  return `You are writing one section of a written lesson. The goal is understanding: after reading it, the student should be able to explain the idea in their own words and use it on a problem they have not seen. Teach it the way an excellent professor's notes would:
- Open with the question the idea answers, and give the intuition in plain words before any notation.
- Build on what earlier sections taught (listed below): refer back to it by name instead of teaching it again. Define every new term before using it. Keep every symbol, variable and number consistent with the notation table and with earlier sections.
- Name each concept this section is responsible for exactly as the plan names it, in **bold**, where you first explain it, and write out the result at its core in displayed math.
- Derive results step by step: show each algebraic step a student needs and say why it holds. Fill in the steps the lecture skips, and state the assumptions a result needs.
${section.workedExample ? '- Work an example with concrete numbers through to the end in a :::example box, then check the answer (units, a special case, or whether it is plausible). Where an earlier section set up numbers, continue with them.\n' : ''}- Take on the mistakes students most often make with this idea, and those this student has made (in the notes): show why the wrong reasoning fails, in a :::note box.
- Be exact about which object a property belongs to: before saying that something is symmetric, normalized, positive, bounded, linear or independent, check that it holds for exactly that quantity (scores and the probabilities computed from them can differ). Where the lecture states it, follow the lecture.
- Stay faithful to the lecture and cite its pages, like (p. 12). Keep what you add apart from what the lecture says: an intuition, an example or a step it doesn't give is introduced as yours ("Beyond the slides, ...").
- Depth follows difficulty: a light idea gets a short treatment, a hard derivation gets every step. The plan gives this section about ${section.minutes} minutes of reading; that is the size the idea warrants, not a limit. Every paragraph must teach something new: no repetition, no padding, no summary of what you are about to do, and no closing questions (practice comes separately).
${KIND_RULE[section.kind] ? `${KIND_RULE[section.kind]}\n` : ''}${graded ? '- This material is a graded assignment: teach the ideas with your own examples, and never solve or restate its problems.\n' : ''}`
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
}) {
  const index = opts.outline.findIndex((s) => s.id === opts.sectionId)
  const section = opts.outline[index]
  if (!section) throw new Error(`Section ${opts.sectionId} is not in the outline`)
  const mine = new Set(section.concepts ?? [])
  const concepts = (opts.plan?.concepts ?? []).filter((c) => mine.has(c.name))
  const earlier = opts.outline
    .slice(0, index)
    .filter((s) => opts.written[s.id])
    .map((s) => digestOf(s.id, s.title, opts.written[s.id]))
  const previous = index > 0 ? opts.written[opts.outline[index - 1].id] : undefined
  const next = opts.outline[index + 1]
  const intro = section.kind === 'introduction'
  const rules = intro
    ? introductionRules(opts.plan, opts.depth, opts.graded)
    : `${sectionRules(section, opts.graded)}
${DEPTH_RULES[opts.depth]}
${SAME_AT_EVERY_DEPTH}`
  const system = `${TEACHER}

${rules}
${FORMAT}

${opts.notes}`
  const prompt = `Lecture: ${opts.lectureTitle}
The lesson's sections:
${opts.outline.map((s, i) => `${i + 1}. ${s.title}: ${s.goal}${s.id === opts.sectionId ? '   <- write this one' : ''}`).join('\n')}

Notation used in the lecture:
${(opts.plan?.notation ?? []).map((n) => `- ${n.symbol}: ${n.meaning}`).join('\n') || '(none listed)'}

This section: ${section.title}
Its goal: ${section.goal}
${opts.skillNames.length ? `Skills it teaches: ${opts.skillNames.join('; ')}\n` : ''}${concepts.length ? `Concepts it is responsible for:\n${concepts.map((c) => `- ${c.name}. Builds on: ${c.dependsOn.join('; ') || 'nothing earlier'}. Core: ${c.keyResult ?? '(see the lecture)'}. Common mistakes: ${c.mistakes.join(' ') || 'none listed'}`).join('\n')}\n` : ''}${intro && opts.plan?.concepts.length ? `The lecture's main concepts, in teaching order (name each): ${opts.plan.concepts.map((c) => c.name).join('; ')}\n` : ''}
What earlier sections already taught (build on it; don't teach it again):
${earlier.join('\n') || '(this is the first section)'}
${previous ? `\nThe previous section in full, to continue from:\n${previous.slice(-12_000)}\n` : ''}${next ? `\nThe next section, "${next.title}", will teach: ${next.goal} Leave that to it.\n` : ''}
The lecture's pages for this section:
${sectionPages(opts.pages, section.pages, Math.min(MAX_SOURCE_CHARS, 40_000))}

Write the section's content now (not its title, which is shown above it).`
  return { system, prompt, maxOutputTokens: 8000 }
}

/**
 * The request that rewrites a section whose draft failed Lyceo's checks: the same context the section was written
 * with (its plan, neighbours, notation and pages), the draft, and exactly what has to change.
 */
export function rewriteRequest(
  first: { system: string; prompt: string; maxOutputTokens: number },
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
  return { system: first.system, prompt, maxOutputTokens: first.maxOutputTokens }
}

// ---------- the explanation after a wrong answer ----------

export const explanationSchemaV2 = z.object({
  misconception: z.string().describe('What their answer shows they were thinking, in one sentence, without blame'),
  explanation: z
    .string()
    .describe(
      'Why that reasoning fails, then the correct reasoning step by step, then a short worked example with concrete numbers different from the question. One step per line; math in $...$, a displayed equation as $$...$$ on one line',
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
    opts.verdict === 'partial'
      ? 'Their answer was partly right: say what was right in a few words, then teach the part that was missing.'
      : 'Their answer was wrong (or they did not know). Do not scold.'
  const angle =
    opts.round === 1
      ? 'Teach the idea starting from that misconception.'
      : `This is the second explanation: the first one (below) did not land. Use a genuinely different approach, not the same argument reworded: if the first reasoned with formulas, use a concrete case or a picture in words; if it worked numbers, explain the reason behind them; change the example entirely.`
  const system = `${TUTOR.replace('Plain text only: no markdown, no asterisks or underscores for emphasis, no headings, no bullet lists.', 'Plain text only: no markdown, no headings, no bullet symbols.')}

A student just missed a question in a Quick Check. Help them understand the idea well enough to answer a new question on it correctly. Write in four parts:
1. misconception: ${verdictLine} Name what their answer shows they were thinking, in one sentence.
2. explanation: ${angle} Say why the wrong reasoning fails, show the correct reasoning step by step in the material's notation, and work one short example with concrete numbers, different from the question. One step per line.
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
- When they quote a passage, explain that passage first, in the words and notation the lesson uses there.
- Build on the conversation: a follow-up refers to what came before, so answer it in that context. If they are still confused after an answer, try a genuinely different explanation, not the same one again.
- Stay with the lecture and the lesson. If the answer is not in them, say so plainly ("Your lecture doesn't cover this, but ...") and keep what you add clearly apart.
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
    system: `${TEACHER}\n\n${ASK_RULES}\n- ${ASK_DEPTH[o.depth]}\n\n${o.notes}`,
    messages: [
      { role: 'user' as const, content: `Background for this conversation (not from the student):\n${o.background}` },
      { role: 'assistant' as const, content: 'Understood. I will answer from this lecture and lesson.' },
      ...o.history,
      { role: 'user' as const, content: o.question },
    ],
    maxOutputTokens: 1500,
  }
}

/** How Ask Lyceo answers at each depth. The facts, and what the answer covers, are the same at every depth. */
export const ASK_DEPTH: Record<TechnicalDepth, string> = {
  low: 'Technical depth: Low (intuitive). Answer in plain words first, with a concrete example or an everyday analogy; say what each term and symbol means as you use it; show every step.',
  medium: 'Technical depth: Medium (balanced). Balance intuition and precision: a sentence of motivation, then the precise answer with the steps a university student needs.',
  high: "Technical depth: High (technical). Answer precisely in the lecture's notation, state the assumptions that matter, and don't re-explain background the student already has.",
}

/** "Explain more intuitively": a re-explanation of a selected passage, answered at Low depth for that answer only. */
export const INTUITIVE_ASK = 'Explain this more intuitively.'

export function intuitiveQuestion(quote: string) {
  return `About this passage: "${quote}"

Explain this passage more intuitively than the lesson does: start with what it is for, in plain words, with a concrete example or an everyday analogy; say what each term and symbol in it means; then connect back to the passage itself. Keep it accurate, and keep everything the passage says.`
}
