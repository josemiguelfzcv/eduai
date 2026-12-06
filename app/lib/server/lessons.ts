import 'server-only'
import { generateText, Output, streamText } from 'ai'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_DEPTH, parseDepth, type TechnicalDepth } from '../depth'
import { checkAnswer, checkPlan, checkSection, figureSummary, type CheckIssue } from '../lesson-checks'
import { NOTHING_ESTABLISHED } from '../adaptive/brief'
import { inCourseOrder } from '../adaptive/course-memory'
import { STATE_LABEL } from '../mastery'
import type { StreamEvent } from '../stream-events'
import type { LectureSummary, LectureView, LessonMessage, MaterialRole } from '../views'
import { cleanOutline, type OutlineSection, type ReadingAnchor } from '../written-lesson'
import { adaptiveEnabled, loadAsked, loadMemories, planAdaptiveOf, sectionBriefOf } from './adaptive'
import { checkSessions, loopEnabled, sectionTimes, unitChecks } from './lesson-loop'
import { unitSkillIds } from '../lesson-loop'
import { tracked, trackedStreamCall } from './ai'
import { buildAskContext } from './ask-context'
import { HttpError } from './auth'
import { loadLearning, materialInfos, materialPages, type Learning } from './learning-data'
import { figuresEnabled } from './figures-flag'
import { generationJobsEnabled, type GenerationLease } from './generation-jobs'
import { saveGenerationPlan, saveGenerationSection } from './generation-persistence'
import { GenerationWorkError, generationVersion, runGenerationWork } from './generation-work'
import { withUsageContext } from './usage-context'
import { eventResponse, failedBeforeProvider, failureOf, withFallback } from './model-call'
import { escalation, route, type Route } from './model-routing'
import { languageModel, outputRoom, providerOf, providerOptions } from './models'
import { CACHE_BREAKPOINT, lessonCache, withLessonCache, type LessonCache } from './prompt-cache'
import { outlineRequest, sectionPages, sectionRequest, studentNotesText, TEACHER } from './prompts'
import {
  ASK_DEPTH,
  askRequestV2,
  depthNote,
  expectationOf,
  INTUITIVE_ASK,
  intuitiveQuestion,
  keepPlan,
  LESSON_V2_4,
  openFigureKinds,
  plannedFigures,
  planRequest,
  rewriteRequest,
  sectionRequestV2,
  type LessonPlan,
  type PlanAdaptive,
} from './prompts-v2'
import { SECTION_FAILED, writeCheckedSection, type ModelRequest, type SectionOutcome } from './section-writer'

// The written lesson of each lecture, and Ask Lyceo beside it. The outline is planned once from the lecture's pages
// and skill map; each section is written when the student reaches it, checked (lesson-checks.ts), rewritten if it
// fails (section-writer.ts), and kept with its status; Ask Lyceo answers with the section, the pages and what the
// student's answers so far say about each skill. Which model does what is decided in model-routing.ts. Everything is
// read and written with the student's own session (row-level security); the model calls go through the daily limits.

export const LESSON_PROMPT_VERSION = 'lesson-v1'

export function lectureId(raw: string) {
  const id = Number(raw)
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(404, 'That lecture does not exist.')
  return id
}
type DbResult<T> = { data: T | null; error: { message: string; code?: string } | null }

/** The columns 0009_lesson_reliability.sql adds aren't there yet: Lyceo works as before without them. */
const missingColumn = (e: { code?: string } | null) => e?.code === '42703' || e?.code === 'PGRST204'
function must<T>(r: DbResult<T>): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

type MaterialRow = {
  id: number
  title: string
  kind: string
  academy_course_id: number | null
  status: string
  policy: 'study' | 'graded'
  failure: string | null
  role: MaterialRole
  sequence: number | null
  lecture_date: string | null
  created_at: string
  pages: { n: number; start: number }[] | null
}
const MATERIAL =
  'id, title, kind, academy_course_id, status, policy, failure, role, sequence, lecture_date, created_at, pages'

export { inCourseOrder }

export async function getLectureMaterial(db: SupabaseClient, userId: string, id: number) {
  const row = must(
    (await db
      .from('materials')
      .select(MATERIAL)
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle()) as DbResult<MaterialRow>,
  )
  if (!row) throw new HttpError(404, 'That lecture does not exist.')
  return row
}

/** Every material of a course for the sidebar, each lecture with its lesson's progress. */
export async function courseMaterials(db: SupabaseClient, courseId: number): Promise<LectureSummary[]> {
  const [materials, lessons] = await Promise.all([
    db.from('materials').select(MATERIAL).eq('academy_course_id', courseId) as unknown as Promise<
      DbResult<MaterialRow[]>
    >,
    db.from('material_lessons').select('material_id, outline, completed_sections, opened_at') as unknown as Promise<
      DbResult<
        { material_id: number; outline: OutlineSection[]; completed_sections: string[]; opened_at: string | null }[]
      >
    >,
  ])
  const progress = new Map(must(lessons).map((l) => [l.material_id, l]))
  const notComplete = await failedSections(db)
  return inCourseOrder(must(materials).filter((m) => m.status !== 'failed' && m.status !== 'pending')).map((m) => {
    const lesson = progress.get(m.id)
    return {
      id: m.id,
      title: m.title,
      role: m.role,
      sequence: m.sequence,
      lectureDate: m.lecture_date,
      status: m.status,
      sections: lesson?.outline.length ?? 0,
      completed: lesson?.completed_sections.filter((sid) => !notComplete.has(`${m.id}:${sid}`)).length ?? 0,
      openedAt: lesson?.opened_at ?? null,
    }
  })
}

/** The sections, across the student's lessons, that were checked and didn't pass ("material:section"). */
async function failedSections(db: SupabaseClient): Promise<Set<string>> {
  const r = (await db
    .from('lesson_sections')
    .select('section_id, status, material_lessons!inner(material_id)')
    .eq('status', 'failed')) as unknown as DbResult<{ section_id: string; material_lessons: { material_id: number } }[]>
  if (missingColumn(r.error)) return new Set()
  return new Set(must(r).map((x) => `${x.material_lessons.material_id}:${x.section_id}`))
}

/** The sections of a lecture's lesson that are kept and passed their checks, or null if it has no lesson. */
export async function completeSections(db: SupabaseClient, materialId: number): Promise<Set<string> | null> {
  const lesson = await lessonOf(db, materialId)
  if (!lesson) return null
  const kept = await sectionRows(db, lesson.id)
  const done = new Set<string>()
  for (const row of kept.rows) if ((await statusOf(db, lesson, row, kept.migrated)) === 'complete') done.add(row.section_id)
  return done
}

type LessonRow = {
  id: number
  outline: OutlineSection[]
  current_section: string | null
  completed_sections: string[]
  position: ReadingAnchor | null
  plan: LessonPlan | null
  /** The lecture's technical depth (0010). Null for a lesson made before it, or before the migration. */
  depth: TechnicalDepth | null
}

const LESSON_COLUMNS = 'id, outline, current_section, completed_sections, position'

/**
 * Selects with the columns later migrations added, dropping them, newest first, while the database doesn't have them
 * yet: the lesson works as before until 0009 and 0010 are applied.
 */
async function selectTolerant<T>(run: (columns: string) => PromiseLike<DbResult<T>>, base: string, added: string[]) {
  for (let n = added.length; n >= 0; n--) {
    const result = await run([base, ...added.slice(0, n)].join(', '))
    if (!missingColumn(result.error)) return result
  }
  return run(base)
}

async function lessonOf(db: SupabaseClient, materialId: number): Promise<LessonRow | null> {
  const result = await selectTolerant(
    (columns) =>
      db.from('material_lessons').select(columns).eq('material_id', materialId).maybeSingle() as unknown as Promise<
        DbResult<LessonRow>
      >,
    LESSON_COLUMNS,
    ['plan', 'depth'],
  )
  const row = must(result)
  return row ? { ...row, plan: row.plan ?? null, depth: parseDepth(row.depth) } : null
}

/** The student's own depth for lectures they haven't started (0010), or Medium. */
async function preferredDepth(db: SupabaseClient, userId: string): Promise<TechnicalDepth> {
  const { data, error } = await db.from('users').select('technical_depth').eq('id', userId).maybeSingle()
  if (error && !missingColumn(error)) throw new Error(error.message)
  return parseDepth((data as { technical_depth?: unknown } | null)?.technical_depth) ?? DEFAULT_DEPTH
}

/**
 * Sets a lecture's technical depth (and makes it the student's own default for lectures they start next). It applies
 * to sections not written yet; nothing already written is changed or written again. Ownership: the lecture is the
 * student's (checked by getLectureMaterial), and both rows are written with their own session (row-level security).
 */
export async function setDepth(db: SupabaseClient, userId: string, materialId: number, value: unknown) {
  const depth = parseDepth(value)
  if (!depth) throw new HttpError(400, 'Technical depth is low, medium or high.')
  await getLectureMaterial(db, userId, materialId)
  const lesson = await db.from('material_lessons').update({ depth }).eq('material_id', materialId)
  const user = await db.from('users').update({ technical_depth: depth }).eq('id', userId)
  if (missingColumn(lesson.error) || missingColumn(user.error))
    throw new HttpError(503, 'Technical depth can’t be saved until the database is updated (migration 0010).')
  if (lesson.error) throw new Error(lesson.error.message)
  if (user.error) throw new Error(user.error.message)
  return depth
}

// ---------- the sections kept, and their status ----------

type SectionRow = {
  section_id: string
  content: string
  /** Null for a section written before statuses were kept: it is checked again when read. */
  status: 'complete' | 'failed' | null
  attempts: number
  problems: (CheckIssue & { level?: 'error' | 'warning' })[]
  /** The depth it was written at (0010); null before. */
  depth: TechnicalDepth | null
}

async function sectionRows(
  db: SupabaseClient,
  lessonId: number,
): Promise<{ rows: SectionRow[]; migrated: boolean; withDepth: boolean }> {
  const select = (columns: string) =>
    db.from('lesson_sections').select(columns).eq('lesson_id', lessonId) as unknown as Promise<DbResult<SectionRow[]>>
  const full = await select('section_id, content, status, attempts, problems, depth')
  if (!missingColumn(full.error))
    return { rows: must(full).map((r) => ({ ...r, depth: parseDepth(r.depth) })), migrated: true, withDepth: true }
  const reliable = await select('section_id, content, status, attempts, problems')
  if (!missingColumn(reliable.error))
    return { rows: must(reliable).map((r) => ({ ...r, depth: null })), migrated: true, withDepth: false }
  const legacy = must(await select('section_id, content'))
  return {
    rows: legacy.map((r) => ({ ...r, status: null, attempts: 1, problems: [], depth: null })),
    migrated: false,
    withDepth: false,
  }
}

/** A lesson v1 request at a depth: Medium leaves it exactly as it was; Low and High add their rules. */
function withDepth<T extends { system: string }>(req: T, depth: TechnicalDepth): T {
  return { ...req, system: `${req.system}${depthNote(depth)}` }
}

/** A section's status. One kept before statuses existed is checked now, and its status kept, so it isn't again. */
async function statusOf(db: SupabaseClient, lesson: LessonRow, row: SectionRow, migrated: boolean) {
  if (row.status) return row.status
  const section = lesson.outline.find((s) => s.id === row.section_id)
  if (!section) return 'failed' as const
  const result = checkSection(row.content, expectationOf(section, lesson.plan))
  const status = result.ok ? ('complete' as const) : ('failed' as const)
  row.status = status
  row.problems = result.errors.map((e) => ({ ...e, level: 'error' as const }))
  if (migrated) {
    const { error } = await db
      .from('lesson_sections')
      .update({ status, problems: row.problems, checked_at: new Date().toISOString() })
      .eq('lesson_id', lesson.id)
      .eq('section_id', row.section_id)
      .is('status', null)
    if (error) console.warn('could not keep a section status', error.message)
  }
  return status
}

/** Keeps a section's outcome. A complete section is never replaced; a failed draft is kept only where it can be. */
async function saveSection(
  db: SupabaseClient,
  lesson: LessonRow,
  sectionId: string,
  outcome: SectionOutcome,
  model: string,
  migrated: boolean,
  depth: TechnicalDepth | null,
  lease: GenerationLease | null = null,
) {
  if (!migrated && outcome.status === 'failed') return { content: outcome.content, status: outcome.status }
  const problems = [
    ...outcome.problems.map((p) => ({ ...p, level: 'error' as const })),
    ...outcome.warnings.map((p) => ({ ...p, level: 'warning' as const })),
  ].slice(0, 20).map((p) => ({ code: p.code, message: p.message.slice(0, 300), level: p.level }))
  if (lease) return saveGenerationSection(lease, {
    content: outcome.content.trim().slice(0, 60_000), model, depth, status: outcome.status,
    attempts: Math.min(50, outcome.attempts), problems,
  })
  const row = {
    content: outcome.content.trim().slice(0, 60_000),
    model,
    ...(depth ? { depth } : {}),
    ...(migrated
      ? {
          status: outcome.status,
          attempts: Math.min(50, outcome.attempts),
          problems,
          checked_at: new Date().toISOString(),
        }
      : {}),
  }
  let inserted = await db.from('lesson_sections').insert({ lesson_id: lesson.id, section_id: sectionId, ...row })
  // Before 0010, the depth it was written at has nowhere to go: keep the section without it.
  if (depth && missingColumn(inserted.error)) {
    delete (row as { depth?: string }).depth
    inserted = await db.from('lesson_sections').insert({ lesson_id: lesson.id, section_id: sectionId, ...row })
  }
  if (inserted.error && inserted.error.code !== '23505') throw new Error(inserted.error.message)
  // Kept meanwhile by another request, or a failed draft from before: replace it unless it is complete.
  if (inserted.error && migrated) {
    const updated = await db
      .from('lesson_sections')
      .update(row)
      .eq('lesson_id', lesson.id)
      .eq('section_id', sectionId)
      .or('status.is.null,status.eq.failed')
    if (updated.error) throw new Error(updated.error.message)
  }
  if (outcome.status === 'complete' && !lesson.current_section)
    await db.from('material_lessons').update({ current_section: sectionId }).eq('id', lesson.id)
  return { content: outcome.content, status: outcome.status }
}

/** The lecture as the learning environment shows it: its place in the course, its lesson, its conversation. */
export async function lectureView(
  db: SupabaseClient,
  userId: string,
  id: number,
  clock: { tz: string | null; today: string },
  now = Date.now(),
): Promise<LectureView> {
  return (await lectureContext(db, userId, id, clock, now)).view
}

/** Read the public view and the same request's private learning evidence together; raw answers never enter the view. */
async function lectureContext(
  db: SupabaseClient,
  userId: string,
  id: number,
  clock: { tz: string | null; today: string },
  /** The moment it is asked at: under LYCEO_LOOP, how long a unit's unfinished Quick Check has been open. */
  now = Date.now(),
): Promise<{ view: LectureView; learning: Learning }> {
  const m = await getLectureMaterial(db, userId, id)
  const courseId = m.academy_course_id
  const [course, siblings, lesson, messages, learning, preferred] = await Promise.all([
    courseId === null
      ? Promise.resolve(null)
      : (
          db.from('academy_courses').select('name').eq('id', courseId).maybeSingle() as unknown as Promise<
            DbResult<{ name: string }>
          >
        ).then(must),
    courseId === null ? Promise.resolve([] as LectureSummary[]) : courseMaterials(db, courseId),
    lessonOf(db, id),
    db
      .from('lesson_messages')
      .select('id, role, content, context, created_at')
      .eq('material_id', id)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(200) as unknown as Promise<
      DbResult<
        {
          id: number
          role: 'student' | 'lyceo'
          content: string
          context: LessonMessage['context']
          created_at: string
        }[]
      >
    >,
    loadLearning(db, { courseId, userId, ...clock }),
    preferredDepth(db, userId),
  ])
  const kept = lesson ? await sectionRows(db, lesson.id) : { rows: [], migrated: true }
  const complete: Record<string, string> = {}
  const failed: Record<string, string> = {}
  for (const row of kept.rows) {
    if ((await statusOf(db, lesson!, row, kept.migrated)) === 'complete') complete[row.section_id] = row.content
    else failed[row.section_id] = SECTION_FAILED.checks
  }
  const lectures = siblings.filter((s) => s.role === 'lecture')
  const index = lectures.findIndex((l) => l.id === id)
  const skillIds = materialInfos(learning).find((x) => x.id === id)?.skillIds ?? []
  // Under LYCEO_LOOP the page teaches one unit at a time: it needs to know which units have a Quick Check and where
  // each one stands. Off, the lecture is exactly what it was, and nothing more is read.
  let loop: LectureView['loop']
  if (lesson && loopEnabled()) {
    const active = new Set(learning.active.map((s) => s.id))
    loop = { checkable: lesson.outline.filter((s) => unitSkillIds(s, active).length > 0).map((s) => s.id), checks: {} }
    try {
      const [sessions, writtenAt] = await Promise.all([checkSessions(db, userId, courseId), sectionTimes(db, lesson.id)])
      loop.checks = unitChecks({ outline: lesson.outline, complete: new Set(Object.keys(complete)), active, sessions, writtenAt, now })
    } catch (err) {
      // Where a Quick Check stands never keeps the student from their lesson: the units are offered theirs afresh.
      console.warn(JSON.stringify({ event: 'lesson_loop_unavailable', material: id, error: err instanceof Error ? err.message.slice(0, 200) : 'unknown' }))
    }
  }
  const view: LectureView = {
    lecture: {
      id: m.id,
      title: m.title,
      role: m.role,
      status: m.status,
      policy: m.policy,
      failure: m.failure,
      pageCount: m.pages?.length ?? 0,
      courseId,
      courseName: course?.name ?? null,
      lectureDate: m.lecture_date,
    },
    number: index >= 0 ? index + 1 : null,
    total: lectures.length,
    prevId: index > 0 ? lectures[index - 1].id : null,
    nextId: index >= 0 && index + 1 < lectures.length ? lectures[index + 1].id : null,
    // The lecture's own depth once its lesson is planned; before, the student's default, to start it with.
    depth: lesson?.depth ?? preferred,
    lesson: lesson
      ? {
          id: lesson.id,
          outline: lesson.outline,
          sections: complete,
          failed,
          currentSection: lesson.current_section,
          // Read and complete: a section that didn't pass its checks doesn't count as read.
          completed: lesson.completed_sections.filter((id) => id in complete),
          position: lesson.position,
        }
      : null,
    messages: must(messages).reverse().map((x) => ({
      id: x.id,
      role: x.role,
      content: x.content,
      context: x.context,
      createdAt: x.created_at,
    })),
    skills: skillIds
      .map((sid) => {
        const skill = learning.skills.get(sid)
        const st = learning.states.get(sid)
        return skill && st
          ? { id: sid, name: skill.name, state: st.state, label: STATE_LABEL[st.state], reason: st.reason }
          : null
      })
      .filter((s): s is NonNullable<typeof s> => s !== null),
    ...(loop ? { loop } : {}),
  }
  return { view, learning }
}

// ---------- the student, for the prompts ----------

async function studentNotes(db: SupabaseClient, userId: string, skills: LectureView['skills']) {
  const { data: profile } = await db.from('users').select('career, learning_style').eq('id', userId).maybeSingle()
  return studentNotesText(profile ? { career: profile.career, learningStyle: profile.learning_style } : null, skills)
}

// ---------- the outline ----------

/**
 * Plans the written lesson of a mapped lecture once; later calls return the same lesson. `depth` is the technical
 * depth the student chose before it was planned (else their default): it is kept with the lesson, and becomes their
 * default for the next lecture. The plan itself is the same at every depth, so every depth covers the same ideas.
 * `clock`: the student's local date, which the evidence about them is read by when the lesson is planned for them
 * (LYCEO_ADAPTIVE); without it, today in UTC.
 */
export async function ensureLesson(
  db: SupabaseClient,
  userId: string,
  materialId: number,
  depthIn?: unknown,
  clock: { tz: string | null; today: string } = { tz: null, today: new Date().toISOString().slice(0, 10) },
) {
  const existing = await lessonOf(db, materialId)
  if (existing) return existing
  const chosen = depthIn === undefined || depthIn === null ? null : parseDepth(depthIn)
  if (depthIn !== undefined && depthIn !== null && !chosen) throw new HttpError(400, 'Technical depth is low, medium or high.')
  const depth = chosen ?? (await preferredDepth(db, userId))
  const m = await getLectureMaterial(db, userId, materialId)
  if (m.status !== 'mapped') throw new HttpError(409, 'Lyceo hasn’t mapped this material yet.')
  const [pages, sources, course] = await Promise.all([
    materialPages(db, materialId),
    db.from('skill_sources').select('skill_id, locator').eq('material_id', materialId) as unknown as Promise<
      DbResult<{ skill_id: number; locator: { pages?: number[] } }[]>
    >,
    db.from('academy_courses').select('name').eq('id', m.academy_course_id ?? -1).maybeSingle(),
  ])
  const located = must(sources)
  const skillRows = located.length
    ? must((await db.from('skills').select('id, name, objective, status').in('id', located.map((s) => s.skill_id))) as
        DbResult<{ id: number; name: string; objective: string | null; status: string }[]>).filter((s) => s.status === 'active')
    : []
  const planInput = {
    courseName: course.data?.name as string | undefined,
    lectureTitle: m.title,
    skills: skillRows.map((s) => ({ id: s.id, name: s.name, objective: s.objective, pages: located.find((x) => x.skill_id === s.id)?.locator.pages ?? [] })),
    pages,
    graded: m.policy === 'graded',
  }
  const rt = route('lesson-plan')
  const figures = rt.profile === 'v2' && figuresEnabled()
  let adaptive: PlanAdaptive | null = null
  if (rt.profile === 'v2' && adaptiveEnabled()) {
    try {
      const memories = await loadMemories(db, userId, m, clock, { plans: true, courseName: course.data?.name ?? null })
      adaptive = planAdaptiveOf(memories, depth)
    } catch (err) {
      console.warn(JSON.stringify({ event: 'lesson_adaptive_unavailable', material: materialId, step: 'plan', error: err instanceof Error ? err.message.slice(0, 200) : 'unknown' }))
    }
  }
  const snapshot = { planInput, rt, depth, chosen, figures, adaptive, cache: rt.profile === 'v2' ? lessonCache() : 'implicit' as LessonCache }
  return runGenerationWork({
    userId, materialId, task: 'lesson-plan',
    sourceVersion: generationVersion({ pages, title: m.title, policy: m.policy, course: m.academy_course_id }),
    planVersion: generationVersion({ version: 'lesson-jobs-v1', rt, depth, figures, adaptive: adaptive !== null }),
    snapshot,
  }, async (work) => {
    // Another revision may have completed while this request was building its context. Check again after claiming.
    const alreadyKept = await lessonOf(db, materialId)
    if (alreadyKept) return alreadyKept
    // The first owner's evidence and route survive a safe retry. A changed memory never creates another job.
    const { planInput, rt, depth, chosen, figures, adaptive, cache } = work.snapshot
    const pages = planInput.pages
    const known = { skillIds: new Set(planInput.skills.map((s) => s.id)), pages: new Set(pages.map((p) => p.n)) }
    const saved = work.saved as { kind?: string; output?: unknown; model?: string } | null
    let outline: OutlineSection[]
    let plan: LessonPlan | null = null
    let model = rt.model
    if (rt.profile === 'v2') {
      const req = planRequest({ ...planInput, figures, ...(adaptive ? { adaptive } : {}) })
      let output: ReturnType<typeof req.schema.parse>
      if (saved?.kind === 'plan-output' && saved.model) {
        output = req.schema.parse(saved.output)
        model = saved.model
      } else {
        await work.beforePaid()
        try {
          const done = await withFallback(rt, (id, fallbackFrom) => {
            work.signal.throwIfAborted()
            const maxOutputTokens = outputRoom(id, req.maxOutputTokens)
            return tracked('lesson-plan', id, userId, {
              promptChars: req.system.length + req.prompt.length, maxOutputTokens, fallbackFrom,
            }, () => generateText({
              model: languageModel(id), system: req.system, prompt: req.prompt, maxOutputTokens,
              providerOptions: withLessonCache(providerOptions(id), cache),
              abortSignal: work.signal,
              output: Output.object({ schema: req.schema }),
            }))
          })
          work.outcomeKnown()
          model = done.model
          output = done.value.output
          // A returned response is saved before ordinary lesson persistence. A DB retry does not pay again.
          await work.checkpoint({ kind: 'plan-output', output, model })
        } catch (err) {
          if (!work.signal.aborted && failedBeforeProvider(err)) work.outcomeKnown()
          throw err
        }
      }
      const pageNumbers = pages.map((p) => p.n)
      const completed = keepPlan(output, { known, pageNumbers, lectureTitle: planInput.lectureTitle, figures, ...(adaptive ? { adaptive } : {}) })
      plan = completed.plan
      outline = completed.outline
      if (adaptive)
        console.log(JSON.stringify({
          event: 'lesson_plan_adaptive', material: materialId, briefChars: adaptive.brief.length, ...adaptive.basis,
          brief: plan.concepts.filter((c) => c.attention === 'brief').length,
          extra: plan.concepts.filter((c) => c.attention === 'extra').length,
          confront: plan.concepts.reduce((n, c) => n + (c.confront?.length ?? 0), 0),
          buildsOn: plan.concepts.reduce((n, c) => n + (c.buildsOn?.length ?? 0), 0),
          figuresWanted: plan.concepts.filter((c) => c.figureWanted).length,
        }))
      if (figures)
        console.log(JSON.stringify({
          event: 'lesson_plan_figures', material: materialId, concepts: plan.concepts.length,
          figures: plan.concepts.flatMap((c) => (c.figure ? [c.figure.type] : [])), dropped: completed.droppedFigures.length,
        }))
      const checked = checkPlan({ concepts: plan.concepts, sections: outline.map((s) => ({ ...s, concepts: s.concepts ?? [] })), orientation: plan.orientation ?? null, validPages: pageNumbers })
      if (!checked.ok || checked.warnings.length || completed.filled.length)
        console.warn(JSON.stringify({
          event: 'lesson_plan_check', material: materialId, errors: checked.errors.map((e) => e.code),
          warnings: checked.warnings.map((e) => e.code), filled: completed.filled,
        }))
    } else {
      const { system, prompt, maxOutputTokens, schema } = outlineRequest(planInput)
      let output: ReturnType<typeof schema.parse>
      if (saved?.kind === 'outline-output' && saved.model) {
        output = schema.parse(saved.output)
        model = saved.model
      } else {
        await work.beforePaid()
        try {
          const done = await tracked('lesson-outline', model, userId, { promptChars: system.length + prompt.length, maxOutputTokens }, () => generateText({
            model: languageModel(model), system, prompt, maxOutputTokens, abortSignal: work.signal, output: Output.object({ schema }),
          }))
          output = done.output
          work.outcomeKnown()
          await work.checkpoint({ kind: 'outline-output', output, model })
        } catch (err) {
          if (!work.signal.aborted && failedBeforeProvider(err)) work.outcomeKnown()
          throw err
        }
      }
      outline = cleanOutline(output.sections, known)
    }
    if (!outline.length) {
      await work.checkpoint({ kind: 'plan-retry' })
      throw new HttpError(502, 'Lyceo couldn’t plan this lesson. Try again.')
    }
    await work.assertCurrent()
    if (work.lease) {
      const kept = await saveGenerationPlan(work.lease, {
        outline, model, promptVersion: plan ? plan.version : LESSON_PROMPT_VERSION, plan, depth,
      })
      if (chosen) {
        const { error } = await db.from('users').update({ technical_depth: chosen }).eq('id', userId)
        if (error && !missingColumn(error)) console.warn('could not keep the student’s depth', error.message)
      }
      return kept as LessonRow
    }
    const row = { material_id: materialId, outline, model, prompt_version: plan ? plan.version : LESSON_PROMPT_VERSION }
    const insert = (values: Record<string, unknown>) =>
      db.from('material_lessons').insert(values).select(LESSON_COLUMNS).single() as unknown as Promise<DbResult<LessonRow>>
    let inserted = await insert({ ...row, ...(plan ? { plan } : {}), depth })
    if (missingColumn(inserted.error)) inserted = await insert(plan ? { ...row, plan } : row)
    if (plan && missingColumn(inserted.error)) inserted = await insert(row)
    if (inserted.error?.code === '23505') return (await lessonOf(db, materialId))!
    const kept = must(inserted)
    if (chosen) {
      const { error } = await db.from('users').update({ technical_depth: chosen }).eq('id', userId)
      if (error && !missingColumn(error)) console.warn('could not keep the student’s depth', error.message)
    }
    return { ...kept, plan, depth }
  }, { failureMessage: 'Lyceo couldn’t plan this lesson. Try again.' })
}

// ---------- a section ----------

/**
 * One section of the lesson. Kept and complete already: JSON {content}. Otherwise its writing streams as events
 * (stream-events.ts): the text as it's written, its checks, a rewrite of that section alone if it fails them, and how
 * it ended. A section that couldn't be made to pass is kept as a failed draft (not shown), and the next request
 * starts by rewriting it. A section is only written after every section before it is complete: it builds on them.
 */
export async function writeSection(
  db: SupabaseClient,
  userId: string,
  materialId: number,
  sectionId: string,
  clock: { tz: string | null; today: string },
  options: { waitUntil?: (task: Promise<void>) => void } = {},
): Promise<Response> {
  const lesson = await lessonOf(db, materialId)
  if (!lesson) throw new HttpError(409, 'Plan the lesson first.')
  const index = lesson.outline.findIndex((s) => s.id === sectionId)
  if (index < 0) throw new HttpError(404, 'That section is not in this lesson.')
  const kept = await sectionRows(db, lesson.id)
  const byId = new Map(kept.rows.map((r) => [r.section_id, r]))
  const mine = byId.get(sectionId)
  if (mine && (await statusOf(db, lesson, mine, kept.migrated)) === 'complete') return Response.json({ content: mine.content })
  for (const before of lesson.outline.slice(0, index)) {
    const row = byId.get(before.id)
    if (!row || (await statusOf(db, lesson, row, kept.migrated)) !== 'complete')
      throw new HttpError(409, `“${before.title}” has to be finished before this section.`)
  }

  const section = lesson.outline[index]
  const [m, pages, { view, learning }] = await Promise.all([
    getLectureMaterial(db, userId, materialId),
    materialPages(db, materialId),
    lectureContext(db, userId, materialId, clock),
  ])
  const skills = view.skills.filter((s) => section.skillIds.includes(s.id))
  const written = view.lesson?.sections ?? {}
  const rt = route('lesson-section')
  // A lesson planned for this student (v2.4) is written for them while LYCEO_ADAPTIVE is on: the section is told what
  // their own answers establish as of now, so answers given since the plan was made are in it. Any other lesson, and
  // this one while the flag is off, is written exactly as it always was.
  const adaptive = rt.profile === 'v2' && adaptiveEnabled() && lesson.plan?.version === LESSON_V2_4
  let brief: string | null = null
  if (adaptive) {
    // As for the plan: if what is known about the student can't be read, the section is written for a capable
    // newcomer rather than not at all.
    try {
      const [memories, messages] = await Promise.all([
        loadMemories(db, userId, m, clock, { plans: false, courseName: view.lecture.courseName, learning }),
        loadAsked(db, userId, materialId),
      ])
      // Under LYCEO_LOOP the section is also told what their answers show about what this lesson already taught: the
      // Quick Check of the unit before it was answered, or skipped, before this section was asked for.
      brief = sectionBriefOf(memories, { section, plan: lesson.plan, outline: lesson.outline, messages, lesson: loopEnabled() })
    } catch (err) {
      console.warn(JSON.stringify({ event: 'lesson_adaptive_unavailable', material: materialId, section: sectionId, step: 'section', error: err instanceof Error ? err.message.slice(0, 200) : 'unknown' }))
      brief = NOTHING_ESTABLISHED
    }
  }
  const notes = brief === null ? await studentNotes(db, userId, skills) : ''
  const graded = m.policy === 'graded'
  // The depth is read once, now, and this whole request (every attempt) uses it: a change made while it runs applies
  // to the next section, never halfway through this one.
  const depth = lesson.depth ?? (await preferredDepth(db, userId))
  // Figures apply to this section only if they are on now and the lesson was planned with them: a lesson planned
  // before, or while they were off, is written exactly as it always was.
  const figures = rt.profile === 'v2' && figuresEnabled()
  const planned = plannedFigures(lesson.outline, lesson.plan, sectionId, figures)
  const open = adaptive ? openFigureKinds(lesson.outline, lesson.plan, sectionId, figures) : []
  const cache: LessonCache = rt.profile === 'v2' ? lessonCache() : 'implicit'
  const first: ModelRequest =
    rt.profile === 'v2'
      ? sectionRequestV2({
          lectureTitle: m.title,
          outline: lesson.outline,
          plan: lesson.plan,
          sectionId,
          skillNames: skills.map((s) => s.name),
          written,
          pages,
          notes,
          graded,
          depth,
          figures,
          ...(cache === 'instructions' ? { layout: 'stable' as const } : {}),
          ...(brief !== null ? { adaptive: { brief } } : {}),
        })
      : withDepth(
          sectionRequest({
            lectureTitle: m.title,
            outline: lesson.outline,
            sectionId,
            skillNames: skills.map((s) => s.name),
            previous: index > 0 ? written[lesson.outline[index - 1].id] : undefined,
            pages,
            notes,
            graded,
          }),
          depth,
        )
  const expect = expectationOf(section, lesson.plan, pages.map((p) => p.n), planned?.map((p) => p.figure), adaptive ? { openFigures: open } : null)
  // A failed draft is rewritten from where it got to only at the depth it was written at; at another depth the
  // section is written afresh, so it doesn't mix two ways of teaching.
  const resumable = mine && (!mine.depth || mine.depth === depth)

  const previous = mine ? {
    draft: resumable ? mine.content : '',
    problems: resumable ? mine.problems.filter((p) => p.level !== 'warning') : [],
    attempts: mine.attempts,
  } : null
  const snapshot = { first, expect, rt, depth, cache, previous, resumable: !!resumable, planned: planned ?? null, open }
  type SectionCheckpoint =
    | { kind: 'section-output'; value: { text: string; finishReason: string }; model: string; attempts: number }
    | { kind: 'section-outcome'; outcome: SectionOutcome; model: string }
  const durable = generationJobsEnabled()
  return eventResponse(async (emit, signal) => {
    try {
      const result = await runGenerationWork({
        userId, materialId, lessonId: lesson.id, unitId: sectionId, task: 'lesson-section',
        sourceVersion: generationVersion({ pages, title: m.title, policy: m.policy, course: m.academy_course_id }),
        planVersion: generationVersion({ version: 'section-jobs-v1', outline: lesson.outline, plan: lesson.plan, depth, rt, figures, adaptive, cache }),
        snapshot,
      }, async (work) => {
        const current = await sectionRows(db, lesson.id)
        const existing = current.rows.find((row) => row.section_id === sectionId)
        if (existing && (await statusOf(db, lesson, existing, current.migrated)) === 'complete')
          return { content: existing.content }
        const s = work.snapshot
        const saved = work.saved as SectionCheckpoint | null
        let wroteWith = saved?.model ?? s.rt.model
        if (saved?.kind === 'section-outcome' && saved.outcome.status === 'complete') {
          await work.assertCurrent()
          const canonical = await saveSection(db, lesson, sectionId, saved.outcome, wroteWith, kept.migrated, s.depth, work.lease)
          return { content: canonical.content }
        }
        let replay = saved?.kind === 'section-output' ? saved : null
        const prior = saved?.kind === 'section-outcome'
          ? { draft: saved.outcome.content, problems: saved.outcome.problems, attempts: saved.outcome.attempts }
          : replay
            ? { draft: s.previous?.draft ?? '', problems: s.previous?.problems ?? [], attempts: Math.max(0, replay.attempts - 1) }
            : s.previous
        let terminal: Extract<StreamEvent, { type: 'failed' }> | undefined
        const persisted: { section: { content: string; status: 'complete' | 'failed' } | null } = { section: null }
        const outcome = await writeCheckedSection({
          expect: s.expect,
          first: s.first,
          rewrite: (draft, problems) => rewriteRequest(s.first, draft, problems),
          previous: prior,
          call: async (req, attempt, onText, callSignal) => {
            if (replay) {
              const keptOutput = replay
              replay = null
              onText(keptOutput.value.text)
              return keptOutput.value
            }
            await work.beforePaid()
            try {
              const done = await streamRouted(s.rt, {
                task: attempt > 1 || s.resumable || !!prior?.draft ? 'lesson-section-rewrite' : 'lesson-section',
                userId, req, signal: callSignal, onText, emit, depth: s.depth, cache: s.cache,
              })
              work.outcomeKnown()
              wroteWith = done.model
              // Keep the returned text before checks/persistence. A recovery replays it through the same checks.
              await work.checkpoint({ kind: 'section-output', value: done.value, model: wroteWith, attempts: (prior?.attempts ?? 0) + attempt })
              return done.value
            } catch (err) {
              if (!work.signal.aborted && failedBeforeProvider(err)) work.outcomeKnown()
              throw err
            }
          },
          classify: (err) => (failureOf(err).kind === 'config' ? 'config' : 'provider'),
          messageOf: (err) => (err instanceof HttpError ? err.message : undefined),
          emit: (event) => {
            // Completion is published after the job is kept. An unknown provider outcome isn't advertised retryable.
            if (event.type === 'failed') terminal = event
            else if (event.type !== 'complete') emit(event)
          },
          signal: work.signal,
          save: async (value) => {
            await work.checkpoint({ kind: 'section-outcome', outcome: value, model: wroteWith })
            await work.assertCurrent()
            persisted.section = await saveSection(db, lesson, sectionId, value, wroteWith, kept.migrated, s.depth, work.lease)
            const drew = figureSummary(value.content)
            if (s.planned || drew.blocks)
              console.log(JSON.stringify({
                event: 'lesson_section_figures', material: materialId, section: sectionId, status: value.status,
                attempts: value.attempts, planned: (s.planned ?? []).map((p) => p.figure.type),
                ...(s.open.length ? { open: s.open } : {}), drawn: drew.drawn, invalid: drew.invalid,
                warnings: value.warnings.filter((w) => w.code.startsWith('figure-')).map((w) => w.code),
              }))
          },
        })
        if (persisted.section?.status === 'complete') return { content: persisted.section.content }
        if (outcome?.status === 'complete') return { content: outcome.content }
        throw new GenerationWorkError(terminal?.message ?? SECTION_FAILED.unknown, terminal?.retryable ?? true, 503, true)
      }, { signal, waitMs: 270_000, failureMessage: SECTION_FAILED.checks })
      emit({ type: 'complete', content: result.content })
    } catch (err) {
      if (!signal.aborted) emit({
        type: 'failed',
        message: err instanceof HttpError ? err.message : SECTION_FAILED.unknown,
        retryable: err instanceof GenerationWorkError ? err.retryable : failureOf(err).kind !== 'config',
      })
    }
  }, SECTION_FAILED.unknown, durable ? { finishOnDisconnect: true, waitUntil: options.waitUntil } : {})
}

/**
 * One streamed call on a route, falling back to its fallback model if the provider fails. A draft already streamed
 * from the failed model is withdrawn ("reset") before the fallback's text streams.
 */
async function streamRouted(
  rt: Route,
  o: {
    task: string
    userId: string
    req: ModelRequest | { system: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxOutputTokens: number }
    signal: AbortSignal
    onText: (chunk: string) => void
    emit: (e: StreamEvent) => void
    /** For the usage record: the depth the call was made at. */
    depth?: TechnicalDepth
    /** How a lesson's call uses the prompt cache (prompt-cache.ts). Ask Lyceo gives none: it is called as always. */
    cache?: LessonCache
  },
) {
  let streamed = false
  const chars = o.req.system.length + ('prompt' in o.req ? o.req.prompt.length : o.req.messages.reduce((n, x) => n + x.content.length, 0))
  return withFallback(rt, (model, fallbackFrom) => {
    o.signal.throwIfAborted()
    if (fallbackFrom && streamed) o.emit({ type: 'reset' })
    const maxOutputTokens = outputRoom(model, o.req.maxOutputTokens)
    // The instructions every section shares are the one thing cached: marked as where the cached prefix ends.
    const marked = o.cache === 'instructions' && 'stableSystem' in o.req && o.req.stableSystem === true && providerOf(model) === 'openai'
    return trackedStreamCall({
      depth: o.depth,
      task: o.task,
      model,
      userId: o.userId,
      promptChars: chars,
      maxOutputTokens,
      fallbackFrom,
      signal: o.signal,
      onText: (chunk) => {
        streamed = true
        o.onText(chunk)
      },
      start: (abortSignal, onError) =>
        streamText({
          model: languageModel(model),
          system: marked ? { role: 'system' as const, content: o.req.system, providerOptions: CACHE_BREAKPOINT } : o.req.system,
          ...('prompt' in o.req ? { prompt: o.req.prompt } : { messages: o.req.messages }),
          maxOutputTokens,
          providerOptions: withLessonCache(providerOptions(model), o.cache ?? 'implicit'),
          abortSignal,
          onError: ({ error }) => onError(error),
        }),
    })
  })
}

// ---------- Ask Lyceo ----------

export const ASK_FAILED = 'Lyceo couldn’t answer that just now. Try asking again.'

/**
 * Answers a question beside the lesson, streaming it as events, and keeps both sides of the conversation. A question
 * about a passage carries the passage. The answer is checked before it is kept (it exists, its math draws); one that
 * fails is rewritten once. Under LYCEO_AI_ROUTING=v2 the quick model answers, and a question that needs more
 * (model-routing.ts: escalation) goes to the stronger model, as does a rewrite.
 */
export async function askLyceo(
  db: SupabaseClient,
  userId: string,
  materialId: number,
  ask: { message: string; context: { sectionId?: string; quote?: string } | null; intent?: unknown },
  clock: { tz: string | null; today: string },
): Promise<Response> {
  // "Explain more intuitively" is the only other intent; its instructions are Lyceo's own, never the client's.
  if (ask.intent !== undefined && ask.intent !== null && ask.intent !== 'intuitive')
    throw new HttpError(400, 'That kind of question isn’t supported.')
  const intuitive = ask.intent === 'intuitive'
  const context =
    ask.context && (ask.context.quote || ask.context.sectionId)
      ? {
          sectionId: ask.context.sectionId?.slice(0, 40),
          quote: ask.context.quote?.replace(/\s+/g, ' ').trim().slice(0, 1500),
        }
      : null
  if (intuitive && !context?.quote) throw new HttpError(400, 'Select a passage of the lesson to explain.')
  const message = intuitive ? INTUITIVE_ASK : ask.message.trim().slice(0, 4000)
  if (!message) throw new HttpError(400, 'Write a question first.')
  const [m, view, pages, row] = await Promise.all([
    getLectureMaterial(db, userId, materialId),
    lectureView(db, userId, materialId, clock),
    materialPages(db, materialId),
    lessonOf(db, materialId),
  ])
  const plan = row?.plan ?? null
  // The lecture's depth, read once for this answer; a request for a more intuitive explanation is answered at Low,
  // for that answer only, without changing the lecture's depth.
  const depth: TechnicalDepth = intuitive ? 'low' : view.depth
  const saved = await db
    .from('lesson_messages')
    .insert({ material_id: materialId, role: 'student', content: message, context })
  if (saved.error) throw new Error(saved.error.message)

  const lesson = view.lesson
  const sectionId = context?.sectionId ?? lesson?.currentSection ?? lesson?.outline[0]?.id
  const section = lesson?.outline.find((s) => s.id === sectionId)
  const notes = await studentNotes(db, userId, view.skills)
  const quick = route('ask')
  const question = intuitive
    ? intuitiveQuestion(context!.quote!)
    : context?.quote
      ? `About this passage: "${context.quote}"\n\n${message}`
      : message
  let system: string
  let messages: { role: 'user' | 'assistant'; content: string }[]
  let first: Route = quick
  let stronger: Route = quick
  if (quick.profile === 'v2') {
    const built = buildAskContext({
      lectureTitle: m.title,
      outline: lesson?.outline ?? [],
      sections: lesson?.sections ?? {},
      plan,
      sectionId,
      quote: context?.quote ?? null,
      question: message,
      history: view.messages,
      skills: view.skills,
      pages,
    })
    ;({ system, messages } = askRequestV2({ background: built.background, history: built.history, question, notes, depth }))
    stronger = route('ask-escalated')
    const decided = escalation({
      question: message,
      quote: context?.quote,
      history: view.messages.map((x) => ({ role: x.role, content: x.content })),
      strugglingSkills: built.struggling,
      graded: m.policy === 'graded',
    })
    if (decided.escalate) first = stronger
    console.log(JSON.stringify({ event: 'ask_route', model: first.model, escalated: decided.escalate, reasons: decided.reasons }))
  } else {
    // Today's Ask Lyceo, unchanged at Medium depth (Low and High add one line).
    const sectionText = sectionId ? lesson?.sections[sectionId] : undefined
    system = `${TEACHER}

You are "Ask Lyceo", the course assistant beside the lesson the student is reading. They ask without leaving the lesson.
- Answer the question they asked, at the depth they asked for: usually 60 to 250 words; a derivation when they ask for one.
- When they quote a passage, explain that passage first.
- Use the lecture's notation and the lesson's wording. If the answer goes beyond the lecture, say so briefly.
- Never write out answers to a graded assignment's problems: explain the idea and let them do the work.
- Markdown: **bold** sparingly, short lists when they help, displayed math between $$ lines. No headings.${depth === 'medium' ? '' : `\n- ${ASK_DEPTH[depth]}`}

${notes}`
    const background = `Lecture: ${m.title}
${lesson ? `The lesson's sections: ${lesson.outline.map((s) => s.title).join(' | ')}` : ''}
${section ? `The student is reading: ${section.title}` : ''}
${sectionText ? `\nThat section's text:\n${sectionText.slice(0, 9000)}\n` : ''}
The lecture's pages:
${sectionPages(pages, section?.pages ?? [], 14_000)}`
    const history = view.messages.slice(-12).map((x) => ({
      role: x.role === 'student' ? ('user' as const) : ('assistant' as const),
      content:
        x.role === 'student' && x.context?.quote ? `About this passage: "${x.context.quote}"\n\n${x.content}` : x.content,
    }))
    messages = [
      { role: 'user', content: `Background for this conversation (not from the student):\n${background}` },
      { role: 'assistant', content: 'Understood. I will answer from this lecture.' },
      ...history,
      { role: 'user', content: question },
    ]
  }

  return withUsageContext({ materialId, lessonId: row?.id ?? null, sectionId: section?.id ?? null }, () => eventResponse(async (emit, left) => {
    // The route may run for 120 seconds: a call still running at 110 is stopped, and a rewrite starts only early enough
    // to finish, so the student is always told how it ended.
    const started = Date.now()
    const signal = AbortSignal.any([left, AbortSignal.timeout(110_000)])
    const tries = [first, first === stronger ? first : stronger]
    for (let i = 0; i < tries.length; i++) {
      if (i && Date.now() - started > 50_000) break
      emit({ type: 'state', state: i ? 'retrying' : 'generating', attempt: i + 1 })
      if (i) emit({ type: 'reset' })
      let done
      try {
        done = await streamRouted(tries[i], {
          task: tries[i] === stronger && stronger !== quick ? 'ask-lyceo-escalated' : 'ask-lyceo',
          userId,
          req: { system, messages, maxOutputTokens: 1500 },
          signal,
          onText: (text) => emit({ type: 'delta', text }),
          emit,
          depth,
        })
      } catch (err) {
        if (left.aborted) return
        const kind = failureOf(err).kind
        const message =
          err instanceof HttpError
            ? err.message
            : kind === 'config'
              ? 'Ask Lyceo isn’t available right now because of a setup problem on our side.'
              : ASK_FAILED
        emit({ type: 'failed', message, retryable: kind !== 'config' })
        return
      }
      emit({ type: 'state', state: 'validating', attempt: i + 1 })
      const text = done.value.text.trim()
      const checked = checkAnswer(text)
      const cut = done.value.finishReason !== 'stop'
      if (checked.ok && !cut) {
        const answer = await db
          .from('lesson_messages')
          .insert({ material_id: materialId, role: 'lyceo', content: text.slice(0, 20_000), context: null })
        if (answer.error) throw new Error(answer.error.message)
        emit({ type: 'complete', content: text })
        return
      }
      console.warn(JSON.stringify({ event: 'ask_check_failed', attempt: i + 1, cut, problems: checked.errors.map((e) => e.code) }))
    }
    emit({ type: 'failed', message: ASK_FAILED, retryable: true })
  }, ASK_FAILED))
}
