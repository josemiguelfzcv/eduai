import katex from 'katex'
import { z } from 'zod'
import { pagesForPrompt } from '../../app/lib/server/prompts'
import type { PageText } from '../../app/lib/skill-map'
import type { Material } from './materials'
import type { Sample } from './pipeline'

// Checks of a teaching sample. The automatic ones are free and exact: every formula must render, every cited page
// must exist, every quote must be on its page, nothing may be cut off, and the facts a correct lesson must state are
// looked for. The mathematical check is a model (from another provider than the one that wrote the sample) that
// reads the sample against the lecture and lists errors with quotes, for the reviewer to confirm; it never decides.

export type FormulaError = { where: string; tex: string; error: string }
export type SampleChecks = {
  key: string
  words: { lesson: number; explanations: number }
  cutOff: string[]
  formulas: { total: number; errors: FormulaError[] }
  citations: { total: number; missingPages: number[] }
  quotes: { total: number; notOnPage: string[] }
  facts: { label: string; found: boolean }[]
}

export const wordCount = (text: string) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).length

/** Every $...$ and $$...$$ in a text, rendered with KaTeX the way the app renders it, but strict. */
export function formulaErrors(text: string, where: string): { total: number; errors: FormulaError[] } {
  const errors: FormulaError[] = []
  let total = 0
  const check = (tex: string, displayMode: boolean) => {
    total++
    try {
      katex.renderToString(tex, { throwOnError: true, displayMode, strict: 'ignore' })
    } catch (e) {
      errors.push({ where, tex: tex.slice(0, 200), error: e instanceof Error ? e.message.slice(0, 200) : String(e) })
    }
  }
  const rest = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) => {
    check(tex.trim(), true)
    return ' '
  })
  for (const m of rest.matchAll(/(?<![\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$/g)) check(m[1], false)
  return { total, errors }
}

/** Pages cited as (p. 12), (pp. 3-4) or (p. 3, 5) that the material doesn't have. */
export function citedPages(text: string) {
  const pages: number[] = []
  for (const m of text.matchAll(/\(pp?\.\s*([\d\s,–-]+)\)/g))
    for (const part of m[1].split(',')) {
      const [a, b] = part.split(/[–-]/).map((x) => Number(x.trim()))
      if (Number.isInteger(a)) for (let n = a; n <= (Number.isInteger(b) ? b : a) && n - a < 50; n++) pages.push(n)
    }
  return pages
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

export function sampleChecks(sample: Sample, material: Material, pages: PageText[]): SampleChecks {
  const known = new Set(material.pages.map((p) => p.n))
  const lesson = sample.sections.map((s) => s.text).join('\n\n')
  const explanations = sample.explanations.map((e) => e.explanation).join('\n\n')
  const formulas = [
    ...sample.sections.map((s) => formulaErrors(s.text, `section "${s.title}"`)),
    ...sample.explanations.map((e) => formulaErrors(e.explanation, `explanation ${e.caseId}`)),
  ]
  const cited = citedPages(`${lesson}\n${explanations}`)
  const quotes = sample.explanations.filter((e) => e.quote.trim())
  const all = `${lesson}\n${explanations}`
  return {
    key: sample.key,
    words: { lesson: wordCount(lesson), explanations: wordCount(explanations) },
    cutOff: [
      ...sample.sections.filter((s) => s.status !== 'ok').map((s) => `section "${s.title}" (${s.status})`),
      ...sample.explanations.filter((e) => e.status !== 'ok').map((e) => `explanation ${e.caseId} (${e.status})`),
    ],
    formulas: { total: formulas.reduce((n, f) => n + f.total, 0), errors: formulas.flatMap((f) => f.errors) },
    citations: { total: cited.length, missingPages: [...new Set(cited.filter((n) => !known.has(n)))] },
    quotes: {
      total: quotes.length,
      notOnPage: quotes
        .filter((e) => {
          const page = pages.find((p) => p.n === e.page) ?? material.pages.find((p) => p.n === e.page)
          return !page || !squash(page.text).includes(squash(e.quote))
        })
        .map((e) => e.caseId),
    },
    facts: material.manifest.facts.map((f) => ({ label: f.label, found: new RegExp(f.pattern, 'u').test(all) })),
  }
}

// ---------- the mathematical check ----------

export const verdictSchema = z.object({
  errors: z.array(
    z.object({
      where: z.string().describe('The section title, or "explanation <id>"'),
      quote: z.string().describe('The exact passage, copied from the teaching text'),
      problem: z.string().describe('What is wrong, in one or two sentences'),
      correction: z.string().describe('What it should say'),
      severity: z
        .enum(['major', 'minor'])
        .describe('major: a wrong result, formula, step or claim a student would learn wrongly. minor: a slip that changes nothing the student learns'),
    }),
  ),
  claimsChecked: z.number().describe('About how many mathematical statements and calculation steps you checked'),
})
export type Verdict = z.infer<typeof verdictSchema>

/** The model that checks a sample: never the family that wrote it. */
/**
 * The checker of a sample: a model from the other provider, so no model checks its own provider's teaching, and the
 * two checkers are at the same list price ($2 / $10 per million tokens), so neither side is checked harder.
 */
export function verifierFor(model: string, override?: string) {
  if (override) return override
  return model.startsWith('claude-') ? 'gpt-6.2-sol' : 'claude-sonnet-5-5'
}

export function sampleText(sample: Sample, material: Material) {
  const sections = sample.sections.map((s, i) => `## Section ${i + 1}: ${s.title}\n\n${s.text || '(not written)'}`)
  const explanations = sample.explanations.map((e) => {
    const c = material.manifest.mistakes.find((m) => m.id === e.caseId)!
    return `## Explanation ${e.caseId}\nQuestion: ${c.question.prompt}\nStudent's answer: ${c.answer}\nCorrect solution: ${c.solution}\n\n${e.explanation || '(not written)'}`
  })
  return [...sections, ...explanations].join('\n\n')
}

export function verifierRequest(sample: Sample, material: Material, pages: PageText[]) {
  const system = `You check the mathematics of teaching material written for a university student, against the lecture it teaches. Report every error: a wrong formula, a wrong step in a derivation, an arithmetic error in a worked example, a claim that contradicts the lecture, a symbol used with a different meaning than in the lecture, or a statement that is false without an assumption it leaves out. Copy the exact passage for each error. Do not report style, length, tone or teaching choices, and do not report anything that is correct. If there are no errors, return an empty list.`
  const prompt = `The lecture "${material.manifest.title}":
${pagesForPrompt(pages, 60_000)}

The teaching material to check:
${sampleText(sample, material)}`
  return { system, prompt, maxOutputTokens: 12_000, schema: verdictSchema }
}
