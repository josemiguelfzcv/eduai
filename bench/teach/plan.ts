import type { z } from 'zod'
import type { PageText } from '../../app/lib/skill-map'
import { verdictSchema, verifierFor } from './checks'
import { CONDITIONS, type ConditionId, type Plan } from './conditions'
import { lessonInput, mistakeCases, type Material } from './materials'
import { schemaChars } from './models'
import { pageRisks } from './pdf'
import { expectedUsd, outputRoom, priceOf, worstCaseUsd } from './pricing'

// What a run will cost, before it is made, from the real requests each condition would send for these materials.
//
// - Expected: lesson plans of 6 sections, earlier sections of the length a call usually writes.
// - Ceiling of a sample: everything at its limit. Each section, the plan, the explanations and the mathematical check
//   use their whole output limit, every section carries the largest context its condition allows, and every token is
//   priced the dearest way it could be. The app keeps up to 12 planned sections, so the most a sample could cost is
//   this ceiling with 12 sections.
// - Admission: the runner starts a sample only if its ceiling with a usual plan (6 sections) fits in what remains,
//   and once the plan is written, continues only if the ceiling of the rest, with the plan's real number of sections,
//   still fits. A sample that can't finish is dropped after its plan (a small cost) instead of being left
//   half-written. The cap itself never depends on this: every call reserves its own worst case before it is sent.

export type Cell = { condition: ConditionId; model: string; replicate: number }

export const EXPECTED_SECTIONS = 6
export const MAX_SECTIONS = 12
/** Output tokens a call usually writes, in Sonnet 4.6 tokens. Newer Claude models are priced 1.3x by expectedUsd. */
const OUTPUT: Record<'outline' | 'section' | 'explanation', Record<ConditionId, number>> = {
  outline: { A: 900, B: 900, C: 2500, D: 2500 },
  section: { A: 2400, B: 3200, C: 3800, D: 3800 },
  explanation: { A: 200, B: 600, C: 900, D: 900 },
}
const TRANSCRIPTION_OUTPUT = 700
/** Characters a page's transcription usually has: its usual output, at 3.6 characters a token. */
const TRANSCRIPTION_CHARS = Math.round(TRANSCRIPTION_OUTPUT * 3.6)
const VERIFY_OUTPUT = 2500
const VERIFY_LIMIT = 12_000
/** Reasoning a reasoning model adds on top of its visible answer, at medium effort (an assumption to check). */
const REASONING_SHARE = 0.6
/** Characters per output token, generous, for the size of written text a later prompt carries. */
const CHARS_PER_OUTPUT_TOKEN = 5

function standIn(chars: number) {
  const para = 'For a random variable $X$ the moment generating function is $M_X(t) = E[e^{tX}]$; its derivatives at zero give the moments. '
  return `:::definition Moment generating function\n${para}\n:::\n\n$$M_X'(0) = E[X]$$\n\n${para.repeat(Math.max(1, Math.ceil(chars / para.length)))}`.slice(0, Math.max(chars, 200))
}

function syntheticPlan(material: Material, sections: number, lastTakesAll: boolean): Plan {
  const pages = material.pages.map((p) => p.n)
  const per = Math.max(1, Math.ceil(pages.length / sections))
  const skills = material.manifest.skills.map((s) => s.id)
  const outline = Array.from({ length: sections }, (_, i) => ({
    id: `s${i + 1}`,
    title: `Section ${i + 1} of the lecture, with a heading of ordinary length`,
    goal: 'Understand and use this part of the lecture, well enough to solve a new problem on it.',
    kind: 'concept' as const,
    skillIds: skills.length ? [skills[i % skills.length]] : [],
    pages: lastTakesAll && i === sections - 1 ? pages : pages.slice(i * per, i * per + per),
    minutes: 6,
  }))
  return {
    outline,
    concepts: outline.map((s) => ({ name: s.title, dependsOn: ['an earlier concept'], keyResult: '$M_X(t) = E[e^{tX}]$', mistakes: ['A common slip, in a sentence.'] })),
    notation: Array.from({ length: 20 }, (_, i) => ({ symbol: `$x_{${i}}$`, meaning: 'a symbol the lecture uses' })),
    sectionConcepts: Object.fromEntries(outline.map((s) => [s.id, [s.title]])),
  }
}

/**
 * The pages D reads, for an estimate: its real reading when every page it transcribes is cached, otherwise each page it
 * would transcribe at a transcription's usual length. On slides a transcription is far longer than the text layer, so
 * D's prompts, and every check that reads D's pages, are priced from this reading, not from the text layer.
 */
export async function plannedReading(material: Material, maxTranscribedPages: number, cached?: PageText[] | null): Promise<PageText[]> {
  if (cached) return cached
  const risky = (await pageRisks(material.pdf, material.pages)).filter((r) => r.reasons.length).slice(0, maxTranscribedPages)
  const transcribed = new Set(risky.map((r) => r.n))
  return material.pages.map((p) => (transcribed.has(p.n) ? { n: p.n, text: `(Transcribed from the page image.)\n${standIn(TRANSCRIPTION_CHARS)}` } : p))
}

/** What a request sends: its instructions, its prompt and, for a structured answer, its JSON schema. */
const promptChars = (r: { system: string; prompt: string; schema?: z.ZodType }) => r.system.length + r.prompt.length + (r.schema ? schemaChars(r.schema) : 0)
const VERDICT_SCHEMA_CHARS = schemaChars(verdictSchema)

/**
 * The most each part of one sample (with its mathematical check) can cost. Each section is bounded by the largest
 * request its condition can make: the last section of a 12-section plan, with every page and every earlier section
 * written to its limit.
 */
export function sampleCeiling(o: { material: Material; pages: PageText[]; cell: Cell; verifier: string | null }) {
  const cond = CONDITIONS[o.cell.condition]
  const input = lessonInput(o.material, o.pages)
  const plan = syntheticPlan(o.material, MAX_SECTIONS, true)
  const outline = cond.outline(input)
  const worst = (model: string, chars: number, limit: number) => worstCaseUsd(model, { promptChars: chars, images: 0, maxOutputTokens: outputRoom(model, limit) })
  const outlineUsd = worst(o.cell.model, promptChars(outline), outline.maxOutputTokens)
  const probe = cond.section(input, plan, 's1', new Map())
  const written = new Map(plan.outline.slice(0, -1).map((s) => [s.id, standIn(probe.maxOutputTokens * CHARS_PER_OUTPUT_TOKEN)]))
  const last = cond.section(input, plan, plan.outline.at(-1)!.id, written)
  const sectionUsd = worst(o.cell.model, promptChars(last), last.maxOutputTokens)
  let explanationsUsd = 0
  let explanationChars = 0
  for (const c of mistakeCases(o.material)) {
    const req = cond.explanation(input, plan, written, c)
    explanationChars += req.maxOutputTokens * CHARS_PER_OUTPUT_TOKEN
    explanationsUsd += worst(o.cell.model, promptChars(req), req.maxOutputTokens)
  }
  const verifyUsd = (sections: number) =>
    o.verifier
      ? worst(o.verifier, 60_000 + sections * last.maxOutputTokens * CHARS_PER_OUTPUT_TOKEN + explanationChars + 4000 + VERDICT_SCHEMA_CHARS, VERIFY_LIMIT)
      : 0
  /** The sample's own calls after its plan (its check apart), for a plan of this many sections. */
  const afterPlanTeachingUsd = (sections: number) => sections * sectionUsd + explanationsUsd
  /** Everything after the plan, for a plan of this many sections. */
  const afterPlanUsd = (sections: number) => afterPlanTeachingUsd(sections) + verifyUsd(sections)
  return {
    outlineUsd,
    sectionUsd,
    explanationsUsd,
    verifyUsd,
    afterPlanUsd,
    afterPlanTeachingUsd,
    /** The sample's own calls, on its model's provider; its check (verifyUsd) is on the checker's. */
    teachingUsd: (sections: number) => outlineUsd + afterPlanTeachingUsd(sections),
    totalUsd: (sections: number) => outlineUsd + afterPlanUsd(sections),
  }
}

/** The most one sample (with its mathematical check) can cost, with a plan of `sections` sections (at most 12). */
export function sampleCeilingUsd(o: { material: Material; pages: PageText[]; cell: Cell; verifier: string | null; sections?: number }) {
  return sampleCeiling(o).totalUsd(o.sections ?? MAX_SECTIONS)
}

export type EstimateLine = { step: string; condition: string; model: string; calls: number; expectedUsd: number; ceilingUsd: number }

function priceLine(step: string, condition: string, model: string, reqs: { chars: number; images: number; max: number; out: number }[]): EstimateLine {
  const reasoning = priceOf(model).reasoning ? 1 + REASONING_SHARE : 1
  return {
    step,
    condition,
    model,
    calls: reqs.length,
    expectedUsd: reqs.reduce((s, r) => s + expectedUsd(model, { promptChars: r.chars, images: r.images, outputTokens: r.out * reasoning }), 0),
    ceilingUsd: reqs.reduce((s, r) => s + worstCaseUsd(model, { promptChars: r.chars, images: r.images, maxOutputTokens: outputRoom(model, r.max) }), 0),
  }
}

/**
 * The cost of generating and checking these cells for these materials. `reuse` tells the samples an earlier run
 * supplies: "reuse" (sample and check, nothing to pay) or "recheck" (only its check is paid again); `cached` the
 * pages of a material whose transcription is already paid for.
 */
export async function estimateRun(o: {
  cells: Cell[]
  transcribeModel: string
  verifier: string
  materials: Material[]
  maxTranscribedPages: number
  reuse?: (material: string, cell: Cell) => 'reuse' | 'recheck' | undefined
  cached?: (material: Material, page: number) => boolean
  /** D's real reading of a material, when every page it transcribes is cached; null otherwise. */
  reading?: (material: Material) => Promise<PageText[] | null>
}) {
  const lines: EstimateLine[] = []
  let ceilingUsd = 0
  /** The most any one sample needs left in the budget to be started (its ceiling with a usual plan). */
  let largestStartUsd = 0
  let largestLikelyStartUsd = 0
  const multimodal = o.cells.some((c) => CONDITIONS[c.condition].multimodal)
  for (const material of o.materials) {
    const id = material.manifest.id
    const cells = o.cells.filter((c) => !o.reuse?.(id, c))
    const rechecks = o.cells.filter((c) => o.reuse?.(id, c) === 'recheck')
    const risks = await pageRisks(material.pdf, material.pages)
    const toRead = risks
      .filter((r) => r.reasons.length)
      .slice(0, o.maxTranscribedPages)
      .filter((r) => !o.cached?.(material, r.n))
    if (multimodal && toRead.length) {
      const line = priceLine('transcribe', 'D (once per material)', o.transcribeModel, toRead.map(() => ({ chars: 7000, images: 1, max: 3000, out: TRANSCRIPTION_OUTPUT })))
      lines.push(line)
      ceilingUsd += line.ceilingUsd
    }
    // As in a run: D's reading exists when the run makes it or every page of it is cached, and then every check of
    // the material reads it, whatever the condition. D teaches from it; the other conditions from the text layer.
    const reading = multimodal || !toRead.length ? await plannedReading(material, o.maxTranscribedPages, await o.reading?.(material)) : null
    const source = reading ?? material.pages
    const teach = (cell: Cell) => (CONDITIONS[cell.condition].multimodal ? source : material.pages)
    const plan = syntheticPlan(material, EXPECTED_SECTIONS, false)
    for (const cell of rechecks) {
      // A reused sample whose check changed is checked again: its expected lesson length, at the verifier's prices.
      const checker = o.verifier === 'none' ? null : verifierFor(cell.model, o.verifier === 'auto' ? undefined : o.verifier)
      if (!checker) continue
      const lessonChars = plan.outline.length * OUTPUT.section[cell.condition] * 3.6 + mistakeCases(material).length * OUTPUT.explanation[cell.condition] * 3.6
      const sourceChars = Math.min(60_000, source.reduce((n, p) => n + p.text.length + 20, 0))
      const line = priceLine('verify', `${cell.condition} (check again)`, checker, [{ chars: lessonChars + sourceChars + 1200 + VERDICT_SCHEMA_CHARS, images: 0, max: VERIFY_LIMIT, out: VERIFY_OUTPUT }])
      lines.push(line)
      ceilingUsd += line.ceilingUsd
    }
    for (const cell of cells) {
      const checker = o.verifier === 'none' ? null : verifierFor(cell.model, o.verifier === 'auto' ? undefined : o.verifier)
      const label = `${cell.condition}${cell.replicate > 1 ? ` (repeat ${cell.replicate})` : ''}`
      const expected = sampleExpected({ material, pages: teach(cell), sourcePages: source, cell, verifier: checker, label })
      lines.push(...expected.lines)
      const bound = sampleCeiling({ material, pages: teach(cell), cell, verifier: checker })
      ceilingUsd += bound.totalUsd(MAX_SECTIONS)
      largestStartUsd = Math.max(largestStartUsd, bound.totalUsd(EXPECTED_SECTIONS))
      largestLikelyStartUsd = Math.max(largestLikelyStartUsd, LIKELY_FACTOR * expected.totalUsd)
    }
  }
  const expected = lines.reduce((s, l) => s + l.expectedUsd, 0)
  // A run budget this size lets every sample start, even the last one, if the run costs what it is expected to.
  return { lines, expectedUsd: expected, ceilingUsd, largestStartUsd, suggestedRunBudgetUsd: expected + largestStartUsd, largestLikelyStartUsd }
}

/**
 * "likely" admission: a sample starts if LIKELY_FACTOR times its expected cost fits, rather than its strict ceiling.
 * Every call still reserves its own worst case, so the cap holds either way; the risk is only that a sample which
 * costs far more than expected meets the budget partway and is lost, with what it had spent.
 */
export const LIKELY_FACTOR = 3

/**
 * What one sample is expected to cost (6 sections of the usual length), by step, and after its plan for n sections.
 * `pages` are the pages it is taught from; `sourcePages` those its check reads (D's reading, when the run has it).
 */
export function sampleExpected(o: { material: Material; pages: PageText[]; sourcePages?: PageText[]; cell: Cell; verifier: string | null; label?: string }) {
  const { material, cell } = o
  const label = o.label ?? cell.condition
  const cond = CONDITIONS[cell.condition]
  const input = lessonInput(material, o.pages)
  const plan = syntheticPlan(material, EXPECTED_SECTIONS, false)
  const written = new Map<string, string>()
  const outline = cond.outline(input)
  const sections = plan.outline.map((s) => {
    const req = cond.section(input, plan, s.id, written)
    written.set(s.id, standIn(OUTPUT.section[cell.condition] * 3.6))
    return { chars: promptChars(req), images: 0, max: req.maxOutputTokens, out: OUTPUT.section[cell.condition] }
  })
  const explanations = mistakeCases(material).map((c) => {
    const req = cond.explanation(input, plan, written, c)
    return { chars: promptChars(req), images: 0, max: req.maxOutputTokens, out: OUTPUT.explanation[cell.condition] }
  })
  const lines = [
    priceLine('outline', label, cell.model, [{ chars: promptChars(outline), images: 0, max: outline.maxOutputTokens, out: OUTPUT.outline[cell.condition] }]),
    priceLine('section', label, cell.model, sections),
    priceLine('explanation', label, cell.model, explanations),
  ]
  if (o.verifier) {
    const lessonChars = sections.length * OUTPUT.section[cell.condition] * 3.6 + explanations.length * OUTPUT.explanation[cell.condition] * 3.6
    const sourceChars = Math.min(60_000, (o.sourcePages ?? o.pages).reduce((n, p) => n + p.text.length + 20, 0))
    lines.push(priceLine('verify', label, o.verifier, [{ chars: lessonChars + sourceChars + 1200 + VERDICT_SCHEMA_CHARS, images: 0, max: VERIFY_LIMIT, out: VERIFY_OUTPUT }]))
  }
  const [outlineLine, sectionLine, explanationLine, verifyLine] = lines
  const perSection = sectionLine.expectedUsd / EXPECTED_SECTIONS
  const afterPlanTeachingUsd = (n: number) => n * perSection + explanationLine.expectedUsd
  const afterPlanCheckUsd = (n: number) => (verifyLine?.expectedUsd ?? 0) * Math.max(1, n / EXPECTED_SECTIONS)
  return {
    lines,
    totalUsd: lines.reduce((s, l) => s + l.expectedUsd, 0),
    /** Its own calls (on its model's provider) and its check (on the checker's). */
    teachingUsd: outlineLine.expectedUsd + sectionLine.expectedUsd + explanationLine.expectedUsd,
    checkUsd: verifyLine?.expectedUsd ?? 0,
    afterPlanUsd: (n: number) => afterPlanTeachingUsd(n) + afterPlanCheckUsd(n),
    afterPlanTeachingUsd,
    afterPlanCheckUsd,
    outlineUsd: outlineLine.expectedUsd,
  }
}
