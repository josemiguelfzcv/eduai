import 'server-only'
import { DEADLINE_COLUMNS, rows, toDeadline } from './academy'
import { evidenceMetrics } from '../exam-practice'
import type { SavedExam } from '../exam-readiness'
import { HttpError, type requireUser } from './auth'
import { pgCode, trustedDb } from './trusted-db'
import type { StoredPractice } from './exam-practice'

/** Delete just this student's exam and its projected evidence, atomically. */
export async function deleteExam({ user }: Awaited<ReturnType<typeof requireUser>>, rawId: string) {
  const exam = Number(rawId)
  if (!Number.isSafeInteger(exam) || exam < 1) throw new HttpError(404, 'Exam not found.')
  const sql = trustedDb()
  if (!sql) throw new HttpError(503, 'Exam deletion needs the Lyceo server database connection.')
  try {
    // Intentionally ignore the boolean: already-deleted and inaccessible exams
    // have the same successful response, including after a lost network response.
    await sql`select private.delete_exam(${user.id}::uuid, ${exam}::bigint)`
  } catch (e) {
    if (pgCode(e) === '42883')
      throw new HttpError(503, 'Exam deletion needs the latest Lyceo database update. Please try again after the update.')
    if (pgCode(e) === '55P03' || pgCode(e) === '40P01')
      throw new HttpError(409, 'This exam is being saved in another tab. Try deleting it again.')
    throw e
  }
}

export async function accessExam({ user, db }: Awaited<ReturnType<typeof requireUser>>, rawId: string) {
  const exam = Number(rawId)
  if (!Number.isSafeInteger(exam) || exam < 1) throw new HttpError(404, 'Exam not found.')
  const d = rows<{ course_id: number; topics: string | null } | null>(
    await db
      .from('deadlines')
      .select('course_id,topics')
      .eq('id', exam)
      .eq('user_id', user.id)
      .in('kind', ['exam', 'quiz'])
      .maybeSingle(),
  )
  if (!d) throw new HttpError(404, 'Exam not found.')
  const sql = trustedDb()
  if (!sql) throw new HttpError(503, 'Exam practice needs the Lyceo server database connection.')
  const course = Number(d.course_id),
    scope = String(d.topics ?? '')
  const step = async (op: string, version = 0, ticket: string | null = null, state?: StoredPractice) => {
    try {
      const [row] =
        await sql`select * from private.exam_practice_step(${user.id}::uuid, ${exam}::bigint, ${course}::bigint,
        ${op}, ${version}::integer, ${ticket}::uuid, ${state ? sql.json(state as never) : null}::jsonb)`
      return row ? { version: Number(row.version), state: row.document as StoredPractice | null } : null
    } catch (e) {
      if (pgCode(e) === '42883') throw new HttpError(503, 'Apply the Exam Readiness migration to the Lyceo database.')
      throw e
    }
  }
  return { db, user, course, scope, step }
}

export async function savedExamPlans({ user, db }: Awaited<ReturnType<typeof requireUser>>) {
  try {
    const sql = trustedDb()
    if (!sql) throw new HttpError(503, 'The exam plan database is unavailable.')
    const plans: SavedExam[] = []
    const deadlines: ReturnType<typeof toDeadline>[] = []
    let after = 0
    // Enumerate the student's exam IDs under RLS, including past and completed exams.
    for (;;) {
      const result = await db
        .from('deadlines')
        .select(DEADLINE_COLUMNS)
        .eq('user_id', user.id)
        .in('kind', ['exam', 'quiz'])
        .gt('id', after)
        .order('id')
        .limit(100)
      const exams = (rows(result) ?? []).map(toDeadline)
      if (!exams.length) break
      deadlines.push(...exams)
      // The existing read function verifies ownership and the course again. Keep solutions, answers and source material out of summaries.
      const summaries = await sql<{ id: number; skills: number; history: StoredPractice['history']; mock: boolean }[]>`
        select e.id, jsonb_array_length(p.document->'blueprint'->'skills') as skills,
        (p.document->'mock') is not null as mock,
        (select jsonb_agg(jsonb_build_object(
           'skill',x->'skill','phase',x->'phase','level',x->'level','assisted',x->'assisted',
           'retry',x->'retry','clarification',x->'clarification','repeated',x->'repeated',
           'questionId',x->'questionId','grading',x->'grading','facet',x->'facet',
           'kind',coalesce(x->>'kind',case
             when x->>'mockId' is not null and x ? 'answer' and btrim(coalesce(x->>'answer',''))='' then 'omission'
             when x->>'assisted'='true' and btrim(coalesce(x->>'answer',''))='' and coalesce(x->>'correction','')<>'' then 'solution_view'
             else 'response' end),
           'verdict',x->'verdict','prompt',x->'prompt'
         ) order by n) from jsonb_array_elements(p.document->'history') with ordinality as attempts(x,n)) as history
        from jsonb_to_recordset(${sql.json(exams.map((e) => ({ id: e.id, course: e.courseId })))}::jsonb) as e(id bigint, course bigint)
        cross join lateral private.exam_practice_step(${user.id}::uuid, e.id, e.course, 'read', 0, null, null) p
        where jsonb_typeof(p.document->'blueprint'->'skills') = 'array'`
      const counts = new Map(summaries.map((s) => [Number(s.id), s]))
      for (const exam of exams) {
        const summary = counts.get(exam.id)
        if (summary?.skills) {
          const { skills, mock } = summary
          const history = summary.history ?? []
          const { readiness, attempts } = evidenceMetrics(history, skills)
          plans.push({ ...exam, skills, readiness, attempts, mock })
        }
      }
      after = exams[exams.length - 1].id
      if (exams.length < 100) break
    }
    return { plans, deadlines }
  } catch (e) {
    if (pgCode(e) === '42883') throw new HttpError(503, 'The exam practice database needs its initial migration.')
    throw e
  }
}
