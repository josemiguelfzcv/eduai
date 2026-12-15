import type { Evidence } from './exam-practice'
import type { Facet } from './mastery'

export type MockItem = {
  id: string
  skill: number
  facet?: Facet
  prompt: string
  points: number
  answer: string
  marked: boolean
  repeated?: true
}
export type MockPaper = {
  id: string
  source: string
  started: number
  deadline: number | null
  before: number
  items: MockItem[]
  submitted?: number
  graded: number
}
export type MockResult = Required<MockPaper> & { after: number; grades: Evidence[] }
export type MockOptions = {
  minutes: number | null
  length: 'short' | 'aligned' | 'extended'
  original?: number
  skills?: number[]
}
export function score(items: MockItem[], grades: Evidence[], indices = items.map((_, i) => i)) {
  let earned = 0,
    total = 0,
    pending = 0
  for (const i of indices) {
    const grade = grades[i]
    if (!grade || grade.verdict === 'unclear' || grade.grading?.needsReview) {
      pending++
      continue
    }
    total += items[i].points
    earned +=
      items[i].points * (grade.verdict === 'correct' ? 1 : grade.verdict === 'partial' ? (grade.credit ?? 0) : 0)
  }
  return {
    earned: Math.round(earned * 10) / 10,
    total,
    pending,
    percent: total ? Math.round((earned * 100) / total) : null,
  }
}
