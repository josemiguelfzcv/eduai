// A made-up student, for the Learning Identity demonstration and for nothing else. SYNTHETIC: every course, minute,
// answer, question and name below was written by hand for the development gallery. None of it was read from an
// account, none of it is written anywhere, and no page a student opens imports this file.
//
// It is written out, not generated: eight weeks of days, so that a figure on the page can be checked against the
// rows it comes from. The record ends on a fixed day (DEMO_AS_OF, a Sunday), so "Last 7 days" is one whole week,
// Monday to Sunday, and the demonstration looks the same whenever it is opened.
//
// The example is The Architect because it is the one archetype with approved artwork. Being shown here assigns it
// to nobody.

import type { ActivityRecord, CircleMember, IdentityData, Insight, ObservedPattern, PracticeSitting, Snapshot } from '../types'

export const DEMO_AS_OF = '2026-11-29'

const CSCI = 'csci-382'
const MATH = 'math-341'

/** The Mondays of the record's eight weeks. */
const WEEKS = ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'] as const

/** Minutes of active study, Monday to Sunday, for each week above. */
const STUDY: Record<string, number[][]> = {
  [CSCI]: [
    [0, 45, 0, 0, 0, 0, 0],
    [40, 0, 0, 55, 0, 0, 0],
    [0, 65, 0, 0, 50, 0, 0],
    [55, 0, 70, 0, 0, 45, 0],
    [0, 90, 0, 60, 0, 0, 0],
    [60, 0, 75, 0, 80, 0, 0],
    [0, 110, 0, 85, 0, 70, 0],
    [50, 95, 0, 120, 60, 0, 0],
  ],
  [MATH]: [
    [50, 0, 0, 40, 0, 0, 0],
    [0, 70, 0, 0, 60, 0, 0],
    [60, 0, 0, 80, 0, 0, 30],
    [0, 85, 0, 75, 0, 0, 0],
    [70, 0, 80, 0, 65, 0, 0],
    [45, 60, 0, 95, 0, 0, 40],
    [0, 90, 0, 110, 0, 90, 0],
    [35, 55, 60, 90, 90, 0, 0],
  ],
}

const day = (week: number, weekday: number) => {
  const monday = new Date(`${WEEKS[week]}T00:00:00Z`)
  monday.setUTCDate(monday.getUTCDate() + weekday)
  return monday.toISOString().slice(0, 10)
}

const study = Object.entries(STUDY).flatMap(([courseId, weeks]) =>
  weeks.flatMap((minutes, week) => minutes.flatMap((m, weekday) => (m ? [{ day: day(week, weekday), courseId, minutes: m }] : []))),
)

const T = true
const F = false

/** Every sitting falls on a day with study time in the same course. */
const practice: PracticeSitting[] = [
  { day: '2026-10-08', courseId: MATH, topic: 'Counting and sample spaces', first: [T, F, T], retries: 1 },
  { day: '2026-10-13', courseId: MATH, topic: 'Counting and sample spaces', first: [F, T, F, T], retries: 2 },
  { day: '2026-10-15', courseId: CSCI, topic: 'What responsible AI means', first: [T, F, T], retries: 1 },
  { day: '2026-10-19', courseId: MATH, topic: 'Counting and sample spaces', first: [T, F, T, F, T], retries: 2 },
  { day: '2026-10-23', courseId: CSCI, topic: 'Privacy and consent', first: [F, T, T, F], retries: 2 },
  { day: '2026-10-27', courseId: MATH, topic: 'Expectation and variance', first: [F, T, F, T, T], retries: 2 },
  { day: '2026-10-28', courseId: CSCI, topic: 'Privacy and consent', first: [T, F, T, T], retries: 1 },
  { day: '2026-11-03', courseId: CSCI, topic: 'Bias in training data', first: [T, F, F, T, T], retries: 2 },
  { day: '2026-11-04', courseId: MATH, topic: 'Expectation and variance', first: [F, T, T, F, T], retries: 2 },
  { day: '2026-11-06', courseId: MATH, topic: 'Discrete random variables', first: [T, T, F, T], retries: 1 },
  { day: '2026-11-09', courseId: CSCI, topic: 'Bias in training data', first: [T, F, T, T, F], retries: 2 },
  { day: '2026-11-12', courseId: MATH, topic: 'Discrete random variables', first: [T, T, F, T, T], retries: 1 },
  { day: '2026-11-13', courseId: CSCI, topic: 'Fairness metrics', first: [F, T, T, T, T], retries: 1 },
  { day: '2026-11-17', courseId: MATH, topic: 'Conditional probability', first: [T, F, T, T, F, T], retries: 2 },
  { day: '2026-11-19', courseId: CSCI, topic: 'Fairness metrics', first: [T, T, F, T, T, T], retries: 1 },
  { day: '2026-11-21', courseId: MATH, topic: 'Discrete random variables', first: [T, F, T, T, T, T], retries: 1 },
  { day: '2026-11-23', courseId: MATH, topic: 'Conditional probability', first: [T, T, F, T, T], retries: 1 },
  { day: '2026-11-24', courseId: CSCI, topic: 'Fairness metrics', first: [T, T, T, F, T], retries: 1 },
  { day: '2026-11-25', courseId: MATH, topic: 'Bayes’ theorem', first: [T, F, T, T, T], retries: 1 },
  { day: '2026-11-26', courseId: MATH, topic: 'Bayes’ theorem', first: [T, T, T, T, T], retries: 0 },
  { day: '2026-11-27', courseId: CSCI, topic: 'Model transparency', first: [T, T, F, T, T], retries: 1 },
]

/**
 * Skills confirmed, each on a day its topic was practised for at least the second time: the mastery policy confirms
 * nothing on a single day's answers.
 */
const confirmed = [
  { day: '2026-10-13', courseId: MATH, skill: 'Listing a sample space' },
  { day: '2026-10-19', courseId: MATH, skill: 'Counting with permutations' },
  { day: '2026-10-19', courseId: MATH, skill: 'Counting with combinations' },
  { day: '2026-10-28', courseId: CSCI, skill: 'Informed consent' },
  { day: '2026-11-04', courseId: MATH, skill: 'Expected value of a discrete variable' },
  { day: '2026-11-09', courseId: CSCI, skill: 'Sampling bias' },
  { day: '2026-11-09', courseId: CSCI, skill: 'Label bias' },
  { day: '2026-11-12', courseId: MATH, skill: 'Probability mass functions' },
  { day: '2026-11-12', courseId: MATH, skill: 'The binomial distribution' },
  { day: '2026-11-19', courseId: CSCI, skill: 'Demographic parity' },
  { day: '2026-11-21', courseId: MATH, skill: 'The geometric distribution' },
  { day: '2026-11-21', courseId: MATH, skill: 'Cumulative distribution functions' },
  { day: '2026-11-23', courseId: MATH, skill: 'Conditional probability from a table' },
  { day: '2026-11-23', courseId: MATH, skill: 'The multiplication rule' },
  { day: '2026-11-24', courseId: CSCI, skill: 'Equalized odds' },
  { day: '2026-11-24', courseId: CSCI, skill: 'Comparing fairness metrics' },
  { day: '2026-11-26', courseId: MATH, skill: 'Bayes’ theorem with two hypotheses' },
  { day: '2026-11-26', courseId: MATH, skill: 'Updating a prior' },
]

export const DEMO_ACTIVITY: ActivityRecord = {
  asOf: DEMO_AS_OF,
  courses: [
    { id: CSCI, code: 'CSCI 382', name: 'Responsible AI' },
    { id: MATH, code: 'MATH 341', name: 'Probability' },
  ],
  study,
  practice,
  confirmed,
}

const patterns: ObservedPattern[] = [
  {
    id: 'frameworks',
    title: 'Organizes ideas into frameworks',
    summary: 'You structure new concepts and fit them into a coherent system.',
    glyph: 'layers',
    example: {
      text: 'Asked how the week’s three fairness metrics relate to one another, and whether all three can hold at once.',
      course: 'CSCI 382',
      day: '2026-11-24',
      source: 'Ask Lyceo',
    },
  },
  {
    id: 'connections',
    title: 'Connects concepts across lessons',
    summary: 'You relate new ideas to material you’ve studied before.',
    glyph: 'network',
    example: {
      text: 'Linked Bayes’ theorem back to the conditional probability table from the week before.',
      course: 'MATH 341',
      day: '2026-11-25',
      source: 'Ask Lyceo',
    },
  },
  {
    id: 'worked-examples',
    title: 'Builds from worked examples',
    summary: 'You understand and retain abstract ideas more effectively after concrete examples.',
    glyph: 'blocks',
    example: {
      text: 'After the worked example on updating a prior, every first answer of the next Quick Check was right.',
      course: 'MATH 341',
      day: '2026-11-26',
      source: 'Quick Check',
    },
  },
]

const insights: Insight[] = [
  {
    id: 'worked-examples',
    observed: 'Worked examples help you approach abstract concepts.',
    example: patterns[2].example,
    suggests: 'A concrete case may be your way into a formal definition.',
    action: { kind: 'teaching', text: 'More concrete examples before formal definitions.' },
    why: 'It shows in both courses, on the questions that came right after a worked example.',
  },
  {
    id: 'connections',
    observed: 'You often ask how a new idea relates to an earlier one.',
    example: patterns[1].example,
    suggests: 'You may be organizing each course as one connected system.',
    action: { kind: 'study', text: 'Before the next Quick Check, sketch how this week’s ideas depend on last week’s.' },
    why: 'Several of your questions in Ask Lyceo name an earlier lecture.',
  },
  {
    id: 'after-a-miss',
    observed: 'After a miss, you practice the same idea again soon.',
    example: {
      text: 'Missed a question on fairness metrics, then answered a new one on it in the same sitting.',
      course: 'CSCI 382',
      day: '2026-11-24',
      source: 'Practice',
    },
    suggests: 'A mistake seems to send you back to rebuild the step that failed.',
    action: { kind: 'study', text: 'Keep the follow-up short: one new problem is enough to check the fix.' },
    why: 'It followed most of the misses in this period.',
  },
  {
    id: 'open-questions',
    observed: 'Open-ended prompts get shorter answers from you than structured ones.',
    example: {
      text: 'Answered an open question on model transparency in one line, and a structured one in full.',
      course: 'CSCI 382',
      day: '2026-11-27',
      source: 'Quick Check',
    },
    suggests: 'A clear structure may feel safer than an open question for now.',
    action: { kind: 'study', text: 'Try one open question per unit before reading its summary.' },
    why: 'A contrast between two kinds of question in the same week.',
  },
]

const evolution: Snapshot[] = [
  { day: '2026-10-05', title: 'Lyceo starts observing', note: 'Too little to say anything yet. Your identity is forming.', archetype: null },
  { day: '2026-11-02', title: 'Patterns taking shape', note: 'Structure and worked examples begin to recur across two courses.', archetype: null },
  { day: '2026-11-16', title: 'The Architect', note: 'Your identity is ready to be revealed.', archetype: 'architect' },
  { day: '2026-11-29', title: 'Still The Architect', note: 'The same patterns, reinforced by this week’s work.', archetype: 'architect' },
]

/** Made-up people. Lyceo has no social features: nobody's profile is loaded. */
export const DEMO_CIRCLE: CircleMember[] = [
  { id: 'elena', name: 'Elena R.', archetype: 'architect' },
  { id: 'marcus', name: 'Marcus T.', archetype: 'engineer' },
  { id: 'sofia', name: 'Sofia L.', archetype: 'climber' },
]

/** The example with a result: The Architect, of The Builders. */
export const DEMO_IDENTITY: IdentityData = {
  mode: 'demo',
  status: 'available',
  assignment: { archetype: 'architect' },
  patterns,
  strengths: [
    'See structure and big-picture connections.',
    'Turn complex ideas into clear knowledge.',
    'Persist in building a solid understanding.',
  ],
  growth: [
    'Embrace more open-ended exploration.',
    'Build comfort with uncertainty in new topics.',
    'Balance depth with a slightly faster pace when the foundations are in place.',
  ],
  insights,
  evolution,
  circle: DEMO_CIRCLE,
  activity: DEMO_ACTIVITY,
}

/** The same student before there is a result: what they did is there, and nothing is said about who they are. */
export const DEMO_FORMING: IdentityData = {
  mode: 'demo',
  status: 'forming',
  assignment: null,
  patterns: [],
  strengths: [],
  growth: [],
  insights: [],
  evolution: evolution.slice(0, 1),
  circle: DEMO_CIRCLE,
  activity: DEMO_ACTIVITY,
}
