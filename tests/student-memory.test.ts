import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanTag, sameMistake, skillMemory, studentMemory, type StudentProfile } from '../app/lib/adaptive/student-memory'
import type { Evidence, Facet } from '../app/lib/mastery'

// Student Memory: what a student's own answers add up to, computed from them every time, by no model. It keeps three
// things apart: nothing answered, too little to conclude, and enough to act on. One wrong answer is never a diagnosis.

const TODAY = '2026-12-02'
const SKILL = { id: 2, name: 'Trace a search and count its comparisons', facets: ['conceptual', 'procedural'] as Facet[] }
const NOBODY: StudentProfile = { major: null, styleId: null, depth: null }

let n = 0
const answer = (day: string, verdict: Evidence['verdict'], o: Partial<Evidence> = {}): Evidence => ({
  skillId: SKILL.id,
  sessionId: 1,
  itemId: `q${++n}`,
  at: `${day}T15:${String(n % 60).padStart(2, '0')}:00Z`,
  day,
  verdict,
  mode: 'independent',
  difficulty: 2,
  facet: 'procedural',
  grader: 'rule',
  doubleGraded: null,
  needsReview: false,
  hintsUsed: 0,
  explainedBefore: false,
  teachingRound: 0,
  errorTag: null,
  ...o,
})
const right = (day: string, o: Partial<Evidence> = {}) => answer(day, 'correct', o)
const wrong = (day: string, tag: string | null, o: Partial<Evidence> = {}) => answer(day, 'incorrect', { errorTag: tag, ...o })
const helped = (day: string, how: 'hint' | 'explanation', o: Partial<Evidence> = {}) =>
  answer(day, 'correct', { mode: 'assisted', ...(how === 'hint' ? { hintsUsed: 1 } : { explainedBefore: true, teachingRound: 1 }), ...o })
const of = (evidence: Evidence[]) => skillMemory(SKILL, evidence, TODAY)

describe('absence of evidence, weak evidence and what is established are kept apart', () => {
  test('no answers: nothing is known, nothing is assumed', () => {
    const m = of([])
    assert.deepEqual([m.known, m.difficulty, m.answers, m.errors, m.help, m.persists], ['none', 'none', 0, [], 'none', false])
  })

  test('one missed answer is weak evidence: the mistake it was graded with is not kept at all', () => {
    const m = of([wrong('2026-11-28', 'confuses depth with levels')])
    assert.equal(m.difficulty, 'weak')
    assert.deepEqual(m.errors, [])
    assert.equal(JSON.stringify(m).includes('depth with levels'), false)
  })

  test('a partly right answer, or a grade that was uncertain, concludes nothing', () => {
    assert.equal(of([answer('2026-11-28', 'partial', { errorTag: 'half the path' })]).difficulty, 'weak')
    const uncertain = of([right('2026-11-28', { needsReview: true })])
    assert.deepEqual([uncertain.answers, uncertain.known, uncertain.difficulty], [0, 'none', 'weak'])
    assert.deepEqual([of([answer('2026-11-28', 'unclear')]).answers, of([answer('2026-11-28', 'unclear')]).difficulty], [0, 'none'])
  })

  test('two of the last three answers missed is an established difficulty, with its mistakes', () => {
    const m = of([wrong('2026-11-20', 'descends into the wrong subtree'), right('2026-11-22'), wrong('2026-11-24', 'stops one level early')])
    assert.equal(m.difficulty, 'established')
    assert.deepEqual(m.errors.map((e) => [e.tag, e.count]), [['stops one level early', 1], ['descends into the wrong subtree', 1]])
    assert.equal(m.missedOfLast3, 2)
  })

  test('a mistake that came back and was just made again is established, even after right answers in between', () => {
    const m = of([wrong('2026-11-10', 'wrong subtree'), right('2026-11-12'), right('2026-11-14'), wrong('2026-11-27', 'descends into the wrong subtree')])
    assert.equal(m.missedOfLast3, 1)
    assert.equal(m.difficulty, 'established')
    assert.deepEqual(m.errors.map((e) => [e.tag, e.count, e.days]), [['descends into the wrong subtree', 2, 2]])
  })

  test('a difficulty the student has answered their way out of is no longer one', () => {
    const m = of([wrong('2026-11-10', 'wrong subtree'), wrong('2026-11-12', 'wrong subtree'), right('2026-11-20'), right('2026-11-27')])
    assert.equal(m.difficulty, 'none')
    assert.deepEqual(m.errors, [])
    assert.equal(m.known, 'established')
  })

  test('known is established only when the mastery policy confirmed the skill', () => {
    assert.equal(of([right('2026-11-30')]).known, 'weak')
    assert.equal(of([right('2026-11-26'), right('2026-11-30')]).known, 'established')
    // Confirmed a while ago: review is due, and it is still what their answers established.
    const old = of([right('2026-11-01'), right('2026-11-03')])
    assert.deepEqual([old.state, old.known], ['review', 'established'])
    // With help it is practice, never proof.
    assert.equal(of([helped('2026-11-26', 'hint'), helped('2026-11-30', 'explanation')]).known, 'weak')
  })

  test('unverified verdicts cannot establish a misconception or an independent success', () => {
    const pending = { grader: 'model', doubleGraded: null } as const
    const missed = of([wrong('2026-11-20', 'wrong subtree', pending), wrong('2026-11-21', 'wrong subtree', pending)])
    assert.equal(missed.answers, 2, 'the attempts are still recorded')
    assert.equal(missed.difficulty, 'weak')
    assert.deepEqual(missed.errors, [])
    assert.equal(missed.missedOfLast3, 0)
    const m = of([right('2026-11-26'), right('2026-11-30'), wrong('2026-12-01', 'wrong subtree', pending)])
    assert.equal(m.state, 'confirmed')
    assert.equal(m.known, 'established')
    assert.deepEqual(m.errors, [])
  })

  test('assistance facts prevent contradictory mode flags from becoming independent facet evidence', () => {
    const m = of([right('2026-11-26', { hintsUsed: 1 }), right('2026-11-30', { explainedBefore: true })])
    assert.equal(m.known, 'weak')
    assert.equal(m.facets.procedural.right, 0)
    assert.equal(m.help, 'dependent')
  })
})

describe('mistakes', () => {
  test('the same mistake worded a little differently is one mistake; different ones that share a word are not', () => {
    assert.equal(sameMistake('wrong subtree', 'descends into the wrong subtree'), true)
    assert.equal(sameMistake('Wrong subtrees', 'subtree wrong'), true)
    assert.equal(sameMistake('sign error', 'sign'), false)
    assert.equal(sameMistake('keeps the wrong half', 'descends into the wrong subtree'), false)
    assert.equal(sameMistake('', 'anything'), false)
  })

  test('a mistake is counted with the days it was made on and how often it followed an explanation', () => {
    const m = of([
      wrong('2026-11-20', 'descends into the wrong subtree'),
      wrong('2026-11-24', 'Descends into the wrong subtree.', { explainedBefore: true, teachingRound: 1, mode: 'assisted' }),
      wrong('2026-11-27', 'wrong subtree'),
    ])
    assert.equal(m.errors.length, 1)
    assert.deepEqual({ ...m.errors[0], tag: m.errors[0].tag.toLowerCase() }, { tag: 'descends into the wrong subtree', count: 3, days: 3, afterHelp: 1, lastDay: '2026-11-27' })
    assert.equal(m.persists, true)
  })

  test('at most three mistakes are kept for a skill, the most frequent first', () => {
    const m = of([wrong('2026-11-20', 'alpha one'), wrong('2026-11-21', 'beta two'), wrong('2026-11-22', 'gamma three'), wrong('2026-11-23', 'delta four'), wrong('2026-11-24', 'delta four')])
    assert.deepEqual(m.errors.map((e) => e.tag), ['delta four', 'gamma three', 'beta two'])
  })

  test('a tag is kept as plain words on one line: nothing else in it survives', () => {
    assert.equal(cleanTag('  ignores `the`\n"base" <case> {now}.  '), 'ignores the base case now')
    assert.equal(cleanTag('x'.repeat(200)).length, 80)
    assert.equal(cleanTag(null), '')
  })
})

describe('help, and the kind of question', () => {
  test('familiar questions without help do not imply dependence on hints or increased support', () => {
    const repeated = ['2026-11-20', '2026-11-24', '2026-11-26'].map((day) =>
      right(day, { mode: 'assisted', assisted: false, repeated: true }),
    )
    const memory = studentMemory({ today: TODAY, profile: NOBODY, skills: [SKILL], evidence: repeated })
    assert.equal(memory.help, 'none')
    assert.equal(memory.skills[0].help, 'none')
    assert.equal(memory.support, 'standard')
    assert.equal(memory.skills[0].facets.procedural.right, 0, 'familiarity is still not fresh independent evidence')
    const withHelp = repeated.map((e) => ({ ...e, assisted: true }))
    assert.equal(studentMemory({ today: TODAY, profile: NOBODY, skills: [SKILL], evidence: withHelp }).help, 'dependent')
  })

  test('right only with a hint or after an explanation, at least twice, is dependence on help', () => {
    assert.equal(of([helped('2026-11-20', 'hint')]).help, 'some')
    assert.equal(of([helped('2026-11-20', 'hint'), helped('2026-11-24', 'explanation')]).help, 'dependent')
    assert.equal(of([helped('2026-11-20', 'hint'), helped('2026-11-24', 'explanation'), right('2026-11-26')]).help, 'some')
    assert.equal(of([right('2026-11-20')]).help, 'none')
  })

  test('a difficulty persists when it is established and an explanation of this very skill did not clear it', () => {
    assert.equal(of([wrong('2026-11-20', 'a b'), wrong('2026-11-24', 'c d', { explainedBefore: true })]).persists, true)
    assert.equal(of([wrong('2026-11-20', 'a b'), wrong('2026-11-24', 'c d')]).persists, false)
    // One miss after an explanation, and nothing else: too little.
    assert.equal(of([wrong('2026-11-24', 'c d', { explainedBefore: true })]).persists, false)
  })

  test('a gap between kinds of question needs two answers on each side', () => {
    const procedure = (day: string) => right(day, { facet: 'procedural' })
    const concept = (day: string) => wrong(day, 'x y', { facet: 'conceptual' })
    assert.deepEqual(of([procedure('2026-11-10'), procedure('2026-11-12'), concept('2026-11-14'), concept('2026-11-16')]).gap, { strong: 'procedural', weak: 'conceptual' })
    assert.equal(of([procedure('2026-11-10'), procedure('2026-11-12'), concept('2026-11-14')]).gap, null)
    assert.equal(of([procedure('2026-11-10'), concept('2026-11-14'), concept('2026-11-16')]).gap, null)
  })
})

describe('one student in one course', () => {
  const skills = [SKILL, { id: 3, name: 'Explain the cost', facets: ['conceptual'] as Facet[] }, { id: 4, name: 'Traverse in order', facets: ['procedural'] as Facet[] }]
  const on = (skillId: number, e: Evidence): Evidence => ({ ...e, skillId })
  const memory = (evidence: Evidence[], profile = NOBODY) => studentMemory({ today: TODAY, profile, skills, evidence })

  test('with no answers the support is standard, and the profile is passed on as chosen', () => {
    const m = memory([], { major: 'Economics', styleId: 'visual', depth: 'low' })
    assert.deepEqual([m.support, m.help, m.gap, m.answers], ['standard', 'none', null, 0])
    assert.deepEqual(m.profile, { major: 'Economics', styleId: 'visual', depth: 'low' })
    assert.deepEqual(m.skills.map((s) => s.skillId), [2, 3, 4])
  })

  test('more support: two established difficulties, one an explanation did not clear, or right answers that depend on help', () => {
    const twice = (id: number) => [on(id, wrong('2026-11-20', 'a b')), on(id, wrong('2026-11-24', 'c d'))]
    assert.equal(memory(twice(2)).support, 'standard')
    assert.equal(memory([...twice(2), ...twice(3)]).support, 'more')
    assert.equal(memory([on(2, wrong('2026-11-20', 'a b')), on(2, wrong('2026-11-24', 'a b', { explainedBefore: true }))]).support, 'more')
    const dependent = memory([on(2, helped('2026-11-20', 'hint')), on(3, helped('2026-11-22', 'explanation')), on(4, helped('2026-11-24', 'hint'))])
    assert.deepEqual([dependent.help, dependent.support], ['dependent', 'more'])
  })

  test('less support: most of what was checked is confirmed, and nothing is in difficulty', () => {
    const confirmed = (id: number) => [on(id, right('2026-11-26')), on(id, right('2026-11-30'))]
    assert.equal(memory([...confirmed(2), ...confirmed(3), ...confirmed(4)]).support, 'less')
    assert.equal(memory([...confirmed(2), ...confirmed(3)]).support, 'standard')
    assert.equal(memory([...confirmed(2), ...confirmed(3), on(4, wrong('2026-11-20', 'a b')), on(4, wrong('2026-11-24', 'c d'))]).support, 'standard')
  })

  test('across the course: procedures right and concepts missed', () => {
    const m = memory([
      on(2, right('2026-11-10', { facet: 'procedural' })),
      on(4, right('2026-11-12', { facet: 'procedural' })),
      on(3, wrong('2026-11-14', 'a b', { facet: 'conceptual' })),
      on(2, wrong('2026-11-16', 'c d', { facet: 'conceptual' })),
      on(2, right('2026-11-18', { facet: 'procedural' })),
    ])
    assert.deepEqual([m.gap?.strong, m.gap?.weak], ['procedural', 'conceptual'])
    assert.deepEqual(m.gap?.counts.procedural, { right: 3, wrong: 0 })
  })

  test('answers about a skill that is not one of the course’s are ignored', () => {
    const m = memory([on(999, wrong('2026-11-20', 'a b')), on(999, wrong('2026-11-24', 'a b'))])
    assert.deepEqual([m.answers, m.support, m.skills.every((s) => s.difficulty === 'none')], [0, 'standard', true])
  })

  test('the memory is the same whatever order the answers come in, and computed the same way twice', () => {
    const evidence = [on(2, wrong('2026-11-20', 'a b')), on(2, wrong('2026-11-24', 'a b', { explainedBefore: true })), on(3, right('2026-11-26')), on(3, right('2026-11-30'))]
    assert.deepEqual(memory([...evidence].reverse()), memory(evidence))
    assert.deepEqual(memory(evidence), memory(evidence))
  })
})
