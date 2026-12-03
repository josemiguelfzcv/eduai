import { sessionProgress, type SessionAnswer, type SessionItem } from '../../app/lib/study'
import type { SessionView } from '../../app/lib/views'

// A Quick Check session as the server shows it to the page, built with the server's own rule for what comes next
// (sessionProgress): the tests of a unit's inline check see the states the routes really produce.

export const Q1: SessionItem = {
  id: 'q1', type: 'question', skill_id: 1, difficulty: 1, facet: 'conceptual', format: 'choice',
  prompt: 'Two normal curves have the same mean. The one with the larger $\\sigma$ is…',
  choices: ['Taller and narrower', 'Lower and wider', 'Shifted to the right', 'Exactly the same curve'],
}
export const Q2: SessionItem = { id: 'q2', type: 'question', skill_id: 2, difficulty: 2, facet: 'procedural', format: 'number', prompt: 'For $X \\sim N(72, 8^2)$, what is the $z$-score of $x = 84$?' }
/** What asking for an explanation of a question adds to the session: the explanation, then a new problem. */
export const taught = (follows: SessionItem, round: 1 | 2 = 1): SessionItem[] => [
  { id: `x-${follows.id}`, type: 'explanation', skill_id: follows.skill_id, difficulty: follows.difficulty, facet: follows.facet, follows: follows.id, round, prompt: 'The area under the curve is always 1, so a curve spread over a wider range has to be lower.', sources: [{ materialId: 7, pages: [5], quote: 'the area under the density is always 1' }] },
  { id: `p-${follows.id}`, type: 'question', skill_id: follows.skill_id, difficulty: 1, facet: 'procedural', follows: follows.id, round, format: 'number', prompt: 'For $X \\sim N(50, 10^2)$, what is the $z$-score of $x = 65$?' },
]

export type Given = { id: string; answer?: string; verdict: SessionAnswer['verdict']; final?: boolean; solution?: string | null }

const SOLUTION: Record<string, string> = { q1: 'A larger $\\sigma$ spreads the same area over a wider range: lower and wider.', q2: '$z = (84 - 72)/8 = 1.5$.', 'p-q1': '$z = (65 - 50)/10 = 1.5$.' }

export function checkView(o: { items?: SessionItem[]; given?: Given[]; status?: 'active' | 'completed' } = {}): SessionView {
  const items = o.items ?? [Q1, Q2]
  const status = o.status ?? 'active'
  const answers: SessionAnswer[] = (o.given ?? []).map((g, i) => {
    const item = items.find((x) => x.id === g.id)!
    return {
      eventId: i + 1, skillId: item.skill_id, sessionId: 41, itemId: g.id, at: `2026-12-02T15:0${i}:00Z`, day: '2026-12-02', verdict: g.verdict,
      mode: item.follows ? 'assisted' : 'independent', difficulty: item.difficulty as never, facet: item.facet, grader: 'rule', doubleGraded: null, needsReview: false, hintsUsed: 0,
      explainedBefore: !!item.follows, teachingRound: item.round ?? 0, errorTag: null, answer: g.answer ?? '', solution: g.solution === undefined ? (SOLUTION[g.id] ?? null) : g.solution, final: g.final ?? true,
    }
  })
  const progress = sessionProgress(items, answers)
  return {
    session: { id: 41, status, mode: 'quick_check', courseId: 1, courseName: 'Probability', activeSeconds: 30, startedAt: '2026-12-02T15:00:00Z' },
    steps: progress.items.map((s) => ({
      item: s.item,
      answers: s.answers.map((a) => ({ answer: a.answer, verdict: a.verdict, feedback: null, final: a.final, uncertain: a.needsReview, mode: a.mode, solution: a.solution, at: a.at })),
    })),
    current: status === 'active' ? progress.current : null,
    pendingTeach: status === 'active' ? progress.pendingTeach : null,
    questions: progress.questions,
    answered: progress.answered,
    remaining: progress.remaining,
    hints: [],
    hintsLeft: 2,
    skillNames: { 1: 'Spread', 2: 'Standard scores' },
    materialTitles: { 7: 'The normal distribution' },
    summary: null,
  } as SessionView
}
