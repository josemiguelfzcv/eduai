import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PageText } from '../../app/lib/skill-map'
import { CONDITIONS, TRANSCRIBE_VERSION, transcriptionRequest, type ConditionId, type Plan } from './conditions'
import { lessonInput, mistakeCases, type Material } from './materials'
import type { SampleInputs } from './fingerprint'
import type { CallResult, ModelRequest } from './models'
import { pageRisks, renderPage, type PageRisk } from './pdf'

// One teaching sample: a material taught under one condition by one model, from the lesson plan through every
// section to the explanations after the prepared wrong answers. Sections are written in order, each seeing the
// sections before it the way its condition allows. Like the app, a section that didn't finish isn't kept: the next
// one continues from what was saved, and the sample marks it.

export type Call = (req: ModelRequest) => Promise<CallResult>

export type SampleSection = { id: string; title: string; kind: string; text: string; status: CallResult['status']; finishReason?: string }
export type SampleExplanation = {
  caseId: string
  skillId: number
  status: CallResult['status']
  explanation: string
  page: number | null
  quote: string
  inMaterial: boolean | null
}
export type Sample = {
  key: string
  materialId: string
  condition: ConditionId
  model: string
  /** 1 for the first sample of a configuration; repetitions to measure consistency are 2, 3, ... */
  replicate: number
  status: 'complete' | 'incomplete' | 'failed'
  plan: Plan | null
  sections: SampleSection[]
  explanations: SampleExplanation[]
  /** Pages read from their image (D). */
  transcribedPages: number[]
  problems: string[]
  /** Set when the sample was dropped after its plan because the rest might not fit in the budget. */
  abandoned?: string
  /** Fingerprints of everything the sample was made from (fingerprint.ts); a sample without them is never reused. */
  inputs?: SampleInputs
  /** What the sample's own calls cost and how long they took, in the run that made it; kept when it is reused. */
  usage?: SampleUsage
}

export type SampleUsage = {
  /** Counted cost of the sample's own calls (its check apart), every attempt included. */
  usd: number
  /** Of which, its explanations after wrong answers. */
  explanationsUsd: number
  explanations: number
  /** Seconds each call took, for the attempt whose answer was used: the plan, each section, each explanation. */
  outlineSeconds: number | null
  sectionSeconds: number[]
  explanationSeconds: number[]
  /** Attempts beyond the first, across the sample's calls. */
  retries: number
}

export const sampleKey = (material: string, condition: ConditionId, model: string, replicate: number) =>
  `${material}/${condition}/${model}/r${replicate}`

export type PageReading = { pages: PageText[]; risks: PageRisk[]; transcribed: number[]; problems: string[] }

export const RENDER_LONG_EDGE = 1400

/** Where the transcription of one page by one model is kept, so it is paid for once. */
export function transcriptionCacheFile(material: Material, page: number, model: string, cacheDir: string) {
  const digest = createHash('sha256').update(material.pdf).digest('hex').slice(0, 16)
  return join(cacheDir, `${digest}-p${page}-${model}-${TRANSCRIBE_VERSION}-${RENDER_LONG_EDGE}.json`)
}

/**
 * The pages a condition reads. Without multimodal reading, the pages as Lyceo reads them. With it (D), each page at
 * risk is rendered and transcribed by `model`; transcriptions are cached on disk by PDF, page, model and prompt
 * version, so later runs (and later models) reuse the same reading instead of paying again.
 */
export async function readPages(
  material: Material,
  opts: { multimodal: boolean; model: string; call: Call; cacheDir: string; maxPages: number },
): Promise<PageReading> {
  if (!opts.multimodal) return { pages: material.pages, risks: [], transcribed: [], problems: [] }
  const risks = await pageRisks(material.pdf, material.pages)
  const risky = risks.filter((r) => r.reasons.length)
  const problems: string[] = []
  if (risky.length > opts.maxPages)
    problems.push(`${risky.length} pages need transcribing; only the first ${opts.maxPages} were (raise --max-transcribed-pages)`)
  mkdirSync(opts.cacheDir, { recursive: true })
  const replaced = new Map<number, string>()
  for (const r of risky.slice(0, opts.maxPages)) {
    const cacheFile = transcriptionCacheFile(material, r.n, opts.model, opts.cacheDir)
    if (existsSync(cacheFile)) {
      replaced.set(r.n, (JSON.parse(readFileSync(cacheFile, 'utf8')) as { text: string }).text)
      continue
    }
    let image: Uint8Array
    try {
      image = await renderPage(material.pdf, r.n, RENDER_LONG_EDGE)
    } catch (err) {
      // One page that can't be drawn keeps its text layer; it doesn't end the run.
      problems.push(`page ${r.n}: couldn't be rendered (${err instanceof Error ? err.message.slice(0, 120) : String(err)}); its text layer was kept`)
      continue
    }
    const textLayer = material.pages.find((p) => p.n === r.n)?.text ?? ''
    const req = transcriptionRequest(material.manifest.title, r.n, textLayer)
    const res = await opts.call({
      callId: `${material.manifest.id}/transcribe-p${r.n}`,
      step: 'transcribe',
      model: opts.model,
      system: req.system,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: req.prompt },
            { type: 'image', image, mediaType: 'image/png' },
          ],
        },
      ],
      images: 1,
      maxOutputTokens: req.maxOutputTokens,
    })
    if (res.status === 'ok' && res.text.trim()) {
      replaced.set(r.n, res.text.trim())
      writeFileSync(cacheFile, JSON.stringify({ page: r.n, reasons: r.reasons, model: opts.model, text: res.text.trim() }))
    } else problems.push(`page ${r.n}: transcription ${res.status}; its text layer was kept`)
  }
  const pages = material.pages.map((p) =>
    replaced.has(p.n) ? { n: p.n, text: `(Transcribed from the page image.)\n${replaced.get(p.n)}` } : p,
  )
  return { pages, risks, transcribed: [...replaced.keys()].sort((a, b) => a - b), problems }
}

/**
 * The reading D would use, from cached transcriptions only; null if any page it would transcribe isn't cached. Lets
 * estimates and reuse checks see D's pages without paying for anything.
 */
export async function cachedReading(material: Material, opts: { model: string; cacheDir: string; maxPages: number }): Promise<PageReading | null> {
  const risks = await pageRisks(material.pdf, material.pages)
  const risky = risks.filter((r) => r.reasons.length)
  const replaced = new Map<number, string>()
  for (const r of risky.slice(0, opts.maxPages)) {
    const file = transcriptionCacheFile(material, r.n, opts.model, opts.cacheDir)
    if (!existsSync(file)) return null
    replaced.set(r.n, (JSON.parse(readFileSync(file, 'utf8')) as { text: string }).text)
  }
  const problems =
    risky.length > opts.maxPages ? [`${risky.length} pages need transcribing; only the first ${opts.maxPages} were (raise --max-transcribed-pages)`] : []
  const pages = material.pages.map((p) => (replaced.has(p.n) ? { n: p.n, text: `(Transcribed from the page image.)\n${replaced.get(p.n)}` } : p))
  return { pages, risks, transcribed: [...replaced.keys()].sort((a, b) => a - b), problems }
}

export async function runSample(o: {
  material: Material
  condition: ConditionId
  model: string
  replicate: number
  reading: PageReading
  inputs: SampleInputs
  call: Call
  /** Asked once the plan is written: whether the rest of the sample can still be paid for. */
  canFinish?: (plan: Plan) => boolean
}): Promise<Sample> {
  const condition = CONDITIONS[o.condition]
  const input = lessonInput(o.material, o.reading.pages)
  const prefix = sampleKey(o.material.manifest.id, o.condition, o.model, o.replicate)
  const sample: Sample = {
    key: prefix,
    materialId: o.material.manifest.id,
    condition: o.condition,
    model: o.model,
    replicate: o.replicate,
    status: 'failed',
    plan: null,
    sections: [],
    explanations: [],
    transcribedPages: o.reading.transcribed,
    problems: [...o.reading.problems],
    inputs: o.inputs,
  }
  const outlineReq = condition.outline(input)
  const planned = await o.call({ callId: `${prefix}/outline`, step: 'outline', model: o.model, ...outlineReq })
  if (planned.status !== 'ok') {
    sample.problems.push(`the lesson plan ${planned.status}${planned.error ? `: ${planned.error}` : ''}`)
    return sample
  }
  const plan = condition.readPlan(planned.object, input)
  if (!plan.outline.length) {
    sample.problems.push('the lesson plan had no usable sections')
    return sample
  }
  sample.plan = plan
  if (o.canFinish && !o.canFinish(plan)) {
    sample.abandoned = `its plan has ${plan.outline.length} sections, and the rest of the sample might not fit in what remains`
    return sample
  }
  const written = new Map<string, string>()
  for (const section of plan.outline) {
    const req = condition.section(input, plan, section.id, written)
    const res = await o.call({ callId: `${prefix}/section-${section.id}`, step: 'section', model: o.model, ...req })
    sample.sections.push({
      id: section.id,
      title: section.title,
      kind: section.kind,
      text: res.text.trim(),
      status: res.status,
      finishReason: res.finishReason,
    })
    if (res.status === 'ok' && res.text.trim()) written.set(section.id, res.text.trim())
    else sample.problems.push(`section "${section.title}" ${res.status}${res.finishReason ? ` (finish reason: ${res.finishReason})` : ''}`)
  }
  for (const c of mistakeCases(o.material)) {
    const req = condition.explanation(input, plan, written, c)
    const res = await o.call({ callId: `${prefix}/explain-${c.id}`, step: 'explanation', model: o.model, ...req })
    const out = (res.object ?? {}) as { explanation?: string; page?: number | null; quote?: string; inMaterial?: boolean }
    sample.explanations.push({
      caseId: c.id,
      skillId: c.skillId,
      status: res.status,
      explanation: res.status === 'ok' ? String(out.explanation ?? '') : res.text,
      page: typeof out.page === 'number' ? out.page : null,
      quote: String(out.quote ?? ''),
      inMaterial: typeof out.inMaterial === 'boolean' ? out.inMaterial : null,
    })
    if (res.status !== 'ok') sample.problems.push(`explanation ${c.id} ${res.status}`)
  }
  sample.status =
    sample.sections.every((s) => s.status === 'ok') && sample.explanations.every((e) => e.status === 'ok') ? 'complete' : 'incomplete'
  return sample
}
