import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { SECTION_BRIEF_MAX, sectionBrief, type EarlierInLesson } from '../app/lib/adaptive/brief'
import { studentMemory } from '../app/lib/adaptive/student-memory'
import type { Evidence, Facet } from '../app/lib/mastery'
import { taughtEarlierInLesson } from '../app/lib/server/adaptive'
import type { LessonPlan } from '../app/lib/server/prompts-v2'
import type { OutlineSection } from '../app/lib/written-lesson'

// What a section is told, under the learning loop, about what the lesson it belongs to already taught: what the
// student's answers show, at the weight the evidence has, and nothing where there is no answer. (That the server reads
// it when the section is asked for, and only under LYCEO_LOOP with LYCEO_ADAPTIVE, is in loop-acceptance.test.ts.)

process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const TODAY = '2026-12-02'
const facets: Facet[] = ['conceptual', 'procedural']
const SKILLS = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, name: `Skill ${id}`, facets }))
let n = 0
const answer = (skillId: number, verdict: Evidence['verdict'], o: Partial<Evidence> = {}): Evidence => ({
  skillId, sessionId: 900, itemId: `q${++n}`, at: `${TODAY}T15:${String(n % 60).padStart(2, '0')}:00Z`, day: TODAY, verdict, mode: 'independent', difficulty: 2, facet: 'procedural',
  grader: 'rule', doubleGraded: null, needsReview: false, hintsUsed: 0, explainedBefore: false, teachingRound: 0, errorTag: null, ...o,
})
const right = (skill: number) => answer(skill, 'correct')
const wrong = (skill: number, tag: string, o: Partial<Evidence> = {}) => answer(skill, 'incorrect', { errorTag: tag, ...o })
const afterExplanation = { mode: 'assisted' as const, explainedBefore: true, teachingRound: 1 }
const memory = (evidence: Evidence[]) => studentMemory({ today: TODAY, profile: { major: null, styleId: null, depth: null }, skills: SKILLS, evidence })
const earlier = (skillId: number, o: Partial<EarlierInLesson> = {}): EarlierInLesson => ({ skillId, title: 'The unit before', depends: false, nearest: false, ...o })
const HEAD = 'What their answers show about what this lesson already taught:'
const told = (evidence: Evidence[], list: EarlierInLesson[], o: { skillIds?: number[]; buildsOn?: number[] } = {}) =>
  sectionBrief({ student: memory(evidence), skillIds: o.skillIds ?? [7], buildsOn: o.buildsOn ?? [], taughtIn: new Map(), earlier: list })
const lines = (text: string) => {
  const all = text.split('\n')
  const from = all.indexOf(HEAD)
  if (from < 0) return []
  const rest = all.slice(from + 1)
  const end = rest.findIndex((l) => !l.startsWith('- '))
  return end < 0 ? rest : rest.slice(0, end)
}

describe('what a section is told about what its lesson already taught', () => {
  test('nothing, where there is no answer: a Quick Check that was skipped says nothing for or against', () => {
    const none = told([], [earlier(1, { nearest: true }), earlier(2)])
    assert.equal(none.includes(HEAD), false)
    // And it is the very text the section is told without the loop.
    assert.equal(none, sectionBrief({ student: memory([]), skillIds: [7], buildsOn: [], taughtIn: new Map() }))
    // Answers about other skills change nothing about the skills of the unit that was skipped.
    assert.deepEqual(lines(told([right(3)], [earlier(1, { nearest: true }), earlier(3)])), ['- Skill 3 (this lesson, "The unit before"): one right answer so far, not yet confirmed. Recall it in a sentence or two before relying on it: don\'t assume it is known or missing. Offer further explanation if needed; no automatic remedial lesson.'])
  })

  test('each answered skill at the weight its evidence has, with what the section should do about it', () => {
    const text = told(
      [right(1), wrong(2, 'drops the base case'), wrong(3, 'drops the base case'), wrong(3, 'drops the base case', afterExplanation), wrong(4, 'reads the tree upside down'), answer(4, 'correct', afterExplanation)],
      [earlier(1, { nearest: true }), earlier(2, { nearest: true }), earlier(3, { nearest: true }), earlier(4, { nearest: true })],
    )
    assert.deepEqual(lines(text), [
      '- Skill 1 (this lesson, "The unit before"): one right answer so far, not yet confirmed. Recall it in a sentence or two before relying on it: don\'t assume it is known or missing. Offer further explanation if needed; no automatic remedial lesson.',
      // One wrong answer is never a diagnosis: it is said as too little, and its mistake is not named.
      '- Skill 2 (this lesson, "The unit before"): one answer so far, not all right: too little to conclude. Recall it in a sentence or two before relying on it: don\'t assume it is known or missing. Offer further explanation if needed; no automatic remedial lesson.',
      // Missed, explained, missed again: established within one Quick Check, with the mistake that came back.
      '- Skill 3 (this lesson, "The unit before"): confirmed difficulty (missed 2 of their last 2 answers, also after an explanation). Mistakes: "drops the base case" (twice, once after an explanation). Teach what this section needs of it again before relying on it.',
      // A miss that was then put right is never told as a clean right answer.
      '- Skill 4 (this lesson, "The unit before"): missed once, then answered right with a hint or after an explanation: not yet confirmed. Recall it in a sentence or two before relying on it: don\'t assume it is known or missing. Offer further explanation if needed; no automatic remedial lesson.',
    ])
    assert.equal(text.includes('reads the tree upside down'), false)
  })

  test('the unit just before comes first, then what this section depends on, then the rest; four at most', () => {
    const evidence = [1, 2, 3, 4, 5, 6].map(right)
    const text = told(evidence, [earlier(1), earlier(2, { depends: true }), earlier(3, { nearest: true }), earlier(4), earlier(5, { depends: true }), earlier(6)])
    assert.deepEqual(lines(text).map((l) => l.slice(2, 9)), ['Skill 3', 'Skill 2', 'Skill 5', 'Skill 1'])
  })

  test('a skill this section teaches itself, or builds on from an earlier lecture, is told where it always was', () => {
    const text = told([right(1), right(2), right(3)], [earlier(1, { nearest: true }), earlier(2, { nearest: true }), earlier(3, { nearest: true })], { skillIds: [1], buildsOn: [2] })
    assert.deepEqual(lines(text).map((l) => l.slice(2, 9)), ['Skill 3'])
    assert.match(text, /This section's skills:\n- Skill 1: one right answer so far, not yet confirmed\./)
    assert.match(text, /What this section builds on, from earlier lectures:\n- Skill 2: one right answer so far/)
  })

  test('it stays within the section’s limit, and is kept before what earlier lectures taught', () => {
    const long = SKILLS.map((s) => ({ ...s, name: `${s.name} ${'with a very long name '.repeat(6)}` }))
    const student = studentMemory({ today: TODAY, profile: { major: null, styleId: null, depth: null }, skills: long, evidence: [1, 2, 3, 4, 5, 6].flatMap((id) => [wrong(id, 'the same mistake'), wrong(id, 'the same mistake', afterExplanation)]) })
    const text = sectionBrief({
      student,
      skillIds: [7],
      buildsOn: [5, 6],
      taughtIn: new Map([5, 6].map((id) => [id, { title: 'An earlier lecture with a long title '.repeat(3), read: 'read' as const }])),
      earlier: [1, 2, 3, 4].map((id) => earlier(id, { nearest: true, title: 'A unit with a long title '.repeat(4) })),
      asked: Array.from({ length: 5 }, (_, i) => ({ section: 'A section', text: `Question ${i} `.repeat(40) })),
    })
    assert.ok(text.length <= SECTION_BRIEF_MAX, String(text.length))
    assert.ok(text.includes(HEAD))
    assert.ok(lines(text).length >= 1)
  })
})

describe('what the sections before this one taught', () => {
  const outline = [
    { id: 's1', title: 'Opening', skillIds: [], concepts: [] },
    { id: 's2', title: 'The rule', skillIds: [1, 2], concepts: ['The rule'] },
    { id: 's3', title: 'A bridge', skillIds: [], concepts: ['A bridge'] },
    { id: 's4', title: 'Its cost', skillIds: [3], concepts: ['Its cost'] },
    { id: 's5', title: 'A second look', skillIds: [2, 4], concepts: ['Traversal'] },
    { id: 's6', title: 'Closing', skillIds: [], concepts: [] },
  ] as unknown as OutlineSection[]
  const plan = { concepts: [{ name: 'The rule' }, { name: 'Its cost', dependsOn: ['The rule'] }, { name: 'Traversal', dependsOn: ['The rule'] }] } as unknown as LessonPlan
  const before = (id: string) => taughtEarlierInLesson({ section: outline.find((s) => s.id === id)!, plan, outline })

  test('nearest unit first, each skill once, with whether this section depends on what that unit taught', () => {
    assert.deepEqual(before('s1'), [])
    assert.deepEqual(before('s2'), [])
    // The unit just before is the last one that taught a skill: a bridge between them does not hide it.
    assert.deepEqual(before('s4'), [
      { skillId: 1, title: 'The rule', depends: true, nearest: true },
      { skillId: 2, title: 'The rule', depends: true, nearest: true },
    ])
    assert.deepEqual(before('s5'), [
      { skillId: 3, title: 'Its cost', depends: false, nearest: true },
      { skillId: 1, title: 'The rule', depends: true, nearest: false },
      { skillId: 2, title: 'The rule', depends: true, nearest: false },
    ])
    // A skill taught twice is named for the nearer unit.
    assert.deepEqual(before('s6').map((e) => [e.skillId, e.title, e.nearest]), [[2, 'A second look', true], [4, 'A second look', true], [3, 'Its cost', false], [1, 'The rule', false]])
  })

  test('a lesson without a plan still says what came before', () => {
    assert.deepEqual(taughtEarlierInLesson({ section: outline[3], plan: null, outline }).map((e) => [e.skillId, e.depends]), [[1, false], [2, false]])
  })
})
