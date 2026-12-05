// The showcase's server: everything Lyceo's API would answer for one simulated student, Maya Rivera, built in the
// browser from text written by hand (courses.ts). It exists so that the whole of a student's side can be shown
// without an account: five courses with their lectures, a record of practice, deadlines, notes and an illustrative
// learning identity. None of it is anyone's data, none of it reaches Lyceo's servers, and nothing a visitor does in
// it is kept anywhere but their own browser (what they change lasts for the tab; notes, until the demo is reset).
//
// It answers the same addresses with the same shapes as the real routes, so the pages cannot tell the difference
// and are the application's own pages. What a real account can do that Maya's cannot (uploading material, asking a
// model, a calendar) is refused with a sentence that says so.
import { atlasSpec } from '../figures/atlas3d'
import { labSpec, type LabId } from '../figures/labs'
import type { IdentityData } from '../learning-identity/types'
import { STATE_LABEL, type SkillStateName } from '../mastery'
import { isInkEntry, isNoteDetails, isNoteId, isPage, type InkEntry, type Note } from '../notes'
import { COURSES, LECTURES, type ShowcaseCourse, type ShowcaseUnit } from './courses'
import { NOTE_TEXT, seedInk } from './handwriting'
import { SHOWCASE_PREFIX } from './mode'

/** Where the browser keeps what a visitor changed (the tab's storage) and the notes they wrote (the device's). */
export const SHOWCASE_STATE_KEY = `${SHOWCASE_PREFIX}v1`
const NOTE_FILES = `${SHOWCASE_PREFIX}note-file.`
const NOTE_INK = `${SHOWCASE_PREFIX}note-ink.`

/** What the showcase needs of a browser's storage: tests give it a plain map. */
export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & { keys(): string[] }

/** An answer the server refuses to give, with the HTTP status the real route would use. */
export class ShowcaseError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

type Question = [prompt: string, choices: string[], key: number, why: string]

// A second question for each lecture, on its other skill. Hand-written with the lectures.
const SECOND_QUESTIONS: Question[][] = [
  [
    ['Who wrote a source, when and for whom? What does that establish?', ['Provenance', 'Representativeness', 'Accuracy'], 0, 'Provenance places a source in its production context.'],
    ['A public declaration and private diary describe one meeting differently. What should you compare first?', ['Word count', 'Audience and purpose', 'Ink color'], 1, 'The intended audience changes what each writer has reason to emphasize.'],
    ['Two countries abolish a labor law ten years apart. What should a comparison align?', ['Events by sequence and context', 'Only the calendar year', 'The number of pages'], 0, 'Compare relative sequences as well as absolute dates.'],
  ],
  [
    ['A straight position–time line rises from 2 m to 8 m in 3 s. Find the velocity.', ['6 m/s', '2 m/s', '8 m/s'], 1, 'The slope is (8 − 2)/3 = 2 m/s.'],
    ['Earth pulls a book downward. Which force is its interaction partner?', ['The table pushes the book upward', 'The book pulls Earth upward', 'Friction acts sideways'], 1, 'The partner acts on the other object in the same gravitational interaction.'],
    ['A 2 N friction force opposes 3 m of motion. What work does it do?', ['+6 J', '−6 J', '0 J'], 1, 'Force and displacement point in opposite directions, so the work is negative.'],
  ],
  [
    ['Two fair coins are tossed. Which list is the ordered sample space?', ['HH, HT, TH, TT', 'HH, HT, TT', 'H, T'], 0, 'HT and TH are distinct ordered outcomes.'],
    ['An outcome occurs in 1 of every 100 cases before a signal is observed. What does 1% describe?', ['Sensitivity', 'The base rate', 'The false-positive rate'], 1, 'It is the prevalence before considering the signal.'],
    ['Two payouts have expected values 3 and 4. What is the expected sum?', ['12', '7 only if independent', '7, even if dependent'], 2, 'Linearity of expectation does not require independence.'],
  ],
  [
    ['A bowl hides the lower edge of a jar. What depth cue is visible?', ['Occlusion', 'Vanishing point', 'Foreshortened shadow'], 0, 'The foreground bowl blocks the line of sight to part of the jar.'],
    ['A sphere casts its shadow left. Where is a single direct light source most likely?', ['To the right', 'Directly below the shadow', 'On the left'], 0, 'The object blocks light coming from the opposite side of the cast shadow.'],
    ['A contract specifies a guild emblem in a portrait. What does this reveal most directly?', ['The painter’s private beliefs', 'The commissioner’s requested imagery', 'The sitter’s exact age'], 1, 'The commission records a patron’s requirements.'],
  ],
  [
    ['A stack receives A, B, C. Which item is popped first?', ['A', 'B', 'C'], 2, 'Last in, first out gives C.'],
    ['Two neighbors lead to the same unvisited vertex. When should BFS mark it?', ['On enqueue', 'After the whole search', 'Only when it has no neighbors'], 0, 'Marking on enqueue prevents duplicate pending entries.'],
    ['Doubling a sorted array from 1,024 to 2,048 entries adds roughly how many binary-search comparisons?', ['One', 'Ten', '1,024'], 0, 'One extra halving restores the former problem size.'],
  ],
]
/** For each course and lecture, which of the lecture's two skills its own question (courses.ts) is asked on. */
const OWN_QUESTION_ON = [
  [1, 1, 0],
  [1, 1, 1],
  [1, 1, 0],
  [0, 0, 1],
  [0, 0, 0],
]
/** Where each of a course's six skills stands. Illustrative: no rule of Lyceo's produced these. */
const SKILL_STATES: SkillStateName[][] = [
  ['confirmed', 'confirmed', 'confirmed', 'needs_practice', 'learning', 'review'],
  ['confirmed', 'confirmed', 'learning', 'needs_practice', 'confirmed', 'review'],
  ['confirmed', 'confirmed', 'learning', 'needs_practice', 'confirmed', 'review'],
  ['confirmed', 'confirmed', 'confirmed', 'learning', 'review', 'new'],
  ['confirmed', 'confirmed', 'confirmed', 'needs_practice', 'learning', 'review'],
]
const STATE_REASON: Record<SkillStateName, string> = {
  confirmed: 'Correct independently on separate days, including a transfer question.',
  needs_practice: 'The most recent independent check still needed a correction.',
  learning: 'The worked example is clear; an independent transfer check is next.',
  review: 'Previously demonstrated independently and due for a spaced review.',
  new: 'Introduced in the reading and still awaiting a first check.',
}
const PRACTICE_TITLES = ['Read what a petition leaves out', 'Calculate the net force on a cart', 'Rebuild a Bayes table', 'Read the lighting in a portrait', 'Trace the BFS queue']
/** The 3D model each lecture opens with, by lecture. Lecture 203 opens with the track lab instead. */
const OPENING_FIGURE: Record<number, string> = {
  101: 'petition', 102: 'public-voices', 103: 'abolition-records',
  201: 'motion-cart', 202: 'free-body', 203: 'energy-track',
  301: 'conditional-pool', 302: 'bayes-bins', 303: 'equal-mean',
  401: 'perspective-room', 402: 'studio-light', 403: 'portrait-attributes',
  501: 'queue', 502: 'bfs', 503: 'binary-interval',
}

type Evidence = { answers: number; onOwn: number; days: number; uncertain: number; lastHelp: null }
type Idea = {
  id: number
  name: string
  objective: string
  state: SkillStateName
  label: string
  reason: string
  next: string | null
  confirmedOn: string | null
  reviewDueOn: string | null
  tree: { materialIds: number[]; facets: string[]; shownFacets: string[]; evidence: Evidence }
  firstAnswerDay?: string | null
  lastAnswerDay?: string | null
}
type Lecture = { id: number; title: string; role: 'lecture' | 'assignment' | 'reading'; sequence: number; lectureDate: string; status: 'mapped'; sections: number; completed: number; openedAt: string | null }
type Deadline = { id: number; courseId: number; courseName: string; title: string; kind: string; dueOn: string; daysLeft: number; topics: string | null; completedAt: string | null }
type Action = { key: string; courseId: number; courseName: string; title: string; kind: 'practice'; why: string; minutes: number; lessonId: null; href: null; session: { courseId: number; skillIds: number[] }; priority: number }
type Course = ShowcaseCourse & { id: number; term: string; createdAt: string }
type CourseSummary = Course & { lessons: number; conceptsChecked: number; firstTryCorrect: number; toReview: number; nextDeadline: Deadline | null }
type CourseState = {
  today: string
  course: CourseSummary
  ideas: Idea[]
  lectures: Lecture[]
  plan: Action[]
  learningLoop: true
  courses: Course[]
  lessons: { id: number; kind: string }[]
  deadlines: Deadline[]
  materials: { id: number; title: string; status: 'mapped'; failure: null; createdAt: string; ideas: number }[]
}
type Section = { id: string; title: string; kind: string; goal: string; minutes: number; pages: number[]; skillIds: number[] }
type Message = { id: number; role: 'student' | 'lyceo'; content: string; context: unknown; createdAt: string }
type LectureState = {
  depth: string
  lecture: Lecture & { courseId: number; courseName: string; policy: string; failure: null; pageCount: number }
  number: number | null
  total: number
  prevId: number | null
  nextId: number | null
  lesson: { id: number; outline: Section[]; sections: Record<string, string>; currentSection: string; completed: string[]; position: unknown }
  messages: Message[]
  skills: Idea[]
}
type Answer = { verdict: 'correct' | 'incorrect'; answer: string; solution: string; final: true; mode: 'independent' | 'assisted' }
type Step = {
  item: { id: string; type: 'question'; skill_id: number; difficulty: number; facet: string; prompt: string; format: 'choice'; choices: string[]; sources: { materialId: number; pages: number[] }[] }
  answers: Answer[]
}
type Session = { id: number; courseId: number; steps: Step[]; status: 'active' | 'completed' | 'stopped'; hints: Record<string, string[]>; startedAt: string; seconds?: number }
type Progress = { completed?: string[]; currentSection?: string; position?: unknown; depth?: string }
type Profile = { career: string | null; learning_style: string | null }
type Activity = {
  asOf: string
  courses: { id: string; code: string; name: string }[]
  study: { day: string; courseId: string; minutes: number }[]
  practice: { day: string; courseId: string; topic: string; first: boolean[]; retries: number }[]
  confirmed: { day: string | null; courseId: string; skill: string }[]
}
type Kept = { changes?: Partial<Deadline>[]; sessions?: Record<string, Session>; progress?: Record<string, Progress>; conversations?: Record<string, Message[]>; profile?: Profile }
type Body = Record<string, unknown>

const positive = (n: number, by: number) => ((n % by) + by) % by

/**
 * The showcase as it stands for one visitor: built from the hand-written courses for the day it is opened on, with
 * what the visitor already did in this tab applied over it.
 */
export function createShowcase(today: string, tab: Store, device: Store) {
  /** The day that many days from today. */
  const day = (offset: number) => {
    const date = new Date(`${today}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() + offset)
    return date.toISOString().slice(0, 10)
  }
  const daysTo = (date: string) => Math.round((Date.parse(date) - Date.parse(today)) / 864e5)

  const courses: Course[] = COURSES.map((course, at) => ({ ...course, id: at + 1, term: 'Fall 2026', createdAt: `${day(-63)}T10:00:00Z` }))
  const byCourse: Record<number, CourseState> = {}
  const byLecture: Record<number, LectureState> = {}
  const questions: Record<number, { prompt: string; choices: string[]; key: number; why: string; material: number; name: string }> = {}
  const allDeadlines: Deadline[] = []
  const allActions: Action[] = []
  const activity: Activity = { asOf: today, courses: courses.map((c) => ({ id: String(c.id), code: c.code, name: c.name })), study: [], practice: [], confirmed: [] }

  for (const [at, course] of courses.entries()) {
    const lectureIds = course.units.map((_, unit) => course.id * 100 + unit + 1)
    const ideas: Idea[] = course.units.flatMap((unit, u) =>
      [unit[1], unit[2]].map((name, which) => {
        const index = u * 2 + which
        const id = course.id * 1000 + index + 1
        const state = SKILL_STATES[at][index]
        const asked = (which === OWN_QUESTION_ON[at][u] ? unit.slice(5) : SECOND_QUESTIONS[at][u]) as Question
        questions[id] = { prompt: asked[0], choices: asked[1], key: asked[2], why: asked[3], material: lectureIds[u], name }
        const confirmedOn = state === 'confirmed' || state === 'review' ? day(-49 + ((at * 11 + index * 13) % 47)) : null
        if (state === 'confirmed') activity.confirmed.push({ day: confirmedOn, courseId: String(course.id), skill: name })
        return {
          id,
          name,
          objective: `Apply ${name.toLowerCase()} to a new case.`,
          state,
          label: STATE_LABEL[state],
          reason: STATE_REASON[state],
          next: state === 'new' ? 'Try a first Quick Check.' : null,
          confirmedOn,
          reviewDueOn: state === 'review' ? day(-1) : state === 'confirmed' ? day(2 + (index % 5)) : null,
          tree: {
            materialIds: [lectureIds[u]],
            facets: ['conceptual', 'application'],
            shownFacets: confirmedOn ? ['conceptual', 'application'] : [],
            evidence: { answers: 0, onOwn: 0, days: 0, uncertain: 0, lastHelp: null },
          },
        }
      }),
    )

    // Eight weeks of study: three days in seven, a skill a day, most answers right the first time.
    for (let ago = 55; ago >= 0; ago--) {
      if (positive(ago + at * 2, 7) > 2) continue
      const turn = positive(Math.floor(ago / 3) + at, 6)
      const idea = ideas[turn].state === 'new' ? ideas[0] : ideas[turn]
      const minutes = 14 + positive(ago * 7 + at * 13, 25)
      const first = [true, positive(ago + at, 5) !== 2, ago < 21 || positive(ago + at, 3) !== 0, positive(ago * 3 + at, 7) > 1]
      activity.study.push({ day: day(-ago), courseId: String(course.id), minutes })
      activity.practice.push({ day: day(-ago), courseId: String(course.id), topic: idea.name, first, retries: first.filter((right) => !right).length })
    }
    for (const idea of ideas) {
      if (idea.confirmedOn)
        for (const when of [day(daysTo(idea.confirmedOn) - 2), idea.confirmedOn]) {
          activity.practice.push({ day: when, courseId: String(course.id), topic: idea.name, first: [true], retries: 0 })
          activity.study.push({ day: when, courseId: String(course.id), minutes: 3 })
        }
      if (idea.state === 'needs_practice') {
        activity.practice.push({ day: today, courseId: String(course.id), topic: idea.name, first: [false], retries: 1 })
        activity.study.push({ day: today, courseId: String(course.id), minutes: 4 })
      }
      const answered = activity.practice.filter((p) => p.courseId === String(course.id) && p.topic === idea.name).sort((a, b) => a.day.localeCompare(b.day))
      const evidence = idea.tree.evidence
      evidence.answers = answered.reduce((n, p) => n + p.first.length, 0)
      evidence.onOwn = answered.reduce((n, p) => n + p.first.filter(Boolean).length, 0)
      evidence.days = new Set(answered.filter((p) => p.first.some(Boolean)).map((p) => p.day)).size
      idea.firstAnswerDay = answered[0]?.day ?? null
      idea.lastAnswerDay = answered.at(-1)?.day ?? null
    }

    const examIn = [4, 2, 5, 7, 6][at]
    const examTopics = [
      [0, 1, 2, 3],
      [0, 1, 2, 3],
      [0, 1, 2, 3],
      [0, 2, 4, 5],
      [0, 2, 3, 4],
    ][at]
    const exam: Deadline = {
      id: course.id * 10 + 1,
      courseId: course.id,
      courseName: course.name,
      title: course.assessment,
      kind: at === 3 ? 'quiz' : 'exam',
      dueOn: day(examIn),
      daysLeft: examIn,
      topics: examTopics.map((i) => ideas[i].name).join('\n'),
      completedAt: null,
    }
    const assignment: Deadline = { ...exam, id: course.id * 10 + 2, title: course.assignment, kind: 'assignment', dueOn: day(examIn + 3), daysLeft: examIn + 3, topics: null }
    allDeadlines.push(exam, assignment)

    const lectures: Lecture[] = [
      ...course.units.map((unit, u): Lecture => ({
        id: lectureIds[u],
        title: unit[0],
        role: 'lecture',
        sequence: u + 1,
        lectureDate: day([-26, -12, -2][u] - at),
        status: 'mapped',
        sections: 3,
        completed: [
          [3, 3, 2],
          [3, 2, 1],
          [3, 2, 2],
          [3, 3, 1],
          [3, 2, 1],
        ][at][u],
        openedAt: `${u === 2 && at === 1 ? today : day(-1 - at - u)}T14:25:00Z`,
      })),
      { id: course.id * 100 + 4, title: course.assignment, role: 'assignment', sequence: 4, lectureDate: day(-2), status: 'mapped', sections: 3, completed: 1, openedAt: null },
      { id: course.id * 100 + 5, title: course.reading, role: 'reading', sequence: 5, lectureDate: day(-5), status: 'mapped', sections: 0, completed: 0, openedAt: null },
    ]
    for (const [at2, lecture] of lectures.entries()) {
      const unit: ShowcaseUnit = course.units[Math.min(at2, 2)]
      const skills = ideas.slice(Math.min(at2, 2) * 2, Math.min(at2, 2) * 2 + 2)
      const written = lecture.role === 'lecture' ? LECTURES[lecture.id] : null
      if (lecture.role === 'lecture' && !written) throw new Error(`Missing written lecture: ${lecture.title}`)
      const titles = [written?.opening ?? (at2 === 3 ? 'Preparation' : unit[1]), at2 === 3 ? 'A parallel example' : 'Worked example', at2 === 3 ? 'Check your reasoning' : 'Try it independently']
      const texts = written ? [written.concept, written.example, written.challenge] : [unit[3], unit[4], `${unit[5]}\n\nExplain your choice before checking the reasoning.\n\n${unit[8]}`]
      const goals = [unit[3], `Use a worked case to explain ${unit[2].toLowerCase()}.`, 'Apply the reasoning to a new case and check your answer.']
      const outline: Section[] = titles.map((title, s) => ({ id: `s${s + 1}`, title, kind: ['concept', 'example', 'practice'][s], goal: goals[s], minutes: [4, 5, 3][s], pages: [s + 1], skillIds: skills.map((idea) => idea.id) }))
      byLecture[lecture.id] = {
        depth: 'medium',
        lecture: { ...lecture, courseId: course.id, courseName: course.name, policy: at2 === 3 ? 'graded' : 'study', failure: null, pageCount: 3 },
        number: at2 < 3 ? at2 + 1 : null,
        total: 3,
        prevId: at2 > 0 && at2 < 3 ? lectureIds[at2 - 1] : null,
        nextId: at2 < 2 ? lectureIds[at2 + 1] : null,
        lesson: {
          id: lecture.id,
          outline,
          sections: Object.fromEntries(outline.map((section, s) => [section.id, texts[s]])),
          currentSection: outline[Math.min(lecture.completed, 2)].id,
          completed: outline.slice(0, lecture.completed).map((section) => section.id),
          position: null,
        },
        messages: [
          { id: 1, role: 'student', content: 'Can I test that with another example?', context: { sectionId: 's2' }, createdAt: `${day(-2)}T12:00:00Z` },
          { id: 2, role: 'lyceo', content: `${unit[5]} ${unit[8]}`, context: { sectionId: 's2' }, createdAt: `${day(-2)}T12:01:00Z` },
        ],
        skills,
      }
    }

    const toPractice = ideas.find((idea) => idea.state === 'needs_practice') ?? ideas.find((idea) => idea.state === 'learning')!
    const action: Action = {
      key: `practice-${course.id}`,
      courseId: course.id,
      courseName: course.name,
      title: PRACTICE_TITLES[at],
      kind: 'practice',
      why: `Prepare for ${course.assessment}.`,
      minutes: [8, 12, 10, 8, 9][at],
      lessonId: null,
      href: null,
      session: { courseId: course.id, skillIds: [toPractice.id] },
      priority: examIn,
    }
    allActions.push(action)
    const checked = activity.practice.filter((p) => p.courseId === String(course.id)).flatMap((p) => p.first)
    byCourse[course.id] = {
      today,
      course: { ...course, lessons: 3, conceptsChecked: checked.length, firstTryCorrect: checked.filter(Boolean).length, toReview: ideas.filter((idea) => idea.state === 'review').length, nextDeadline: exam },
      ideas,
      lectures,
      plan: [action],
      learningLoop: true,
      courses,
      lessons: [],
      deadlines: [exam, assignment],
      materials: lectures.map((lecture) => ({ id: lecture.id, title: lecture.title, status: 'mapped', failure: null, createdAt: `${lecture.lectureDate}T10:00:00Z`, ideas: 2 })),
    }
  }
  allDeadlines.sort((a, b) => a.daysLeft - b.daysLeft)
  allActions.sort((a, b) => a.priority - b.priority)

  const firstAnswers = activity.practice.flatMap((p) => p.first)
  const academy = {
    today,
    learningLoop: true,
    plan: allActions,
    deadlines: allDeadlines,
    courses: Object.values(byCourse).map((state) => state.course),
    unsorted: [],
    sinceLastTime: null as null | { sessionId: number; courseName: string; status: string; lastActiveAt: string; summary: unknown },
    learner: {
      answers: firstAnswers.length,
      conceptsSeen: Object.values(byCourse).flatMap((state) => state.ideas.filter((idea) => idea.tree.evidence.answers)).length,
      firstTryAccuracy: firstAnswers.filter(Boolean).length / firstAnswers.length,
      avgSecondsToAnswer: 47,
      pace: 'steady',
      major: 'Undeclared',
      styleId: null,
      mastered: activity.confirmed.length,
      needsReview: [],
    },
  }

  // An illustrative learning identity: what the section shows once an identity exists. No rule assigned it.
  const observed = (course: number, offset: number, source: string, text: string) => ({ course: courses[course - 1].code, day: day(offset), source, text })
  const table = observed(3, -4, 'Practice', 'Maya drew a two-way table before calculating the fraction of positive tests that were true positives.')
  const lines = observed(4, -3, 'Reading', 'She marked the vanishing point first, then traced the converging edges that supported her reading of the room.')
  const trace = observed(5, -2, 'Quick Check', 'She traced the queue correctly, then revisited the moment when a vertex should be marked as visited.')
  const identity = {
    mode: 'demo',
    status: 'available',
    assignment: { archetype: 'architect' },
    activity,
    patterns: [
      { id: 'table', title: 'Builds a model first', summary: 'Turns a verbal problem into a table or diagram before calculating.', glyph: 'layers', example: table },
      { id: 'lines', title: 'Makes a claim visible', summary: 'Checks an interpretation against an observable feature.', glyph: 'compass', example: lines },
      { id: 'trace', title: 'Traces before generalizing', summary: 'Follows a small example step by step to locate an error.', glyph: 'blocks', example: trace },
    ],
    strengths: ['Builds tables, diagrams and traces that make reasoning visible.', 'Distinguishes an observation from the interpretation it supports.', 'Transfers a successful representation between courses.'],
    growth: ['Try an unfamiliar case before drawing a full diagram.', 'Name the comparison group before calculating a probability.', 'Explain why a rule works after tracing one example.'],
    insights: [
      {
        id: 'table',
        observed: 'Natural frequencies help the denominator stay visible.',
        example: table,
        suggests: 'A two-way table may help Maya recognize which population a probability describes.',
        action: { kind: 'study', text: 'Sketch a two-by-two table before the next Bayes check.' },
        why: 'Maya organized the counts correctly and then reversed the conditional when the table was removed.',
      },
      {
        id: 'image',
        observed: 'Close looking sharpens a visual argument.',
        example: lines,
        suggests: 'Starting from a concrete observation may help separate evidence from inference.',
        action: { kind: 'teaching', text: 'Ask for two visible details before inviting an interpretation.' },
        why: 'The second reading cited the actual converging edges.',
      },
      {
        id: 'trace',
        observed: 'An explicit trace reveals when duplicate work begins.',
        example: trace,
        suggests: 'Distinguishing discovery from processing may clarify the visited-set rule.',
        action: { kind: 'study', text: 'Trace a diamond-shaped graph and mark each vertex on enqueue.' },
        why: 'The queue trace was sound until two paths reached the same vertex.',
      },
    ],
    evolution: [
      { day: day(-52), title: 'First traces', note: 'Started tracking written observations and worked solutions.', archetype: null },
      { day: day(-24), title: 'Structure across subjects', note: 'Similar table and diagram habits appeared in three courses.', archetype: null },
      { day: day(-7), title: 'The Architect', note: 'The illustrative profile brings together repeated evidence of model-building.', archetype: 'architect' },
    ],
    circle: [
      { id: 'ari', name: 'Ari Chen', archetype: 'architect' },
      { id: 'leo', name: 'Leo Santos', archetype: 'engineer' },
      { id: 'ines', name: 'Inés Torres', archetype: 'climber' },
    ],
  } as unknown as IdentityData

  // Figures, written into the lessons by hand: each lecture opens with a model from the catalog (or the track lab),
  // and a few second sections carry a figure of another kind.
  const figure = (spec: unknown) => `:::figure\n${JSON.stringify(spec)}\n:::`
  const addFigure = (lecture: number, lead: string, spec: unknown) => {
    byLecture[lecture].lesson.sections.s2 += `\n\n${lead}\n\n${figure(spec)}`
  }
  const lab = (id: LabId) => labSpec(id, courses[1].code)
  addFigure(303, 'Move from discrete payouts to a continuous model. Here the mean is the expected value; change the spread while keeping the mean fixed.', {
    type: 'normal_distribution',
    v: 1,
    title: 'The same expectation, different risk',
    goal: 'Separate the location of a distribution from its spread.',
    look: 'Double the standard deviation. What happens to the probability between −1 and 1?',
    mean: { value: 0, min: -3, max: 3, step: 0.5 },
    sd: { value: 1, min: 0.75, max: 2.5, step: 0.25 },
    interval: { from: -1, to: 1 },
    controls: ['mean', 'sd', 'interval'],
  })
  addFigure(503, 'The same order invariant supports a search tree. Compare these two insertion orders before stepping through the search.', {
    type: 'bst_search',
    v: 1,
    title: 'Search for 12 in a binary search tree',
    goal: 'See how tree height changes the number of comparisons.',
    look: 'Predict the path to 12, then compare the balanced and sorted insertion orders.',
    keys: [8, 4, 12, 2, 6, 10, 14],
    target: 12,
    compare: [2, 4, 6, 8, 10, 12, 14],
    controls: ['target', 'order'],
  })
  for (const [lecture, model] of Object.entries(OPENING_FIGURE)) {
    const [lead, spec] = model === 'energy-track' ? ['Start with a smooth track. Release the cart from two different heights and compare the speed at the bottom.', lab('smooth-track')] : [atlasSpec(model).goal, atlasSpec(model)]
    byLecture[Number(lecture)].lesson.sections.s1 += `\n\n${lead}\n\n${figure(spec)}`
  }
  addFigure(203, 'Extend the track to a hill with many possible paths. Rotate the original Lyceo surface. Which horizontal direction would increase height fastest at the chosen point?', {
    type: 'gradient_field',
    v: 1,
    title: 'From a track to a hillside',
    goal: 'Relate a one-dimensional descent to the slope of a surface.',
    look: 'Move the point away from the summit and inspect the gradient.',
    function: { kind: 'hill', height: 2, width: 1.2 },
    view: { x: [-3, 3], y: [-3, 3] },
    point: { x: 1.5, y: -1 },
    show: { curves: true, surface: true, plane: true },
    controls: ['point', 'curves', 'field'],
  })
  addFigure(202, 'Now change the object inside your boundary to a planet. Gravity pulls toward the star throughout its orbit. Follow the planet and compare that force at its closest and farthest points.', lab('planet-orbit'))
  addFigure(301, 'Keep the same 100 people and switch which group counts as the denominator. The intersection stays orange in both views.', labSpec('commuter-table', courses[2].code))
  addFigure(201, 'Compare three position–time curves for balls released from rest. Stop all three clocks when the first ball reaches the ground. What does the slope tell you about each ball?', lab('three-world-drop'))

  // What the visitor did in this tab, over that.
  let kept: Kept = {}
  try {
    kept = JSON.parse(tab.getItem(SHOWCASE_STATE_KEY) || '{}') as Kept
  } catch {}
  const changes = kept.changes ?? []
  const sessions = kept.sessions ?? {}
  const progress = kept.progress ?? {}
  const conversations = kept.conversations ?? {}
  let profile: Profile = kept.profile ?? { career: 'Computer Science', learning_style: 'visual' }
  const keep = () => {
    try {
      tab.setItem(SHOWCASE_STATE_KEY, JSON.stringify({ changes, sessions, progress, conversations, profile }))
    } catch {}
  }
  const courseOfLecture = (lecture: number) => Object.values(byCourse).find((state) => state.lectures.some((l) => l.id === lecture))

  function applyDeadline(change: Partial<Deadline>) {
    const state = byCourse[change.courseId ?? 0]
    if (!state) return
    const before = academy.deadlines.find((d) => d.id === change.id)
    const deadline = { ...before, ...change, courseName: state.course.name, daysLeft: daysTo((change.dueOn ?? before?.dueOn)!) } as Deadline
    academy.deadlines = academy.deadlines.filter((d) => d.id !== deadline.id)
    if (!deadline.completedAt) academy.deadlines.push(deadline)
    academy.deadlines.sort((a, b) => a.daysLeft - b.daysLeft)
    for (const other of Object.values(byCourse)) {
      other.deadlines = other.deadlines.filter((d) => d.id !== deadline.id)
      if (other === state) other.deadlines.push(deadline)
      other.course.nextDeadline = academy.deadlines.find((d) => d.courseId === other.course.id) ?? null
    }
  }
  for (const change of changes) applyDeadline(change)

  function applyProgress(lecture: number, change: Progress) {
    const state = byLecture[lecture]
    if (!state) return
    if (change.completed) {
      state.lesson.completed = change.completed
      courseOfLecture(lecture)!.lectures.find((l) => l.id === lecture)!.completed = change.completed.length
    }
    if (change.currentSection) state.lesson.currentSection = change.currentSection
    if (change.position) state.lesson.position = change.position
    if (change.depth) state.depth = change.depth
  }
  for (const [lecture, change] of Object.entries(progress)) applyProgress(Number(lecture), change)
  for (const [lecture, messages] of Object.entries(conversations)) if (byLecture[Number(lecture)]) byLecture[Number(lecture)].messages = messages

  // Practice: a Quick Check of a course's skills, each asked with its hand-written question.
  function summaryOf(session: Session) {
    const state = byCourse[session.courseId]
    const onYourOwn: string[] = []
    const withHelp: { skill: string; how: string }[] = []
    const toPractice: { skill: string; mistake: string }[] = []
    for (const step of session.steps) {
      const answer = step.answers[0]
      if (!answer) continue
      const skill = questions[step.item.skill_id].name
      if (answer.verdict !== 'correct') toPractice.push({ skill, mistake: 'Revisit the worked example.' })
      else if (answer.mode === 'assisted') withHelp.push({ skill, how: 'with a hint' })
      else onYourOwn.push(skill)
    }
    return {
      version: 1,
      courseName: state.course.name,
      minutes: Math.max(1, Math.round((session.seconds || 60) / 60)),
      questions: session.steps.filter((step) => step.answers.length).length,
      onYourOwn,
      withHelp,
      corrected: [],
      partly: [],
      toPractice,
      uncertain: 0,
      overTime: state.ideas.filter((idea) => session.steps.some((step) => step.item.skill_id === idea.id)).map((idea) => ({ ...idea, skill: idea.name, skillId: idea.id })),
      tomorrow: { title: state.plan[0].title, minutes: 8 },
      remaining: session.steps.filter((step) => !step.answers.length).length,
      finished: session.status === 'completed',
    }
  }
  function viewOf(session: Session) {
    const current = session.steps.find((step) => !step.answers.length)?.item.id ?? null
    const hints = current ? (session.hints[current] ?? []) : []
    return {
      session: { id: session.id, status: session.status, mode: 'quick_check', courseId: session.courseId, courseName: byCourse[session.courseId].course.name, activeSeconds: session.seconds || 0, startedAt: session.startedAt },
      steps: session.steps,
      current,
      pendingTeach: null,
      questions: session.steps.length,
      answered: session.steps.filter((step) => step.answers.length).length,
      remaining: session.steps.filter((step) => !step.answers.length).length,
      hints,
      hintsLeft: hints.length ? 0 : 1,
      skillNames: Object.fromEntries(byCourse[session.courseId].ideas.map((idea) => [idea.id, idea.name])),
      materialTitles: Object.fromEntries(byCourse[session.courseId].lectures.map((lecture) => [lecture.id, lecture.title])),
      summary: session.status === 'active' ? null : summaryOf(session),
    }
  }
  function newSession(id: number, courseId: number, skillIds?: number[]): Session {
    const ideas = byCourse[courseId]?.ideas
    if (!ideas) throw new ShowcaseError('Choose a demo course.')
    const wanted = skillIds?.length ? skillIds : [ideas.find((idea) => idea.state === 'needs_practice')?.id ?? ideas[0].id, ideas[1].id]
    const asked = [...new Set(wanted)].filter((skill) => questions[skill])
    if (!asked.length) throw new ShowcaseError('Choose a topic from this course.')
    return {
      id,
      courseId,
      steps: asked.map((skill, at) => ({
        item: { id: `q${at + 1}`, type: 'question', skill_id: skill, difficulty: 2, facet: 'application', prompt: questions[skill].prompt, format: 'choice', choices: questions[skill].choices, sources: [{ materialId: questions[skill].material, pages: [2] }] },
        answers: [],
      })),
      status: 'active',
      hints: {},
      startedAt: `${today}T15:10:00Z`,
    }
  }
  // One practice Maya already finished, so that My Academy has something to pick up from.
  if (!sessions[8000]) {
    const done = newSession(8000, 5, [5001, 5003])
    for (const step of done.steps) {
      const question = questions[step.item.skill_id]
      step.answers.push({ verdict: 'correct', answer: 'ABC'[question.key], solution: question.why, final: true, mode: 'independent' })
    }
    done.status = 'completed'
    done.seconds = 420
    sessions[8000] = done
  }
  /** A finished practice goes into the record: the skill's evidence, the course's counts, the account's accuracy. */
  function record(session: Session) {
    if (session.status !== 'completed') return
    const state = byCourse[session.courseId]
    for (const step of session.steps) {
      const answer = step.answers[0]
      if (!answer) continue
      const right = answer.verdict === 'correct'
      const idea = state.ideas.find((i) => i.id === step.item.skill_id)!
      activity.practice.push({ courseId: String(session.courseId), day: today, topic: idea.name, first: [right], retries: 0 })
      idea.lastAnswerDay = today
      idea.tree.evidence.answers++
      if (right && answer.mode === 'independent') idea.tree.evidence.onOwn++
      // One answer never confirms a skill, and never takes a confirmation away.
      if (!idea.confirmedOn) {
        idea.state = right ? 'learning' : 'needs_practice'
        idea.label = right ? 'Learning' : 'Needs practice'
        idea.reason = right ? 'One more worked case is in your record. Return on another day for independent evidence.' : 'Your last check needs another look. Try the worked example before repeating it.'
      }
    }
    activity.study.push({ courseId: String(session.courseId), day: today, minutes: summaryOf(session).minutes })
    const all = activity.practice.flatMap((p) => p.first)
    academy.learner.answers = all.length
    academy.learner.firstTryAccuracy = all.filter(Boolean).length / all.length
    const inCourse = activity.practice.filter((p) => p.courseId === String(session.courseId)).flatMap((p) => p.first)
    state.course.conceptsChecked = inCourse.length
    state.course.firstTryCorrect = inCourse.filter(Boolean).length
  }
  for (const session of Object.values(sessions)) record(session)
  const pickUp = (session: Session) => {
    academy.sinceLastTime = { sessionId: session.id, courseName: byCourse[session.courseId].course.name, status: session.status, lastActiveAt: `${today}T17:10:00Z`, summary: summaryOf(session) }
  }
  pickUp(Object.values(sessions).filter((session) => session.status === 'completed').at(-1) ?? sessions[8000])

  // Notes: Maya's seed notes (a page of handwriting each), and whatever the visitor writes, kept on the device.
  const seedId = (lecture: number) => `753a0012-0000-4000-8000-${String(lecture).padStart(12, '0')}`
  const SEED = '753a0012-0000-4000-8000-'
  function noteFiles() {
    const files = new Map<string, Note>()
    for (const state of Object.values(byCourse))
      for (const lecture of state.lectures.filter((l) => l.role === 'lecture')) {
        if (!NOTE_TEXT[lecture.id]) continue
        const id = seedId(lecture.id)
        files.set(id, { id, version: 1, topic: lecture.title, class_date: day(-2), course_id: state.course.id, material_id: lecture.id, lesson_id: null, as_lecture: false })
      }
    // The day she had no slides: notes on conditional probability, filed as that day's lecture.
    const own = seedId(304)
    files.set(own, { id: own, version: 1, topic: 'Conditional probability', class_date: '2026-11-15', course_id: 3, as_lecture: true, material_id: null, lesson_id: null })
    for (const key of device.keys().filter((k) => k.startsWith(NOTE_FILES))) {
      try {
        const file = JSON.parse(device.getItem(key) ?? 'null') as Note | null
        if (file && isNoteId(file.id) && isNoteDetails(file)) files.set(file.id, file)
      } catch {}
    }
    return files
  }
  function notes(method: string, url: string, parts: string[], body: Body) {
    const files = noteFiles()
    const query = new URL(url, 'https://lyceo.invalid').searchParams
    if (parts.length === 2 && method === 'GET') {
      const course = Number(query.get('course'))
      return { notes: [...files.values()].filter((n) => (!course || n.course_id === course) && (query.get('lectures') !== '1' || n.as_lecture)) }
    }
    if (parts.length === 2 && (method === 'PATCH' || method === 'POST')) {
      if (!isNoteId(body.id) || !isNoteDetails(body)) throw new ShowcaseError('Invalid note details.')
      const before = files.get(body.id)
      if (method === 'POST' && before) return before
      if (method === 'PATCH' && !before) throw new ShowcaseError('Note not found.', 404)
      if (method === 'PATCH' && before!.version !== body.version) throw new ShowcaseError('This note changed. Reopen its details and try again.', 409)
      const state = body.course_id ? byCourse[body.course_id] : undefined
      if (body.course_id && !state) throw new ShowcaseError('Choose a course in My Academy.')
      if (body.material_id && !state?.lectures.some((l) => l.role === 'lecture' && l.id === body.material_id)) throw new ShowcaseError('Choose a lecture from this course.')
      if (body.lesson_id && !state?.lessons.some((l) => l.kind === 'lesson' && l.id === body.lesson_id)) throw new ShowcaseError('Choose a lesson from this course.')
      const saved: Note = { id: body.id, topic: body.topic.trim(), class_date: body.class_date, course_id: body.course_id, material_id: body.material_id, lesson_id: body.lesson_id, as_lecture: body.as_lecture, version: (before?.version ?? 0) + 1 }
      device.setItem(NOTE_FILES + saved.id, JSON.stringify(saved))
      return saved
    }
    const note = files.get(parts[2])
    if (!note || parts[3] !== 'ink') throw new ShowcaseError('Note not found.', 404)
    const prefix = `${NOTE_INK}${note.id}.`
    if (method === 'POST') {
      if (!isInkEntry(body)) throw new ShowcaseError('Invalid stroke.')
      if (device.getItem(prefix + body.id) === null) device.setItem(prefix + body.id, JSON.stringify(body))
      return { ok: true }
    }
    const page = Number(query.get('page') ?? 1)
    if (method !== 'GET' || !isPage(page)) throw new ShowcaseError('Invalid notebook page.')
    const entries = new Map<string, InkEntry>()
    if (note.id.startsWith(SEED)) for (const entry of seedInk(Number(note.id.slice(-12)))) entries.set(entry.id, entry)
    for (const key of device.keys().filter((k) => k.startsWith(prefix))) {
      try {
        const entry: unknown = JSON.parse(device.getItem(key) ?? 'null')
        if (isInkEntry(entry)) entries.set(entry.id, entry)
      } catch {}
    }
    const all = [...entries.values()]
    const onPage = all.filter((entry) => entry.page === page)
    const lastPage = all.reduce((last, entry) => Math.max(last, entry.page), 1)
    const known = query.get('known')
    // Kept on this device and nowhere else: the page says so under the note.
    if (known !== null && Number(known) === onPage.length) return { unchanged: true, entries: [], lastPage, storage: 'device' }
    return { entries: onPage, lastPage, storage: 'device' }
  }

  /** What the real route at this address would answer. Throws ShowcaseError for what Maya's account cannot do. */
  function route(method: string, url: string, body: Body = {}): unknown {
    const parts = url.split('?')[0].split('/').filter(Boolean)
    const [, what, third, fourth] = parts
    const id = Number(third)
    if (what === 'features') return { learningLoop: true, knowledgeTree: true, knowledgeTreeCinematic: true, accountDeletion: false, groupStudy: true }
    if (what === 'calendar' && method === 'GET') return { configured: false, connected: false, expired: false, email: null, canSeeBusy: false, canWrite: false, lastSyncedAt: null }
    if (what === 'notes') return notes(method, url, parts, body)
    if (what === 'academy') {
      if (parts.length === 2) return academy
      if (third === 'courses' && method === 'GET' && parts.length <= 4) {
        if (!fourth) return { courses }
        if (byCourse[Number(fourth)]) return byCourse[Number(fourth)]
        throw new ShowcaseError('Course not found.', 404)
      }
      if (third === 'deadlines' && ['POST', 'PATCH', 'DELETE'].includes(method)) {
        const before = Object.values(byCourse).flatMap((state) => state.deadlines).find((d) => d.id === Number(fourth))
        const change = {
          ...before,
          ...body,
          id: before?.id ?? Math.max(100, ...academy.deadlines.map((d) => d.id)) + 1,
          completedAt: method === 'DELETE' || body.completed === true ? today : body.completed === false ? null : ((body.completedAt as string | null | undefined) ?? before?.completedAt ?? null),
        } as Partial<Deadline>
        if (!byCourse[change.courseId ?? 0]) throw new ShowcaseError('Choose a demo course.')
        changes.push(change)
        applyDeadline(change)
        keep()
        return { deadline: change }
      }
    }
    if (what === 'lectures' && byLecture[id]) {
      const state = byLecture[id]
      if (!fourth && method === 'GET') return state
      if (fourth === 'depth') {
        state.depth = String(body.depth)
        progress[id] = { ...progress[id], depth: state.depth }
        keep()
        return { depth: state.depth }
      }
      if (fourth === 'progress') {
        progress[id] = { ...progress[id], ...(body as Progress) }
        applyProgress(id, progress[id])
        keep()
        return {}
      }
      if (fourth === 'messages' && method === 'DELETE') {
        state.messages = []
        conversations[id] = []
        keep()
        return {}
      }
      if (fourth === 'ask') {
        // No model answers here: Ask Lyceo replies with the lecture's own worked example and question.
        const unit = courses.find((c) => c.id === state.lecture.courseId)!.units[Math.min((id % 100) - 1, 2)]
        const content = `From Maya’s practice notes: ${unit[4]}\n\nTry a related case: ${unit[5]}`
        const now = Date.now()
        state.messages = [
          ...state.messages,
          { id: now, role: 'student', content: String(body.message ?? ''), context: body.context ?? null, createdAt: `${today}T16:00:00Z` },
          { id: now + 1, role: 'lyceo', content, context: body.context ?? null, createdAt: `${today}T16:00:01Z` },
        ]
        conversations[id] = state.messages
        keep()
        return { content }
      }
    }
    if (what === 'materials' && byLecture[id] && ((!fourth && method === 'GET') || (fourth === 'accept' && method === 'POST'))) {
      const state = byLecture[id]
      const headline = state.lesson.outline[0].goal
      return {
        courseId: state.lecture.courseId,
        material: { ...state.lecture, kind: 'notes', createdAt: byCourse[state.lecture.courseId].course.createdAt },
        headline,
        ideas: state.skills.map((idea) => ({ sourceId: idea.id, skillId: idea.id, name: idea.name, objective: idea.objective, pages: [1, 2], quote: headline, origin: 'extracted', already: true, joined: null, flagged: false })),
      }
    }
    if (what === 'sessions') {
      if (!third && method === 'POST') {
        const next = Math.max(8000, ...Object.keys(sessions).map(Number)) + 1
        sessions[next] = newSession(next, Number(body.courseId), (body.skillIds as number[] | undefined) ?? byLecture[Number(body.materialId)]?.skills.map((idea) => idea.id))
        keep()
        return { sessionId: next }
      }
      const session = sessions[id]
      if (!session) throw new ShowcaseError('This practice is not part of Maya’s record.', 404)
      if (!fourth) return viewOf(session)
      if (fourth === 'touch') return {}
      if (fourth === 'hint') {
        const step = session.steps.find((s) => s.item.id === body.itemId)
        if (step) session.hints[step.item.id] = [byLecture[questions[step.item.skill_id].material].lesson.outline[0].goal]
        keep()
        return {}
      }
      if (fourth === 'answer') {
        const step = session.steps.find((s) => s.item.id === body.itemId)
        if (!step) throw new ShowcaseError('This question is not part of this practice.')
        const question = questions[step.item.skill_id]
        const verdict = body.answer === 'ABC'[question.key] ? 'correct' : 'incorrect'
        if (!step.answers.length) step.answers.push({ verdict, answer: String(body.answer), solution: 'ABC'[question.key], final: true, mode: session.hints[step.item.id]?.length ? 'assisted' : 'independent' })
        session.seconds = Math.max(session.seconds || 0, Number(body.activeSeconds) || 0)
        keep()
        return { verdict, feedback: question.why, uncertain: false, clarify: null, view: viewOf(session) }
      }
      if (fourth === 'finish') {
        const wasOpen = session.status !== 'completed'
        session.status = body.pause ? 'stopped' : 'completed'
        session.seconds = Math.max(session.seconds || 0, Number(body.activeSeconds) || 0)
        if (wasOpen) record(session)
        pickUp(session)
        keep()
        return { summary: summaryOf(session) }
      }
    }
    throw new ShowcaseError('This action is outside Maya’s offline demonstration. You can explore courses, lessons, exam practice and all progress reports.')
  }

  return {
    /** The answer to a request, as a copy: nothing a page does to it changes the showcase. */
    answer: (method: string, url: string, body?: unknown) => structuredClone(route(method.toUpperCase(), url, (body ?? {}) as Body)),
    /** The learning identity the section shows. Illustrative, and marked as a demonstration. */
    identity: () => structuredClone(identity),
    profile: () => ({ ...profile }),
    saveProfile(row: Partial<Profile>) {
      if (!('career' in row)) return
      profile = { career: row.career ?? null, learning_style: row.learning_style ?? null }
      keep()
    },
  }
}

export type Showcase = ReturnType<typeof createShowcase>
