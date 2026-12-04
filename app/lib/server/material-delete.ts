import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { HttpError } from './auth'

// Deleting a lecture (any course material) and what goes with it. The file, the material, its written lesson and its
// Ask Lyceo conversation always go (the database cascades them from the material). The ideas it brought into the
// course's progress are the student's choice:
//   keep    they stay in the course, as before (a corrected version of the same lecture is coming, say);
//   remove  each idea that no other material or lesson of the course teaches leaves the progress tree: deleted if it
//           has no answers, hidden if it has (the database never lets a student delete answers: the
//           "skills_keep_evidence" policy), so its answers stay in the history but stop counting for mastery, the
//           study plan and Quick Checks. Ideas another material also teaches stay either way.
// Everything is read and written with the student's own session, under row-level security.

type DbResult<T> = { data: T | null; error: { message: string; code?: string } | null }
function must<T>(r: DbResult<T>): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

export type IdeasChoice = 'remove' | 'keep'

export function ideasChoice(value: string | null): IdeasChoice {
  if (value === null || value === 'keep') return 'keep'
  if (value === 'remove') return 'remove'
  throw new HttpError(400, 'Choose whether to remove or keep its ideas.')
}

export type DeletionImpact = {
  material: { id: number; title: string; courseId: number | null }
  /** Sections of its written lesson that will go. */
  sections: number
  /** Ask Lyceo messages about it that will go. */
  messages: number
  /** Ideas in the course that only this material teaches: the student chooses whether they go. */
  onlyHere: { id: number; name: string; answered: boolean }[]
  /** Ideas other materials or lessons also teach: they stay either way. */
  shared: number
}

/** What deleting a material would take with it. 404 for a material that isn't the student's. */
export async function deletionImpact(db: SupabaseClient, userId: string, materialId: number): Promise<DeletionImpact> {
  const material = must(
    (await db
      .from('materials')
      .select('id, title, academy_course_id')
      .eq('id', materialId)
      .eq('user_id', userId)
      .maybeSingle()) as DbResult<{ id: number; title: string; academy_course_id: number | null }>,
  )
  if (!material) throw new HttpError(404, 'That material does not exist.')

  const sources = must(
    (await db.from('skill_sources').select('skill_id').eq('material_id', materialId)) as DbResult<{ skill_id: number }[]>,
  )
  const ids = [...new Set(sources.map((s) => s.skill_id))]
  let onlyHere: DeletionImpact['onlyHere'] = []
  let shared = 0
  if (ids.length) {
    const [all, skills, answers] = await Promise.all([
      db.from('skill_sources').select('skill_id, material_id').in('skill_id', ids) as unknown as Promise<
        DbResult<{ skill_id: number; material_id: number | null }[]>
      >,
      db.from('skills').select('id, name, status').in('id', ids) as unknown as Promise<
        DbResult<{ id: number; name: string; status: string }[]>
      >,
      db.from('session_events').select('skill_id').in('skill_id', ids).limit(5000) as unknown as Promise<
        DbResult<{ skill_id: number }[]>
      >,
    ])
    const elsewhere = new Set(must(all).filter((s) => s.material_id !== materialId).map((s) => s.skill_id))
    const answered = new Set(must(answers).map((a) => a.skill_id))
    const active = must(skills).filter((s) => s.status === 'active')
    onlyHere = active
      .filter((s) => !elsewhere.has(s.id))
      .map((s) => ({ id: s.id, name: s.name, answered: answered.has(s.id) }))
    shared = active.filter((s) => elsewhere.has(s.id)).length
  }

  const [lesson, messages] = await Promise.all([
    db.from('material_lessons').select('id').eq('material_id', materialId).maybeSingle() as unknown as Promise<
      DbResult<{ id: number }>
    >,
    db.from('lesson_messages').select('id').eq('material_id', materialId) as unknown as Promise<DbResult<{ id: number }[]>>,
  ])
  const lessonId = must(lesson)?.id
  const sections = lessonId
    ? must((await db.from('lesson_sections').select('section_id').eq('lesson_id', lessonId)) as DbResult<unknown[]>).length
    : 0
  return {
    material: { id: material.id, title: material.title, courseId: material.academy_course_id },
    sections,
    messages: must(messages).length,
    onlyHere,
    shared,
  }
}

/**
 * Takes ideas out of the progress tree: each is deleted, or, when it has answers (which the database won't let the
 * student delete), hidden, so those answers stop counting. Returns how many went each way.
 */
export async function removeIdeas(db: SupabaseClient, skillIds: number[]) {
  let deleted = 0
  let hidden = 0
  for (const id of skillIds) {
    const gone = (await db.from('skills').delete().eq('id', id).select('id')) as DbResult<{ id: number }[]>
    if (gone.error) throw new Error(gone.error.message)
    if (gone.data?.length) {
      deleted++
      continue
    }
    const kept = await db.from('skills').update({ status: 'hidden' }).eq('id', id)
    if (kept.error) throw new Error(kept.error.message)
    hidden++
  }
  return { deleted, hidden }
}
