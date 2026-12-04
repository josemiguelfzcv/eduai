import 'server-only'
import type { TechnicalDepth } from '../depth'
import type { OutlineSection, ReadingAnchor } from '../written-lesson'
import { HttpError } from './auth'
import { GenerationLeaseLostError, type GenerationLease } from './generation-jobs'
import type { LessonPlan } from './prompts-v2'
import { pgCode, trustedDb } from './trusted-db'

/** Canonical public lesson fields, with the same names as material_lessons/lessonOf. */
export type SavedGenerationPlan = {
  id: number
  outline: OutlineSection[]
  current_section: string | null
  completed_sections: string[]
  position: ReadingAnchor | null
  plan: LessonPlan | null
  depth: TechnicalDepth | null
}
export type GenerationPlanWrite = {
  outline: OutlineSection[]
  model: string
  promptVersion: string
  plan: LessonPlan | null
  depth: TechnicalDepth | null
}
export type GenerationSectionWrite = {
  content: string
  model: string
  status: 'complete' | 'failed'
  attempts: number
  problems: { code: string; message: string; level: 'error' | 'warning' }[]
  depth: TechnicalDepth | null
}
export type SavedGenerationSection = { content: string; status: 'complete' | 'failed' }

const UNAVAILABLE = 'Lyceo couldn’t save this lesson right now. Please try again in a moment.'
function db() {
  const sql = trustedDb()
  if (!sql) throw new HttpError(503, UNAVAILABLE)
  return sql
}
async function call<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (err) {
    if (err instanceof HttpError) throw err
    if (pgCode(err) === '42501') throw new HttpError(404, 'That lesson is not available.')
    console.error(JSON.stringify({ event: 'generation_persistence_unavailable', code: pgCode(err) ?? 'unknown' }))
    throw new HttpError(503, UNAVAILABLE)
  }
}

/**
 * Fences and persists in one Postgres transaction. All target identifiers come from the owned job, not the payload.
 * A conflict returns the already-kept canonical lesson, never the losing proposal. The caller still completes its
 * job with that canonical result; a lost response is recovered from its prior provider checkpoint/public row.
 */
export async function saveGenerationPlan(lease: GenerationLease, value: GenerationPlanWrite): Promise<SavedGenerationPlan> {
  return call(async () => {
    const sql = db()
    const [row] = await sql`select private.generation_plan_save(
      ${lease.userId}::uuid, ${lease.jobId}::uuid, ${lease.token}::uuid, ${lease.fence}::integer,
      ${sql.json(value as never)}
    ) as value`
    if (!row.value) throw new GenerationLeaseLostError()
    return { ...row.value, id: Number(row.value.id) } as SavedGenerationPlan
  })
}

/**
 * Preserves complete content; only absent/null/failed sections can change. The returned content/status are the
 * canonical row, including when another completed result already exists. The job row stays locked until this
 * transaction (including current_section) has committed or rolled back.
 */
export async function saveGenerationSection(lease: GenerationLease, value: GenerationSectionWrite): Promise<SavedGenerationSection> {
  return call(async () => {
    const sql = db()
    const [row] = await sql`select private.generation_section_save(
      ${lease.userId}::uuid, ${lease.jobId}::uuid, ${lease.token}::uuid, ${lease.fence}::integer,
      ${sql.json(value as never)}
    ) as value`
    if (!row.value) throw new GenerationLeaseLostError()
    return row.value as SavedGenerationSection
  })
}
