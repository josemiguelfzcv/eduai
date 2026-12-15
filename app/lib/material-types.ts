// These identifiers are stored in materials.role and accepted by Exam Readiness as source types.
// "practice" is the generic practice exam used by earlier versions of Exam Readiness.
export const materialTypes = {
  lecture: { label: 'Lecture', group: 'Lectures' },
  assignment: { label: 'Assignment', group: 'Assignments' },
  reading: { label: 'Reading', group: 'Readings' },
  review_problems: { label: 'Review problems', group: 'Review problems' },
  exam: { label: 'Exam', group: 'Exams and quizzes' },
  midterm: { label: 'Midterm', group: 'Exams and quizzes' },
  final: { label: 'Final exam', group: 'Exams and quizzes' },
  quiz: { label: 'Quiz', group: 'Exams and quizzes' },
  practice: { label: 'Practice exam', group: 'Practice exams and quizzes' },
  practice_midterm: { label: 'Practice midterm', group: 'Practice exams and quizzes' },
  practice_final: { label: 'Practice final', group: 'Practice exams and quizzes' },
  practice_quiz: { label: 'Practice quiz', group: 'Practice exams and quizzes' },
  other: { label: 'Other', group: 'Other' },
} as const

export type MaterialRole = keyof typeof materialTypes
export const materialRoles = Object.keys(materialTypes) as MaterialRole[]
export const materialGroups = [...new Set(materialRoles.map((role) => materialTypes[role].group))]

export function isMaterialRole(value: unknown): value is MaterialRole {
  return typeof value === 'string' && Object.hasOwn(materialTypes, value)
}

export function assessmentGroup(role: MaterialRole) {
  const group = materialTypes[role].group
  return group === 'Exams and quizzes' || group === 'Practice exams and quizzes' ? group : null
}

export function materialNoun(role: MaterialRole) {
  if (role === 'review_problems') return 'problem set'
  return role === 'other' ? 'material' : materialTypes[role].label.toLowerCase()
}
