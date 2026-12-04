import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { PageText } from '../../app/lib/skill-map'
import { verifierRequest } from './checks'
import { CONDITIONS, TRANSCRIBE_VERSION, type ConditionId, type LessonInput, type MistakeCase, type Request } from './conditions'
import type { Material } from './materials'
import { generationSettings } from './models'
import { RENDER_LONG_EDGE, type Sample } from './pipeline'

// What a sample was made from. A sample from an earlier run stands in for a new one only if every input that could
// change what the model wrote is the same, part by part:
//
//   pdf         the lecture PDF, byte for byte
//   manifest    the material manifest, except the student, the mistakes (their own parts), the required facts and the
//               reviewer's notes (they only feed the checks and review pages, made again on every run, never a model)
//   student     the simulated student's profile and skill record
//   mistakes    the simulated wrong answers the explanations respond to
//   teaching    the condition's prompts, limits and schemas, read from the requests it builds for a fixed probe
//               lecture, so any change to the app's prompt builders or to conditions.ts shows, and a refactor that
//               changes no request doesn't
//   model       the model and how it is called (provider options, output room, retries, SDK versions)
//   extraction  the page texts the sample was taught from (the app's PDF reader, and for D the transcriptions) and,
//               for D, the transcription model, prompt version, image size and page limit
//
// The mathematical check has a fingerprint of its own (checker model and settings, its prompt, and the lecture text
// it reads): when only the check changed, the sample is reused and checked again.

export type InputParts = {
  pdf: string
  manifest: string
  student: string
  mistakes: string
  teaching: string
  model: string
  extraction: string
}
export type SampleInputs = { version: 1; parts: InputParts }

export const PART_LABELS: Record<keyof InputParts, string> = {
  pdf: 'the lecture PDF',
  manifest: 'the material manifest',
  student: 'the simulated student profile',
  mistakes: 'the simulated student mistakes',
  teaching: 'the teaching prompts and configuration',
  model: 'the model or its generation settings',
  extraction: 'the PDF extraction or transcription',
}

/** JSON with object keys sorted at every level, so equal values always hash the same. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object')
    return `{${Object.keys(value as Record<string, unknown>)
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
      .join(',')}}`
  return JSON.stringify(value ?? null)
}

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')
const hashOf = (value: unknown) => sha(canonical(value))

/** A request as it would be sent: instructions, prompt, output limit and the JSON schema of a structured answer. */
function requestShape(r: Request) {
  return { system: r.system, prompt: r.prompt, maxOutputTokens: r.maxOutputTokens, schema: r.schema ? z.toJSONSchema(r.schema) : null }
}

// A fixed, made-up lecture to build every condition's requests from. Never sent anywhere.
const PROBE_INPUT: LessonInput = {
  courseName: 'Probe course',
  lectureTitle: 'Probe lecture',
  graded: false,
  pages: [
    { n: 1, text: 'Probe page one: a definition, with $f(x) = x^2$.' },
    { n: 2, text: 'Probe page two: a worked example of the definition.' },
    { n: 3, text: 'Probe page three: a table and a figure.' },
  ],
  skills: [
    { id: 1, name: 'Probe skill', objective: 'Use the definition', pages: [1, 2], quote: 'a definition' },
    { id: 2, name: 'Second probe skill', objective: null, pages: [3], quote: null },
  ],
  student: {
    career: 'Probe career',
    learningStyle: 'formal',
    skills: [{ skillId: 1, state: 'needs_practice', reason: 'Probe reason.', mistakes: ['probe slip'] }],
  },
}
const PROBE_PLAN = {
  concepts: [{ name: 'Probe concept', dependsOn: [], keyResult: '$f(x) = x^2$', mistakes: ['probe slip'] }],
  notation: [{ symbol: '$f$', meaning: 'the probe function' }],
  sections: [
    { title: 'First probe section', goal: 'Understand the probe.', kind: 'concept', skillIds: [1], pages: [1, 2], minutes: 5, concepts: ['Probe concept'] },
    { title: 'Second probe section', goal: 'Use the probe.', kind: 'example', skillIds: [2], pages: [3], minutes: 5, concepts: ['Probe concept'] },
  ],
}
const PROBE_CASES: MistakeCase[] = [1, 2].map((round) => ({
  id: `probe-${round}`,
  skillId: 1,
  question: { prompt: 'What is f(3)?', ...(round === 2 ? { choices: ['6', '9'] } : {}) },
  answer: '6',
  verdict: 'incorrect',
  mistake: 'doubled instead of squaring',
  solution: 'f(3) = 3^2 = 9.',
  round: round as 1 | 2,
}))

const teachingCache = new Map<ConditionId, string>()
/** For tests that change a condition within one process; between runs the code is read afresh anyway. */
export const forgetTeachingFingerprints = () => teachingCache.clear()

/** The fingerprint of a condition's prompts, limits and schemas. */
export function teachingFingerprint(condition: ConditionId) {
  const cached = teachingCache.get(condition)
  if (cached) return cached
  const cond = CONDITIONS[condition]
  const plan = cond.readPlan(PROBE_PLAN, PROBE_INPUT)
  if (plan.outline.length !== 2) throw new Error(`The fingerprint probe's plan no longer reads as two sections in condition ${condition}`)
  const first = plan.outline[0].id
  const written = new Map([[first, 'Probe text of the first section, with $f(3) = 9$.']])
  const value = hashOf({
    condition,
    multimodal: cond.multimodal,
    outline: requestShape(cond.outline(PROBE_INPUT)),
    plan,
    sections: [requestShape(cond.section(PROBE_INPUT, plan, first, new Map())), requestShape(cond.section(PROBE_INPUT, plan, plan.outline[1].id, written))],
    explanations: PROBE_CASES.map((c) => requestShape(cond.explanation(PROBE_INPUT, plan, written, c))),
  })
  teachingCache.set(condition, value)
  return value
}

const pagesHash = (pages: PageText[]) => hashOf(pages.map((p) => ({ n: p.n, text: p.text })))

/**
 * Fingerprints of what a sample of `condition` on `model` would be made from, given the pages it is taught from
 * (for D, the reading with its transcriptions).
 */
export function sampleInputs(o: {
  material: Material
  condition: ConditionId
  model: string
  pages: PageText[]
  transcribeModel: string
  maxTranscribedPages: number
}): SampleInputs {
  // The required facts and the reviewer's notes are left out: they only feed the automatic checks and the review
  // pages, made again on every run, and are never sent to a model.
  const { student, mistakes, ...manifest } = o.material.manifest
  const rest: Partial<typeof manifest> = { ...manifest }
  delete rest.facts
  delete rest.reviewNotes
  const multimodal = CONDITIONS[o.condition].multimodal
  return {
    version: 1,
    parts: {
      pdf: sha(o.material.pdf),
      manifest: hashOf(rest),
      student: hashOf(student),
      mistakes: hashOf(mistakes),
      teaching: teachingFingerprint(o.condition),
      model: hashOf(generationSettings(o.model)),
      extraction: hashOf({
        reader: 'lyceo readPdfPages + splitPages',
        taught: pagesHash(o.pages),
        ...(multimodal
          ? {
              transcribe: generationSettings(o.transcribeModel),
              version: TRANSCRIBE_VERSION,
              imageLongEdge: RENDER_LONG_EDGE,
              maxPages: o.maxTranscribedPages,
            }
          : {}),
      }),
    },
  }
}

/** The parts that differ, in words; empty when the sample can stand in for a new one. */
export function changedInputs(before: SampleInputs | undefined, now: SampleInputs): string[] {
  if (!before || before.version !== now.version || !before.parts) return ['the sample predates input fingerprints']
  return (Object.keys(PART_LABELS) as (keyof InputParts)[]).filter((k) => before.parts[k] !== now.parts[k]).map((k) => PART_LABELS[k])
}

/** The fingerprint of a mathematical check: its model and settings, its prompt, and the lecture text it reads. */
export function checkFingerprint(verifier: string | null, sourcePages: PageText[]) {
  if (!verifier) return null
  const probeSample: Sample = {
    key: 'probe',
    materialId: 'probe',
    condition: 'A',
    model: 'probe',
    replicate: 1,
    status: 'complete',
    plan: null,
    sections: [{ id: 's1', title: 'Probe', kind: 'concept', status: 'ok', text: 'Probe text with $f(3) = 9$.' }],
    explanations: [],
    transcribedPages: [],
    problems: [],
  }
  const probeMaterial = { manifest: { title: 'Probe lecture', mistakes: [] }, pdf: new Uint8Array(), pages: PROBE_INPUT.pages } as unknown as Material
  return hashOf({
    settings: generationSettings(verifier),
    request: requestShape(verifierRequest(probeSample, probeMaterial, PROBE_INPUT.pages)),
    source: pagesHash(sourcePages),
  })
}
