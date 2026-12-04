import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { plannerBrief, sectionBrief, type AskedWhileReading, type EarlierInLesson } from '../adaptive/brief'
import { courseMemory, taughtBefore, type CourseMemory, type LessonLike } from '../adaptive/course-memory'
import { studentMemory, type StudentMemory } from '../adaptive/student-memory'
import { parseDepth, type TechnicalDepth } from '../depth'
import { normalizeMajor } from '../learning-styles'
import type { LessonMessage } from '../views'
import type { OutlineSection } from '../written-lesson'
import { allById, learningMatches, loadLearning, materialInfos, type Learning } from './learning-data'
import { INTUITIVE_ASK, type LessonPlan, type PlanAdaptive } from './prompts-v2'

// The Adaptive Teaching Engine's reading of the database: the two memories a lesson is planned and written from
// (lib/adaptive), built from what Lyceo already keeps. Nothing here calls a model and nothing is stored: the memories
// are computed from the student's rows each time, so they are never behind them. Every query names the student whose
// rows it wants, on top of row-level security: what one student's lesson is told can only come from their own rows.

/**
 * LYCEO_ADAPTIVE: whether new lessons are planned and written for the student in front of them (lesson v2.4). Off
 * unless it says "on" (or "1" or "true"), and it only has an effect under LYCEO_AI_ROUTING=v2. Off, every lesson is
 * planned and written with exactly the requests it had before. It never changes a lesson already planned: one planned
 * without it stays as it is when it is turned on, and one planned with it is written like any other while it is off.
 */
export function adaptiveEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return ['on', '1', 'true'].includes((env.LYCEO_ADAPTIVE ?? '').trim().toLowerCase())
}

type DbResult<T> = { data: T | null; error: { message: string; code?: string } | null }
const missingColumn = (e: { code?: string } | null) => e?.code === '42703' || e?.code === 'PGRST204'
function must<T>(r: DbResult<T>): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

type LectureRow = { id: number; title: string; role: string; status: string; sequence: number | null; lecture_date: string | null; created_at: string }
type LessonRow = { material_id: number; outline: OutlineSection[]; plan?: LessonPlan | null; completed_sections: string[] | null; opened_at: string | null }

export type Memories = {
  student: StudentMemory
  course: CourseMemory
  /** The skills mapped in the lecture itself. */
  lectureSkillIds: number[]
}

/**
 * The two memories as one lecture sees them. `plans`: read what earlier lectures' lessons planned (the planner needs
 * it; a section only needs where each earlier skill was taught and how far the student read it).
 */
export async function loadMemories(
  db: SupabaseClient,
  userId: string,
  material: { id: number; academy_course_id: number | null },
  clock: { tz: string | null; today: string },
  opts: { plans: boolean; courseName?: string | null; /** A history already read within this request, with the same owner, course and clock. */ learning?: Learning },
): Promise<Memories> {
  const courseId = material.academy_course_id
  const profileOf = async () => {
    const full = (await db.from('users').select('career, learning_style, technical_depth').eq('id', userId).maybeSingle()) as DbResult<{
      career: string | null
      learning_style: string | null
      technical_depth?: string | null
    }>
    if (!missingColumn(full.error)) return must(full)
    return must((await db.from('users').select('career, learning_style').eq('id', userId).maybeSingle()) as DbResult<{ career: string | null; learning_style: string | null; technical_depth?: string | null }>)
  }
  // A material outside any course has no skills and no lectures beside it: its memories hold the student's own
  // choices and nothing else.
  if (courseId === null) {
    const profile = await profileOf()
    return {
      student: studentMemory({ today: clock.today, profile: { major: normalizeMajor(profile?.career), styleId: profile?.learning_style ?? null, depth: parseDepth(profile?.technical_depth) }, skills: [], evidence: [] }),
      course: courseMemory({ courseName: opts.courseName ?? null, targetId: material.id, lectures: [], lessons: new Map(), skillsOf: new Map() }),
      lectureSkillIds: [],
    }
  }
  const lessonsOf = async (ids: number[]): Promise<LessonRow[]> => {
    if (!ids.length) return []
    const select = (columns: string) =>
      db.from('material_lessons').select(columns).eq('user_id', userId).in('material_id', ids) as unknown as Promise<DbResult<LessonRow[]>>
    const first = await select(opts.plans ? 'material_id, outline, plan, completed_sections, opened_at' : 'material_id, outline, completed_sections, opened_at')
    if (opts.plans && !missingColumn(first.error)) return must(first)
    // Before 0009 a lesson has no plan to read, and a section needs none: the lecture's title and skills are still known.
    const plain = must(missingColumn(first.error) ? await select('material_id, outline, completed_sections, opened_at') : first)
    return plain.map((r) => ({ ...r, plan: null }))
  }
  const [learning, profile, lectures] = await Promise.all([
    opts.learning && learningMatches(opts.learning, db, { courseId, userId, ...clock })
      ? Promise.resolve(opts.learning)
      : loadLearning(db, { courseId, userId, ...clock }),
    profileOf(),
    (
      db
        .from('materials')
        .select('id, title, role, status, sequence, lecture_date, created_at')
        .eq('academy_course_id', courseId)
        .eq('user_id', userId) as unknown as Promise<DbResult<LectureRow[]>>
    ).then(must),
  ])
  const mapped = lectures.filter((l) => (l.role ?? 'lecture') === 'lecture' && l.status !== 'failed' && l.status !== 'pending')
  const rows = await lessonsOf(mapped.filter((l) => l.id !== material.id).map((l) => l.id))
  const lessons = new Map<number, LessonLike>(
    rows.map((r) => [r.material_id, { outline: r.outline ?? [], plan: r.plan ?? null, completed: r.completed_sections ?? [], openedAt: r.opened_at }]),
  )
  const skillsOf = new Map(materialInfos(learning).map((m) => [m.id, m.skillIds]))
  return {
    student: studentMemory({
      today: clock.today,
      profile: { major: normalizeMajor(profile?.career), styleId: profile?.learning_style ?? null, depth: parseDepth(profile?.technical_depth) },
      skills: learning.active.map((s) => ({ id: s.id, name: s.name, facets: s.facets ?? [] })),
      evidence: learning.answers,
    }),
    course: courseMemory({ courseName: opts.courseName ?? null, targetId: material.id, lectures: mapped, lessons, skillsOf }),
    lectureSkillIds: skillsOf.get(material.id) ?? [],
  }
}

/** What a plan made for this student is given and held to: the brief, what it names, and what it rests on (in counts). */
export function planAdaptiveOf(m: Memories, depth: TechnicalDepth): PlanAdaptive {
  const brief = plannerBrief({ course: m.course, student: m.student, lectureSkillIds: m.lectureSkillIds, depth })
  // What the plan may rest on: this lecture's skills and those of the lectures before it. A later lecture's are not
  // part of its memory.
  const before = taughtBefore(m.course)
  const mine = new Set(m.lectureSkillIds)
  const relevant = m.student.skills.filter((s) => mine.has(s.skillId) || before.has(s.skillId))
  return {
    brief: brief.text,
    priorSkills: brief.priorSkills,
    errors: brief.errors,
    basis: {
      at: m.student.today,
      earlierLectures: m.course.earlier.length,
      answers: relevant.reduce((n, s) => n + s.answers, 0),
      difficulties: relevant.filter((s) => s.difficulty === 'established').length,
      confirmed: relevant.filter((s) => s.known === 'established').length,
    },
  }
}

/**
 * The student's own questions beside one lecture's lesson, oldest first: asked for by lecture and by owner. Read
 * all pages before askedBefore selects the latest relevant three; a global tail can contain only later sections
 * and would wrongly erase the current section's questions. Equal timestamps are ordered by their unique row ID.
 */
export async function loadAsked(db: SupabaseClient, userId: string, materialId: number): Promise<LessonMessage[]> {
  const rows = await allById<{ id: number; role: 'student'; content: string; context: LessonMessage['context']; created_at: string }>((afterId) => {
    let q = db
      .from('lesson_messages')
      .select('id, role, content, context, created_at')
      .eq('material_id', materialId)
      .eq('user_id', userId)
      .eq('role', 'student')
      .order('id')
      .limit(500)
    if (afterId !== null) q = q.gt('id', afterId)
    return q as unknown as PromiseLike<DbResult<{ id: number; role: 'student'; content: string; context: LessonMessage['context']; created_at: string }[]>>
  })
  rows.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id)
  return rows.map((x) => ({ id: x.id, role: x.role, content: x.content, context: x.context, createdAt: x.created_at }))
}

/**
 * What the student asked beside this lesson, up to the section being written: their own words, or that they asked
 * for a passage to be explained more intuitively. Only what they asked; never what Lyceo answered.
 */
export function askedBefore(messages: LessonMessage[], outline: OutlineSection[], sectionId: string): AskedWhileReading[] {
  const at = outline.findIndex((s) => s.id === sectionId)
  const title = new Map(outline.map((s) => [s.id, s.title]))
  const order = new Map(outline.map((s, i) => [s.id, i]))
  return messages
    .filter((x) => x.role === 'student')
    .filter((x) => {
      const where = x.context?.sectionId ? order.get(x.context.sectionId) : undefined
      return where === undefined || at < 0 || where <= at
    })
    .map((x) => {
      const section = x.context?.sectionId ? (title.get(x.context.sectionId) ?? null) : null
      return x.content === INTUITIVE_ASK && x.context?.quote ? { section, text: x.context.quote.slice(0, 120), intuitive: true } : { section, text: x.content }
    })
    .filter((q) => q.text.trim())
    .slice(-3)
}

/**
 * The skills the sections before this one teach, nearest section first: whether this section's concepts depend on
 * what each of those sections teaches (the plan's own "depends on"), and which of them the last section that taught
 * a skill did (its Quick Check, when taken, is the newest evidence there is).
 */
export function taughtEarlierInLesson(o: { section: OutlineSection; plan: LessonPlan | null; outline: OutlineSection[] }): EarlierInLesson[] {
  const mine = new Set(o.section.concepts ?? [])
  const needs = new Set((o.plan?.concepts ?? []).filter((c) => mine.has(c.name)).flatMap((c) => c.dependsOn ?? []))
  const index = o.outline.findIndex((s) => s.id === o.section.id)
  const out: EarlierInLesson[] = []
  let last: string | null = null
  for (const s of o.outline.slice(0, Math.max(0, index)).reverse()) {
    if (!s.skillIds.length) continue
    last ??= s.id
    const depends = (s.concepts ?? []).some((name) => needs.has(name))
    for (const skillId of s.skillIds) if (!out.some((x) => x.skillId === skillId)) out.push({ skillId, title: s.title, depends, nearest: s.id === last })
  }
  return out
}

/**
 * What a section of a lesson planned for this student is told about them, as it is about to be written. `lesson`
 * (LYCEO_LOOP): it is also told what their answers show about what earlier sections of this same lesson taught.
 */
export function sectionBriefOf(m: Memories, o: { section: OutlineSection; plan: LessonPlan | null; outline: OutlineSection[]; messages: LessonMessage[]; lesson?: boolean }): string {
  const mine = new Set(o.section.concepts ?? [])
  const buildsOn = (o.plan?.concepts ?? []).filter((c) => mine.has(c.name)).flatMap((c) => c.buildsOn ?? [])
  const taughtIn = new Map([...taughtBefore(m.course)].map(([id, l]) => [id, { title: l.title, read: l.read }]))
  return sectionBrief({
    student: m.student,
    skillIds: o.section.skillIds,
    buildsOn,
    taughtIn,
    asked: askedBefore(o.messages, o.outline, o.section.id),
    ...(o.lesson ? { earlier: taughtEarlierInLesson(o) } : {}),
  })
}
