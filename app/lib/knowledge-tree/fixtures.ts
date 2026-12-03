// SYNTHETIC courses for the Tree of Knowledge's gallery and tests. Not a student's data and not drawn from any real
// course: an invented course on control systems, with invented states and evidence, built to try the tree at every
// size (empty, one lecture, three, ten, thirty) and through every change (a lecture added, skills added, skills
// confirmed). Each is a CourseDetail, so it goes through exactly the code a real course goes through.

import type { CourseDetail, IdeaSummary, IdeaTreeFields } from '../academy'
import { hashString } from './geometry'
import { STATE_LABEL, type Facet, type SkillStateName } from '../mastery'
import type { LectureSummary } from '../views'

export const SYNTHETIC_COURSE_ID = 900_001
const TODAY = '2026-12-03'

const TOPICS = [
  'Signals and systems',
  'Laplace transforms',
  'Transfer functions',
  'Block diagrams',
  'First-order response',
  'Second-order response',
  'Steady-state error',
  'Stability and poles',
  'The Routh–Hurwitz criterion',
  'Root locus sketching',
  'Frequency response',
  'Bode plots',
  'The Nyquist criterion',
  'Gain and phase margins',
  'PID control',
  'Lead and lag compensators',
  'State-space models',
  'Controllability',
  'Observability',
  'Pole placement',
  'State observers',
  'Linear quadratic regulators',
  'Kalman filtering',
  'Discrete-time systems',
  'The z-transform',
  'Sampling and aliasing',
  'Digital controllers',
  'Nonlinear systems',
  'Lyapunov stability',
  'Robust control',
  'Model predictive control',
  'Case study: a quadrotor',
]

const VERBS = ['Explain', 'Compute', 'Sketch', 'Derive', 'Interpret', 'Apply', 'Compare', 'Identify', 'Use', 'Check']
const ASPECTS = [
  '',
  'from first principles',
  'for a feedback loop',
  'in a worked example',
  'and its assumptions',
  'when the model is uncertain',
  'step by step on paper',
  'and where it breaks down',
]

const REASON: Record<SkillStateName, string> = {
  new: 'Not checked yet.',
  learning: 'One answer on your own so far (Nov 28).',
  needs_practice: 'You missed two of the last three.',
  confirmed: 'Two answers on your own, both of medium difficulty or harder, on Nov 21 and Nov 24.',
  review: 'You confirmed it 15 days ago.',
}
const NEXT: Record<SkillStateName, string | null> = {
  new: null,
  learning: 'One more on another day confirms it.',
  needs_practice: 'Practice it with a short explanation first.',
  confirmed: null,
  review: 'A quick question keeps it.',
}

/** A skill's state in the invented course: older lectures are further along, the newest barely checked. */
function stateFor(lecture: number, lectures: number, key: string): SkillStateName {
  const age = lectures <= 1 ? 0.2 : 1 - lecture / (lectures - 1 || 1)
  const p = (hashString(key) % 1000) / 1000
  if (p < 0.5 * age) return 'confirmed'
  if (p < 0.62 * age) return 'review'
  if (p < 0.62 * age + 0.2) return 'learning'
  if (p < 0.62 * age + 0.27) return 'needs_practice'
  return 'new'
}

function evidenceFor(state: SkillStateName, facets: Facet[]): Pick<IdeaTreeFields, 'shownFacets' | 'evidence'> {
  switch (state) {
    case 'new':
      return { shownFacets: [], evidence: { answers: 0, onOwn: 0, days: 0, uncertain: 0, lastHelp: null } }
    case 'learning':
      return { shownFacets: facets.slice(0, 1), evidence: { answers: 2, onOwn: 1, days: 1, uncertain: 0, lastHelp: 'hint' } }
    case 'needs_practice':
      return { shownFacets: [], evidence: { answers: 3, onOwn: 0, days: 2, uncertain: 1, lastHelp: 'explanation' } }
    case 'confirmed':
      return { shownFacets: facets, evidence: { answers: 3, onOwn: 2, days: 2, uncertain: 0, lastHelp: 'none' } }
    case 'review':
      return { shownFacets: facets.slice(0, 2), evidence: { answers: 2, onOwn: 2, days: 2, uncertain: 0, lastHelp: 'none' } }
  }
}

export type SyntheticSpec = {
  lectures: number
  /** Skills per lecture (default: 3 to 8, from the lecture's number). */
  skillsPer?: (lecture: number) => number
  /** Skills, by id, whose state is set rather than invented. */
  states?: Record<number, SkillStateName>
  /** Extra skills: [lecture index, count]. */
  extra?: [number, number][]
  /** An assignment that teaches two skills no lecture does. */
  assignment?: boolean
}

const lectureId = (i: number) => 700_000 + i
const skillId = (lecture: number, j: number) => 800_000 + lecture * 100 + j

export function syntheticDetail(spec: SyntheticSpec): CourseDetail {
  const n = spec.lectures
  const per = spec.skillsPer ?? ((i: number) => 3 + (hashString(`per:${i}`) % 6))
  const lectures: LectureSummary[] = []
  const ideas: IdeaSummary[] = []
  for (let i = 0; i < n; i++) {
    const sections = i < n - 1 ? 8 : 6
    lectures.push({
      id: lectureId(i),
      title: `${TOPICS[i % TOPICS.length]}${i >= TOPICS.length ? ` (part ${Math.floor(i / TOPICS.length) + 1})` : ''}`,
      role: 'lecture',
      sequence: i + 1,
      lectureDate: null,
      status: 'mapped',
      sections,
      completed: i < n - 2 ? sections : i === n - 2 ? 3 : 0,
      openedAt: i < n - 1 ? '2026-11-20T15:00:00Z' : null,
    })
    const count = per(i) + (spec.extra?.filter(([l]) => l === i).reduce((s, [, c]) => s + c, 0) ?? 0)
    for (let j = 0; j < count; j++) {
      const id = skillId(i, j)
      const topic = TOPICS[i % TOPICS.length].replace(/^The /, '')
      const verb = VERBS[hashString(`v:${id}`) % VERBS.length]
      const aspect = ASPECTS[hashString(`a:${id}`) % ASPECTS.length]
      const name = `${verb} ${topic.charAt(0).toLowerCase()}${topic.slice(1)}${aspect ? ` ${aspect}` : ''}`
      const facets: Facet[] = (['conceptual', 'procedural', 'application'] as Facet[]).filter(
        (_, k) => k === 0 || (hashString(`f:${id}:${k}`) % 3) > 0,
      )
      const state = spec.states?.[id] ?? stateFor(i, n, `s:${id}`)
      // Every seventh skill is taught again in the next lecture: one skill, two places.
      const also = j % 7 === 3 && i + 1 < n ? [lectureId(i + 1)] : []
      ideas.push(idea(id, name, state, facets, [lectureId(i), ...also]))
    }
  }
  const materials = [...lectures]
  if (spec.assignment && n > 0) {
    const a = 790_001
    materials.push({ id: a, title: 'Problem set 1', role: 'assignment', sequence: n + 1, lectureDate: null, status: 'mapped', sections: 0, completed: 0, openedAt: null })
    ideas.push(idea(790_101, 'Check a controller against its specification', spec.states?.[790_101] ?? 'learning', ['application'], [a]))
    ideas.push(idea(790_102, 'Write up a stability argument', spec.states?.[790_102] ?? 'new', ['conceptual'], [a]))
  }
  return {
    today: TODAY,
    learningLoop: true,
    ideas,
    materials: [],
    lectures: materials,
    course: {
      id: SYNTHETIC_COURSE_ID,
      name: 'Synthetic Control Systems',
      code: 'SYN 210',
      term: 'Synthetic',
      createdAt: '2026-09-01T00:00:00Z',
      lessons: n,
      conceptsChecked: 0,
      firstTryCorrect: 0,
      toReview: 0,
      nextDeadline: null,
    },
    plan: [],
    lessons: [],
    deadlines: [],
    courses: [],
  }
}

function idea(id: number, name: string, state: SkillStateName, facets: Facet[], materialIds: number[]): IdeaSummary {
  const ev = evidenceFor(state, facets)
  return {
    id,
    name,
    objective: `${name.charAt(0)}${name.slice(1)}, and say why each step holds. (Synthetic.)`,
    state,
    label: STATE_LABEL[state],
    reason: REASON[state],
    next: NEXT[state],
    firstAnswerDay: state === 'new' ? null : '2026-11-21',
    lastAnswerDay: state === 'new' ? null : '2026-11-28',
    confirmedOn: state === 'confirmed' || state === 'review' ? '2026-11-24' : null,
    reviewDueOn: state === 'confirmed' ? '2026-12-08' : state === 'review' ? '2026-12-01' : null,
    tree: { materialIds, facets, ...ev },
  }
}

export type TreeFixture = {
  id: string
  label: string
  /** What it is for, said in the gallery. */
  note: string
  detail: CourseDetail | null
  problem?: string
  /** For a change: the course before it, which the gallery shows first. */
  before?: CourseDetail
}

/** Every synthetic course the gallery offers. */
export function treeFixtures(): TreeFixture[] {
  const ten = syntheticDetail({ lectures: 10, assignment: true })
  const tenIds = (ten.ideas ?? []).filter((i) => i.state !== 'confirmed' && i.id >= 800_000).map((i) => i.id)
  return [
    { id: 'empty', label: 'Empty course', note: 'No lecture yet: the trunk alone, and the way to add one.', detail: syntheticDetail({ lectures: 0 }) },
    {
      id: 'first',
      label: 'First lecture',
      note: 'One lecture, just mapped: its skills are new, none checked.',
      detail: syntheticDetail({ lectures: 1, skillsPer: () => 5 }),
    },
    { id: 'three', label: 'Three lectures', note: 'A young course.', detail: syntheticDetail({ lectures: 3 }) },
    { id: 'ten', label: 'Ten lectures', note: 'Mid-semester, with an assignment that teaches two skills of its own.', detail: ten },
    {
      id: 'thirty',
      label: 'Thirty lectures',
      note: 'A full semester: thirty branches and about 170 skills, several with eight to ten.',
      detail: syntheticDetail({ lectures: 30, skillsPer: (i) => 3 + (hashString(`per30:${i}`) % 8), assignment: true }),
    },
    {
      id: 'grow-lecture',
      label: 'A lecture is added',
      note: 'Ten lectures, then an eleventh: one new branch, the others where they were.',
      before: ten,
      detail: syntheticDetail({ lectures: 11, assignment: true, states: Object.fromEntries((ten.ideas ?? []).map((i) => [i.id, i.state])) }),
    },
    {
      id: 'grow-skills',
      label: 'Skills are added',
      note: 'Ten lectures, then three more skills mapped into lectures 2 and 5.',
      before: ten,
      detail: syntheticDetail({ lectures: 10, assignment: true, extra: [[1, 2], [4, 1]], states: Object.fromEntries((ten.ideas ?? []).map((i) => [i.id, i.state])) }),
    },
    {
      id: 'mastery',
      label: 'Skills are confirmed',
      note: 'Ten lectures, then two skills confirmed by the student’s answers.',
      before: ten,
      detail: syntheticDetail({
        lectures: 10,
        assignment: true,
        states: { ...Object.fromEntries((ten.ideas ?? []).map((i) => [i.id, i.state])), [tenIds[0]]: 'confirmed', [tenIds[3]]: 'confirmed' },
      }),
    },
    { id: 'loading', label: 'Loading', note: 'The course hasn’t arrived yet.', detail: null },
    { id: 'error', label: 'Error', note: 'The course couldn’t be loaded.', detail: null, problem: 'Could not load the course.' },
  ]
}
