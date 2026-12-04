import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkedSkillIds, unitCheckStart } from '../lesson-loop'
import type { OutlineSection } from '../written-lesson'
import { HttpError } from './auth'
import { checkSessions, loopEnabled, sectionTimes } from './lesson-loop'
import { completeSections } from './lessons'

/** A request to start a unit's Quick Check: the session the unit already has, or the skills to write questions about. */
export type UnitCheckRequest = { sessionId: number; done: boolean } | { skillIds: number[] }

/**
 * What a request for the Quick Check of one unit of a lesson (LYCEO_LOOP) is answered with. It asks only about what
 * that section teaches, and only once the section is written and kept. A unit that already has its Quick Check gets
 * that one back, unfinished or finished, so a double click, a reload or a retry never pays for a second set of
 * questions; one whose questions another request is writing right now is told to wait. Only a unit with none is
 * given the skills to write questions about. Nothing is written or changed here.
 *
 * `course`: the student's lectures and active skills in the course the request names (already checked as theirs).
 */
export async function unitCheckRequest(
  db: SupabaseClient,
  userId: string,
  courseId: number | null,
  course: { materialIds: ReadonlySet<number>; active: ReadonlySet<number> },
  raw: unknown,
  now = Date.now(),
): Promise<UnitCheckRequest> {
  if (!loopEnabled()) throw new HttpError(404, 'A lesson’s own Quick Checks are not turned on here.')
  const unit = (raw && typeof raw === 'object' ? raw : {}) as { materialId?: unknown; sectionId?: unknown }
  const materialId = Number(unit.materialId)
  const sectionId = typeof unit.sectionId === 'string' ? unit.sectionId : ''
  if (!Number.isSafeInteger(materialId) || materialId <= 0 || !/^[a-z0-9-]{1,40}$/.test(sectionId))
    throw new HttpError(400, 'Say which part of which lesson to check.')
  if (!course.materialIds.has(materialId)) throw new HttpError(404, 'That lecture is not in this course.')
  const { data: lesson, error } = (await db.from('material_lessons').select('id, outline').eq('material_id', materialId).eq('user_id', userId).maybeSingle()) as unknown as {
    data: { id: number; outline: OutlineSection[] } | null
    error: { message: string } | null
  }
  if (error) throw new Error(error.message)
  const section = lesson?.outline.find((s) => s.id === sectionId)
  if (!lesson || !section) throw new HttpError(404, 'That part is not in this lesson.')
  if (!(await completeSections(db, materialId))?.has(sectionId)) throw new HttpError(409, 'Read this part of the lesson first.')
  const skillIds = checkedSkillIds(section, course.active)
  if (!skillIds.length) throw new HttpError(409, 'This part of the lesson has nothing to check.')
  const [sessions, writtenAt] = await Promise.all([checkSessions(db, userId, courseId), sectionTimes(db, lesson.id)])
  const start = unitCheckStart(sessions, skillIds, writtenAt.get(sectionId) ?? null, now)
  if (start.kind === 'reuse') return { sessionId: start.sessionId, done: start.done }
  if (start.kind === 'wait') throw new HttpError(409, 'Lyceo is still writing this Quick Check. Try again in a moment.')
  return { skillIds }
}
