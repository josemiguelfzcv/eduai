import { CONDITIONS, type ConditionId, type Plan } from './conditions'
import { verifierFor } from './checks'
import { lessonInput, mistakeCases, type Material } from './materials'
import { pageRisks } from './pdf'
import { expectedUsd, priceOf, worstCaseUsd } from './pricing'
import type { Phase } from './runner'

// The cost of a run before it is made, from the real requests each condition would send for these materials.
// Lesson plans are assumed to have 6 sections (they may have 3 to 8), and earlier sections are stand-ins of the
// expected length, so section prompts carry realistic context. "Expected" uses the output a call usually writes;
// "ceiling" assumes every call uses its whole output limit, which the run's budget guard would stop well before.

const SECTIONS = 6
/** Output tokens a call usually writes, in Sonnet 4.6 tokens. Newer Claude models are priced 1.3x by expectedUsd. */
const OUTPUT: Record<'outline' | 'section' | 'explanation', Record<ConditionId, number>> = {
  outline: { A: 900, B: 900, C: 2500, D: 2500 },
  section: { A: 2400, B: 3200, C: 3800, D: 3800 },
  explanation: { A: 200, B: 600, C: 900, D: 900 },
}
const TRANSCRIPTION_OUTPUT = 700
const VERIFY_OUTPUT = 2500
/** Reasoning a reasoning model adds on top of its visible answer, at medium effort (an assumption to check). */
const REASONING_SHARE = 0.6

export type EstimateLine = { step: string; condition: string; model: string; calls: number; expectedUsd: number; ceilingUsd: number }

function standInSection(chars: number) {
  const para =
    'For a random variable $X$ the moment generating function is $M_X(t) = E[e^{tX}]$, and its derivatives at zero give the moments. '
  return `:::definition Moment generating function\n${para}\n:::\n\n$$M_X'(0) = E[X]$$\n\n${para.repeat(Math.max(1, Math.ceil(chars / para.length)))}`.slice(0, chars)
}

function syntheticPlan(material: Material): Plan {
  const pages = material.pages.map((p) => p.n)
  const per = Math.max(1, Math.ceil(pages.length / SECTIONS))
  const skills = material.manifest.skills.map((s) => s.id)
  const outline = Array.from({ length: SECTIONS }, (_, i) => ({
    id: `s${i + 1}`,
    title: `Section ${i + 1} of the lecture`,
    goal: 'Understand and use this part of the lecture.',
    kind: 'concept' as const,
    skillIds: skills.length ? [skills[i % skills.length]] : [],
    pages: pages.slice(i * per, i * per + per),
    minutes: 6,
  }))
  return {
    outline,
    concepts: outline.map((s) => ({ name: s.title, dependsOn: [], keyResult: '$M_X(t) = E[e^{tX}]$', mistakes: ['A common slip.'] })),
    notation: [{ symbol: '$M_X(t)$', meaning: 'the MGF of X' }],
    sectionConcepts: Object.fromEntries(outline.map((s) => [s.id, [s.title]])),
  }
}

const promptChars = (r: { system: string; prompt: string }) => r.system.length + r.prompt.length

function priceLine(step: string, condition: string, model: string, reqs: { chars: number; images: number; max: number; out: number }[]): EstimateLine {
  const reasoning = priceOf(model).reasoning ? 1 + REASONING_SHARE : 1
  return {
    step,
    condition,
    model,
    calls: reqs.length,
    expectedUsd: reqs.reduce((s, r) => s + expectedUsd(model, { promptChars: r.chars, images: r.images, outputTokens: r.out * reasoning }), 0),
    ceilingUsd: reqs.reduce((s, r) => s + worstCaseUsd(model, { promptChars: r.chars, images: r.images, maxOutputTokens: r.max }), 0),
  }
}

export async function estimateRun(o: {
  phase: Phase
  conditions: ConditionId[]
  models: string[]
  transcribeModel: string
  verifier: string
  materials: Material[]
  maxTranscribedPages: number
}) {
  const lines: EstimateLine[] = []
  const riskyPages = new Map<string, number>()
  for (const material of o.materials) {
    const plan = syntheticPlan(material)
    for (const condition of o.conditions) {
      const cond = CONDITIONS[condition]
      if (cond.multimodal && !riskyPages.has(material.manifest.id)) {
        const risks = await pageRisks(material.pdf, material.pages)
        const n = Math.min(o.maxTranscribedPages, risks.filter((r) => r.reasons.length).length)
        riskyPages.set(material.manifest.id, n)
        lines.push(
          priceLine('transcribe', 'D (once per material)', o.transcribeModel, Array.from({ length: n }, () => ({ chars: 3500, images: 1, max: 3000, out: TRANSCRIPTION_OUTPUT }))),
        )
      }
      const input = lessonInput(material)
      const written = new Map<string, string>()
      const outline = cond.outline(input)
      const sections = plan.outline.map((s) => {
        const req = cond.section(input, plan, s.id, written)
        written.set(s.id, standInSection(OUTPUT.section[condition] * 3.6))
        return { chars: promptChars(req), images: 0, max: req.maxOutputTokens, out: OUTPUT.section[condition] }
      })
      const explanations = mistakeCases(material).map((c) => {
        const req = cond.explanation(input, plan, written, c)
        return { chars: promptChars(req), images: 0, max: req.maxOutputTokens, out: OUTPUT.explanation[condition] }
      })
      for (const model of o.models) {
        lines.push(priceLine('outline', condition, model, [{ chars: promptChars(outline), images: 0, max: outline.maxOutputTokens, out: OUTPUT.outline[condition] }]))
        lines.push(priceLine('section', condition, model, sections))
        lines.push(priceLine('explanation', condition, model, explanations))
        if (o.verifier !== 'none') {
          const checker = verifierFor(model, o.verifier === 'auto' ? undefined : o.verifier)
          const lessonChars = sections.length * OUTPUT.section[condition] * 3.6 + explanations.length * OUTPUT.explanation[condition] * 3.6
          const sourceChars = Math.min(60_000, material.pages.reduce((n, p) => n + p.text.length + 20, 0))
          lines.push(priceLine('verify', condition, checker, [{ chars: lessonChars + sourceChars + 1200, images: 0, max: 12_000, out: VERIFY_OUTPUT }]))
        }
      }
    }
  }
  const total = (k: 'expectedUsd' | 'ceilingUsd') => lines.reduce((s, l) => s + l[k], 0)
  return { lines, expectedUsd: total('expectedUsd'), ceilingUsd: total('ceilingUsd'), riskyPages }
}
