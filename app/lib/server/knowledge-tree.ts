import 'server-only'
import type { IdeaTreeFields } from '../academy'
import { isProof, type Facet } from '../mastery'
import { materialInfos, type Learning } from './learning-data'

/**
 * LYCEO_KNOWLEDGE_TREE: whether a course's Knowledge Map opens as the Tree of Knowledge. Off unless it says on, 1 or
 * true; off, the page is the list it has always been, and the course's details carry nothing more.
 */
export function knowledgeTreeEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return ['on', '1', 'true'].includes((env.LYCEO_KNOWLEDGE_TREE ?? '').trim().toLowerCase())
}

/**
 * LYCEO_TREE_CINEMATIC: whether the Tree of Knowledge is shown on the approved pictures (the whole tree, and the
 * close-up a branch opens in) instead of the painted tree. Off unless it says on, 1 or true; and it does nothing
 * unless LYCEO_KNOWLEDGE_TREE is on as well. It changes how the tree looks and nothing it knows: the same course
 * details, the same states from the same policy, the same list view. Nothing is written, and no model is asked.
 */
export function cinematicTreeEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return ['on', '1', 'true'].includes((env.LYCEO_TREE_CINEMATIC ?? '').trim().toLowerCase())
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
