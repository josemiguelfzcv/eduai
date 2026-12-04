import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkedSkillIds, unitCheckOf, type CheckSession, type UnitCheck } from '../lesson-loop'
import type { OutlineSection } from '../written-lesson'

/**
 * LYCEO_LOOP: whether a lesson is taught as the Continuous Adaptive Learning Loop (lib/lesson-loop.ts). Off unless it
 * says "on" (or "1" or "true"). On, nothing of a lesson is written ahead of the student: a section is written when
 * they go on to it, each section that teaches something checkable ends with a Quick Check on exactly that, and the
 * next section is told what their answers in this lesson show (with LYCEO_ADAPTIVE, for a lesson planned for them).
 * Off, every request and every page is what it was. It never changes a lesson that exists: what is written stays, and
 * is read again without a call.
 */
export function loopEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return ['on', '1', 'true'].includes((env.LYCEO_LOOP ?? '').trim().toLowerCase())
}

/** What the loop reads of a study session and of a kept section (the database tests read these very columns). */
export const CHECK_SESSION_COLUMNS = 'id, status, skill_ids, started_at, items'
export const SECTION_TIME_COLUMNS = 'section_id, created_at'

type SessionRow = { id: number | string; status: string; skill_ids: (number | string)[] | null; started_at: string | Date; items: unknown }

const iso = (at: string | Date) => (at instanceof Date ? at.toISOString() : String(at))

/** A study session's row as the loop sees it: which skills, when, and how many questions it has so far. */
export function toCheckSession(r: SessionRow): CheckSession {
  return {
    id: Number(r.id),
    status: String(r.status),
    skillIds: (r.skill_ids ?? []).map(Number),
    startedAt: iso(r.started_at),
    questions: Array.isArray(r.items) ? r.items.filter((i) => (i as { type?: unknown } | null)?.type === 'question').length : 0,
  }
}

/**
 * The student's Quick Check sessions in a course, as far as the loop needs them: which skills, when, how far. Their
 * questions are not read, only counted. Asked for by owner, on top of row-level security.
 */
export async function checkSessions(db: SupabaseClient, userId: string, courseId: number | null): Promise<CheckSession[]> {
  const base = db.from('study_sessions').select(CHECK_SESSION_COLUMNS).eq('user_id', userId).eq('mode', 'quick_check')
  const scoped = courseId === null ? base.is('academy_course_id', null) : base.eq('academy_course_id', courseId)
  const { data, error } = (await scoped.order('started_at', { ascending: false }).limit(80)) as unknown as { data: SessionRow[] | null; error: { message: string } | null }
  if (error) throw new Error(error.message)
  return (data ?? []).map(toCheckSession)
}

/** When each section of a lesson was first kept: a unit's Quick Check is a session started after its section was. */
export async function sectionTimes(db: SupabaseClient, lessonId: number): Promise<Map<string, string>> {
  const { data, error } = (await db.from('lesson_sections').select(SECTION_TIME_COLUMNS).eq('lesson_id', lessonId)) as unknown as {
    data: { section_id: string; created_at: string | Date | null }[] | null
    error: { message: string } | null
  }
  if (error) throw new Error(error.message)
  return new Map((data ?? []).flatMap((r) => (r.created_at ? [[r.section_id, iso(r.created_at)] as const] : [])))
}

/**
 * Where the Quick Check of each written unit stands: started and unfinished, or done. A unit with none has no entry,
 * whether it was skipped or never offered one.
 */
export function unitChecks(o: {
  outline: OutlineSection[]
  /** The sections written and complete. */
  complete: ReadonlySet<string>
  /** The course's skills that can still be asked about. */
  active: ReadonlySet<number>
  sessions: CheckSession[]
  writtenAt: Map<string, string>
  now: number
}): Record<string, UnitCheck> {
  const out: Record<string, UnitCheck> = {}
  for (const section of o.outline) {
    if (!o.complete.has(section.id)) continue
    const check = unitCheckOf(o.sessions, checkedSkillIds(section, o.active), o.writtenAt.get(section.id) ?? null, o.now)
    if (check) out[section.id] = check
  }
  return out
}
