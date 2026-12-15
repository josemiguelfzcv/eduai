import { datedDeadlines, type AcademyCourse, type DatedDeadline, type Deadline, type IdeaSummary } from './academy'

export function upcomingExams(deadlines: DatedDeadline[]) {
  return deadlines
    .filter((d) => (d.kind === 'exam' || d.kind === 'quiz') && !d.completedAt && d.daysLeft >= 0)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.id - b.id)
}

export type SavedExam = Deadline & { skills: number; readiness?: number; attempts?: number; mock?: boolean }

export function examChoices(deadlines: DatedDeadline[], plans: SavedExam[], courses: AcademyCourse[], today: string) {
  const upcoming = upcomingExams(deadlines)
  const counts = new Map(plans.map((p) => [p.id, p.skills]))
  const saved = datedDeadlines(plans, courses, today)
  const upcomingIds = new Set(upcoming.map((d) => d.id))
  const exams = [...upcoming, ...saved.filter((d) => !upcomingIds.has(d.id)).reverse()]
  // Prefer existing work when the next exam has duplicate entries with the same visible label.
  const first = exams[0]
  const preferred =
    first &&
    exams.find(
      (d) => d.courseId === first.courseId && d.title === first.title && d.dueOn === first.dueOn && counts.has(d.id),
    )
  return { exams, counts, defaultExam: preferred ?? first }
}

export type ExamTopic = { name: string; idea: IdeaSummary | null }
const key = (s: string) => s.trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase()

/** A scope on a deadline is text. Only a unique course idea with the same name can supply evidence for a topic. */
export function examTopics(scope: string | null, ideas: IdeaSummary[]): ExamTopic[] {
  const byName = new Map<string, IdeaSummary | null>()
  for (const idea of ideas) {
    const name = key(idea.name)
    byName.set(name, byName.has(name) ? null : idea)
  }
  const topics = new Map<string, ExamTopic>()
  for (const line of (scope ?? '').split(/\r?\n/)) {
    // A topic selected in the editor occupies its own line and may contain punctuation.
    const parts = byName.has(key(line)) ? [line] : line.split(/[,;]/)
    for (const part of parts) {
      const name = key(part)
      if (name && !topics.has(name)) topics.set(name, { name: part.trim(), idea: byName.get(name) ?? null })
    }
  }
  return [...topics.values()]
}

const priority = { needs_practice: 0, review: 1, new: 2, learning: 3, confirmed: 4 }

export function nextPractice(topics: ExamTopic[]) {
  const ideas = topics.flatMap((topic) => (topic.idea && topic.idea.state !== 'confirmed' ? [topic.idea] : []))
  return ideas.sort((a, b) => priority[a.state] - priority[b.state])[0] ?? null
}

export function reviewBeforeExam(topics: ExamTopic[], dueOn: string) {
  return (
    topics
      .flatMap(({ idea }) =>
        idea?.state === 'confirmed' && idea.reviewDueOn && idea.reviewDueOn <= dueOn
          ? [{ name: idea.name, day: idea.reviewDueOn }]
          : [],
      )
      .sort((a, b) => a.day.localeCompare(b.day))[0] ?? null
  )
}
