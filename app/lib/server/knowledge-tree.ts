import 'server-only'
import type { IdeaTreeFields } from '../academy'
import { isProof, type Facet } from '../mastery'
import { materialInfos, type Learning } from './learning-data'

function treeSetting(value: string | undefined, mode: string | undefined): boolean {
  const setting = value?.trim().toLowerCase()
  if (!setting) return mode === 'development'
  return ['on', '1', 'true'].includes(setting)
}

/** Open the tree by default on the local development server. Explicit values take precedence. */
export function knowledgeTreeEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return treeSetting(env.LYCEO_KNOWLEDGE_TREE, env.NODE_ENV)
}

/** Use the photographic scene when the tree is enabled. */
export function cinematicTreeEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return treeSetting(env.LYCEO_TREE_CINEMATIC, env.NODE_ENV)
}

const FACET_ORDER: Facet[] = ['conceptual', 'procedural', 'application']

/**
 * What the tree reads of each active skill of a course beyond its state (IdeaTreeFields), from the records the state
 * itself comes from: the skill map's sources and the answers. Read only; nothing is written or asked of a model.
 */
export function treeFieldsFor(l: Learning, courseId: number): Map<number, IdeaTreeFields> {
  const where = new Map<number, number[]>()
  for (const m of materialInfos(l)) {
    if (m.courseId !== courseId) continue
    for (const id of m.skillIds) where.set(id, [...(where.get(id) ?? []), m.id])
  }
  const out = new Map<number, IdeaTreeFields>()
  for (const s of l.active) {
    if (s.academy_course_id !== courseId) continue
    const st = l.states.get(s.id)
    const answers = l.answers.filter((a) => a.skillId === s.id)
    const shown = new Set(answers.filter(isProof).map((a) => a.facet))
    out.set(s.id, {
      materialIds: [...new Set(where.get(s.id) ?? [])].sort((a, b) => a - b),
      facets: FACET_ORDER.filter((f) => s.facets.includes(f)),
      shownFacets: FACET_ORDER.filter((f) => shown.has(f)),
      evidence: {
        answers: st?.answers ?? 0,
        onOwn: st?.proofs ?? 0,
        days: st?.proofDays.length ?? 0,
        uncertain: st?.uncertain ?? 0,
        lastHelp: st?.lastHelp ?? null,
      },
    })
  }
  return out
}
