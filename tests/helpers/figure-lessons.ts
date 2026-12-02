import { CANNED_PLANS } from '../../bench/figures/canned'
import type { FigureMaterial } from '../../bench/figures/materials'
import { joinPages } from '../../app/lib/skill-map'
import { keepPlan, type LessonPlan, type PlanInput } from '../../app/lib/server/prompts-v2'
import type { OutlineSection } from '../../app/lib/written-lesson'

// A lecture of the figures evaluation as rows of the in-memory database (tests/helpers/fakes.ts), and its lesson as
// the app would keep it from the hand-written plan, so the tests run the app's own functions on them.

export const USER = '00000000-0000-4000-8000-000000000001'
export const NOW = '2026-12-01T10:00:00Z'
export const CLOCK = { tz: 'America/New_York', today: '2026-12-01' }
export const MATERIAL_ID = 7
export const LESSON_ID = 5

/** The lesson the app keeps from the hand-written plan of a taught lecture, with figures on or off. */
export function keptLesson(m: FigureMaterial, figures: boolean): { outline: OutlineSection[]; plan: LessonPlan } {
  const known = { skillIds: new Set(m.skills.map((s) => s.id)), pages: new Set(m.pages.map((p) => p.n)) }
  const kept = keepPlan(CANNED_PLANS[m.id] as unknown as PlanInput, { known, pageNumbers: m.pages.map((p) => p.n), lectureTitle: m.title, figures })
  return { outline: kept.outline, plan: kept.plan }
}

export const done = (id: string, content: string) => ({ lesson_id: LESSON_ID, section_id: id, content, status: 'complete', attempts: 1, problems: [], depth: 'medium' })

/** The rows of a mapped lecture; `lesson`: the lesson already planned for it (none: it is still to be planned). */
export function seedFor(m: FigureMaterial, o: { lesson?: { outline: OutlineSection[]; plan: LessonPlan } | null; sections?: Record<string, unknown>[] } = {}) {
  const joined = joinPages(m.pages.map((p) => p.text))
  return {
    materials: [
      {
        id: MATERIAL_ID,
        user_id: USER,
        title: m.title,
        kind: 'pdf',
        academy_course_id: 3,
        status: 'mapped',
        policy: 'study',
        failure: null,
        role: 'lecture',
        sequence: 1,
        lecture_date: null,
        created_at: NOW,
        pages: joined.pages,
        text: joined.text,
      },
    ],
    academy_courses: [{ id: 3, name: m.course, user_id: USER }],
    skills: m.skills.map((s) => ({ id: s.id, name: s.name, objective: s.objective, status: 'active' })),
    skill_sources: m.skills.map((s) => ({ skill_id: s.id, material_id: MATERIAL_ID, locator: { pages: s.pages } })),
    material_lessons: o.lesson
      ? [{ id: LESSON_ID, material_id: MATERIAL_ID, outline: o.lesson.outline, current_section: null, completed_sections: [], position: null, opened_at: NOW, plan: o.lesson.plan, depth: 'medium' }]
      : [],
    lesson_sections: o.sections ?? [],
    lesson_messages: [],
    users: [{ id: USER, career: 'Computer Science', learning_style: null, technical_depth: null }],
  }
}
