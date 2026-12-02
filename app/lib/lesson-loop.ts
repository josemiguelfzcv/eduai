import type { OutlineSection } from './written-lesson'

// The Continuous Adaptive Learning Loop (LYCEO_LOOP), as far as it can be decided without a server or a browser: a
// lesson is taught one unit at a time, and nothing of the next unit is written before the student has gone on from
// this one. A unit is a section of the lesson and, when the section teaches something that can be checked, a Quick
// Check of two or three questions about exactly that, which the student may skip.
//
// Pure: the lesson page, the routes and the tests use the same functions.

/** A unit's Quick Check asks this many questions, on what the unit taught and nothing else. */
export const UNIT_CHECK_MIN = 2
export const UNIT_CHECK_MAX = 3
/** How long a session whose questions are still being written holds its unit: a second request waits instead of paying for another. */
export const CHECK_BEING_WRITTEN_MS = 120_000
/** A check left unfinished stays the unit's own for as long as a paused session stays open (finish route: 48 hours). */
export const CHECK_RESUMABLE_MS = 48 * 3_600_000

/**
 * The section the lesson asks for now, if any. The section being read is written if it isn't yet. Without the loop the
 * next one is then prepared while the student reads; with it nothing is written ahead: the next section is asked for
 * only once the student has gone on to it, so whatever they answered in between is already kept when it is written.
 */
export function sectionToRequest(o: {
  loop: boolean
  current: Pick<OutlineSection, 'id'> | undefined
  next: Pick<OutlineSection, 'id'> | undefined
  /** Written and passed its checks. */
  finished: ReadonlySet<string>
  /** Couldn't be written to standard; waits for the student to retry. */
  failed: ReadonlySet<string>
  /** Being written now. */
  inFlight: ReadonlySet<string>
  /** The lesson is showing a problem of its own. */
  problem: boolean
}): { id: string; shown: boolean } | null {
  const { current, next } = o
  if (!current || o.problem || o.failed.has(current.id)) return null
  if (!o.finished.has(current.id)) return o.inFlight.has(current.id) ? null : { id: current.id, shown: true }
  if (o.loop || !next || o.finished.has(next.id) || o.failed.has(next.id) || o.inFlight.has(next.id)) return null
  return { id: next.id, shown: false }
}

/**
 * What a unit's Quick Check may ask about: the skills its section teaches (those the course still has, when given).
 * None: the unit has no objective that can be checked (an introduction, a closing section that only ties ideas
 * together), so it has no Quick Check and no question is ever written for it.
 */
export function unitSkillIds(section: Pick<OutlineSection, 'skillIds'>, active?: ReadonlySet<number> | null): number[] {
  return [...new Set(section.skillIds ?? [])].filter((id) => !active || active.has(id))
}

/**
 * The skills a unit's Quick Check asks about: what the unit teaches, one question each, and the first three when it
 * teaches more. The order is the section's own and never the student's standing, so the same unit always has the
 * same check: this set is also what tells a unit's check apart among the student's sessions.
 */
export function checkedSkillIds(section: Pick<OutlineSection, 'skillIds'>, active?: ReadonlySet<number> | null): number[] {
  return unitSkillIds(section, active).slice(0, UNIT_CHECK_MAX)
}

export function sameSkills(a: readonly number[], b: readonly number[]): boolean {
  const x = new Set(a)
  const y = new Set(b)
  return x.size === y.size && [...x].every((id) => y.has(id))
}

/** A Quick Check session of the student, as far as the loop needs it. */
export type CheckSession = {
  id: number
  status: string
  skillIds: number[]
  startedAt: string
  /** Questions written into it so far: none while they are being written. */
  questions: number
}

/** Where a unit's Quick Check stands: started and not finished, or finished. */
export type UnitCheck = { status: 'active' | 'done'; sessionId: number }

const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : null
}

/**
 * The sessions that are this unit's Quick Check, newest first: a Quick Check on exactly the skills the unit's check
 * asks about (checkedSkillIds), started once the unit was written. (No table says which unit a session belongs to: that takes a migration. Until then two
 * units that teach exactly the same skills share their check.)
 */
function sessionsOfUnit(sessions: CheckSession[], skillIds: number[], writtenAt: string | null): CheckSession[] {
  if (!skillIds.length) return []
  const from = time(writtenAt)
  return sessions
    .filter((s) => sameSkills(s.skillIds, skillIds) && (from === null || (time(s.startedAt) ?? 0) >= from))
    .sort((a, b) => (time(b.startedAt) ?? 0) - (time(a.startedAt) ?? 0))
}

const resumable = (s: CheckSession, now: number) => s.status === 'active' && s.questions > 0 && now - (time(s.startedAt) ?? 0) < CHECK_RESUMABLE_MS

/** Where the unit's Quick Check stands, or null when it was never started (or was skipped: skipping leaves no trace). */
export function unitCheckOf(sessions: CheckSession[], skillIds: number[], writtenAt: string | null, now: number): UnitCheck | null {
  const mine = sessionsOfUnit(sessions, skillIds, writtenAt)
  const active = mine.find((s) => resumable(s, now))
  if (active) return { status: 'active', sessionId: active.id }
  const done = mine.find((s) => s.status === 'completed')
  return done ? { status: 'done', sessionId: done.id } : null
}

/**
 * What a request to start a unit's Quick Check does. One it already has is opened again, whether unfinished or
 * finished, so a double click, a reload or a retry never pays for a second set of questions; one being written by
 * another request is waited for; only a unit with none gets questions written.
 */
export function unitCheckStart(
  sessions: CheckSession[],
  skillIds: number[],
  writtenAt: string | null,
  now: number,
): { kind: 'reuse'; sessionId: number; done: boolean } | { kind: 'wait' } | { kind: 'write' } {
  const mine = sessionsOfUnit(sessions, skillIds, writtenAt)
  const active = mine.find((s) => resumable(s, now))
  if (active) return { kind: 'reuse', sessionId: active.id, done: false }
  const done = mine.find((s) => s.status === 'completed')
  if (done) return { kind: 'reuse', sessionId: done.id, done: true }
  const writing = mine.find((s) => s.status === 'active' && s.questions === 0 && now - (time(s.startedAt) ?? 0) < CHECK_BEING_WRITTEN_MS)
  return writing ? { kind: 'wait' } : { kind: 'write' }
}

/**
 * The lesson a Quick Check goes back to, from the page's own address ("?lesson=/courses/3/lectures/7"). Only a path
 * of a lecture or an assignment of a course is accepted: anything else is not a way back, and is ignored.
 */
export function lessonReturnPath(search: string): string | null {
  const raw = new URLSearchParams(search).get('lesson')
  return raw && /^\/courses\/\d{1,12}\/(lectures|assignments)\/\d{1,12}$/.test(raw) ? raw : null
}

/** The address of a unit's Quick Check that knows its way back to the lesson. */
export function checkAddress(sessionId: number, lessonPath: string): string {
  return `/sessions/${sessionId}?lesson=${encodeURIComponent(lessonPath)}`
}
