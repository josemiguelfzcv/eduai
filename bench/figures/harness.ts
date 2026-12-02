import { figureClaims, statedFacts, type FigureClaim } from '../../app/lib/figures/claims'
import type { FigureType } from '../../app/lib/figures/registry'
import { checkPlan, checkSection, drawnFigures, figureMoves, figurePlace, figures as figureBlocks, saidIn } from '../../app/lib/lesson-checks'
import type { LessonCache } from '../../app/lib/server/prompt-cache'
import { studentNotesText } from '../../app/lib/server/prompts'
import { expectationOf, keepPlan, plannedFigures, planRequest, rewriteRequest, sectionFigures, sectionRequestV2, type LessonPlan, type PlanInput } from '../../app/lib/server/prompts-v2'
import { writeCheckedSection } from '../../app/lib/server/section-writer'
import { parseSection, UNREADABLE_FIGURE_TYPE, type OutlineSection } from '../../app/lib/written-lesson'
import { BudgetExceededError } from '../teach/ledger'
import { callModel, StopRunError, type CallContext, type CallRecord } from '../teach/models'
import { expectedUsd, outputRoom, worstCaseUsd } from '../teach/pricing'
import { CANNED_PLANS, controlPlan, FIGURE_SECTIONS, plainSection, withoutFigures } from './canned'
import { CONTROLS, MATERIALS, planInputOf, TAUGHT, type FigureMaterial } from './materials'

// The figures evaluation: what happens to a lesson when Lyceo may plan figures into it. It plans and writes the
// benchmark's lectures with the app's own requests, post-processing and checks (planRequest, keepPlan,
// sectionRequestV2, writeCheckedSection: the code a student's lesson goes through), once with figures on and, for
// what is compared, once with them off. Nothing here touches a database, a student's lecture or a deployment.
//
// What it measures:
//   - what the plans choose: a figure where one of Lyceo's fits, none where none does (three lectures no figure fits
//     are planned as controls)
//   - what the sections write: whether each planned figure is there and can be drawn, whether what the text says of
//     it is what it computes, where it sits, and whether the student can move something
//   - what it costs: the plan with figures against the plan without, and each section that carries a figure against
//     the same section written without one (same plan, same earlier sections), in dollars, seconds and words
//   - that nothing else changes: sections without a figure, and how many calls a section takes
// Whether a figure helps a student understand is for people to judge: the report says what to look at (README.md).
//
// Every call goes through the teaching benchmark's accounting (callModel: its worst case reserved against the
// ledger before it is made, its cost priced from the provider's own usage). The ledger is this evaluation's own, with
// its own ceiling.

/**
 * The approved ceiling for the whole figures evaluation, across every paid run: a limit, not a target. Like the
 * teaching benchmark's, it can't be raised from the command line: a larger budget needs a new approval and a change
 * here. The ledger records what was spent, so runs add up under it.
 */
export const FIGURES_CEILING_USD = 2
/** Kept free under the ceiling, so one call whose real cost beat its estimate still can't take the total past it. */
export const FIGURES_MARGIN_USD = 0.1
export const FIGURES_LIMITS = { capUsd: FIGURES_CEILING_USD, marginUsd: FIGURES_MARGIN_USD }

/** The model the app plans and writes lessons with under LYCEO_AI_ROUTING=v2 (model-routing.ts). */
export const LESSON_MODEL = 'gpt-6.2-sol'

/** A student Lyceo knows nothing about yet, as the app describes one to a section's writer. */
export const NOTES = studentNotesText(null, [])

export type Parts = { controls: boolean; pairs: boolean; plansOff: boolean }
export const ALL_PARTS: Parts = { controls: true, pairs: true, plansOff: true }

type Lesson = { outline: OutlineSection[]; plan: LessonPlan }
const known = (m: FigureMaterial) => ({ skillIds: new Set(m.skills.map((s) => s.id)), pages: new Set(m.pages.map((p) => p.n)) })
const pageNumbers = (m: FigureMaterial) => m.pages.map((p) => p.n)

/** The plan the app keeps from a planner's answer for one of the lectures. */
export function keptFrom(raw: unknown, m: FigureMaterial, figures: boolean) {
  return keepPlan(raw as PlanInput, { known: known(m), pageNumbers: pageNumbers(m), lectureTitle: m.title, figures })
}

export function sectionRequestFor(m: FigureMaterial, lesson: Lesson, sectionId: string, written: Record<string, string>, figures: boolean, cache: LessonCache = 'implicit') {
  const section = lesson.outline.find((s) => s.id === sectionId)!
  return sectionRequestV2({
    lectureTitle: m.title,
    outline: lesson.outline,
    plan: lesson.plan,
    sectionId,
    skillNames: m.skills.filter((k) => section.skillIds.includes(k.id)).map((k) => k.name),
    written,
    pages: m.pages,
    notes: NOTES,
    graded: false,
    depth: 'medium',
    figures,
    ...(cache === 'instructions' ? { layout: 'stable' as const } : {}),
  })
}

export function expectationFor(m: FigureMaterial, lesson: Lesson, sectionId: string, figures: boolean) {
  const section = lesson.outline.find((s) => s.id === sectionId)!
  return expectationOf(section, lesson.plan, pageNumbers(m), plannedFigures(lesson.outline, lesson.plan, sectionId, figures)?.map((p) => p.figure))
}

// ---------- results ----------

export type PlanResult = {
  lecture: string
  figures: boolean
  status: string
  /** The figures the kept plan gives its sections. */
  planned: { section: string; concept: string; type: FigureType; purpose: string }[]
  /** Figures the planner asked for that no section could carry. */
  dropped: number
  concepts: number
  sections: number
  problems: string[]
  promptChars: number
} & Usage

/** What a result's calls cost and used, summed: input tokens by how each was billed, and output with its reasoning. */
export type Usage = {
  costUsd: number
  latencyMs: number
  inputTokens: number
  cacheWriteTokens: number
  cacheReadTokens: number
  outputTokens: number
  reasoningTokens: number
}

export type FigureMeasure = {
  type: FigureType
  /** What the text says of the figure that the figure computes. */
  claims: FigureClaim[]
  /** Of the numbers the figure opens with, how many the text states. */
  facts: { stated: number; of: number }
  wordsBefore: number
  wordsAfter: number
  asksBefore: boolean
  moves: boolean
  /** How far into the section the figure starts, from 0 to 1: when it reaches a student who reads as it is written. */
  startsAt: number
}

export type SectionResult = {
  lecture: string
  section: string
  title: string
  kind: string
  /** Written with figures on or off. */
  figures: boolean
  planned: FigureType[]
  status: 'complete' | 'failed' | 'not-written'
  /** Model calls it took: 1 unless it was rewritten. */
  attempts: number
  setAside: boolean
  warnings: string[]
  blocks: number
  drawn: FigureMeasure[]
  words: number
  promptChars: number
  content: string
} & Usage

export type Evaluation = {
  runId: string
  model: string
  /** How the calls used the provider's prompt cache (app/lib/server/prompt-cache.ts). */
  cache: LessonCache
  dryRun: boolean
  plans: PlanResult[]
  sections: SectionResult[]
  lessons: Record<string, Lesson & { sections: Record<string, string> }>
  /** Why the run ended before everything was done, if it did. */
  stopped: string | null
}

type Ctx = CallContext & { runId: string; model: string; records: CallRecord[]; cache: LessonCache }
const sumOf = (records: CallRecord[], prefix: string): Usage => {
  const mine = records.filter((r) => r.callId.startsWith(prefix))
  const total = (pick: (r: CallRecord) => number) => mine.reduce((n, r) => n + pick(r), 0)
  return {
    costUsd: total((r) => r.costUsd ?? r.worstUsd),
    latencyMs: total((r) => r.latencyMs),
    inputTokens: total((r) => r.tokens?.input ?? 0),
    cacheWriteTokens: total((r) => r.tokens?.cacheWrite ?? 0),
    cacheReadTokens: total((r) => r.tokens?.cacheRead ?? 0),
    outputTokens: total((r) => r.tokens?.output ?? 0),
    reasoningTokens: total((r) => r.tokens?.reasoning ?? 0),
  }
}
/** A plan is one call nothing later begins with: under any setting but the provider's own, it is not cached. */
const uncached = (cache: LessonCache) => (cache === 'implicit' ? undefined : ('none' as const))

async function planLecture(m: FigureMaterial, figures: boolean, ctx: Ctx): Promise<{ result: PlanResult; lesson: Lesson | null }> {
  const req = planRequest({ ...planInputOf(m), figures })
  const callId = `${ctx.runId}:${m.id}:plan:${figures ? 'on' : 'off'}`
  const out = await callModel({ callId, step: 'outline', model: ctx.model, system: req.system, prompt: req.prompt, maxOutputTokens: req.maxOutputTokens, schema: req.schema, promptCache: uncached(ctx.cache) }, ctx)
  const base = { lecture: m.id, figures, status: out.status, promptChars: req.system.length + req.prompt.length, ...sumOf(ctx.records, callId) }
  if (out.status !== 'ok' || !out.object) return { result: { ...base, planned: [], dropped: 0, concepts: 0, sections: 0, problems: [out.error ?? out.status] }, lesson: null }
  const kept = keptFrom(out.object, m, figures)
  const checked = checkPlan({
    concepts: kept.plan.concepts,
    sections: kept.outline.map((s) => ({ ...s, concepts: s.concepts ?? [] })),
    orientation: kept.plan.orientation ?? null,
    validPages: pageNumbers(m),
  })
  const planned = [...sectionFigures(kept.outline, kept.plan)].flatMap(([section, list]) => list.map((f) => ({ section, concept: f.concept, type: f.figure.type, purpose: f.figure.purpose })))
  return {
    result: { ...base, planned, dropped: kept.droppedFigures.length, concepts: kept.plan.concepts.length, sections: kept.outline.length, problems: checked.errors.map((e) => e.code) },
    lesson: kept.outline.length ? { outline: kept.outline, plan: kept.plan } : null,
  }
}

/** What a kept section's figures are, measured against its text. */
export function measureFigures(sectionId: string, content: string): FigureMeasure[] {
  const blocks = parseSection(sectionId, content)
  const said = saidIn(blocks)
  return drawnFigures(blocks).map(({ spec, block }) => {
    const place = figurePlace(blocks, block.id)
    const facts = statedFacts(spec, said)
    const at = content.indexOf(block.raw.slice(0, 40))
    return {
      type: spec.type,
      claims: figureClaims(spec, said),
      facts: { stated: facts.filter((f) => f.stated).length, of: facts.length },
      wordsBefore: place.before,
      wordsAfter: place.after,
      asksBefore: place.asksBefore,
      moves: figureMoves(spec),
      startsAt: at < 0 || !content.length ? 0 : at / content.length,
    }
  })
}

async function writeOne(m: FigureMaterial, lesson: Lesson, section: OutlineSection, written: Record<string, string>, figures: boolean, ctx: Ctx): Promise<SectionResult> {
  const first = sectionRequestFor(m, lesson, section.id, written, figures, ctx.cache)
  const expect = expectationFor(m, lesson, section.id, figures)
  const prefix = `${ctx.runId}:${m.id}:${section.id}:${figures ? 'on' : 'off'}:`
  // The section writer takes a failed call for the provider's failure and ends the section. A call the ledger
  // refused, or one whose cost couldn't be accounted for, must end the whole run instead: it is kept and thrown again.
  let stop: Error | null = null
  // The app streams a section; here each attempt is one whole call, checked and rewritten by the same code.
  const outcome = await writeCheckedSection({
    expect,
    first,
    rewrite: (draft, problems) => rewriteRequest(first, draft, problems),
    call: async (req, attempt) => {
      const out = await callModel({ callId: `${prefix}${attempt}`, step: 'section', model: ctx.model, system: req.system, prompt: req.prompt, maxOutputTokens: req.maxOutputTokens, promptCache: ctx.cache === 'instructions' && req.stableSystem ? 'system' : uncached(ctx.cache) }, ctx).catch((err) => {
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
  const checked = checkSection(content, expect)
  return {
    lecture: m.id,
    section: section.id,
    title: section.title,
    kind: section.kind,
    figures,
    planned: (expect.figures ?? []).map((f) => f.type),
    status: outcome?.status ?? 'not-written',
    attempts: outcome?.attempts ?? ctx.records.filter((r) => r.callId.startsWith(prefix)).length,
    setAside: content.includes(`"type":"${UNREADABLE_FIGURE_TYPE}"`),
    warnings: (outcome?.warnings ?? []).map((w) => w.code),
    blocks: figureBlocks(parseSection(section.id, content)).length,
    drawn: measureFigures(section.id, content),
    words: checked.words,
    promptChars: first.system.length + first.prompt.length,
    ...sumOf(ctx.records, prefix),
    content,
  }
}

/**
 * The whole evaluation, in order of what matters most, so a run that reaches its budget has measured the most it
 * could: each taught lecture planned and written with figures on; then each section that carries a figure written
 * again without one; then the lectures no figure fits, planned; then the taught lectures planned with figures off.
 */
export async function evaluate(o: { ctx: Ctx; lectures?: string[]; parts?: Parts; dryRun: boolean; log?: (line: string) => void }): Promise<Evaluation> {
  const { ctx } = o
  const parts = o.parts ?? ALL_PARTS
  const log = o.log ?? (() => {})
  const wanted = (m: FigureMaterial) => !o.lectures || o.lectures.includes(m.id)
  const out: Evaluation = { runId: ctx.runId, model: ctx.model, cache: ctx.cache, dryRun: o.dryRun, plans: [], sections: [], lessons: {}, stopped: null }
  const usd = (n: number) => `USD ${n.toFixed(4)}`
  try {
    for (const m of TAUGHT.filter(wanted)) {
      const planned = await planLecture(m, true, ctx)
      out.plans.push(planned.result)
      log(`${m.id.padEnd(22)} plan (figures on)   ${planned.result.status.padEnd(9)} ${planned.result.planned.length} figure(s)  ${usd(planned.result.costUsd)}`)
      if (!planned.lesson) continue
      const written: Record<string, string> = {}
      out.lessons[m.id] = { ...planned.lesson, sections: written }
      for (const section of planned.lesson.outline) {
        const result = await writeOne(m, planned.lesson, section, written, true, ctx)
        out.sections.push(result)
        log(`${m.id.padEnd(22)} ${section.id.padEnd(3)} ${result.status.padEnd(9)} calls ${result.attempts}  figures ${result.drawn.length}/${result.planned.length}  ${usd(result.costUsd)}  ${(result.latencyMs / 1000).toFixed(1)} s`)
        // A later section builds on this one: without it, the rest of the lesson can't be written.
        if (result.status !== 'complete') break
        written[section.id] = result.content
      }
    }
    if (parts.pairs)
      for (const withFigure of out.sections.filter((s) => s.figures && s.planned.length && s.status === 'complete')) {
        const m = MATERIALS.find((x) => x.id === withFigure.lecture)!
        const lesson = out.lessons[m.id]
        const before = Object.fromEntries(Object.entries(lesson.sections).filter(([id]) => lesson.outline.findIndex((s) => s.id === id) < lesson.outline.findIndex((s) => s.id === withFigure.section)))
        const result = await writeOne(m, lesson, lesson.outline.find((s) => s.id === withFigure.section)!, before, false, ctx)
        out.sections.push(result)
        log(`${m.id.padEnd(22)} ${withFigure.section.padEnd(3)} without a figure: ${result.status}  ${usd(result.costUsd)}  ${(result.latencyMs / 1000).toFixed(1)} s`)
      }
    if (parts.controls)
      for (const m of CONTROLS.filter(wanted)) {
        const planned = await planLecture(m, true, ctx)
        out.plans.push(planned.result)
        log(`${m.id.padEnd(22)} plan (control)      ${planned.result.status.padEnd(9)} ${planned.result.planned.length} figure(s)  ${usd(planned.result.costUsd)}`)
      }
    if (parts.plansOff)
      for (const m of TAUGHT.filter(wanted)) {
        const planned = await planLecture(m, false, ctx)
        out.plans.push(planned.result)
        log(`${m.id.padEnd(22)} plan (figures off)  ${planned.result.status.padEnd(9)} ${usd(planned.result.costUsd)}`)
      }
  } catch (err) {
    // The ledger refused a call, or a call's cost couldn't be accounted for: what was measured so far is reported,
    // and nothing more is spent.
    if (!(err instanceof BudgetExceededError) && !(err instanceof StopRunError)) throw err
    out.stopped = err instanceof BudgetExceededError ? `the budget was reached: ${err.message}` : err.message
    log(`Stopped: ${out.stopped}`)
  }
  return out
}

// ---------- what a run could cost ----------

/** Output a call usually writes, reasoning included, from the app's own usage on GPT-6.2 Sol (an estimate, not a bound). */
const USUAL_OUTPUT = { plan: 3700, section: 2200, figure: 300 }

/**
 * What the whole evaluation could cost at most, and what it is expected to cost, from the requests it would send
 * (their sizes are those of the hand-written plans: a model's own plan may have a section more or fewer).
 */
export function costPlan(model: string, lectures?: string[], parts: Parts = ALL_PARTS) {
  const lines: { what: string; calls: number; worstUsd: number; expectedUsd: number }[] = []
  const add = (what: string, sizes: { chars: number; limit: number; output: number }[]) =>
    lines.push({
      what,
      calls: sizes.length,
      worstUsd: sizes.reduce((n, s) => n + worstCaseUsd(model, { promptChars: s.chars, images: 0, maxOutputTokens: outputRoom(model, s.limit) }), 0),
      expectedUsd: sizes.reduce((n, s) => n + expectedUsd(model, { promptChars: s.chars, images: 0, outputTokens: s.output }), 0),
    })
  const wanted = (m: FigureMaterial) => !lectures || lectures.includes(m.id)
  const planSize = (m: FigureMaterial, figures: boolean) => {
    const req = planRequest({ ...planInputOf(m), figures })
    return { chars: req.system.length + req.prompt.length + 6000, limit: req.maxOutputTokens, output: USUAL_OUTPUT.plan + (figures ? 150 : 0) }
  }
  const taught = TAUGHT.filter(wanted)
  add('plans of the taught lectures, figures on', taught.map((m) => planSize(m, true)))
  const sections: { chars: number; limit: number; output: number }[] = []
  const pairs: { chars: number; limit: number; output: number }[] = []
  for (const m of taught) {
    const lesson = keptFrom(CANNED_PLANS[m.id], m, true)
    const written: Record<string, string> = {}
    for (const s of lesson.outline) {
      const size = (figures: boolean) => {
        const req = sectionRequestFor(m, lesson, s.id, written, figures)
        return { chars: req.system.length + req.prompt.length, limit: req.maxOutputTokens, output: USUAL_OUTPUT.section }
      }
      const has = !!plannedFigures(lesson.outline, lesson.plan, s.id, true)?.length
      sections.push({ ...size(true), output: USUAL_OUTPUT.section + (has ? USUAL_OUTPUT.figure : 0) })
      if (has) pairs.push(size(false))
      written[s.id] = cannedText(m, lesson, s, true)
    }
  }
  add('their sections, figures on', sections)
  // One section in six is rewritten once, from the app's own record.
  add('rewrites (about one section in six)', sections.filter((_, i) => i % 6 === 0))
  if (parts.pairs) add('the sections with a figure, written again without', pairs)
  if (parts.controls) add('plans of the lectures no figure fits', CONTROLS.filter(wanted).map((m) => planSize(m, true)))
  if (parts.plansOff) add('plans of the taught lectures, figures off', taught.map((m) => planSize(m, false)))
  return { lines, worstUsd: lines.reduce((n, l) => n + l.worstUsd, 0), expectedUsd: lines.reduce((n, l) => n + l.expectedUsd, 0), calls: lines.reduce((n, l) => n + l.calls, 0) }
}

// ---------- hand-written answers, for the dry run and the tests ----------

/** The text the hand-written answers give a section: the one written with its figure, or filler that passes the checks. */
export function cannedText(m: FigureMaterial, lesson: Lesson, s: OutlineSection, figures: boolean): string {
  const withFigure = FIGURE_SECTIONS[m.id]?.[s.title]
  if (withFigure) return figures ? withFigure : withFigure.replace(/^:::figure\n[\s\S]*?\n:::\n\n?/gm, '')
  const planned = new Map(lesson.plan.concepts.map((c) => [c.name, c]))
  return plainSection({
    title: s.title,
    kind: s.kind,
    pages: s.pages,
    concepts: (s.concepts ?? []).map((n) => planned.get(n) ?? { name: n }),
    workedExample: !!s.workedExample,
    roadmap: lesson.plan.concepts.map((c) => c.name),
  })
}

/**
 * Answers for bench/teach/fake.ts's stand-in providers: the hand-written plan of the lecture a request is about, or
 * the hand-written text of the section it asks for, with figures when the request asks for them. No model is involved:
 * a dry run measures the harness, never a model.
 */
export function cannedAnswers() {
  return (system: string, prompt: string) => {
    const m = MATERIALS.find((x) => prompt.includes(`Lecture: ${x.title}\n`))
    if (!m) return null
    if (system.includes('Plan a written lesson')) {
      const figures = system.includes('- figures: ')
      const plan = m.role === 'taught' ? CANNED_PLANS[m.id] : controlPlan(m)
      const object = figures ? plan : withoutFigures(plan)
      return { text: JSON.stringify(object), object }
    }
    const title = /^This section: (.+)$/m.exec(prompt)?.[1]
    if (!title || m.role !== 'taught') return null
    const figures = system.includes('Interactive figure')
    const lesson = keptFrom(CANNED_PLANS[m.id], m, true)
    const section = lesson.outline.find((s) => s.title === title)
    return section ? { text: cannedText(m, lesson, section, figures) } : null
  }
}
