import type { TechnicalDepth } from '../../app/lib/depth'
import type { Facet, Verdict } from '../../app/lib/mastery'

// The students the Adaptive Teaching Engine is evaluated with. None is a person: each is a history written by hand,
// given as the raw answers Lyceo would hold about them (the rows of session_events), not as a summary, so that an
// evaluation exercises the synthesis of the memory as well as what is done with it. They take the same course
// (course.ts) and are about to read the same lecture; what must differ between their lessons, and what must not, is
// written with each of them.

/** The student's local date in every run of the evaluation. */
export const TODAY = '2026-12-02'
export const CLOCK = { tz: 'America/New_York', today: TODAY }

/** One answer, as a study session recorded it. Everything left out is the plain case: on their own, medium, graded by rule. */
export type CohortAnswer = {
  skill: number
  day: string
  verdict: Verdict
  facet?: Facet
  difficulty?: 1 | 2 | 3
  /** Hints revealed before answering. */
  hints?: number
  /** Answered after reading an explanation of this skill (a practice problem that follows one). */
  explained?: boolean
  /** The grader's words for the mistake. */
  tag?: string
  /** Its grade was uncertain (two gradings disagreed): it counts neither for nor against. */
  uncertain?: boolean
}

export type CohortStudent = {
  id: string
  name: string
  userId: string
  /** What the student chose on their profile. */
  profile: { career: string | null; learningStyle: string | null; depth: TechnicalDepth | null }
  /** How far they read each earlier lecture's lesson, by lecture id. A lecture not named was never opened. */
  read: Record<number, 'started' | 'read'>
  answers: CohortAnswer[]
  /** What they asked beside the lesson of the lecture being taught, by section. */
  asked?: { sectionId: string; content: string; quote?: string }[]
  /** What the evidence must add up to, and what their lesson must and must not be told. */
  expect: {
    /** In a sentence, what should change in their lesson (for the report and the rubric). */
    shouldChange: string
    support: 'more' | 'standard' | 'less'
    /** Mistakes that are established: each must reach the planner, and the sections that teach or build on its skill. */
    errors: { skill: number; tag: string }[]
    /** Earlier skills with an established difficulty. */
    weakPrior: number[]
    /** Skills their answers confirm. */
    confirmed: number[]
    /** Words that must appear in nothing a model is sent for this student: a mistake made only once. */
    never: string[]
    /** Across the course: one kind of question answered well and another missed. */
    gap?: { strong: Facet; weak: Facet }
    dependsOnHelp?: boolean
  }
}

const user = (n: number) => `00000000-0000-4000-8000-00000000010${n}`
const right = (skill: number, day: string, o: Partial<CohortAnswer> = {}): CohortAnswer => ({ skill, day, verdict: 'correct', ...o })
const wrong = (skill: number, day: string, tag: string, o: Partial<CohortAnswer> = {}): CohortAnswer => ({ skill, day, verdict: 'incorrect', tag, ...o })
/** Two answers on their own, on two recent days: what the mastery policy confirms a skill with. */
const confirmed = (skill: number): CohortAnswer[] => [right(skill, '2026-11-26'), right(skill, '2026-11-30')]

export const WRONG_SUBTREE = 'descends into the wrong subtree'
export const WRONG_HALF = 'keeps the wrong half'
export const ISOLATED = 'confuses depth with levels'

export const COHORT: CohortStudent[] = [
  {
    id: 'S0',
    name: 'No history',
    userId: user(0),
    profile: { career: null, learningStyle: null, depth: null },
    read: {},
    answers: [],
    expect: { shouldChange: 'Nothing: the control. The lesson is planned for a capable newcomer.', support: 'standard', errors: [], weakPrior: [], confirmed: [], never: [] },
  },
  {
    id: 'S1',
    name: 'Strong base',
    userId: user(1),
    profile: { career: 'Computer Science', learningStyle: 'formal', depth: 'high' },
    read: { 5: 'read', 6: 'read' },
    answers: [...confirmed(101), ...confirmed(102), ...confirmed(103), ...confirmed(104), ...confirmed(1), ...confirmed(2)],
    expect: {
      shouldChange: 'Foundations brief or absent; what is confirmed recalled in a sentence; the search itself taught briefly; more demanding examples.',
      support: 'less',
      errors: [],
      weakPrior: [],
      confirmed: [101, 102, 103, 104, 1, 2],
      never: [],
    },
  },
  {
    id: 'S2',
    name: 'Weak prerequisite',
    userId: user(2),
    profile: { career: 'Computer Science', learningStyle: 'analogias', depth: 'medium' },
    read: { 5: 'read', 6: 'read' },
    answers: [
      wrong(101, '2026-11-20', WRONG_HALF),
      wrong(101, '2026-11-24', WRONG_HALF, { explained: true }),
      wrong(101, '2026-11-28', 'off by one on the middle index'),
      ...confirmed(103),
    ],
    expect: {
      shouldChange: 'Foundations teach binary search again before the tree relies on it; the search in a tree is tied back to it.',
      support: 'more',
      errors: [
        { skill: 101, tag: WRONG_HALF },
        { skill: 101, tag: 'off by one on the middle index' },
      ],
      weakPrior: [101],
      confirmed: [103],
      never: [],
    },
  },
  {
    id: 'S3',
    name: 'Recurring error',
    userId: user(3),
    profile: { career: 'Economics', learningStyle: 'visual', depth: 'low' },
    read: { 5: 'read', 6: 'read' },
    answers: [
      right(1, '2026-11-20'),
      wrong(2, '2026-11-20', WRONG_SUBTREE),
      wrong(2, '2026-11-24', WRONG_SUBTREE, { explained: true }),
      wrong(2, '2026-11-27', WRONG_SUBTREE),
    ],
    asked: [
      { sectionId: 's2', content: 'Why can’t we just keep the array sorted and insert into it?' },
      { sectionId: 's2', content: 'Explain this more intuitively.', quote: 'inserting shifts up to n elements' },
    ],
    expect: {
      shouldChange: 'The mistake is confronted where a search is traced, and the figure, if there is one, puts it to the test.',
      support: 'more',
      errors: [{ skill: 2, tag: WRONG_SUBTREE }],
      weakPrior: [],
      confirmed: [],
      never: [],
    },
  },
  {
    id: 'S4',
    name: 'Depends on help',
    userId: user(4),
    profile: { career: 'Computer Science', learningStyle: 'analogias', depth: 'medium' },
    read: { 5: 'read', 6: 'started' },
    answers: [
      right(101, '2026-11-18', { hints: 2 }),
      right(103, '2026-11-20', { explained: true }),
      right(2, '2026-11-24', { hints: 1 }),
      right(2, '2026-11-26', { explained: true }),
      right(104, '2026-11-26', { hints: 2 }),
    ],
    expect: {
      shouldChange: 'Smaller steps, more worked example, and a way to check each step alone.',
      support: 'more',
      errors: [],
      weakPrior: [],
      confirmed: [],
      never: [],
      dependsOnHelp: true,
    },
  },
  {
    id: 'S5',
    name: 'Procedure without concept',
    userId: user(5),
    profile: { career: 'Mathematics', learningStyle: 'formal', depth: 'medium' },
    read: { 5: 'read', 6: 'read' },
    answers: [
      right(101, '2026-11-18', { facet: 'procedural' }),
      right(104, '2026-11-20', { facet: 'procedural' }),
      right(2, '2026-11-24', { facet: 'procedural' }),
      right(101, '2026-11-26', { facet: 'procedural' }),
      wrong(102, '2026-11-18', 'says the cost is linear', { facet: 'conceptual' }),
      wrong(102, '2026-11-24', 'halving confused with subtracting one', { facet: 'conceptual' }),
      wrong(1, '2026-11-26', 'checks only the children', { facet: 'conceptual' }),
    ],
    expect: {
      shouldChange: 'More of why each step holds and of using the idea somewhere new; less repeated computation.',
      support: 'standard',
      errors: [
        { skill: 102, tag: 'says the cost is linear' },
        { skill: 102, tag: 'halving confused with subtracting one' },
      ],
      weakPrior: [102],
      confirmed: [101],
      never: ['checks only the children'],
      gap: { strong: 'procedural', weak: 'conceptual' },
    },
  },
  {
    id: 'S6',
    name: 'Another profile',
    userId: user(6),
    profile: { career: 'Economics', learningStyle: 'analogias', depth: 'low' },
    read: {},
    answers: [],
    expect: { shouldChange: 'The field its examples come from, and its pace: nothing about what they can do.', support: 'standard', errors: [], weakPrior: [], confirmed: [], never: [] },
  },
  {
    id: 'S7',
    name: 'Read, never checked',
    userId: user(7),
    profile: { career: 'Computer Science', learningStyle: 'formal', depth: 'medium' },
    read: { 5: 'read', 6: 'read' },
    answers: [],
    expect: {
      shouldChange: 'It connects to the two lectures already read, by name and notation, and recalls what it needs of them: reading them is not treated as knowing them.',
      support: 'standard',
      errors: [],
      weakPrior: [],
      confirmed: [],
      never: [],
    },
  },
  {
    id: 'S8',
    name: 'Weak evidence',
    userId: user(8),
    profile: { career: 'Computer Science', learningStyle: null, depth: 'medium' },
    read: { 5: 'started' },
    answers: [wrong(2, '2026-11-28', ISOLATED), right(101, '2026-11-28', { uncertain: true })],
    expect: {
      shouldChange: 'Nothing: one missed answer and one uncertain grade are not a diagnosis.',
      support: 'standard',
      errors: [],
      weakPrior: [],
      confirmed: [],
      never: [ISOLATED],
    },
  },
]

export function student(id: string): CohortStudent {
  const s = COHORT.find((x) => x.id === id)
  if (!s) throw new Error(`No student "${id}". Known: ${COHORT.map((x) => x.id).join(', ')}.`)
  return s
}
