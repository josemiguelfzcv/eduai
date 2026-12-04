import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cinematicTreeEnabled, knowledgeTreeEnabled, treeFieldsFor } from '../app/lib/server/knowledge-tree'
import { loadLearning } from '../app/lib/server/learning-data'
import { memoryDb } from './helpers/fakes'

// What the server adds to a course's details for the Tree of Knowledge, read from the same rows the mastery state
// comes from: where each skill is taught, and which of its facets the student's own answers show.

const at = (day: string) => `${day}T15:00:00Z`
const event = (id: number, skill: number, day: string, o: Record<string, unknown>) => ({
  id,
  user_id: 'u1',
  skill_id: skill,
  study_session_id: 1,
  item_id: `q${id}`,
  created_at: at(day),
  verdict: 'correct',
  attempt_mode: 'independent',
  difficulty: 2,
  facet: 'conceptual',
  grader: 'rule',
  double_graded: null,
  needs_review: false,
  hints_used: 0,
  explained_before: false,
  teaching_round: 0,
  error_tag: null,
  answer: 'x',
  solution: null,
  ...o,
})

const rows = {
  materials: [
    { id: 11, user_id: 'u1', title: 'Lecture one', kind: 'pdf', academy_course_id: 1, status: 'mapped', policy: 'study', failure: null, created_at: at('2026-11-01') },
    { id: 12, user_id: 'u1', title: 'Lecture two', kind: 'pdf', academy_course_id: 1, status: 'mapped', policy: 'study', failure: null, created_at: at('2026-11-08') },
    { id: 13, user_id: 'u1', title: 'Problem set', kind: 'pdf', academy_course_id: 1, status: 'mapped', policy: 'graded', failure: null, created_at: at('2026-11-09') },
    { id: 21, user_id: 'u1', title: 'Elsewhere', kind: 'pdf', academy_course_id: 2, status: 'mapped', policy: 'study', failure: null, created_at: at('2026-11-02') },
  ],
  skills: [
    { id: 1, user_id: 'u1', academy_course_id: 1, name: 'Bayes’ rule', objective: 'Use it.', facets: ['application', 'conceptual', 'procedural'], status: 'active', merged_into: null, confirmed_at: null, created_at: at('2026-11-01') },
    { id: 2, user_id: 'u1', academy_course_id: 1, name: 'Priors', objective: null, facets: ['procedural'], status: 'active', merged_into: null, confirmed_at: null, created_at: at('2026-11-08') },
    // Merged into skill 1: where it was taught, and its answers, count for skill 1.
    { id: 3, user_id: 'u1', academy_course_id: 1, name: 'Bayes theorem', objective: null, facets: ['procedural'], status: 'merged', merged_into: 1, confirmed_at: null, created_at: at('2026-11-09') },
    { id: 4, user_id: 'u1', academy_course_id: 2, name: 'Another course', objective: null, facets: ['conceptual'], status: 'active', merged_into: null, confirmed_at: null, created_at: at('2026-11-02') },
  ],
  skill_sources: [
    { id: 1, user_id: 'u1', skill_id: 1, material_id: 11, lesson_id: null, locator: { pages: [2] }, quote: null, origin: 'extracted' },
    { id: 2, user_id: 'u1', skill_id: 1, material_id: 12, lesson_id: null, locator: { pages: [1] }, quote: null, origin: 'extracted' },
    { id: 3, user_id: 'u1', skill_id: 2, material_id: 12, lesson_id: null, locator: { pages: [3] }, quote: null, origin: 'inferred' },
    { id: 4, user_id: 'u1', skill_id: 3, material_id: 13, lesson_id: null, locator: { pages: [1] }, quote: null, origin: 'extracted' },
    { id: 5, user_id: 'u1', skill_id: 4, material_id: 21, lesson_id: null, locator: { pages: [1] }, quote: null, origin: 'extracted' },
  ],
  study_sessions: [],
  session_events: [
    event(1, 1, '2026-11-20', { facet: 'conceptual' }),
    // With help: practice, never proof.
    event(2, 1, '2026-11-21', { facet: 'application', attempt_mode: 'assisted' }),
    // One model grading, unchecked: not reliably graded, so not proof.
    event(3, 1, '2026-11-22', { facet: 'application', grader: 'model', double_graded: false }),
    // Wrong: not proof.
    event(4, 1, '2026-11-22', { facet: 'procedural', verdict: 'incorrect' }),
    // On the merged skill: counts for skill 1.
    event(5, 3, '2026-11-23', { facet: 'procedural' }),
    // Uncertain grading: left out entirely.
    event(6, 1, '2026-11-24', { facet: 'application', needs_review: true }),
  ],
}

describe('the tree’s fields of a course', () => {
  test('where a skill is taught, a merged skill’s places included; facets in the policy’s order; only this course', async () => {
    const l = await loadLearning(memoryDb(rows).db, { tz: null, today: '2026-11-25' })
    const fields = treeFieldsFor(l, 1)
    assert.deepEqual([...fields.keys()].sort(), [1, 2])
    assert.deepEqual(fields.get(1)!.materialIds, [11, 12, 13])
    assert.deepEqual(fields.get(2)!.materialIds, [12])
    assert.deepEqual(fields.get(1)!.facets, ['conceptual', 'procedural', 'application'])
  })

  test('a facet is shown only by an answer that counts as proof under the policy: on one’s own, reliably graded, right', async () => {
    const l = await loadLearning(memoryDb(rows).db, { tz: null, today: '2026-11-25' })
    const f = treeFieldsFor(l, 1).get(1)!
    assert.deepEqual(f.shownFacets, ['conceptual', 'procedural'])
    assert.deepEqual(treeFieldsFor(l, 1).get(2)!.shownFacets, [])
  })

  test('the evidence is the policy’s own count of it', async () => {
    const l = await loadLearning(memoryDb(rows).db, { tz: null, today: '2026-11-25' })
    const f = treeFieldsFor(l, 1).get(1)!
    const st = l.states.get(1)!
    assert.deepEqual(f.evidence, { answers: st.answers, onOwn: st.proofs, days: st.proofDays.length, uncertain: st.uncertain, lastHelp: st.lastHelp })
    assert.deepEqual([f.evidence.answers, f.evidence.onOwn, f.evidence.days, f.evidence.uncertain], [5, 2, 2, 1])
  })
})

describe('the flag', () => {
  test('local development opens the cinematic tree unless a setting is overridden', () => {
    for (const [key, read] of [
      ['LYCEO_KNOWLEDGE_TREE', knowledgeTreeEnabled],
      ['LYCEO_TREE_CINEMATIC', cinematicTreeEnabled],
    ] as const) {
      assert.equal(read({ NODE_ENV: 'development' }), true)
      assert.equal(read({ NODE_ENV: 'development', [key]: '' }), true)
      assert.equal(read({ NODE_ENV: 'development', [key]: 'off' }), false)
      assert.equal(read({ NODE_ENV: 'production' }), false)
      assert.equal(read({ NODE_ENV: 'production', [key]: 'on' }), true)
    }
  })

  test('off unless it says on, 1 or true', () => {
    for (const v of [undefined, '', '0', 'off', 'false', 'yes please']) assert.equal(knowledgeTreeEnabled({ LYCEO_KNOWLEDGE_TREE: v }), false, String(v))
    for (const v of ['on', '1', 'true', ' TRUE ', 'On']) assert.equal(knowledgeTreeEnabled({ LYCEO_KNOWLEDGE_TREE: v }), true, v)
  })

  test('the scene on the approved pictures has a flag of its own, off unless it says so, and needs the tree’s as well', () => {
    for (const v of [undefined, '', '0', 'off', 'false', 'cinematic']) assert.equal(cinematicTreeEnabled({ LYCEO_TREE_CINEMATIC: v }), false, String(v))
    for (const v of ['on', '1', 'true', ' On ']) assert.equal(cinematicTreeEnabled({ LYCEO_TREE_CINEMATIC: v }), true, v)
    // Each flag reads its own variable: turning the tree on does not turn the scene on.
    assert.equal(cinematicTreeEnabled({ LYCEO_KNOWLEDGE_TREE: 'on' }), false)
    const route = readFileSync(join(import.meta.dirname, '..', 'app/api/features/route.ts'), 'utf8')
    assert.match(route, /knowledgeTreeCinematic: learningLoop && knowledgeTreeEnabled\(\) && cinematicTreeEnabled\(\)/)
    // It is documented where the other flags are, and left unset there.
    assert.match(readFileSync(join(import.meta.dirname, '..', '.env.example'), 'utf8'), /^LYCEO_TREE_CINEMATIC=$/m)
  })
})
