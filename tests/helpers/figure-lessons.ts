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

// ---------- ways a model could get a figure block wrong ----------

/** The lines of a section's first figure block: the opening fence, the object, the closing fence. */
export function figureLines(text: string): { lines: string[]; from: number; to: number } {
  const lines = text.split('\n')
  const from = lines.findIndex((l) => l.trim() === ':::figure')
  const to = lines.findIndex((l, i) => i > from && l.trim() === ':::')
  if (from < 0 || to < 0) throw new Error('the text has no figure block')
  return { lines, from, to }
}

const edit = (text: string, change: (body: string[]) => string[], o: { fence?: boolean } = {}) => {
  const { lines, from, to } = figureLines(text)
  return [...lines.slice(0, from + 1), ...change(lines.slice(from + 1, to)), ...(o.fence === false ? [] : [':::']), ...lines.slice(to + 1)].join('\n')
}

/** Each a way of breaking the figure block of a section, by name. */
export const BROKEN_FIGURES: Record<string, (text: string) => string> = {
  'a comma missing': (t) => edit(t, (b) => b.map((l, i) => (i === 1 ? l.replace(/,\s*$/, '') : l))),
  'a kind nobody knows': (t) => edit(t, (b) => b.map((l) => l.replace(/"type": "[a-z_]+"/, '"type": "pie_chart"'))),
  'a field the kind doesn’t have': (t) => edit(t, (b) => [...b.slice(0, 2), '  "colour": "red",', ...b.slice(2)]),
  'a title that is far too long': (t) => edit(t, (b) => b.map((l) => (l.includes('"title"') ? `  "title": "${'Very long '.repeat(40)}",` : l))),
  'a string broken over two lines': (t) => edit(t, (b) => b.flatMap((l) => (l.includes('"goal"') ? [l.slice(0, 30), l.slice(30)] : [l]))),
  'a string broken over three lines': (t) => edit(t, (b) => b.flatMap((l) => (l.includes('"goal"') ? [l.slice(0, 24), l.slice(24, 40), l.slice(40)] : [l]))),
  'comments among its fields': (t) => edit(t, (b) => [b[0], '  // the kind of figure', ...b.slice(1, 4), '  // what the student may move', ...b.slice(4)]),
  'the object closed too early': (t) => edit(t, (b) => [...b.slice(0, 3), '},', ...b.slice(3)]),
  'the object cut off, its fence kept': (t) => edit(t, (b) => b.slice(0, 5)),
  'the object cut off and its fence forgotten': (t) => edit(t, (b) => b.slice(0, 5), { fence: false }),
  'its opening brace missing': (t) => edit(t, (b) => b.slice(1)),
  'far more text than a figure holds': (t) => edit(t, (b) => [...b.slice(0, 2), ...Array.from({ length: 60 }, (_, i) => `  "note${i}": "${'x'.repeat(70)}",`), ...b.slice(2)]),
  'an empty block': (t) => edit(t, () => []),
  'not an object': (t) => edit(t, () => ['{', '  [1, 2, 3]', '}']),
  'numbers no figure can hold': (t) => edit(t, (b) => b.map((l) => l.replace(/"v": 1/, '"v": 1e999'))),
}

/** Ways a block can be written loosely and still be the figure it was meant to be. */
export const LOOSE_FIGURES: Record<string, (text: string) => string> = {
  'wrapped in a code fence': (t) => edit(t, (b) => ['```json', ...b, '```']),
  'its closing fence forgotten': (t) => edit(t, (b) => b, { fence: false }),
  'on one line': (t) => edit(t, (b) => [JSON.stringify(JSON.parse(b.join('\n').replace(/\\\\/g, '\\\\')))]),
  'with blank lines inside': (t) => edit(t, (b) => b.flatMap((l) => [l, ''])),
}

/** A caption a model put inside the block, after the object: prose, which stays prose. */
export const withCaptionInside = (text: string) => edit(text, (b) => [...b, '', 'This figure shows the idea of the section.'])

/** A small generator of the same numbers every time, from a seed. */
export function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A figure block damaged at random: characters dropped or added, lines dropped, doubled, swapped or cut off. */
export function damaged(text: string, random: () => number): string {
  const pick = (n: number) => Math.floor(random() * n)
  const stray = ['"', '{', '}', '[', ']', ',', ':', '\n', '\\', '$', 'x', ' ']
  return edit(
    text,
    (body) => {
      let b = [...body]
      const times = 1 + pick(3)
      for (let n = 0; n < times && b.length; n++) {
        const at = pick(b.length)
        const line = b[at]
        const col = pick(line.length + 1)
        switch (pick(7)) {
          case 0:
            b[at] = line.slice(0, col) + line.slice(col + 1)
            break
          case 1:
            b.splice(at, 1, ...(line.slice(0, col) + stray[pick(stray.length)] + line.slice(col)).split('\n'))
            break
          case 2:
            b.splice(at, 1)
            break
          case 3:
            b.splice(at, 0, line)
            break
          case 4: {
            const other = pick(b.length)
            ;[b[at], b[other]] = [b[other], b[at]]
            break
          }
          case 5:
            b = b.slice(0, at)
            break
          default:
            b[at] = line.slice(0, col)
        }
      }
      return b
    },
    { fence: random() > 0.15 },
  )
}
