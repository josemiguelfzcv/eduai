import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { COHORT, student } from './cohort'
import { dryRun, report, runCohort } from './harness'

// The Adaptive Teaching Engine's evaluation, without a model. From the repository root:
//
//   npm run bench:adaptive -- dry                 the cohort S0 to S8 through the app's own loaders and request
//                                                 builders, held to the seven properties (no model call, free)
//   npm run bench:adaptive -- show S3 [section]   what the planner, and each section (or one), would be told about
//                                                 one student of the cohort (free; nobody in the cohort is a person)
//
// Both take --figures off. Nothing here calls a model or spends anything. See README.md.

const ROOT = process.cwd()
if (!existsSync(join(ROOT, 'bench', 'adaptive', 'run.ts'))) throw new Error('Run the adaptive evaluation from the repository root')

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

export async function main(argv: string[]) {
  const [command, ...rest] = argv
  const a = parseArgs(rest)
  const figures = a.figures !== 'off'
  if (command === 'dry') {
    const run = await runCohort({ figures })
    console.log(report(run))
    const failed = run.flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `${r.dry.student.id}: ${c.what}`))
    if (failed.length) {
      console.error(`\n${failed.length} check(s) failed.`)
      process.exitCode = 1
    } else console.log(`\nAll ${run.length * run[0].checks.length} checks passed for ${run.length} students.`)
    return
  }
  if (command === 'show') {
    const s = student(rest[0] ?? '')
    const dry = await dryRun(s, { figures })
    const only = rest[1] && !rest[1].startsWith('--') ? rest[1] : null
    if (!only) {
      console.log(`=== ${s.id} ${s.name}: what the planner is told ===\n`)
      console.log(dry.adaptive.brief)
      console.log(`\n=== what the plan decided, as it is kept (a hand-written plan stands in for the planner) ===\n`)
      for (const c of dry.lesson.plan.concepts)
        console.log(`- ${c.name}: attention ${c.attention ?? 'standard'}${c.attentionWhy ? ` (${c.attentionWhy})` : ''}; builds on ${(c.buildsOn ?? []).join(', ') || 'nothing earlier'}; confronts ${(c.confront ?? []).map((m) => `"${m}"`).join(', ') || 'nothing'}`)
    }
    for (const sec of dry.sections.filter((x) => !only || x.id === only)) console.log(`\n=== ${sec.id} "${sec.title}": what the section is told ===\n\n${sec.brief}`)
    return
  }
  console.log(`Commands: dry, show <student> [section]. Students: ${COHORT.map((s) => s.id).join(', ')}. See bench/adaptive/README.md.`)
}

if (process.argv[1]?.endsWith(join('bench', 'adaptive', 'run.ts')))
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
