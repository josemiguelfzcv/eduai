// The figures of the Learning Identity pages, each computed from one ActivityRecord and nothing else. Pure, so the
// Overview and Performance read the same numbers and a test can hold them to it.
//
// What each figure means. These definitions are for showing a record consistently; they are a proposal for the day
// the record is Lyceo's own, not a description of anything Lyceo measures now.
//
//   Study time         Minutes of ACTIVE study: time in a lesson or a study session while the student is doing
//                      something (reading on, answering, asking), idle stretches left out. Never time with a tab
//                      open. Lyceo counts active seconds for study sessions only today; reading time is not recorded.
//   Active days        Days with at least ACTIVE_DAY_MINUTES of active study, or at least one practice question
//                      answered.
//   Practice accuracy  First answers that were right, over first answers. A second answer to the same question is
//                      practice and counts toward neither. No answers: no figure, not zero.
//   Skills confirmed   Skills in Confirmed at the end of the period, as Lyceo's mastery policy decides it. Nothing
//                      here decides it: the record says which skills were confirmed and when.
//
// A period is counted back from the record's last day. Its change is against the period of the same length just
// before it. None of this reads, or changes, which archetype a student has.

import type { ActivityRecord, PracticeSitting } from './types'

export const ACTIVE_DAY_MINUTES = 10

export type PeriodId = '7d' | '30d' | 'term'

export const PERIODS: { id: PeriodId; label: string; previous: string | null }[] = [
  { id: '7d', label: 'Last 7 days', previous: 'the week before' },
  { id: '30d', label: 'Last 30 days', previous: 'the 30 days before' },
  { id: 'term', label: 'This term', previous: null },
]

export const isPeriodId = (id: string): id is PeriodId => PERIODS.some((p) => p.id === id)

// ---- days, as 'YYYY-MM-DD' ----

const MS_DAY = 86_400_000
const toTime = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)))
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10)

export const addDays = (day: string, n: number) => toDay(toTime(day) + n * MS_DAY)
export const daysBetween = (from: string, to: string) => Math.round((toTime(to) - toTime(from)) / MS_DAY)

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const weekdayOf = (day: string) => WEEKDAYS[new Date(toTime(day)).getUTCDay()]
/** 'Nov 23'. */
export const monthDay = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`
/** 'Nov 23, 2026'. */
export const longDay = (day: string) => `${monthDay(day)}, ${day.slice(0, 4)}`
/** The Monday of a day's week. */
export const mondayOf = (day: string) => addDays(day, -((new Date(toTime(day)).getUTCDay() + 6) % 7))

/** The first day anything in the record happened, or its last day when it is empty. */
export function firstDay(record: ActivityRecord): string {
  const days = [...record.study.map((s) => s.day), ...record.practice.map((p) => p.day), ...record.confirmed.map((c) => c.day)]
  return days.reduce((a, b) => (b < a ? b : a), record.asOf)
}

export type Window = { from: string; to: string; days: number }

/** The days a period covers, both ends included. */
export function periodWindow(record: ActivityRecord, period: PeriodId): Window {
  const to = record.asOf
  const from = period === '7d' ? addDays(to, -6) : period === '30d' ? addDays(to, -29) : firstDay(record)
  return { from, to, days: daysBetween(from, to) + 1 }
}

/** The period of the same length just before, or null where there is none to compare with (the whole term). */
export function previousWindow(record: ActivityRecord, period: PeriodId): Window | null {
  if (period === 'term') return null
  const now = periodWindow(record, period)
  return { from: addDays(now.from, -now.days), to: addDays(now.from, -1), days: now.days }
}

const inside = (day: string, w: Window) => day >= w.from && day <= w.to
const ofCourse = (courseId: string | null | undefined) => (row: { courseId: string }) => !courseId || row.courseId === courseId

// ---- the four figures ----

export function studyMinutes(record: ActivityRecord, w: Window, courseId?: string | null): number {
  return record.study.filter((s) => inside(s.day, w)).filter(ofCourse(courseId)).reduce((sum, s) => sum + s.minutes, 0)
}

/** The days of a window on which the student was active (see the top of this file). */
export function activeDays(record: ActivityRecord, w: Window, courseId?: string | null): string[] {
  const minutes = new Map<string, number>()
  for (const s of record.study.filter((x) => inside(x.day, w)).filter(ofCourse(courseId))) minutes.set(s.day, (minutes.get(s.day) ?? 0) + s.minutes)
  const days = new Set([...minutes].filter(([, m]) => m >= ACTIVE_DAY_MINUTES).map(([day]) => day))
  for (const p of record.practice.filter((x) => inside(x.day, w)).filter(ofCourse(courseId))) if (p.first.length) days.add(p.day)
  return [...days].sort()
}

export type Practice = {
  /** Questions answered for the first time. */
  questions: number
  /** Of those, the ones whose first answer was right. */
  right: number
  /** right / questions, or null when no question was answered: unknown is not zero. */
  accuracy: number | null
  sittings: number
  /** Further answers after a first one. */
  retries: number
}

const tally = (sittings: PracticeSitting[]): Practice => {
  const questions = sittings.reduce((n, p) => n + p.first.length, 0)
  const right = sittings.reduce((n, p) => n + p.first.filter(Boolean).length, 0)
  return { questions, right, accuracy: questions ? right / questions : null, sittings: sittings.length, retries: sittings.reduce((n, p) => n + p.retries, 0) }
}

export function practice(record: ActivityRecord, w: Window, courseId?: string | null): Practice {
  return tally(record.practice.filter((p) => inside(p.day, w)).filter(ofCourse(courseId)))
}

/** Skills in Confirmed at the end of a window, and how many of them were confirmed inside it. */
export function skillsConfirmed(record: ActivityRecord, w: Window, courseId?: string | null): { total: number; gained: number } {
  const rows = record.confirmed.filter(ofCourse(courseId))
  return { total: rows.filter((c) => c.day <= w.to).length, gained: rows.filter((c) => inside(c.day, w)).length }
}

export type Summary = {
  window: Window
  previous: Window | null
  study: { minutes: number; /** The share more or less than the period before, or null with nothing to compare. */ change: number | null }
  active: { days: number; of: number; change: number | null }
  accuracy: { value: number | null; questions: number; right: number; /** In percentage points. */ change: number | null }
  confirmed: { total: number; gained: number }
}

/** The four figures of a period, each with its change against the period before. */
export function summarize(record: ActivityRecord, period: PeriodId, courseId?: string | null): Summary {
  const window = periodWindow(record, period)
  const previous = previousWindow(record, period)
  const minutes = studyMinutes(record, window, courseId)
  const before = previous ? studyMinutes(record, previous, courseId) : null
  const days = activeDays(record, window, courseId).length
  const now = practice(record, window, courseId)
  const then = previous ? practice(record, previous, courseId) : null
  return {
    window,
    previous,
    study: { minutes, change: before ? (minutes - before) / before : null },
    active: { days, of: window.days, change: previous ? days - activeDays(record, previous, courseId).length : null },
    accuracy: {
      value: now.accuracy,
      questions: now.questions,
      right: now.right,
      change: now.accuracy !== null && then && then.accuracy !== null ? Math.round(now.accuracy * 100) - Math.round(then.accuracy * 100) : null,
    },
    confirmed: skillsConfirmed(record, window, courseId),
  }
}

// ---- series ----

export type RhythmBar = { key: string; label: string; minutes: number; /** What the bar covers, in words. */ title: string }

/**
 * Study time across a period: a bar a day for 7 and 30 days, a bar a week for the term. The bars always add up to
 * the period's study time.
 */
export function rhythm(record: ActivityRecord, period: PeriodId, courseId?: string | null): RhythmBar[] {
  const w = periodWindow(record, period)
  const day = (d: string) => studyMinutes(record, { from: d, to: d, days: 1 }, courseId)
  if (period !== 'term') {
    return Array.from({ length: w.days }, (_, i) => {
      const d = addDays(w.from, i)
      return { key: d, label: period === '7d' ? weekdayOf(d) : monthDay(d), minutes: day(d), title: `${weekdayOf(d)}, ${monthDay(d)}` }
    })
  }
  const bars: RhythmBar[] = []
  for (let start = mondayOf(w.from); start <= w.to; start = addDays(start, 7)) {
    const from = start < w.from ? w.from : start
    const end = addDays(start, 6)
    const to = end > w.to ? w.to : end
    bars.push({ key: start, label: monthDay(from), minutes: studyMinutes(record, { from, to, days: daysBetween(from, to) + 1 }, courseId), title: `${monthDay(from)} to ${monthDay(to)}` })
  }
  return bars
}

export type TopicRow = Practice & { courseId: string; topic: string }

/** Practice by topic over a window, each course's topics together, the most practised first. */
export function byTopic(record: ActivityRecord, w: Window, courseId?: string | null): TopicRow[] {
  const groups = new Map<string, PracticeSitting[]>()
  for (const p of record.practice.filter((x) => inside(x.day, w)).filter(ofCourse(courseId))) {
    const key = `${p.courseId}\u0000${p.topic}`
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  const order = new Map(record.courses.map((c, i) => [c.id, i]))
  return [...groups.values()]
    .map((sittings) => ({ courseId: sittings[0].courseId, topic: sittings[0].topic, ...tally(sittings) }))
    .sort((a, b) => (order.get(a.courseId) ?? 0) - (order.get(b.courseId) ?? 0) || b.questions - a.questions || a.topic.localeCompare(b.topic))
}

export type TrendPoint = Practice & { key: string; label: string; title: string }

/** Practice week by week across the whole record: the trend behind a period's figure. A week without practice has no accuracy. */
export function weeklyPractice(record: ActivityRecord, courseId?: string | null): TrendPoint[] {
  const from = firstDay(record)
  const points: TrendPoint[] = []
  for (let start = mondayOf(from); start <= record.asOf; start = addDays(start, 7)) {
    const end = addDays(start, 6)
    const w = { from: start, to: end > record.asOf ? record.asOf : end, days: 7 }
    points.push({ key: start, label: monthDay(start), title: `Week of ${monthDay(start)}`, ...practice(record, w, courseId) })
  }
  return points
}

// ---- words ----

/** 655 → '10h 55m'; 45 → '45m'; 120 → '2h'. */
export function duration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  const h = Math.floor(m / 60)
  const rest = m % 60
  return h ? (rest ? `${h}h ${rest}m` : `${h}h`) : `${rest}m`
}

export const percent = (share: number) => `${Math.round(share * 100)}%`

/** '+18%', '−6%', 'no change'. */
export function changeInShare(change: number): string {
  const n = Math.round(change * 100)
  return n === 0 ? 'no change' : `${n > 0 ? '+' : '−'}${Math.abs(n)}%`
}

/** '+2', '−1', 'no change', with a unit: '+2 days', '+6 pp'. */
export function changeInCount(change: number, unit: string, one = unit): string {
  if (change === 0) return 'no change'
  return `${change > 0 ? '+' : '−'}${Math.abs(change)} ${Math.abs(change) === 1 ? one : unit}`
}

/** 'Nov 23 – Nov 29, 2026'. */
export const windowLabel = (w: Window) => (w.from === w.to ? longDay(w.to) : `${monthDay(w.from)} – ${longDay(w.to)}`)
