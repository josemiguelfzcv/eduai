import { courses, type Course } from './courses'

export type Entry = { course: string; lesson: number; kind: 'enroll' | 'complete' | 'review'; day: string }
export type Turn = { role: 'user' | 'assistant'; content: string }
export type Journal = {
  load: () => Promise<Entry[]>
  record: (entry: Entry) => Promise<void>
  ask?: (course: string, lesson: number, turns: Turn[], recentChoice: string, review: boolean) => Promise<string>
  mode: 'account' | 'preview' | 'guest'
}
export function localDay(d = new Date()) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}
const days = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00Z') - Date.parse(b + 'T00:00Z')) / 86400000)
export function completed(log: Entry[], id: string, lesson: number) {
  return log.some((e) => e.course === id && e.lesson === lesson && e.kind === 'complete')
}
export function nextLesson(course: Course, log: Entry[]) {
  return course.lessons.findIndex((_, i) => !completed(log, course.id, i))
}
export function reviewQueue(log: Entry[], today: string) {
  return courses
    .flatMap((course) =>
      course.lessons.flatMap((_, lesson) => {
        const first = log
          .filter((e) => e.course === course.id && e.lesson === lesson && e.kind === 'complete')
          .map((e) => e.day)
          .sort()[0]
        if (!first) return []
        const reviews = [
          ...new Set(
            log.filter((e) => e.course === course.id && e.lesson === lesson && e.kind === 'review').map((e) => e.day),
          ),
        ].sort()
        const gap = [1, 3, 7][Math.min(2, reviews.length)]
        const overdue = days(today, reviews.at(-1) ?? first) - gap
        return overdue < 0 ? [] : [{ course, lesson, overdue }]
      }),
    )
    .sort((a, b) => b.overdue - a.overdue)
}
export function streak(log: Entry[], today: string) {
  const active = [...new Set(log.filter((e) => e.kind !== 'enroll').map((e) => e.day))]
    .filter((d) => d <= today)
    .sort()
    .reverse()
  if (!active.length || days(today, active[0]) > 1) return 0
  let count = 1
  while (count < active.length && days(active[count - 1], active[count]) === 1) count++
  return count
}
export function appendEntry(log: Entry[], e: Entry) {
  return log.some(
    (x) =>
      x.course === e.course && x.kind === e.kind && x.lesson === e.lesson && (e.kind !== 'review' || x.day === e.day),
  )
    ? log
    : [...log, e]
}
export function browserJournal(mode: 'preview' | 'guest'): Journal {
  const key = 'lyceo.lyceum.' + mode + '.v1'
  const read = (): Entry[] => {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(data)) throw Error('Saved progress could not be read.')
    return data.filter(
      (e) =>
        e &&
        courses.some((c) => c.id === e.course) &&
        Number.isInteger(e.lesson) &&
        typeof e.day === 'string' &&
        ['enroll', 'complete', 'review'].includes(e.kind),
    )
  }
  return {
    mode,
    load: async () => read(),
    record: async (e) => {
      localStorage.setItem(key, JSON.stringify(appendEntry(read(), e)))
    },
  }
}
