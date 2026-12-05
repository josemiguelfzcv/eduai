import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { academicFromDetail } from '../app/lib/knowledge-tree/academic'
import { eventSkillId, plateFixtures } from '../app/lib/knowledge-tree/plate-fixtures'
import { changesSince, snapshotOf } from '../app/lib/knowledge-tree/snapshot'
import { leavesUnder, OTHER_GROUP } from '../app/lib/knowledge-tree/structure'
import { branchFinish, tallyUnder } from '../app/lib/knowledge-tree/summary'
import { thematicStructure } from '../app/lib/knowledge-tree/thematic'

// A course arranged by area (Course → Area → Concept → Skill): the hierarchy the tree is meant for one day, tried
// today on an outline written by hand. What is checked: the outline becomes the tree's generic structure without
// losing or doubling a skill or touching its state, the synthetic courses say they are synthetic, and nothing in the
// product produces an outline.

const ROOT = join(import.meta.dirname, '..')

const areas = (id = 'areas', before = false) => {
  const f = plateFixtures().find((x) => x.id === id)!
  const stage = before && f.before ? f.before : f
  const course = academicFromDetail(stage.detail)
  return { course, structure: thematicStructure(course, stage.outline!), outline: stage.outline!, detail: stage.detail }
}

describe('the outline by area (synthetic)', () => {
  test('areas are the main branches, concepts the branches on them, skills the leaves; every skill once', () => {
    const { course, structure, outline } = areas()
    assert.equal(structure.strategy, 'thematic')
    const root = structure.nodes[structure.root]
    assert.deepEqual(root.children, outline.map((a) => `topic:${a.id}`))
    assert.equal(structure.nodes['topic:time'].caption, 'Area 2 of 5')
    assert.equal(structure.nodes['topic:time'].children.length, 3)
    for (const c of structure.nodes['topic:time'].children) {
      assert.equal(structure.nodes[c].kind, 'branch')
      assert.equal(structure.nodes[c].ref.kind, 'concept')
      assert.equal(structure.nodes[c].caption, 'Time response')
      assert.ok(structure.nodes[c].children.every((s) => structure.nodes[s].kind === 'leaf'))
    }
    const leaves = leavesUnder(structure, structure.root)
    assert.equal(leaves.length, course.skills.length)
    assert.equal(new Set(leaves).size, leaves.length)
    for (const s of course.skills) {
      const leaf = structure.nodes[`skill:${s.id}`]
      assert.equal(leaf.state, s.state, 'a skill keeps the policy’s own state')
      assert.ok(leaf.alsoIn.every((h) => h.startsWith('lecture:')), 'it says which lectures teach it, as membership only')
    }
    assert.ok(!structure.nodes[OTHER_GROUP])
  })

  test('a skill the outline leaves out is not lost: it gathers on a branch apart', () => {
    const { course, outline } = areas()
    const partial = outline.map((a, i) => (i === 4 ? { ...a, concepts: a.concepts.slice(0, 2) } : a))
    const s = thematicStructure(course, partial)
    const left = outline[4].concepts[2].skills
    assert.deepEqual(s.nodes[OTHER_GROUP].children, left.map((id) => `skill:${id}`))
    assert.equal(s.nodes[OTHER_GROUP].placement, 'aside')
    assert.equal(leavesUnder(s, s.root).length, course.skills.length)
  })

  test('the gallery’s courses are synthetic, and its two changes are exactly what they say', () => {
    const fixtures = plateFixtures()
    assert.equal(new Set(fixtures.map((f) => f.id)).size, fixtures.length)
    for (const f of fixtures) {
      assert.equal(f.detail.course.name, 'Synthetic Control Systems')
      assert.equal(f.detail.course.term, 'Synthetic')
      for (const i of f.detail.ideas ?? []) assert.match(i.objective ?? '', /\(Synthetic\.\)$/)
    }
    // One skill confirmed, nothing else moved: that is what sets off the golden light.
    const before = areas('mastery', true).structure
    const after = areas('mastery').structure
    const change = changesSince(snapshotOf(before), snapshotOf(after))
    assert.deepEqual(change.confirmed, [`skill:${eventSkillId()}`])
    assert.deepEqual([change.newBranches, change.newLeaves, change.kept, change.lapsed], [[], [], [], []])
    // It completes its concept (gold), and leaves its area one skill short of it.
    const concept = after.nodes[`skill:${eventSkillId()}`].parent!
    assert.equal(branchFinish(tallyUnder(before, concept)), 'enamel')
    assert.equal(branchFinish(tallyUnder(after, concept)), 'gold')
    assert.equal(branchFinish(tallyUnder(after, 'topic:time')), 'enamel')
    // An area added: its branch and its three concepts are new; no skill is confirmed by it.
    const grown = changesSince(snapshotOf(areas('area-added', true).structure), snapshotOf(areas('area-added').structure))
    assert.equal(grown.newBranches.filter((b) => b.startsWith('topic:')).length, 1)
    assert.equal(grown.newBranches.filter((b) => b.startsWith('concept:')).length, 3)
    assert.deepEqual(grown.confirmed, [])
  })

  test('nothing in the code produces an outline: the only one is written by hand, in the fixtures', () => {
    const callers = ['app/components/knowledge/TreeOfKnowledge.tsx', 'app/courses/[id]/knowledge-tree/page.tsx', 'app/lib/server/academy.ts', 'app/lib/server/knowledge-tree.ts']
    for (const path of callers) assert.ok(!/thematicStructure|plate-fixtures/.test(readFileSync(join(ROOT, path), 'utf8')), path)
    assert.match(readFileSync(join(ROOT, 'app/lib/knowledge-tree/thematic.ts'), 'utf8'), /Lyceo does not produce such an outline today/)
  })
})
