// SYNTHETIC courses for the cinematic tree's development gallery and its tests. Nothing here is a student's data or
// drawn from a real course: it is the invented control-systems course of fixtures.ts, plus an outline of it by area
// written by hand below. Lyceo does not produce such an outline today (thematic.ts says why); it exists so the
// picture-based tree can be tried on the hierarchy it is meant for, next to the one the records hold now.

import type { CourseDetail } from '../academy'
import type { SkillStateName } from '../mastery'
import { syntheticDetail } from './fixtures'
import type { ThematicOutline } from './thematic'

type Area = { id: string; label: string; icon: string; lectures: number[] }

// Areas of the invented course, each made of some of its lectures' subjects (by the lecture's place in
// fixtures.ts). Every area has three or four concepts, so the close-up is seen with both. Each names the drawing
// approved for its medallion with the tree's overview (glyphs.tsx).
const AREAS: Area[] = [
  { id: 'modeling', label: 'Modeling', icon: 'modeling', lectures: [0, 1, 2, 3] },
  { id: 'time', label: 'Time response', icon: 'time-response', lectures: [4, 5, 6] },
  { id: 'stability', label: 'Stability', icon: 'stability', lectures: [7, 8, 9] },
  { id: 'frequency', label: 'Frequency methods', icon: 'frequency-methods', lectures: [10, 11, 12, 13] },
  { id: 'design', label: 'Control design', icon: 'control-design', lectures: [14, 15, 16] },
]
const LECTURES = 17
const skillsPer = (i: number) => 2 + (i % 3)

// The pictogram on each concept's medallion, by the lecture it is made of. Chosen by hand with the outline, like
// the outline itself: nothing in Lyceo knows what a concept is about.
const ICONS = ['wave', 'curve', 'block', 'grid', 'curve', 'wave', 'bars', 'poles', 'grid', 'curve', 'wave', 'bars', 'loop', 'scale', 'loop', 'curve', 'grid']

// How far along each area is, skill by skill within each of its concepts. Every skill of the first area is confirmed
// (so one medallion of the whole tree shows what that looks like), and one of the second is due a review.
const PROGRESS: Record<string, SkillStateName[][]> = {
  modeling: [['confirmed', 'confirmed'], ['confirmed', 'confirmed', 'confirmed'], ['confirmed', 'confirmed', 'confirmed', 'confirmed'], ['confirmed', 'confirmed']],
  time: [['confirmed', 'review', 'confirmed'], ['confirmed', 'confirmed', 'confirmed', 'learning'], ['confirmed', 'learning']],
  stability: [['confirmed', 'learning', 'learning'], ['learning', 'needs_practice', 'new', 'new'], ['learning', 'new']],
  frequency: [['learning', 'learning', 'new'], ['needs_practice', 'new', 'new', 'new'], ['new', 'new'], ['new', 'new', 'new']],
  design: [['new', 'new', 'new', 'new'], ['new', 'new'], ['new', 'new', 'new']],
}

/** The skill the gallery confirms to show the golden light: the last one of "Second-order response" not yet confirmed. */
const EVENT = { area: 'time', concept: 1, skill: 3 }

type Built = { detail: CourseDetail; outline: ThematicOutline; eventSkill: number }

function build(areas: Area[], confirmEvent: boolean): Built {
  const blank = syntheticDetail({ lectures: LECTURES, skillsPer })
  const lectures = (blank.lectures ?? []).filter((l) => l.role === 'lecture')
  const taughtBy = (lectureId: number) => (blank.ideas ?? []).filter((i) => i.tree?.materialIds[0] === lectureId).map((i) => i.id)
  const states: Record<number, SkillStateName> = {}
  let eventSkill = 0
  for (const area of AREAS)
    area.lectures.forEach((index, c) => {
      taughtBy(lectures[index].id).forEach((id, s) => {
        const event = area.id === EVENT.area && c === EVENT.concept && s === EVENT.skill
        if (event) eventSkill = id
        states[id] = event && confirmEvent ? 'confirmed' : (PROGRESS[area.id][c][s] ?? 'new')
      })
    })
  const full = syntheticDetail({ lectures: LECTURES, skillsPer, states })
  const kept = new Set(areas.flatMap((a) => a.lectures.map((i) => lectures[i].id)))
  const detail: CourseDetail = {
    ...full,
    lectures: (full.lectures ?? []).filter((l) => kept.has(l.id)),
    ideas: (full.ideas ?? []).filter((i) => kept.has(i.tree?.materialIds[0] ?? -1)),
    course: { ...full.course, lessons: kept.size },
  }
  const outline: ThematicOutline = areas.map((a) => ({
    id: a.id,
    label: a.label,
    icon: a.icon,
    concepts: a.lectures.map((index) => ({ id: `${a.id}-${index}`, label: lectures[index].title, icon: ICONS[index], skills: taughtBy(lectures[index].id) })),
  }))
  return { detail, outline, eventSkill }
}

// A course with one large area, to see the close-up turn its pages: eight concepts where the close-up has six places,
// and one concept with seven skills where its place has four smaller ones beside it.
function dense(): { detail: CourseDetail; outline: ThematicOutline } {
  const lecturesIn = 14
  const per = (i: number) => (i === 5 ? 7 : 2 + (i % 3))
  const detail = syntheticDetail({ lectures: lecturesIn, skillsPer: per })
  const lectures = (detail.lectures ?? []).filter((l) => l.role === 'lecture')
  const taughtBy = (lectureId: number) => (detail.ideas ?? []).filter((i) => i.tree?.materialIds[0] === lectureId).map((i) => i.id)
  const areas: Area[] = [
    { id: 'modeling', label: 'Modeling', icon: 'modeling', lectures: [0, 1, 2] },
    { id: 'analysis', label: 'Response and stability', icon: 'curve', lectures: [3, 4, 5, 6, 7, 8, 9, 10] },
    { id: 'frequency', label: 'Frequency methods', icon: 'frequency-methods', lectures: [11, 12, 13] },
  ]
  const outline: ThematicOutline = areas.map((a) => ({
    id: a.id,
    label: a.label,
    icon: a.icon,
    concepts: a.lectures.map((index) => ({ id: `${a.id}-${index}`, label: lectures[index].title, icon: ICONS[index], skills: taughtBy(lectures[index].id) })),
  }))
  return { detail, outline }
}

export type PlateFixture = {
  id: string
  label: string
  /** What it is for, said in the gallery. */
  note: string
  detail: CourseDetail
  /** The hand-written outline by area. Without one, the course is shown as the records hold it: by lecture. */
  outline?: ThematicOutline
  /** For a change: the course (and outline) before it, shown first; and what the gallery's button says. */
  before?: { detail: CourseDetail; outline?: ThematicOutline }
  change?: string
}

/** The skill that the "mastery" fixture confirms. */
export const eventSkillId = () => build(AREAS, false).eventSkill

export function plateFixtures(): PlateFixture[] {
  const areas = build(AREAS, false)
  const confirmed = build(AREAS, true)
  const four = build(AREAS.slice(0, 4), false)
  const large = dense()
  return [
    {
      id: 'areas',
      label: 'Five areas (synthetic outline)',
      note: 'Course → Area → Concept → Skill, on an outline written by hand for this gallery, pictograms included. Lyceo does not produce one today.',
      detail: areas.detail,
      outline: areas.outline,
    },
    {
      id: 'mastery',
      label: 'A skill is confirmed',
      note: 'The same course; then one skill of “Second-order response” is confirmed by the student’s answers (simulated here).',
      before: { detail: areas.detail, outline: areas.outline },
      detail: confirmed.detail,
      outline: confirmed.outline,
      change: 'Confirm a skill (simulated)',
    },
    {
      id: 'area-added',
      label: 'An area is added',
      note: 'Four areas, then a fifth: it takes the next limb, the others keep theirs. The wood itself was already in the picture.',
      before: { detail: four.detail, outline: four.outline },
      detail: areas.detail,
      outline: areas.outline,
      change: 'Add the fifth area (simulated)',
    },
    {
      id: 'dense',
      label: 'A large area (pages in the close-up)',
      note: 'One area has eight concepts where the close-up has six places, and one concept has seven skills: both turn pages on the wood.',
      detail: large.detail,
      outline: large.outline,
    },
    {
      id: 'lectures',
      label: 'Five lectures (today’s hierarchy)',
      note: 'Course → Lecture → Skill, as the records hold a course today: each lecture takes a limb, and its skills the places of the close-up.',
      detail: syntheticDetail({ lectures: 5 }),
    },
    {
      id: 'lectures-thirty',
      label: 'Thirty-two lectures (pages of five)',
      note: 'The tree has five limbs: the lectures take them five at a time, each always on the same page and the same limb. Every lecture and skill is reached on the wood.',
      detail: syntheticDetail({ lectures: 32 }),
    },
    {
      id: 'lectures-ten',
      label: 'Ten lectures and other ideas',
      note: 'Two pages of lectures, and a third for the ideas no lecture teaches (from an assignment).',
      detail: syntheticDetail({ lectures: 10, assignment: true }),
    },
    { id: 'empty', label: 'Empty course', note: 'No lecture yet: the tree alone, with the course’s name on its pedestal.', detail: syntheticDetail({ lectures: 0 }) },
  ]
}
