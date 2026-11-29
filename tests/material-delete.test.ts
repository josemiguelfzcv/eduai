import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { memoryDb } from './helpers/fakes'
import { deletionImpact, ideasChoice, removeIdeas } from '../app/lib/server/material-delete'

// Deleting a lecture: what it would take with it, and the ideas only it brought into the course's progress, removed
// on the student's choice. An idea with answers is hidden rather than deleted (the database's "skills_keep_evidence"
// policy, simulated here), so its answers stay in the history but stop counting.

const USER = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'

function seed() {
  return {
    materials: [
      { id: 7, user_id: USER, title: 'Wrong slides', academy_course_id: 3 },
      { id: 8, user_id: USER, title: 'Another lecture', academy_course_id: 3 },
    ],
    skills: [
      { id: 1, name: 'Bayes’ rule', status: 'active' },
      { id: 2, name: 'Conditional probability', status: 'active' },
      { id: 3, name: 'Independence', status: 'active' },
      { id: 4, name: 'An idea already removed', status: 'hidden' },
    ],
    skill_sources: [
      { skill_id: 1, material_id: 7 },
      { skill_id: 2, material_id: 7 },
      { skill_id: 3, material_id: 7 },
      { skill_id: 3, material_id: 8 },
      { skill_id: 4, material_id: 7 },
    ],
    session_events: [{ skill_id: 2 }, { skill_id: 2 }, { skill_id: 3 }],
    material_lessons: [{ id: 5, material_id: 7 }],
    lesson_sections: [
      { lesson_id: 5, section_id: 's1' },
      { lesson_id: 5, section_id: 's2' },
    ],
    lesson_messages: [{ id: 1, material_id: 7 }, { id: 2, material_id: 7 }, { id: 3, material_id: 8 }],
  }
}
// As the database does for a student: a skill with answers can't be deleted.
const keepEvidence = (table: string, row: Record<string, unknown>, tables: Record<string, Record<string, unknown>[]>) =>
  table !== 'skills' || !(tables.session_events ?? []).some((e) => e.skill_id === row.id)

describe('deleting a lecture', () => {
  test('the preview says what goes: its lesson, its conversation, and the ideas only it taught', async () => {
    const { db } = memoryDb(seed())
    const impact = await deletionImpact(db, USER, 7)
    assert.deepEqual(impact.material, { id: 7, title: 'Wrong slides', courseId: 3 })
    assert.equal(impact.sections, 2)
    assert.equal(impact.messages, 2)
    assert.deepEqual(impact.onlyHere, [
      { id: 1, name: 'Bayes’ rule', answered: false },
      { id: 2, name: 'Conditional probability', answered: true },
    ])
    assert.equal(impact.shared, 1, 'Independence is also taught by another lecture, so it stays')
  })

  test('only the student’s own materials', async () => {
    await assert.rejects(deletionImpact(memoryDb(seed()).db, OTHER, 7), (e: { status?: number }) => e.status === 404)
  })

  test('removing: an idea without answers is deleted, one with answers is hidden so they stop counting', async () => {
    const { db, tables } = memoryDb(seed(), { deletable: keepEvidence })
    const impact = await deletionImpact(db, USER, 7)
    assert.deepEqual(await removeIdeas(db, impact.onlyHere.map((s) => s.id)), { deleted: 1, hidden: 1 })
    assert.equal(tables.skills.find((s) => s.id === 1), undefined)
    assert.equal(tables.skills.find((s) => s.id === 2)?.status, 'hidden')
    assert.equal(tables.skills.find((s) => s.id === 3)?.status, 'active', 'a shared idea is untouched')
    assert.equal(tables.session_events.length, 3, 'no answer is deleted')
  })

  test('keeping is the default; only remove or keep are accepted', () => {
    assert.equal(ideasChoice(null), 'keep')
    assert.equal(ideasChoice('keep'), 'keep')
    assert.equal(ideasChoice('remove'), 'remove')
    assert.throws(() => ideasChoice('everything'), (e: { status?: number }) => e.status === 400)
  })
})
