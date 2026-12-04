import { joinPages } from '../../app/lib/skill-map'
import type { CohortAnswer, CohortStudent } from './cohort'
import { COURSE_ID, COURSE_NAME, LECTURES, TARGET, type CourseLecture } from './course'

// A student of the cohort as the rows Lyceo would hold about them: their course, its lectures and skills, the lessons
// of the lectures they opened, their answers and what they asked. The evaluation reads them back through the app's own
// loaders, so what it measures starts where the app starts: at the database.

type Row = Record<string, unknown>
export type Rows = Record<string, Row[]>

const CREATED = '2026-09-01T10:00:00Z'

function eventOf(userId: string, a: CohortAnswer, n: number): Row {
  const helped = (a.hints ?? 0) > 0 || !!a.explained
  return {
    id: 1000 + n,
    user_id: userId,
    skill_id: a.skill,
    study_session_id: 500 + Math.floor(n / 3),
    item_id: `q${n + 1}`,
    // Mid-afternoon in UTC: the same calendar day wherever in the Americas or Europe the student is.
    created_at: `${a.day}T15:${String(n % 60).padStart(2, '0')}:00Z`,
    verdict: a.verdict,
    attempt_mode: helped ? 'assisted' : 'independent',
    difficulty: a.difficulty ?? 2,
    facet: a.facet ?? 'procedural',
    grader: 'rule',
    double_graded: null,
    needs_review: !!a.uncertain,
    hints_used: a.hints ?? 0,
    explained_before: !!a.explained,
    teaching_round: a.explained ? 1 : 0,
    error_tag: a.tag ?? null,
    answer: '',
  }
}

function lessonOf(userId: string, l: CourseLecture, read: 'started' | 'read'): Row {
  return {
    id: 100 + l.id,
    user_id: userId,
    material_id: l.id,
    outline: l.sections.map((id, i) => ({ id, title: `Section ${i + 1} of ${l.title}`, goal: '', kind: i === 0 ? 'introduction' : 'concept', skillIds: [], pages: [1], minutes: 5 })),
    plan: l.plan,
    current_section: l.sections[0] ?? null,
    completed_sections: read === 'read' ? l.sections : l.sections.slice(0, 1),
    position: null,
    opened_at: '2026-11-10T10:00:00Z',
    depth: 'medium',
  }
}

/** The rows of one student. Each row says whose it is, as every row of these tables does in the database. */
export function rowsOf(s: CohortStudent): Rows {
  return {
    users: [{ id: s.userId, career: s.profile.career, learning_style: s.profile.learningStyle, technical_depth: s.profile.depth }],
    academy_courses: [{ id: COURSE_ID, user_id: s.userId, name: COURSE_NAME }],
    materials: LECTURES.map((l) => {
      const joined = joinPages(l.pages.map((p) => p.text))
      return {
        id: l.id,
        user_id: s.userId,
        title: l.title,
        kind: 'pdf',
        academy_course_id: COURSE_ID,
        status: 'mapped',
        policy: 'study',
        failure: null,
        role: 'lecture',
        sequence: l.sequence,
        lecture_date: null,
        created_at: CREATED,
        pages: joined.pages,
        text: joined.text,
      }
    }),
    skills: LECTURES.flatMap((l) =>
      l.skills.map((k) => ({
        id: k.id,
        user_id: s.userId,
        academy_course_id: COURSE_ID,
        name: k.name,
        objective: k.objective,
        facets: k.facets,
        status: 'active',
        merged_into: null,
        confirmed_at: null,
        created_at: CREATED,
      })),
    ),
    skill_sources: LECTURES.flatMap((l) =>
      l.skills.map((k) => ({ id: l.id * 1000 + k.id, user_id: s.userId, skill_id: k.id, material_id: l.id, lesson_id: null, locator: { pages: k.pages }, quote: null, origin: 'extracted' })),
    ),
    material_lessons: LECTURES.filter((l) => l.plan && s.read[l.id]).map((l) => lessonOf(s.userId, l, s.read[l.id])),
    lesson_sections: [],
    lesson_messages: (s.asked ?? []).map((q, i) => ({
      id: 900 + i,
      user_id: s.userId,
      material_id: TARGET.id,
      role: 'student',
      content: q.content,
      context: { sectionId: q.sectionId, ...(q.quote ? { quote: q.quote } : {}) },
      created_at: `2026-12-01T10:0${i}:00Z`,
    })),
    study_sessions: [],
    session_events: s.answers.map((a, i) => eventOf(s.userId, a, i)),
  }
}

/**
 * One database holding a student's rows and, beside them, another student's rows under the very same ids: what a
 * student's session could reach if row-level security ever failed. Nothing of the second may reach the first's lesson.
 */
export function withIntruder(own: Rows, intruder: Rows): Rows {
  const out: Rows = {}
  for (const table of new Set([...Object.keys(own), ...Object.keys(intruder)])) out[table] = [...(own[table] ?? []), ...(intruder[table] ?? [])]
  return out
}
