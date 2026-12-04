import { z } from 'zod'
import { STATE_LABEL, type SkillStateName } from '../../app/lib/mastery'
import {
  explanationRequest,
  explanationSchema,
  FORMAT,
  outlineRequest,
  outlineSchema,
  sectionPages,
  sectionRequest,
  skillBlock,
  studentNotesText,
  TEACHER,
  type OutlineSkill,
  type SkillContext,
} from '../../app/lib/server/prompts'
import type { PageText } from '../../app/lib/skill-map'
import { cleanOutline, parseSection, type Block, type OutlineSection } from '../../app/lib/written-lesson'

// The four teaching conditions. Each builds the same three kinds of request (plan the lesson, write a section,
// explain after a wrong answer) from the same source material, student and model.
//
//   A  Current teaching architecture: the app's own prompt builders (app/lib/server/prompts.ts), called exactly as the
//      app calls them. On Sonnet 4.6 it is Lyceo in production; on another model, today's architecture on that model.
//   B  A with only the length limits removed: the word caps and the output-token caps of sections and explanations.
//      Every edit is an exact replacement of the app's wording; if the app's wording changes, B refuses to build
//      rather than silently test something else.
//   C  Structured deep teaching with context that carries across the lesson: a plan with concepts, prerequisites,
//      notation and common mistakes; each section sees that plan, what earlier sections taught, the whole previous
//      section and the student's recorded mistakes; explanations diagnose the mistake and build on the lesson.
//   D  C, reading the PDF better: pages whose meaning the text layer loses are transcribed from their image.

export type ConditionId = 'A' | 'B' | 'C' | 'D'
export const CONDITION_IDS: ConditionId[] = ['A', 'B', 'C', 'D']

export type SimulatedStudent = {
  career: string | null
  learningStyle: string | null
  /** What this student's answers so far show, per skill, as Lyceo records it (state, reason, mistakes). */
  skills: { skillId: number; state: SkillStateName; reason: string; mistakes: string[] }[]
}

export type LessonInput = {
  courseName: string
  lectureTitle: string
  graded: boolean
  pages: PageText[]
  skills: (OutlineSkill & { quote: string | null })[]
  student: SimulatedStudent
}

export type MistakeCase = {
  id: string
  skillId: number
  question: { prompt: string; choices?: string[] }
  answer: string
  verdict: 'incorrect' | 'partial'
  /** The grader's note on the mistake (Lyceo's error tag), or null. */
  mistake: string | null
  solution: string
  round: 1 | 2
}

export type Request = { system: string; prompt: string; maxOutputTokens: number; schema?: z.ZodType }

type Concept = { name: string; dependsOn: string[]; keyResult: string; mistakes: string[] }
export type Plan = {
  outline: OutlineSection[]
  /** C and D only. */
  concepts?: Concept[]
  notation?: { symbol: string; meaning: string }[]
  sectionConcepts?: Record<string, string[]>
}

export type Condition = {
  id: ConditionId
  name: string
  /** What differs from A, in a sentence, for the report. */
  change: string
  /** Pages at risk are transcribed from their image (D). */
  multimodal: boolean
  outline: (input: LessonInput) => Request
  readPlan: (raw: unknown, input: LessonInput) => Plan
  section: (input: LessonInput, plan: Plan, sectionId: string, written: Map<string, string>) => Request
  explanation: (input: LessonInput, plan: Plan, written: Map<string, string>, c: MistakeCase) => Request
}

// ---------- shared pieces ----------

/** The excerpts Lyceo gives an explanation: up to 3 of the skill's pages, 1,800 characters each, and its quote. */
export function skillContext(input: LessonInput, skillId: number, pagesPerSkill = 3): SkillContext {
  const skill = input.skills.find((s) => s.id === skillId)
  if (!skill) throw new Error(`Skill ${skillId} is not in this material`)
  const excerpts = skill.pages
    .map((n) => input.pages.find((p) => p.n === n))
    .filter((p): p is PageText => Boolean(p))
    .slice(0, pagesPerSkill)
    .map((p) => ({ materialId: 1, page: p.n, text: p.text.slice(0, 1800), quote: skill.quote }))
  return { id: skill.id, name: skill.name, objective: skill.objective, excerpts }
}

/** What the student's record says about the skills of a section, as the app passes it to the written lesson. */
function skillStates(input: LessonInput, skillIds: number[]) {
  return input.skills
    .filter((s) => skillIds.includes(s.id))
    .map((s) => {
      const st = input.student.skills.find((x) => x.skillId === s.id)
      return { name: s.name, label: STATE_LABEL[st?.state ?? 'new'], reason: st?.reason ?? 'Not checked yet.' }
    })
}

const profileOf = (input: LessonInput) => ({ career: input.student.career, learningStyle: input.student.learningStyle })

function readOutline(raw: unknown, input: LessonInput) {
  const sections = ((raw as { sections?: unknown })?.sections ?? []) as Record<string, unknown>[]
  const titled = sections.filter((s) => String(s.title ?? '').trim())
  const outline = cleanOutline(titled, {
    skillIds: new Set(input.skills.map((s) => s.id)),
    pages: new Set(input.pages.map((p) => p.n)),
  })
  return { outline, titled }
}

/** Replaces one exact passage, and refuses if it isn't there exactly once. */
export function replaceOnce(text: string, from: string, to: string, where: string) {
  const at = text.indexOf(from)
  if (at < 0 || text.indexOf(from, at + 1) >= 0)
    throw new Error(`Condition B can't find "${from}" exactly once in the ${where} prompt: the app's wording changed. Update bench/teach/conditions.ts.`)
  return text.slice(0, at) + to + text.slice(at + from.length)
}

// ---------- A: the current teaching architecture ----------

const A: Condition = {
  id: 'A',
  name: 'Current teaching architecture',
  change: 'The app’s own prompts and limits, unchanged. With claude-sonnet-4-6 this is Lyceo in production today; with any other model, today’s architecture on that model.',
  multimodal: false,
  outline: (input) =>
    outlineRequest({
      courseName: input.courseName,
      lectureTitle: input.lectureTitle,
      skills: input.skills,
      pages: input.pages,
      graded: input.graded,
    }),
  readPlan: (raw, input) => ({ outline: readOutline(raw, input).outline }),
  section: (input, plan, sectionId, written) => {
    const index = plan.outline.findIndex((s) => s.id === sectionId)
    const section = plan.outline[index]
    const states = skillStates(input, section.skillIds)
    return sectionRequest({
      lectureTitle: input.lectureTitle,
      outline: plan.outline,
      sectionId,
      skillNames: states.map((s) => s.name),
      previous: index > 0 ? written.get(plan.outline[index - 1].id) : undefined,
      pages: input.pages,
      notes: studentNotesText(profileOf(input), states),
      graded: input.graded,
    })
  },
  explanation: (input, _plan, _written, c) => explanationRequest({ ...c, skill: skillContext(input, c.skillId) }),
}

// ---------- B: A without length limits ----------

const A_SECTION_LENGTH = '- Length: as long as the section needs, usually 600 to 1600 words. No summary'
const B_SECTION_LENGTH = '- Length: as long as the section needs to make the idea understood, with no padding. No summary'
const A_EXPLANATION_ASK = 'Write a short explanation that teaches the idea'
const B_EXPLANATION_ASK = 'Write an explanation that teaches the idea'
const A_ROUND_TWO = 'a short worked example with concrete numbers'
const B_ROUND_TWO = 'a worked example with concrete numbers'
const A_EXPLANATION_SIZE =
  'At most 80 words in 3 to 5 short sentences, starting from what their answer shows. No new question, no list'
const B_EXPLANATION_SIZE =
  'As long as the student needs in order to understand, starting from what their answer shows, with no padding. No new question, no list'

function bExplanationSchema() {
  const current = explanationSchema.shape.explanation.description
  if (current !== A_EXPLANATION_SIZE)
    throw new Error(`Condition B expected the app's explanation limit "${A_EXPLANATION_SIZE}" but found "${current}". Update bench/teach/conditions.ts.`)
  return explanationSchema.extend({ explanation: z.string().describe(B_EXPLANATION_SIZE) })
}

/** The output limits B raises, from the app's to enough that length is never the binding limit. */
export const B_LIMITS = { section: { from: 5000, to: 8000 }, explanation: { from: 600, to: 2000 } }

const B: Condition = {
  ...A,
  id: 'B',
  name: 'Current architecture without length limits',
  change:
    'Same prompts as A, except the word limits of sections and explanations are removed and their output-token limits raised (sections 5,000 → 8,000; explanations 600 → 2,000).',
  section: (input, plan, sectionId, written) => {
    const req = A.section(input, plan, sectionId, written)
    if (req.maxOutputTokens !== B_LIMITS.section.from) throw new Error('The app’s section output limit changed; update B_LIMITS')
    return {
      ...req,
      system: replaceOnce(req.system, A_SECTION_LENGTH, B_SECTION_LENGTH, 'section'),
      maxOutputTokens: B_LIMITS.section.to,
    }
  },
  explanation: (input, plan, written, c) => {
    const req = A.explanation(input, plan, written, c)
    if (req.maxOutputTokens !== B_LIMITS.explanation.from) throw new Error('The app’s explanation output limit changed; update B_LIMITS')
    let system = replaceOnce(req.system, A_EXPLANATION_ASK, B_EXPLANATION_ASK, 'explanation')
    if (c.round === 2) system = replaceOnce(system, A_ROUND_TWO, B_ROUND_TWO, 'explanation')
    return { ...req, system, schema: bExplanationSchema(), maxOutputTokens: B_LIMITS.explanation.to }
  },
}

// ---------- C: structured deep teaching, with context across the lesson ----------

const conceptSchema = z.object({
  name: z.string().describe('The idea, named the way a syllabus would name it'),
  dependsOn: z.array(z.string()).describe('Earlier concepts of this lecture, or prior knowledge it assumes'),
  keyResult: z.string().describe('The definition or result at its core, in the lecture’s own notation (LaTeX in $...$)'),
  mistakes: z.array(z.string()).describe('The mistakes students most often make with it, one sentence each'),
})
const deepPlanSchema = z.object({
  concepts: z.array(conceptSchema),
  notation: z
    .array(z.object({ symbol: z.string().describe('As the lecture writes it, in LaTeX'), meaning: z.string() }))
    .describe('Every symbol the lecture uses, with what it means there'),
  sections: z.array(
    outlineSchema.shape.sections.element.extend({
      concepts: z.array(z.string()).describe('The names of the concepts this section teaches'),
    }),
  ),
})

function deepNotes(input: LessonInput, skillIds: number[]) {
  const base = studentNotesText(profileOf(input), skillStates(input, skillIds))
  const mistakes = input.skills
    .filter((s) => skillIds.includes(s.id))
    .flatMap((s) => {
      const recorded = input.student.skills.find((x) => x.skillId === s.id)?.mistakes ?? []
      return recorded.length ? [`- ${s.name}: ${recorded.join('; ')}`] : []
    })
  return mistakes.length
    ? `${base}\n\nMistakes this student has made on these skills, from their graded answers (address them in the teaching; never quote this list):\n${mistakes.join('\n')}`
    : base
}

/** What an earlier section taught, read from its own text: its boxes and its first displayed equations. */
export function digestOf(sectionId: string, title: string, text: string) {
  const blocks = parseSection(sectionId, text)
  const named = (kind: string) =>
    blocks.flatMap((b: Block) => (b.type === 'box' && b.kind === kind && b.title ? [b.title] : []))
  const equations: string[] = []
  const walk = (list: Block[]) => {
    for (const b of list) {
      if (b.type === 'math' && equations.length < 3) equations.push(b.tex.replace(/\s+/g, ' ').slice(0, 160))
      if (b.type === 'box') walk(b.blocks)
    }
  }
  walk(blocks)
  const parts = [
    named('definition').length ? `defined ${named('definition').join('; ')}` : '',
    named('theorem').length ? `stated ${named('theorem').join('; ')}` : '',
    named('example').length ? `worked ${named('example').join('; ')}` : '',
    named('note').length ? `warned about ${named('note').join('; ')}` : '',
    equations.length ? `key equations ${equations.map((e) => `$${e}$`).join(', ')}` : '',
  ].filter(Boolean)
  return `- "${title}": ${parts.join('; ') || 'no boxed definitions, results or examples'}`
}

const DEEP_SECTION_RULES = `You are writing one section of a written lesson. The goal is understanding: after reading it, the student should be able to explain the idea in their own words and use it on a problem they have not seen. Teach it the way an excellent professor's notes would:
- Open with the question the idea answers or the problem it solves, in a sentence or two, so the student knows why it matters.
- Build on what earlier sections already taught (listed below): refer back to it by name instead of teaching it again. Define every new term before using it, in the lecture's notation (the notation table below).
- Derive results step by step: show every algebraic step a student needs and say why each step holds. Fill in the steps the lecture skips, and state the assumptions a result needs.
- Work at least one example with concrete numbers through to the end, then check the answer (its units, a special case, or whether it is plausible).
- Take on the mistakes students most often make with this idea, and the mistakes this student has made (in the notes), by showing why the wrong reasoning fails.
- Use the lecture's notation and stay faithful to what it says; where you go beyond it, say so.
- Every paragraph must teach something. No padding, no repetition, no summary of what you are about to do, and no closing questions: practice comes separately. Let the length follow the idea.`

const C: Condition = {
  id: 'C',
  name: 'Structured deep teaching',
  change:
    'A plan with concepts, prerequisites, notation and common mistakes; each section sees that plan, a digest of what earlier sections taught, the whole previous section and the student’s recorded mistakes; explanations diagnose the mistake, build on the lesson and work an example.',
  multimodal: false,
  outline: (input) => {
    const skillList = input.skills
      .map((s) => `- id ${s.id}: ${s.name}${s.objective ? `. Goal: ${s.objective}` : ''}${s.pages.length ? ` (pages ${s.pages.join(', ')})` : ''}`)
      .join('\n')
    const system = `${TEACHER}

Plan a written lesson that teaches this lecture so the student understands it, not only reads it. Study the lecture first, then plan:
- concepts: the ideas the student must understand, in teaching order. For each: what it depends on (earlier concepts, or prior knowledge the lecture assumes), the definition or result at its core in the lecture's notation, and the mistakes students most often make with it.
- notation: every symbol the lecture uses and what it means there, exactly as the lecture writes it.
- sections: between 3 and 8, in order. Each teaches one or two concepts, and says which concepts and which lecture pages. Start with the foundations the lecture assumes, if any; end with a short section that ties the ideas together.
Every skill below should be taught by at least one section. Only plan what the material supports.${input.graded ? '\nThis material is a graded assignment: plan lessons on the ideas it practices; never on solving its problems.' : ''}`
    const prompt = `Course: ${input.courseName}
Lecture: ${input.lectureTitle}

Skills mapped in this lecture:
${skillList || '(none)'}

The lecture:
${sectionPages(input.pages, [], 80_000)}`
    return { system, prompt, maxOutputTokens: 6000, schema: deepPlanSchema }
  },
  readPlan: (raw, input) => {
    const { outline, titled } = readOutline(raw, input)
    const plan = raw as z.infer<typeof deepPlanSchema>
    return {
      outline,
      concepts: plan.concepts ?? [],
      notation: plan.notation ?? [],
      sectionConcepts: Object.fromEntries(
        outline.map((s, i) => [s.id, ((titled[i]?.concepts as string[] | undefined) ?? []).map(String)]),
      ),
    }
  },
  section: (input, plan, sectionId, written) => {
    const index = plan.outline.findIndex((s) => s.id === sectionId)
    const section = plan.outline[index]
    const states = skillStates(input, section.skillIds)
    const system = `${TEACHER}

${DEEP_SECTION_RULES}${input.graded ? '\n- This material is a graded assignment: teach the ideas with your own examples, and never solve or restate its problems.' : ''}

${FORMAT}

${deepNotes(input, section.skillIds)}`
    const mine = new Set(plan.sectionConcepts?.[sectionId] ?? [])
    const concepts = (plan.concepts ?? []).filter((c) => mine.has(c.name))
    const earlier = plan.outline
      .slice(0, index)
      .filter((s) => written.has(s.id))
      .map((s) => digestOf(s.id, s.title, written.get(s.id)!))
    const previous = index > 0 ? written.get(plan.outline[index - 1].id) : undefined
    const prompt = `Lecture: ${input.lectureTitle}
The lesson's sections:
${plan.outline.map((s, i) => `${i + 1}. ${s.title}: ${s.goal}${s.id === sectionId ? '   <- write this one' : ''}`).join('\n')}

Notation used in the lecture:
${(plan.notation ?? []).map((n) => `- ${n.symbol}: ${n.meaning}`).join('\n') || '(none listed)'}

This section: ${section.title}
Its goal: ${section.goal}
${states.length ? `Skills it teaches: ${states.map((s) => s.name).join('; ')}` : ''}
${concepts.length ? `Concepts it teaches:\n${concepts.map((c) => `- ${c.name}. Builds on: ${c.dependsOn.join('; ') || 'nothing earlier'}. Core: ${c.keyResult}. Common mistakes: ${c.mistakes.join(' ') || 'none listed'}`).join('\n')}` : ''}

What earlier sections already taught (build on it; don't teach it again):
${earlier.join('\n') || '(this is the first section)'}
${previous ? `\nThe previous section in full, to continue from:\n${previous.slice(-12_000)}\n` : ''}
The lecture's pages for this section:
${sectionPages(input.pages, section.pages, 40_000)}

Write the section's content now (not its title, which is shown above it).`
    return { system, prompt, maxOutputTokens: 8000 }
  },
  explanation: (input, plan, written, c) => {
    const skill = skillContext(input, c.skillId)
    const teaching = plan.outline.find((s) => s.skillIds.includes(c.skillId) && written.has(s.id))
    const verdictLine =
      c.verdict === 'partial'
        ? 'Their answer was partly right: say in one sentence what was right, then teach the part that was missing.'
        : 'Their answer was wrong (or they did not know). Do not scold.'
    const system = `${TEACHER}

A student just answered a Quick Check question incorrectly. Help them understand the idea well enough to answer a new question on it correctly.
- ${verdictLine} Start by naming what their answer shows they were thinking, in one or two sentences.
- ${c.round === 1 ? 'Then teach the idea from that point' : 'This is the second explanation: the first one did not land. Take a different angle this time'}, in the lecture's notation, building on the lesson section below where it already explains it (refer to it; don't repeat it whole).
- Work one example with concrete numbers step by step, different from the question they missed.
- End with one sentence the student can use to check themselves next time (a rule of thumb or a sanity check). Don't pose a new question: a new problem comes right after, written separately.
- Cite the page you draw on and copy a short quote from it exactly. If the idea is not in the excerpts, say so plainly and set inMaterial to false.
- Markdown: short paragraphs, numbered steps for a derivation or calculation, displayed math between $$ lines. No headings. No padding: every sentence must help them understand.`
    const prompt = `${skillBlock(skill)}
${teaching ? `\nThe lesson section that teaches this ("${teaching.title}"):\n${written.get(teaching.id)!.slice(0, 6000)}\n` : ''}
Question: ${c.question.prompt}
${c.question.choices?.length ? `Choices: ${c.question.choices.map((x, i) => `${'ABCDE'[i]}. ${x}`).join(' | ')}\n` : ''}Student's answer: <answer>${c.answer.slice(0, 1500)}</answer>
${c.mistake ? `The grader's note on the mistake: ${c.mistake}\n` : ''}Worked solution: ${c.solution}`
    const schema = explanationSchema.extend({
      explanation: z
        .string()
        .describe('In Markdown: what their answer shows, the idea, a worked example, a sentence to check themselves. No new question'),
    })
    return { system, prompt, maxOutputTokens: 3000, schema }
  },
}

// ---------- D: C, reading the PDF better ----------

const D: Condition = {
  ...C,
  id: 'D',
  name: 'Structured deep teaching, multimodal reading',
  change: 'C, with every page whose meaning the text layer loses (equations, tables, figures, scans) transcribed from its image.',
  multimodal: true,
}

export const CONDITIONS: Record<ConditionId, Condition> = { A, B, C, D }

// ---------- the page transcription of D ----------

export const TRANSCRIBE_VERSION = 'transcribe-v1'

export function transcriptionRequest(lectureTitle: string, n: number, textLayer: string) {
  const system = `You transcribe one page of a university lecture (a slide, or a page of notes) into text that a tutor will read instead of the page. Be faithful: write only what is on the page.
- All text, in reading order.
- Every formula in LaTeX, exactly as written (the same symbols, subscripts and superscripts): inline between single dollar signs, displayed formulas on their own lines between $$ and $$.
- Tables as Markdown tables.
- Each figure, plot or diagram as a paragraph starting "[Figure]" that describes what it shows: axes and their labels, curves, values you can read, arrows and their labels. Describe only what you can see; never invent a value.
- Write [unreadable] for anything you can't read.
- No commentary, no explanations, no solutions.`
  const prompt = `Page ${n} of the lecture "${lectureTitle}". Its text layer, which may be garbled (trust the image), reads:
<text_layer>
${textLayer.slice(0, 6000) || '(empty)'}
</text_layer>
Transcribe the page.`
  return { system, prompt, maxOutputTokens: 3000 }
}
