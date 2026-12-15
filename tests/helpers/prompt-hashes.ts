import { createHash } from 'node:crypto'
import { CANNED_PLANS, FIGURE_SECTIONS, plainSection, withoutFigures } from '../../bench/figures/canned'
import { MATERIALS, planInputOf, TAUGHT, type FigureMaterial } from '../../bench/figures/materials'
import type { TechnicalDepth } from '../../app/lib/depth'
import type { PageText } from '../../app/lib/skill-map'
import type { OutlineSection } from '../../app/lib/written-lesson'

// The requests Lyceo builds for fixed inputs (the lectures of the figures evaluation, planned and then written
// section by section at each depth), as hashes. tests/fixtures/prompts-before-figures.json holds them as they were
// at commit 62a18e7, before figures reached the prompts: the same function, run on that commit's prompt builders.
// Plan requests and saved curricula are held to those hashes. Historical section hashes remain a reference:
// pedagogical instructions may intentionally improve without changing the curriculum or enabling figures.
//
// To compute them again from that commit: check it out beside this tree (git worktree add <dir> 62a18e7), import its
// app/lib/server/prompts-v2.ts and its copy of zod, and call promptHashes with a `keep` made of its own readPlan,
// assignOrphans, withIntroduction and completeOrientation, in the order ensureLesson called them there.

type Plan = { concepts: { name: string; keyResult?: string | null }[] }
type Request = { system: string; prompt: string; maxOutputTokens: number }

export type PromptBuilders<P extends Plan> = {
  planRequest: (o: ReturnType<typeof planInputOf>) => Request & { schema: unknown }
  /** The planner's answer made into what a lesson is kept with. */
  keep: (raw: Record<string, unknown>, m: FigureMaterial) => { outline: OutlineSection[]; plan: P; filled: string[] }
  sectionRequestV2: (o: {
    lectureTitle: string
    outline: OutlineSection[]
    plan: P
    sectionId: string
    skillNames: string[]
    written: Record<string, string>
    pages: PageText[]
    notes: string
    graded: boolean
    depth: TechnicalDepth
  }) => Request
  toJSONSchema: (schema: never) => unknown
}

const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16)

/** A section's text without its figure blocks: what a lesson written before figures holds. */
export const withoutFigureBlocks = (text: string) => text.replace(/^:::figure\n[\s\S]*?\n:::\n\n?/gm, '')

export const NOTES = 'About this student:\n- Pace: Use a normal pace.'

/** The text a section of a taught lecture is given in the tests and the dry run: its figure section, or filler. */
export function cannedSection(m: FigureMaterial, s: OutlineSection, plan: Plan): string {
  const planned = new Map(plan.concepts.map((c) => [c.name, c]))
  return (
    FIGURE_SECTIONS[m.id]?.[s.title] ??
    plainSection({
      title: s.title,
      kind: s.kind,
      pages: s.pages,
      concepts: (s.concepts ?? []).map((n) => planned.get(n) ?? { name: n }),
      workedExample: !!s.workedExample,
      roadmap: plan.concepts.map((c) => c.name),
    })
  )
}

export function promptHashes<P extends Plan>(b: PromptBuilders<P>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of MATERIALS) {
    const req = b.planRequest(planInputOf(m))
    out[`plan/${m.id}`] = sha({ system: req.system, prompt: req.prompt, maxOutputTokens: req.maxOutputTokens, schema: b.toJSONSchema(req.schema as never) })
  }
  for (const m of TAUGHT) {
    const kept = b.keep(withoutFigures(CANNED_PLANS[m.id]), m)
    out[`kept-plan/${m.id}`] = sha({ outline: kept.outline, plan: kept.plan, filled: kept.filled })
    const written: Record<string, string> = {}
    for (const s of kept.outline) {
      for (const depth of ['low', 'medium', 'high'] as const) {
        const req = b.sectionRequestV2({
          lectureTitle: m.title,
          outline: kept.outline,
          plan: kept.plan,
          sectionId: s.id,
          skillNames: m.skills.filter((k) => s.skillIds.includes(k.id)).map((k) => k.name),
          written,
          pages: m.pages,
          notes: NOTES,
          graded: false,
          depth,
        })
        out[`section/${m.id}/${s.id}/${depth}`] = sha(req)
      }
      written[s.id] = withoutFigureBlocks(cannedSection(m, s, kept.plan))
    }
  }
  return out
}
