import 'server-only'
import { z } from 'zod'
import { findQuote, MAX_IDEAS, sameName, verifyIdeas, type ProposedIdea, type VerifiedIdea } from '../skill-map'
import { HttpError } from './auth'
import { generationJobsEnabled, type GenerationJobInput } from './generation-jobs'
import { generationVersion, GenerationWorkError, runGenerationWork } from './generation-work'
import type { proposeSkillMap } from './learning'
import type { MaterialRow } from './learning-data'
import { failedBeforeProvider } from './model-call'

type MapRequest = Omit<Parameters<typeof proposeSkillMap>[0], 'signal'>
export type MaterialMapSnapshot = {
  version: 1
  sourceVersion: string
  material: MaterialRow
  /** Exact inputs of the first request. New course skills never replace them halfway through a retry. */
  request: MapRequest
}

const sourceVersion = (material: MaterialRow, pages: MapRequest['pages']) => generationVersion({
  id: material.id, title: material.title, kind: material.kind, courseId: material.academy_course_id,
  policy: material.policy, createdAt: material.created_at, pages,
})

export function materialMapJob(material: MaterialRow, request: MapRequest): GenerationJobInput<MaterialMapSnapshot> {
  // Copy the serializable request fields explicitly: structural typing can otherwise admit an extra signal.
  const frozen: MapRequest = {
    title: request.title, courseName: request.courseName, pages: request.pages, existing: request.existing,
    graded: request.graded, userId: request.userId,
  }
  const source = sourceVersion(material, frozen.pages)
  return {
    userId: request.userId,
    materialId: material.id,
    task: 'material-map',
    sourceVersion: source,
    snapshot: { version: 1, sourceVersion: source, material, request: frozen },
  }
}

const checkpointSchema = z.object({
  version: z.literal(1),
  requestVersion: z.string(),
  phase: z.enum(['verified', 'persisting', 'persisted']),
  ideas: z.array(z.object({
    name: z.string().min(1).max(120),
    objective: z.string().max(300).nullable(),
    facets: z.array(z.enum(['conceptual', 'procedural', 'application'])).min(1).max(3),
    pages: z.array(z.number().int().positive()).max(6),
    quote: z.string().max(300).nullable(),
    origin: z.enum(['extracted', 'inferred']),
    existingSkillId: z.number().int().positive().nullable(),
    joined: z.boolean(),
  })).min(1).max(MAX_IDEAS),
})
type MapCheckpoint = z.infer<typeof checkpointSchema>

const INVALID_SAVED = 'Lyceo couldn’t verify this saved map. It needs a recovery check before another attempt.'
const PERSISTENCE_UNCERTAIN = 'This map was interrupted while saving and needs a recovery check before it can continue.'

function checkedCheckpoint(value: unknown, snapshot: MaterialMapSnapshot): MapCheckpoint | null {
  if (value === null || value === undefined) return null
  const parsed = checkpointSchema.safeParse(value)
  if (!parsed.success || parsed.data.requestVersion !== generationVersion(snapshot.request))
    throw new GenerationWorkError(INVALID_SAVED, false, 409)
  const saved = parsed.data
  const pages = new Set(snapshot.request.pages.map((p) => p.n))
  const existing = new Map(snapshot.request.existing.map((s) => [s.id, s]))
  // This is a private checkpoint from verifyIdeas, not a new model proposal. Check its references and provenance
  // without rerunning verifyIdeas on already-merged ideas (which would discard pages from duplicate proposals).
  for (const idea of saved.ideas) {
    const joined = idea.existingSkillId === null ? null : existing.get(idea.existingSkillId)
    if (!idea.name.trim() || idea.pages.some((p) => !pages.has(p))
      || (idea.existingSkillId !== null && !joined)
      || idea.joined !== (!!joined && !sameName(joined.name, idea.name))
      || (idea.origin === 'inferred' && idea.quote !== null)
      || (idea.origin === 'extracted' && (!idea.quote || !findQuote(idea.quote, snapshot.request.pages).length)))
      throw new GenerationWorkError(INVALID_SAVED, false, 409)
  }
  return saved
}

/** Store boundaries are explicit so the durable workflow can be tested without a model or a PostgREST server. */
export type MaterialMapOperations<R> = {
  read: () => Promise<MaterialRow>
  propose: (request: MapRequest, signal?: AbortSignal) => Promise<ProposedIdea[]>
  write: (material: MaterialRow, ideas: VerifiedIdea[]) => Promise<void>
  markMapped: () => Promise<void>
  view: () => Promise<R>
}

/**
 * One map operation. A verified checkpoint can be saved without paying again. writeSkillMap changes several rows:
 * fence it before starting and record that it has started BEFORE the first mutation. A lost writer is never
 * replaced by a second writer. Once the entire write returned, only the idempotent mapped marker remains.
 */
export async function runMaterialMap<R>(
  input: GenerationJobInput<MaterialMapSnapshot>,
  operations: MaterialMapOperations<R>,
  options: { signal?: AbortSignal; waitMs?: number } = {},
): Promise<R> {
  const durable = generationJobsEnabled()
  await runGenerationWork(input, async (work) => {
    const snapshot = work.snapshot
    if (!durable) {
      // Rollout is independent of the migration. Without jobs, keep the original errors and cleanup/retry flow;
      // the wrapper still attributes any provider usage to this material.
      work.signal.throwIfAborted()
      const proposed = await operations.propose(snapshot.request, work.signal)
      const ideas = verifyIdeas(proposed, snapshot.request.pages, snapshot.request.existing)
      if (!ideas.length) throw new HttpError(422, 'Lyceo couldn’t find ideas to practice in this material.')
      await operations.write(snapshot.material, ideas)
      await operations.markMapped()
      return { mapped: true, materialId: input.materialId }
    }
    if (snapshot.version !== 1 || snapshot.material.id !== input.materialId || snapshot.request.userId !== input.userId
      || snapshot.sourceVersion !== sourceVersion(snapshot.material, snapshot.request.pages))
      throw new GenerationWorkError(INVALID_SAVED, false, 409)

    const current = async () => {
      const material = await operations.read()
      if (material.status === 'mapped') return material
      if (material.status !== 'extracted') throw new HttpError(409, 'Lyceo hasn’t read this material yet.')
      if (material.academy_course_id === null) throw new HttpError(409, 'Put this material in a course first.')
      if (sourceVersion(material, snapshot.request.pages) !== snapshot.sourceVersion)
        throw new GenerationWorkError('This material changed while its ideas were being mapped. The saved attempt needs a recovery check.', false, 409)
      return material
    }
    if ((await current()).status === 'mapped') return { mapped: true, materialId: input.materialId }

    let saved = checkedCheckpoint(work.saved, snapshot)
    if (saved?.phase === 'persisting') throw new GenerationWorkError(PERSISTENCE_UNCERTAIN, false, 409)

    if (!saved) {
      await work.beforePaid()
      let proposed: ProposedIdea[]
      try {
        proposed = await operations.propose(snapshot.request, work.signal)
      } catch (err) {
        if (!work.signal.aborted && failedBeforeProvider(err)) work.outcomeKnown()
        throw err
      }
      work.outcomeKnown()
      const ideas = verifyIdeas(proposed, snapshot.request.pages, snapshot.request.existing)
      if (!ideas.length) throw new HttpError(422, 'Lyceo couldn’t find ideas to practice in this material.')
      saved = { version: 1, requestVersion: generationVersion(snapshot.request), phase: 'verified', ideas }
      await work.checkpoint(saved)
    }

    if (saved.phase === 'verified') {
      await work.assertCurrent()
      if ((await current()).status === 'mapped') return { mapped: true, materialId: input.materialId }
      await work.checkpoint({ ...saved, phase: 'persisting' }, { retrySafe: false })
      try {
        await work.assertCurrent()
        await operations.write(snapshot.material, saved.ideas)
      } catch {
        // Its cleanup and inserts are not a transaction. Even a known provider response cannot make an uncertain
        // database write safe to repeat while the original writer might still be finishing.
        throw new GenerationWorkError(PERSISTENCE_UNCERTAIN, false, 409)
      }
      saved = { ...saved, phase: 'persisted' }
      await work.checkpoint(saved, { retrySafe: true })
    }

    await work.assertCurrent()
    await operations.markMapped()
    return { mapped: true, materialId: input.materialId }
  }, options)
  // A job stores an outcome marker. Every caller, including followers and reloads, reads the current public view.
  return operations.view()
}
