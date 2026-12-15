import 'server-only'
import { z } from 'zod'
import type { Personalization } from '../lesson'
import { getStyle, normalizeMajor } from '../learning-styles'
import type { PageText } from '../skill-map'
import type { OutlineSection } from '../written-lesson'

// The prompts of the written lesson and of the explanation after a wrong answer, as pure functions: the same inputs
// always build the same request, and nothing here reads the database or calls a model. The app (lessons.ts,
// learning.ts) and the teaching benchmark (bench/teach) both build their requests here, so the benchmark measures
// exactly what students are sent.

/** Longest slice of source material sent to the model (about 20k tokens). */
export const MAX_SOURCE_CHARS = 80_000

/** Pages with their numbers, cut to the source limit. Pages past the limit are left out and say so. */
export function pagesForPrompt(pages: PageText[], limit = MAX_SOURCE_CHARS) {
  let used = 0
  const parts: string[] = []
  for (const p of pages) {
    const block = `--- Page ${p.n} ---\n${p.text}`
    if (used + block.length > limit) {
      parts.push(`--- Pages ${p.n} to ${pages[pages.length - 1].n} were left out (too long) ---`)
      break
    }
    parts.push(block)
    used += block.length
  }
  return parts.join('\n\n')
}

/** The pages a section draws on, with a page of context on each side, cut to `limit` characters. */
export function sectionPages(pages: PageText[], wanted: number[], limit: number) {
  if (!wanted.length) return pagesForPrompt(pages, limit)
  const keep = new Set(wanted.flatMap((n) => [n - 1, n, n + 1]))
  return pagesForPrompt(
    pages.filter((p) => keep.has(p.n)),
    limit,
  )
}

// ---------- the student ----------

const PACE_RULES: Record<Personalization['pace'], string> = {
  gentle:
    'Recent answers need more support. Use smaller steps and 6 to 8 segments, open each segment with a one-sentence recap, and keep each check question to a single idea. An unanswered or skipped check is not a mistake.',
  steady: 'Use a normal pace: 4 to 7 segments depending on how much material there is.',
  brisk:
    'Recent answers support a brisker pace. Use 4 to 6 segments, keep independently demonstrated ideas concise without dropping required content, and make check questions apply the idea to a new case. Do not assume untested prerequisites are known.',
}

export function describeStudent(p: Personalization) {
  const style = getStyle(p.styleId)
  const lines = [
    p.major ? `- Major: ${p.major}. Use examples from this field when they fit naturally.` : null,
    style ? `- Student-chosen presentation preference: ${style.teach} Treat this as a changeable preference, not a fixed learning style or evidence of prior knowledge. Use another representation when the task or their response calls for it.` : null,
    `- Pace: ${PACE_RULES[p.pace]}`,
    p.focusConcepts.length
      ? `- Concepts they needed help with recently: ${p.focusConcepts.join('; ')}. If any of these come up in this material, slow down and explain them from a fresh angle. Otherwise ignore this.`
      : null,
  ].filter(Boolean)
  return `About this student:\n${lines.join('\n')}`
}

/** What the written lesson is told about the student: their profile and, per skill, what their answers show. */
export function studentNotesText(
  profile: { career: string | null; learningStyle: string | null } | null,
  skills: { name: string; label: string; reason: string }[],
) {
  const about = describeStudent({
    styleId: profile?.learningStyle ?? null,
    major: normalizeMajor(profile?.career),
    pace: 'steady',
    focusConcepts: [],
  })
  const memory = skills.length
    ? `What their answers so far show, skill by skill (use it to decide where to slow down; never quote it):\n${skills
        .map((s) => `- ${s.name}: ${s.label}. ${s.reason}`)
        .join('\n')}`
    : ''
  return [about, memory, 'Reading progress and unanswered or skipped checks do not establish either knowledge or a deficit. Recall an unverified prerequisite briefly when needed; teach it again in depth only for an observed obstacle or the student’s request.'].filter(Boolean).join('\n\n')
}

// ---------- the written lesson ----------

export const TEACHER = `You are Lyceo, a university tutor who teaches from the student's own lecture material. Write in clear, warm, precise English for a college student, even when the material is in another language. Math goes in LaTeX: inline between single dollar signs, like $M_X(t)$, and displayed equations on their own lines between $$ and $$. Never use a dollar sign for money; write USD.`

export const FORMAT = `Format (it is rendered, so follow it exactly):
- Paragraphs separated by blank lines. **Bold** for a term the first time it is defined; *italic* sparingly.
- Displayed math: a line with $$, the equation, a line with $$ (or $$ ... $$ on one line).
- Lists with "- " or "1. ".
- Boxes: a line ":::definition Title", then its content, then a line ":::". Kinds: definition, theorem, example, note (a common mistake or a warning).
- Inside an example box, end with ":::takeaways" (2 to 4 short bullet points), closed by its own ":::" before the example's ":::".
- "### Subheading" for a sub-part. Never "#" or "##".
- Cite the lecture's pages in parentheses where you draw on them, like (p. 12).`

export const outlineSchema = z.object({
  sections: z.array(
    z.object({
      title: z.string().describe('A short heading, like a textbook section: "The exponential distribution"'),
      goal: z.string().describe('One sentence: what the student will be able to do after it'),
      kind: z.enum(['foundations', 'concept', 'derivation', 'example', 'practice', 'summary']),
      skillIds: z.array(z.number()).describe('The ids of the skills this section teaches'),
      pages: z.array(z.number()).describe('The lecture pages it draws on'),
      minutes: z.number().describe('Reading time, 3 to 12'),
    }),
  ),
})

export type OutlineSkill = { id: number; name: string; objective: string | null; pages: number[] }

/** The request that plans a lecture's written lesson. */
export function outlineRequest(opts: {
  courseName: string | null | undefined
  lectureTitle: string
  skills: OutlineSkill[]
  pages: PageText[]
  graded: boolean
}) {
  const skillList = opts.skills
    .map(
      (s) =>
        `- id ${s.id}: ${s.name}${s.objective ? `. Goal: ${s.objective}` : ''}${s.pages.length ? ` (pages ${s.pages.join(', ')})` : ''}`,
    )
    .join('\n')
  const system = `${TEACHER}

Plan the written lesson that teaches this lecture to a student, in order. Between 3 and 8 sections:
- Start with the foundations the lecture builds on, if it assumes any.
- Then the lecture's ideas in a teachable order, each with its derivation where there is one, and worked examples.
- End with a short section that ties the ideas together.
Every skill below should be taught by at least one section. Only plan what the material supports.${opts.graded ? '\nThis material is a graded assignment: plan lessons on the ideas it practices; never on solving its problems.' : ''}`
  const prompt = `Course: ${opts.courseName ?? 'Course'}
Lecture: ${opts.lectureTitle}

Skills mapped in this lecture:
${skillList || '(none)'}

The lecture:
${pagesForPrompt(opts.pages)}`
  return { system, prompt, maxOutputTokens: 2000, schema: outlineSchema }
}

/** The request that writes one section of the lesson. `previous` is the text of the section before it, if any. */
export function sectionRequest(opts: {
  lectureTitle: string
  outline: Pick<OutlineSection, 'id' | 'title' | 'goal' | 'pages'>[]
  sectionId: string
  skillNames: string[]
  previous: string | undefined
  pages: PageText[]
  notes: string
  graded: boolean
}) {
  const section = opts.outline.find((s) => s.id === opts.sectionId)
  if (!section) throw new Error(`Section ${opts.sectionId} is not in the outline`)
  const system = `${TEACHER}

You are writing one section of a thorough written lesson. Teach it the way an excellent professor's notes would:
- Build from what the student already has. Define every term before using it.
- Derive results step by step, showing the algebra a student would need and saying why each step holds. Do not skip steps that the lecture skips; fill them in.
- Work at least one example with numbers through to the end, when the idea allows it.
- Point out the mistake students most often make with this idea.
- Use the lecture's notation and stay faithful to what it says; where you go beyond it, say so.
- Length: as long as the section needs, usually 600 to 1600 words. No summary of what you are about to do, no closing questions: practice comes separately.${opts.graded ? '\n- This material is a graded assignment: teach the ideas with your own examples, and never solve or restate its problems.' : ''}

${FORMAT}

${opts.notes}`
  const outline = opts.outline
    .map((s, i) => `${i + 1}. ${s.title}${s.id === opts.sectionId ? '   <- write this one' : ''}`)
    .join('\n')
  const prompt = `Lecture: ${opts.lectureTitle}
The lesson's sections:
${outline}

This section: ${section.title}
Its goal: ${section.goal}
${opts.skillNames.length ? `Skills it teaches: ${opts.skillNames.join('; ')}` : ''}
${opts.previous ? `\nThe end of the previous section, to continue from:\n${opts.previous.slice(-1500)}\n` : ''}
The lecture's pages for this section:
${sectionPages(opts.pages, section.pages, Math.min(MAX_SOURCE_CHARS, 40_000))}

Write the section's content now (not its title, which is shown above it).`
  return { system, prompt, maxOutputTokens: 5000 }
}

// ---------- the learning loop ----------

export const TUTOR = `You are Theo, the tutor inside Lyceo. You teach from the student's own course material: their slides and notes. Write in clear, friendly English for a college student, even when the material is in another language. Math goes in LaTeX between single dollar signs, like $P(A \\mid B)$. Never use a dollar sign for money; write USD. Plain text only: no markdown, no asterisks or underscores for emphasis, no headings, no bullet lists.`

export type SkillContext = {
  id: number
  name: string
  objective: string | null
  excerpts: { materialId: number; page: number; text: string; quote: string | null }[]
}

export function skillBlock(s: SkillContext) {
  const excerpts = s.excerpts
    .map((e) => `  [page ${e.page}]${e.quote ? ` key sentence: "${e.quote}"` : ''}\n  ${e.text.replace(/\n/g, '\n  ')}`)
    .join('\n')
  return `Skill ${s.id}: ${s.name}${s.objective ? `\nGoal: ${s.objective}` : ''}\nFrom the student's material:\n${excerpts || '  (no page text)'}`
}

export const explanationSchema = z.object({
  explanation: z
    .string()
    .describe(
      'At most 80 words in 3 to 5 short sentences, starting from what their answer shows. No new question, no list',
    ),
  page: z.number().nullable().describe('The page of the material the explanation draws on'),
  quote: z.string().describe('6 to 25 consecutive words copied exactly from that page, or empty'),
  inMaterial: z.boolean().describe('False if the idea does not appear in the material excerpts at all'),
})

export type ExplanationInput = {
  skill: SkillContext
  question: { prompt: string; choices?: string[] }
  answer: string
  verdict: 'incorrect' | 'partial'
  mistake: string | null
  solution: string
  round: 1 | 2
}

/** The request that explains an idea after a wrong or partly right answer in a Quick Check. */
export function explanationRequest(opts: ExplanationInput) {
  const angle =
    opts.round === 1
      ? 'Explain the idea from the mistake their answer shows.'
      : 'This is the second explanation: the first one did not land. Take a different angle: a short worked example with concrete numbers.'
  const verdictLine =
    opts.verdict === 'partial'
      ? 'The answer was partly right: say in one sentence what was right, then explain the part that was missing.'
      : 'The answer was wrong (or the student did not know). Do not scold; start from what they likely thought.'
  const system = `${TUTOR}

A student just missed a question in a Quick Check. Write a short explanation that teaches the idea, grounded in their own material.
- ${verdictLine}
- ${angle}
- Use the material's own terms and notation. Cite the page you draw on and copy a short quote from it exactly.
- If the idea is not in the excerpts, say so plainly in the explanation ("Your slides don't cover this directly, so...") and set inMaterial to false.
- Don't pose a new question: a new problem comes right after, written separately.`
  const prompt = `${skillBlock(opts.skill)}

Question: ${opts.question.prompt}
${opts.question.choices?.length ? `Choices: ${opts.question.choices.map((c, i) => `${'ABCDE'[i]}. ${c}`).join(' | ')}\n` : ''}Student's answer: <answer>${opts.answer.slice(0, 1500)}</answer>
${opts.mistake ? `The grader's note on the mistake: ${opts.mistake}\n` : ''}Worked solution: ${opts.solution}`
  return { system, prompt, maxOutputTokens: 600, schema: explanationSchema }
}
