import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeProviders } from '../teach/fake'
import { assertLedgerCoversRuns, Ledger } from '../teach/ledger'
import { checkModels, modelClients, type CallRecord } from '../teach/models'
import { assertPricingFresh, worstCaseUsd } from '../teach/pricing'
import { privatePath } from '../teach/privacy'
import { LIMITS } from '../teach/cli'
import { CASES } from './fixtures'
import { CONFIGS, escalationAccuracy, ratingSheet, report, requestFor, runCase, type AskResult, type Config } from './harness'

// The Ask Lyceo benchmark. From the repository root:
//
//   npm run bench:ask -- rules                  the escalation rules on the fixtures (no model call, free)
//   npm run bench:ask -- dry                    the whole harness with fake providers (free; output in a temp folder)
//   npm run bench:ask -- plan                   what a paid run could cost at most, per configuration
//   npm run bench:ask -- run --configs luna,sol,routed --run-budget 1 --confirm-paid
//
// A paid run spends against the teaching benchmark's ledger and its limits (bench/private/ledger.jsonl: one ceiling
// for the whole experiment), refuses to run in CI, and writes only under bench/private/ask. Never run it without the
// owner's explicit approval of the spending.

const ROOT = process.cwd()
if (!existsSync(join(ROOT, 'bench', 'ask', 'run.ts'))) throw new Error('Run the Ask Lyceo benchmark from the repository root')
const PRIVATE = join(ROOT, 'bench', 'private')

type Args = Record<string, string | true>
function parseArgs(argv: string[]) {
  const out: Args = {}
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue
    const next = argv[i + 1]
    out[argv[i].slice(2)] = next && !next.startsWith('--') ? (i++, next) : true
  }
  return out
}

function configsFrom(a: Args): Config[] {
  if (typeof a.configs !== 'string') return CONFIGS
  const wanted = a.configs.split(',').map((s) => s.trim())
  const picked = CONFIGS.filter((c) => wanted.includes(c.id))
  if (picked.length !== wanted.length) throw new Error(`Unknown configuration in ${a.configs}. Known: ${CONFIGS.map((c) => c.id).join(', ')}`)
  return picked
}

/** Canned answers for the dry run, by case: right ones, a wrong one, and one that fails its check the first time. */
function cannedAnswers() {
  const seen = new Map<string, number>()
  const answers: Record<string, string> = {
    'def-query': 'A query is the vector a token uses to ask what it needs; it is compared with every key by a dot product.',
    'math-sqrt': 'It keeps the variance of the scores at about 1 instead of $d_k$, so the softmax doesn’t saturate and its gradients don’t vanish.',
    'multi-step-weights': 'The weights are $e^0/(e^0+e^{\\ln 3}) = 1/4 = 0.25$ and $3/4 = 0.75$.',
    'follow-up-scale': 'They stay the same as before (about 0.27 and 0.73): adding 5 to both multiplies numerator and denominator by $e^5$.',
    'ambiguous-normalized': 'If you mean the weights: yes, softmax makes the weights for each query sum to one. The scores themselves are only scaled.',
    'misconception-symmetric': 'Yes, it is symmetric.',
    'selection-row': 'Each row belongs to one query: softmax normalizes over that query’s keys, so each row sums to one.',
    'escalate-gradient': 'For one query, $\\partial a_i / \\partial s_j = a_i(\\delta_{ij} - a_j)$: derive it with the quotient rule.',
    'escalate-confused': 'Exponentiating makes every weight positive, even for negative scores, and gives larger scores a bigger share.',
    'not-in-source': 'Your lecture doesn’t cover FlashAttention; beyond the slides, it computes the same result in tiles to save memory.',
  }
  return (system: string, prompt: string) => {
    if (!system.includes('You are "Ask Lyceo"')) return null
    const c = [...CASES].reverse().find((x) => prompt.includes(x.question))
    if (!c) return null
    const n = (seen.get(c.id) ?? 0) + 1
    seen.set(c.id, n)
    if (c.id === 'math-sqrt' && n === 1) return { text: 'It rescales them by $\\frac{1}{$.' }
    return { text: answers[c.id] }
  }
}

async function runAll(o: { configs: Config[]; ledger: Ledger; fetch?: typeof fetch; keys: { anthropicKey?: string; openaiKey?: string }; outDir: string; runId: string; dryRun: boolean }) {
  const records: CallRecord[] = []
  const ctx = {
    ledger: o.ledger,
    modelFor: modelClients({ ...o.keys, fetch: o.fetch }),
    record: (r: CallRecord) => records.push(r),
    sleep: o.dryRun ? async () => {} : undefined,
  }
  const results: AskResult[] = []
  for (const config of o.configs)
    for (const c of CASES) {
      const r = await runCase(c, config, ctx, o.runId)
      results.push(r)
      console.log(`${config.id.padEnd(7)} ${c.id.padEnd(26)} ${r.model.padEnd(14)} ${r.correct ? 'correct' : 'wrong  '} USD ${r.costUsd.toFixed(5)}`)
    }
  mkdirSync(o.outDir, { recursive: true })
  writeFileSync(join(o.outDir, 'results.jsonl'), results.map((r) => JSON.stringify(r)).join('\n') + '\n')
  writeFileSync(join(o.outDir, 'calls.jsonl'), records.map((r) => JSON.stringify(r)).join('\n') + '\n')
  writeFileSync(join(o.outDir, 'report.md'), report(results, { dryRun: o.dryRun, runId: o.runId }))
  const blind = ratingSheet(results, o.runId)
  writeFileSync(join(o.outDir, 'rating-sheet.csv'), blind.sheet)
  writeFileSync(join(o.outDir, 'rating-key.csv'), blind.key)
  console.log(`\nReport, blind rating sheet and its key: ${o.outDir}`)
  return results
}

export async function main(argv: string[]) {
  const [command] = argv
  const a = parseArgs(argv.slice(1))
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-ask`
  if (command === 'rules') {
    const r = escalationAccuracy()
    for (const row of r.rows) console.log(`${row.id.padEnd(26)} should ${row.expected ? 'escalate' : 'stay    '}  ${row.decided ? 'escalated' : 'stayed   '}  ${row.reasons.join(', ')}`)
    console.log(`\naccuracy ${(r.accuracy * 100).toFixed(0)}%, precision ${(r.precision * 100).toFixed(0)}%, recall ${(r.recall * 100).toFixed(0)}%`)
    return
  }
  if (command === 'dry') {
    const outDir = mkdtempSync(join(tmpdir(), 'lyceo-ask-dry-'))
    const fake = fakeProviders(cannedAnswers())
    const ledger = new Ledger(join(outDir, 'ledger.jsonl'), LIMITS, runId)
    await runAll({ configs: configsFrom(a), ledger, fetch: fake.fetch, keys: { anthropicKey: 'dry-run', openaiKey: 'dry-run' }, outDir, runId, dryRun: true })
    return
  }
  if (command === 'plan') {
    let total = 0
    for (const config of configsFrom(a)) {
      let worst = 0
      for (const c of CASES) {
        const { req } = requestFor(c)
        const size = { promptChars: req.system.length + req.messages.reduce((n, m) => n + m.content.length, 0), images: 0, maxOutputTokens: req.maxOutputTokens }
        // At most two answers per case: the first, and a rewrite on the stronger model.
        worst += worstCaseUsd(config.routed?.strong ?? config.model, size) * 2
      }
      total += worst
      console.log(`${config.label}: at most USD ${worst.toFixed(3)} for ${CASES.length} cases`)
    }
    console.log(`All of them: at most USD ${total.toFixed(3)} (a ceiling; real runs cost far less).`)
    return
  }
  if (command === 'run') {
    if (a['confirm-paid'] !== true) throw new Error('A paid run needs --confirm-paid, and the owner’s approval of the spending. Run "plan" first.')
    if (process.env.GITHUB_ACTIONS || process.env.CI) throw new Error('Paid runs are refused in CI.')
    const budget = Number(a['run-budget'])
    if (!(budget > 0)) throw new Error('A paid run needs --run-budget USD, the most it may spend.')
    assertPricingFresh()
    const keys = { anthropicKey: process.env.ANTHROPIC_API_KEY, openaiKey: process.env.OPENAI_API_KEY }
    const configs = configsFrom(a)
    const models = [...new Set(configs.flatMap((c) => [c.model, ...(c.routed ? [c.routed.strong] : [])]))]
    const available = await checkModels(models, keys)
    if (available.some((m) => !m.available)) throw new Error(`Not every model is available to these keys: ${available.map((m) => `${m.model}: ${m.detail}`).join('; ')}`)
    const ledgerFile = privatePath(join(PRIVATE, 'ledger.jsonl'), { what: 'The spending ledger' })
    const outDir = privatePath(join(PRIVATE, 'ask', 'runs', runId), { what: 'The Ask Lyceo run' })
    const ledger = new Ledger(ledgerFile, { ...LIMITS, runCapUsd: budget }, runId, { lock: true })
    try {
      assertLedgerCoversRuns(ledger, join(PRIVATE, 'runs'))
      await runAll({ configs, ledger, keys, outDir, runId, dryRun: false })
    } finally {
      ledger.release()
    }
    return
  }
  console.log('Commands: rules, dry, plan, run. See bench/ask/README.md.')
}

if (process.argv[1]?.endsWith(join('bench', 'ask', 'run.ts')))
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
