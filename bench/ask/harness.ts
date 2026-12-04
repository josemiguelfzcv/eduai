import { createHash } from 'node:crypto'
import { buildAskContext } from '../../app/lib/server/ask-context'
import { checkAnswer } from '../../app/lib/lesson-checks'
import { escalation } from '../../app/lib/server/model-routing'
import { askRequestV2 } from '../../app/lib/server/prompts-v2'
import { studentNotesText } from '../../app/lib/server/prompts'
import { callModel, type CallContext, type CallRecord } from '../teach/models'
import { CASES, LECTURE, OUTLINE, PAGES, PLAN, SECTIONS, SKILLS, type AskCase } from './fixtures'

// Runs the Ask Lyceo cases through the app's own context builder and request (ask-context.ts, prompts-v2.ts), on each
// configuration: one model for every question, or the routed setup (GPT-6 Luna, handing to GPT-6.2 Sol what the
// escalation rules pick, and what fails its check). Every call goes through the teaching benchmark's accounting
// (callModel: reserved against the shared ledger first, priced from the provider's own usage). Answers are scored by
// deterministic checks here; usefulness is for people to rate, from a blind sheet.

export type Config = { id: string; label: string; model: string; routed?: { quick: string; strong: string } }

export const CONFIGS: Config[] = [
  { id: 'luna', label: 'GPT-6 Luna for every question', model: 'gpt-6-luna' },
  { id: 'sol', label: 'GPT-6.2 Sol for every question', model: 'gpt-6.2-sol' },
  { id: 'terra', label: 'GPT-6.1 Terra for every question', model: 'gpt-6.1-terra' },
  { id: 'routed', label: 'Luna, escalating to Sol (Lyceo v2)', model: 'gpt-6-luna', routed: { quick: 'gpt-6-luna', strong: 'gpt-6.2-sol' } },
]

export type AskResult = {
  config: string
  caseId: string
  category: AskCase['category']
  model: string
  escalated: boolean
  escalationExpected: boolean
  reasons: string[]
  status: string
  answer: string
  /** Deterministic scores, each 0 or 1 (null where the case doesn't test it). */
  correct: number | null
  faithful: number | null
  correctsMisconception: number | null
  continues: number | null
  passesCheck: number
  latencyMs: number
  costUsd: number
  calls: number
}

/** Lower case, with curly apostrophes and quotes made straight, as models write both. */
const plain = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
const has = (text: string, alternatives: string[]) => alternatives.some((a) => plain(text).includes(plain(a)))

/** What the deterministic checks say about one answer. */
export function score(c: AskCase, answer: string) {
  const lower = plain(answer)
  const mentions = c.mustMention.every((alts) => has(lower, alts))
  const claims = c.mustNot.some((re) => new RegExp(re, 'i').test(lower))
  return {
    correct: mentions && !claims ? 1 : 0,
    faithful: c.category === 'not-in-source' || c.category === 'selection' ? (mentions ? 1 : 0) : null,
    correctsMisconception: c.category === 'misconception' ? (mentions && !claims ? 1 : 0) : null,
    continues: c.continues ? (lower.includes(c.continues.toLowerCase()) || mentions ? 1 : 0) : null,
    passesCheck: checkAnswer(answer).ok ? 1 : 0,
  }
}

/** The request a student asking this case's question would send. */
export function requestFor(c: AskCase) {
  const built = buildAskContext({
    lectureTitle: LECTURE,
    outline: OUTLINE,
    sections: SECTIONS,
    plan: PLAN,
    sectionId: c.sectionId,
    quote: c.quote ?? null,
    question: c.question,
    history: c.history ?? [],
    skills: SKILLS,
    pages: PAGES,
  })
  const question = c.quote ? `About this passage: "${c.quote}"\n\n${c.question}` : c.question
  const notes = studentNotesText({ career: 'Computer Science', learningStyle: null }, SKILLS.map((s) => ({ ...s, label: s.state })))
  const decided = escalation({
    question: c.question,
    quote: c.quote,
    history: (c.history ?? []).map((t) => ({ role: t.role, content: t.content })),
    strugglingSkills: built.struggling,
    graded: !!c.graded,
  })
  return { req: askRequestV2({ background: built.background, history: built.history, question, notes, depth: 'medium' }), decided }
}

export async function runCase(c: AskCase, config: Config, ctx: CallContext, runId: string): Promise<AskResult> {
  const { req, decided } = requestFor(c)
  const first = config.routed ? (decided.escalate ? config.routed.strong : config.routed.quick) : config.model
  const tries = config.routed ? [first, config.routed.strong] : [first, first]
  let calls = 0
  let cost = 0
  let latency = 0
  let answer = ''
  let status = 'failed'
  let model = first
  for (let i = 0; i < tries.length; i++) {
    model = tries[i]
    const started = Date.now()
    const out = await callModel(
      {
        callId: `${runId}:${config.id}:${c.id}:${i + 1}`,
        step: 'ask',
        model,
        system: req.system,
        messages: req.messages,
        maxOutputTokens: req.maxOutputTokens,
      },
      ctx,
    )
    latency += Date.now() - started
    calls += out.attempts
    cost += out.chargedUsd
    answer = out.text.trim()
    status = out.status
    // As in the app: an answer is kept once it is complete and passes its check; otherwise it is rewritten once.
    if (out.status === 'ok' && checkAnswer(answer).ok) break
  }
  const s = score(c, answer)
  return {
    config: config.id,
    caseId: c.id,
    category: c.category,
    model,
    escalated: !!config.routed && (decided.escalate || model === config.routed.strong),
    escalationExpected: c.escalate,
    reasons: decided.reasons,
    status,
    answer,
    ...s,
    latencyMs: latency,
    costUsd: Math.round(cost * 1e6) / 1e6,
    calls,
  }
}

/** How well the routing rules pick the questions that need the stronger model (no model call involved). */
export function escalationAccuracy(cases: AskCase[] = CASES) {
  let tp = 0
  let fp = 0
  let fn = 0
  let tn = 0
  const rows = cases.map((c) => {
    const { decided } = requestFor(c)
    if (decided.escalate && c.escalate) tp++
    else if (decided.escalate) fp++
    else if (c.escalate) fn++
    else tn++
    return { id: c.id, expected: c.escalate, decided: decided.escalate, reasons: decided.reasons }
  })
  return {
    rows,
    accuracy: (tp + tn) / cases.length,
    precision: tp + fp ? tp / (tp + fp) : 1,
    recall: tp + fn ? tp / (tp + fn) : 1,
    counts: { tp, fp, fn, tn },
  }
}

const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null)
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}
const pct = (x: number | null) => (x === null ? 'n/a' : `${Math.round(x * 100)}%`)

/** The report: per configuration, the deterministic scores, latency and cost; then the routing rules on their own. */
export function report(results: AskResult[], opts: { dryRun: boolean; runId: string }) {
  const routing = escalationAccuracy()
  const lines = [
    `# Ask Lyceo benchmark: ${opts.runId}`,
    '',
    opts.dryRun
      ? '**Dry run with fake providers.** The answers are canned, so the scores below test the harness, not any model.'
      : 'Paid run. Scores are deterministic checks (required facts present, wrong claims absent); usefulness is rated by people on the blind sheet.',
    '',
    '| Configuration | Correct | Faithful to the source | Corrects the misconception | Carries the conversation | Passes the answer check | Median latency | Cost | Calls |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const config of CONFIGS) {
    const mine = results.filter((r) => r.config === config.id)
    if (!mine.length) continue
    const latencies = mine.map((r) => r.latencyMs).sort((a, b) => a - b)
    lines.push(
      `| ${config.label} | ${pct(mean(mine.map((r) => r.correct)))} | ${pct(mean(mine.map((r) => r.faithful)))} | ${pct(mean(mine.map((r) => r.correctsMisconception)))} | ${pct(mean(mine.map((r) => r.continues)))} | ${pct(mean(mine.map((r) => r.passesCheck)))} | ${latencies[Math.floor(latencies.length / 2)]} ms | USD ${mine.reduce((n, r) => n + r.costUsd, 0).toFixed(4)} | ${mine.reduce((n, r) => n + r.calls, 0)} |`,
    )
  }
  lines.push(
    '',
    '## Escalation rules',
    '',
    `Accuracy ${pct(routing.accuracy)}, precision ${pct(routing.precision)}, recall ${pct(routing.recall)} on ${CASES.length} cases (${routing.counts.tp} escalated rightly, ${routing.counts.fp} needlessly, ${routing.counts.fn} missed).`,
    '',
    '| Case | Should escalate | Escalated | Why |',
    '| --- | --- | --- | --- |',
    ...routing.rows.map((r) => `| ${r.id} | ${r.expected ? 'yes' : 'no'} | ${r.decided ? 'yes' : 'no'} | ${r.reasons.join(', ') || '-'} |`),
    '',
    '## By case',
    '',
    '| Case | Category | ' + CONFIGS.map((c) => c.id).join(' | ') + ' |',
    '| --- | --- | ' + CONFIGS.map(() => '---').join(' | ') + ' |',
    ...CASES.map(
      (c) =>
        `| ${c.id} | ${c.category} | ${CONFIGS.map((cfg) => {
          const r = results.find((x) => x.config === cfg.id && x.caseId === c.id)
          return r ? `${r.correct ? 'correct' : 'wrong'}${r.escalated ? ' (Sol)' : ''}` : '-'
        }).join(' | ')} |`,
    ),
  )
  return `${lines.join('\n')}\n`
}

/** A blind rating sheet: every answer under a code, in an order that hides which configuration wrote it. */
export function ratingSheet(results: AskResult[], runId: string) {
  const code = (r: AskResult) => createHash('sha256').update(`${runId}:${r.config}:${r.caseId}`).digest('hex').slice(0, 8)
  const rows = [...results].sort((a, b) => a.caseId.localeCompare(b.caseId) || code(a).localeCompare(code(b)))
  const csv = (s: string) => `"${s.replace(/"/g, '""')}"`
  const sheet = [
    'code,case,question,answer,correct (0-2),uses the lesson and passage (0-2),useful for learning (0-2),notes',
    ...rows.map((r) => {
      const c = CASES.find((x) => x.id === r.caseId)!
      return [code(r), r.caseId, csv(c.question), csv(r.answer), '', '', '', ''].join(',')
    }),
  ]
  const key = rows.map((r) => `${code(r)},${r.config},${r.model}`)
  return { sheet: `${sheet.join('\n')}\n`, key: `code,config,model\n${key.join('\n')}\n` }
}

export type { CallRecord }
