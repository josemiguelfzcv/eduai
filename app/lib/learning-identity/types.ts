// What the Learning Identity pages are given. This is the boundary between the pages and wherever an identity comes
// from: today a synthetic example for the development gallery (demo/fixture.ts), one day Lyceo's own record of a
// student. The pages only read these types. Nothing here scores anything: there is no weight, threshold, confidence
// or dimension in this file, because the policy that would define them has not been written.
//
// Three kinds of thing are kept apart:
//   - the catalogue (catalog.ts): the same for everyone, and about no one;
//   - what is known about one student (this file): an assignment, what was observed, what they did;
//   - what the page is doing (IdentityProvider): whether the student has seen their result yet, which period is shown.

import type { ArchetypeId } from './catalog'

/**
 * Where a student's identity stands, as its source reports it.
 *   forming    not enough has been observed: there is no result, and the pages say so without a figure.
 *   available  there is a result. Whether the student has been shown it is the page's business (the reveal).
 */
export type IdentityStatus = 'forming' | 'available'

/** The four states the pages go through. `revealing` lasts as long as the reveal does. */
export type IdentityPhase = 'forming' | 'ready' | 'revealing' | 'revealed'

export type Assignment = { archetype: ArchetypeId }

/** Where something said about the student comes from, so the page can say so. */
export type SourceKind = 'Ask Lyceo' | 'Quick Check' | 'Practice' | 'Reading' | 'Study Plan'

/** Something the student did, which a statement about them rests on. */
export type Example = {
  text: string
  /** The course's code or name, as the student knows it. */
  course: string
  /** A day, 'YYYY-MM-DD'. */
  day: string
  source: SourceKind
}

export type PatternGlyph = 'layers' | 'network' | 'blocks' | 'repeat' | 'target' | 'compass'

/** "Why this is you": a pattern, and one example of it. */
export type ObservedPattern = {
  id: string
  title: string
  summary: string
  glyph: PatternGlyph
  example: Example
}

/**
 * A learning insight: what was observed, what it may mean, and what could be done about it. `action.kind` says who
 * would act: the student ('study') or Lyceo ('teaching'). Either way it is a suggestion. The pages never present one
 * as something Lyceo has already changed.
 */
export type Insight = {
  id: string
  observed: string
  example: Example
  suggests: string
  action: { kind: 'study' | 'teaching'; text: string }
  /** Why this was brought up, in a sentence. */
  why: string
}

/** A moment in how the identity came to be what it is. */
export type Snapshot = {
  day: string
  title: string
  note: string
  /** The archetype shown from that day, or null while it was forming. */
  archetype: ArchetypeId | null
}

/** Someone in the student's circle. Only ever made-up people today: there is no social backend. */
export type CircleMember = { id: string; name: string; archetype: ArchetypeId }

export type Course = { id: string; code: string; name: string }

/**
 * What the student did, day by day. Every figure on the pages is computed from this and nothing else (metrics.ts),
 * so two pages can never disagree.
 */
export type ActivityRecord = {
  /** The last day the record covers, 'YYYY-MM-DD'. Periods are counted back from it. */
  asOf: string
  courses: Course[]
  /** Minutes of active study in one course on one day. See metrics.ts for what counts as active. */
  study: { day: string; courseId: string; minutes: number }[]
  /** A practice sitting: the questions answered on one topic of one course on one day. */
  practice: PracticeSitting[]
  /** A skill that reached Confirmed, as Lyceo's mastery policy decides it, and the day it did. */
  confirmed: { day: string; courseId: string; skill: string }[]
}

export type PracticeSitting = {
  day: string
  courseId: string
  topic: string
  /** One entry per question, in order: whether the first answer was right. */
  first: boolean[]
  /** Further answers to questions of this sitting after a first one. They count as practice, not toward accuracy. */
  retries: number
}

/** Everything the pages read about one student. */
export type IdentityData = {
  /** 'demo': every word and figure is illustrative, and the pages label it. */
  mode: 'demo' | 'live'
  status: IdentityStatus
  /** Null while forming. */
  assignment: Assignment | null
  patterns: ObservedPattern[]
  /** What the student does well, as observed. Short sentences. */
  strengths: string[]
  /** Things to try. Strategies, not limits. */
  growth: string[]
  insights: Insight[]
  evolution: Snapshot[]
  circle: CircleMember[]
  activity: ActivityRecord | null
}
