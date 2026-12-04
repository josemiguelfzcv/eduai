import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { academicFromDetail } from '../app/lib/knowledge-tree/academic'
import { between, clampCamera, fitRect, limitsFor, toScreen, toWorld, zoomAt, type View } from '../app/lib/knowledge-tree/camera'
import { syntheticDetail, treeFixtures } from '../app/lib/knowledge-tree/fixtures'
import { distance, overlaps, rectOfPoints } from '../app/lib/knowledge-tree/geometry'
import { initialUI, pruneUI, reduceTree, type TreeUI } from '../app/lib/knowledge-tree/interaction'
import { labelRect, placeLabels, type LabelCandidate } from '../app/lib/knowledge-tree/labels'
import { focusRect, layoutTree, limbsTo, roomOf, TREE } from '../app/lib/knowledge-tree/placement'
import { academicRelations } from '../app/lib/knowledge-tree/relations'
import { changesSince, readSnapshot, snapshotOf, writeSnapshot, type SnapshotStore } from '../app/lib/knowledge-tree/snapshot'
import { countsUnder, lectureStructure, OTHER_GROUP, pathTo } from '../app/lib/knowledge-tree/structure'
import { branchFinish, confirmedLine, tallyUnder } from '../app/lib/knowledge-tree/summary'
import type { CourseDetail } from '../app/lib/academy'

// The Tree of Knowledge reads a course in separate steps (academic data, relations, structure, layout) before
// anything is drawn. These hold each step to what the records say, and the layout to its promise: every part keeps
// its place when the course grows.

const build = (detail: CourseDetail, expanded: string[] = []) => {
  const course = academicFromDetail(detail)
  const relations = academicRelations(course)
  const structure = lectureStructure(course, relations)
  const layout = layoutTree(structure, { expanded: new Set(expanded), seed: course.id })
  return { course, relations, structure, layout }
}

const branchesOf = (s: ReturnType<typeof build>['structure']) => Object.values(s.nodes).filter((n) => n.kind === 'branch')

describe('the course as its records have it', () => {
  test('lectures keep the course order and their place in it; other materials are materials, not branches', () => {
    const d = syntheticDetail({ lectures: 3, assignment: true })
    const course = academicFromDetail(d)
    assert.deepEqual(course.lectures.map((l) => l.number), [1, 2, 3])
    assert.equal(course.materials.length, 4)
    assert.equal(course.materials.find((m) => m.role === 'assignment')?.title, 'Problem set 1')
    assert.equal(course.memberships, true)
  })

  test('a skill’s states, sentences and evidence are the policy’s own, passed through untouched', () => {
    const d = syntheticDetail({ lectures: 2 })
    const idea = d.ideas![0]
    const skill = academicFromDetail(d).skills[0]
    assert.equal(skill.state, idea.state)
    assert.equal(skill.reason, idea.reason)
    assert.deepEqual(skill.evidence, idea.tree!.evidence)
    assert.deepEqual(skill.shownFacets, idea.tree!.shownFacets)
  })

  test('without the tree’s fields (the flag off on the server), nothing is invented: no places, no facet marks', () => {
    const d = syntheticDetail({ lectures: 2 })
    const plain = {
      ...d,
      ideas: d.ideas!.map((i) => {
        const copy = { ...i }
        delete copy.tree
        return copy
      }),
    }
    const course = academicFromDetail(plain)
    assert.equal(course.memberships, false)
    assert.ok(course.skills.every((s) => s.materialIds.length === 0 && s.shownFacets === null && s.evidence === null))
  })

  test('a material that isn’t listed (still being read, or failed) teaches nothing yet', () => {
    const d = syntheticDetail({ lectures: 2 })
    d.ideas![0].tree!.materialIds = [123456789]
    assert.deepEqual(academicFromDetail(d).skills[0].materialIds, [])
  })
})

describe('relations', () => {
  test('only membership, from the records, verified: no prerequisite, extension or other relation is produced', () => {
    const { relations, course } = build(syntheticDetail({ lectures: 10, assignment: true }))
    assert.ok(relations.length > 0)
    assert.ok(relations.every((r) => r.kind === 'contains' && r.origin === 'course-records' && r.verified))
    assert.equal(relations.filter((r) => r.from === `course:${course.id}`).length, course.materials.length)
  })
})

describe('the structure shown', () => {
  test('lectures are branches in the order they were added; skills are leaves on the lecture that first taught them', () => {
    const { structure } = build(syntheticDetail({ lectures: 4 }))
    const branches = branchesOf(structure).sort((a, b) => a.growth - b.growth)
    assert.deepEqual(branches.map((b) => b.growth), [0, 1, 2, 3])
    assert.ok(branches.every((b, i) => i === 0 || Number(b.ref.id) > Number(branches[i - 1].ref.id)))
    for (const b of branches) assert.ok(b.children.every((c) => structure.nodes[c].parent === b.id))
  })

  test('a skill several lectures teach is one leaf, with one identity, on the first lecture, saying where else it is taught', () => {
    const { structure } = build(syntheticDetail({ lectures: 4 }))
    const shared = Object.values(structure.nodes).filter((n) => n.kind === 'leaf' && n.alsoIn.length)
    assert.ok(shared.length > 0)
    for (const s of shared) {
      assert.ok(s.parent!.startsWith('lecture:'))
      for (const other of s.alsoIn) assert.ok(Number(other.split(':')[1]) > Number(s.parent!.split(':')[1]))
      const copies = Object.values(structure.nodes).filter((n) => n.ref.kind === 'skill' && n.ref.id === s.ref.id)
      assert.equal(copies.length, 1)
    }
  })

  test('two skills with the same words but two identities stay two leaves: no merging by name', () => {
    const d = syntheticDetail({ lectures: 2, skillsPer: () => 2 })
    d.ideas![1].name = d.ideas![0].name
    const { structure } = build(d)
    assert.equal(Object.values(structure.nodes).filter((n) => n.kind === 'leaf' && n.label === d.ideas![0].name).length, 2)
  })

  test('skills no lecture teaches gather on one branch apart, which says so', () => {
    const { structure } = build(syntheticDetail({ lectures: 3, assignment: true }))
    const other = structure.nodes[OTHER_GROUP]
    assert.equal(other.placement, 'aside')
    assert.equal(other.children.length, 2)
    assert.ok(other.children.every((c) => structure.nodes[c].alsoIn.includes('material:790001')))
  })

  test('the hierarchy names no course, lecture or skill in its kinds: a root, branches and leaves', () => {
    const { structure } = build(syntheticDetail({ lectures: 3 }))
    assert.deepEqual([...new Set(Object.values(structure.nodes).map((n) => n.kind))].sort(), ['branch', 'leaf', 'root'])
    assert.deepEqual(pathTo(structure, structure.nodes[structure.root].children[0]).length, 2)
  })
})

describe('the layout', () => {
  test('is the same every time for the same course', () => {
    const a = build(syntheticDetail({ lectures: 10 })).layout
    const b = build(syntheticDetail({ lectures: 10 })).layout
    assert.deepEqual(a, b)
  })

  test('a lecture added grows a branch where none was; every branch and olive before it stays exactly where it was', () => {
    const fx = treeFixtures().find((f) => f.id === 'grow-lecture')!
    const before = build(fx.before!).layout
    const after = build(fx.detail!).layout
    let kept = 0
    for (const [id, n] of Object.entries(before.nodes)) {
      assert.ok(after.nodes[id], `${id} is still there`)
      assert.equal(after.nodes[id].x, n.x, id)
      assert.equal(after.nodes[id].y, n.y, id)
      kept++
    }
    assert.ok(kept > 50)
    const grown = Object.keys(after.nodes).filter((id) => !before.nodes[id] && id.startsWith('lecture:'))
    assert.equal(grown.length, 1)
  })

  test('skills added to a lecture take new places; the skills already there keep theirs, open or closed', () => {
    const fx = treeFixtures().find((f) => f.id === 'grow-skills')!
    for (const open of [[], ['lecture:700001']]) {
      const before = build(fx.before!, open).layout
      const after = build(fx.detail!, open).layout
      for (const [id, n] of Object.entries(before.nodes)) {
        assert.equal(after.nodes[id].x, n.x, id)
        assert.equal(after.nodes[id].y, n.y, id)
      }
    }
  })

  test('branch medallions never touch, from one lecture to fifty', () => {
    for (const n of [1, 3, 10, 30, 50]) {
      const { layout } = build(syntheticDetail({ lectures: n, assignment: true }))
      const nodes = Object.values(layout.nodes).filter((x) => x.kind === 'branch')
      for (let i = 0; i < nodes.length; i++)
        for (let j = i + 1; j < nodes.length; j++)
          assert.ok(distance(nodes[i], nodes[j]) > TREE.branchSize + 6, `${n} lectures: ${nodes[i].id} and ${nodes[j].id}`)
    }
  })

  test('an open branch’s skills never touch one another or their branch, up to sixteen of them', () => {
    const d = syntheticDetail({ lectures: 4, skillsPer: (i) => [3, 8, 12, 16][i] })
    const { structure } = build(d)
    for (const b of branchesOf(structure)) {
      const { layout } = build(d, [b.id])
      const leaves = b.children.map((c) => layout.nodes[c])
      assert.ok(leaves.every((l) => l.shown))
      for (let i = 0; i < leaves.length; i++) {
        assert.ok(distance(leaves[i], layout.nodes[b.id]) > (TREE.leafSize + TREE.branchSize) / 2 + 20)
        for (let j = i + 1; j < leaves.length; j++) assert.ok(distance(leaves[i], leaves[j]) > TREE.leafSize + 12)
      }
    }
  })

  test('closed, a branch’s skills are olives on it and show no medallion; opening it brings them out on twigs', () => {
    const d = syntheticDetail({ lectures: 3 })
    const closed = build(d)
    const leaf = Object.values(closed.structure.nodes).find((n) => n.kind === 'leaf')!
    assert.equal(closed.layout.nodes[leaf.id].shown, false)
    assert.equal(closed.layout.nodes[leaf.id].limb, null)
    const open = build(d, [leaf.parent!])
    assert.equal(open.layout.nodes[leaf.id].shown, true)
    assert.equal(open.layout.limbs[`limb:${leaf.id}`].kind, 'twig')
    assert.deepEqual(open.layout.nodes[leaf.id].olive, closed.layout.nodes[leaf.id].olive, 'it grows out of the olive it was')
    assert.deepEqual(limbsTo(open.layout, leaf.id).slice(-2), [`limb:${leaf.parent}`, `limb:${leaf.id}`])
  })

  test('an empty course is a trunk and its limbs, framed whole', () => {
    const { layout, structure } = build(syntheticDetail({ lectures: 0 }))
    assert.equal(Object.keys(structure.nodes).length, 1)
    assert.ok(Object.values(layout.limbs).every((l) => l.kind === 'scaffold'))
    assert.ok(layout.bounds.width >= TREE.pedestal.width && layout.bounds.height > TREE.trunkHeight)
  })

  test('the frame holds every medallion with room for its label; exploring a branch frames that branch', () => {
    const d = syntheticDetail({ lectures: 10 })
    const { layout, structure } = build(d, ['lecture:700004'])
    for (const n of Object.values(layout.nodes)) {
      if (!n.shown || n.kind === 'root') continue
      const r = roomOf(n)
      assert.ok(r.x >= layout.bounds.x - 0.01 && r.x + r.width <= layout.bounds.x + layout.bounds.width + 0.01, n.id)
    }
    const f = focusRect(layout, structure, 'lecture:700004')
    assert.ok(f.width < layout.bounds.width)
    const kids = structure.nodes['lecture:700004'].children.map((c) => layout.nodes[c])
    const box = rectOfPoints(kids)
    assert.ok(f.x <= box.x && f.y <= box.y && f.x + f.width >= box.x + box.width)
    assert.deepEqual(focusRect(layout, structure, kids[0].id), f, 'a skill is framed with its branch')
  })
})

describe('labels', () => {
  const cand = (id: string, x: number, y: number, priority = 1, text = 'A label of moderate length'): LabelCandidate => ({
    id,
    at: { x, y },
    radius: 24,
    text,
    priority,
  })
  const screen = { x: 0, y: 0, width: 1200, height: 800 }

  test('the labels shown never overlap one another, nor any medallion but their own', () => {
    const cands = Array.from({ length: 60 }, (_, i) => cand(`n${i}`, 80 + (i % 10) * 105, 80 + Math.floor(i / 10) * 110))
    const shown = placeLabels(cands, screen, cands.map((c) => ({ id: c.id, at: c.at, radius: c.radius })))
    assert.ok(shown.size > 20)
    const rects = cands.filter((c) => shown.has(c.id)).map((c) => labelRect(c, shown.get(c.id)))
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.ok(!overlaps(rects[i], rects[j]))
    for (const c of cands.filter((c) => shown.has(c.id)))
      for (const m of cands) if (m.id !== c.id) assert.ok(!overlaps(labelRect(c, shown.get(c.id)), { x: m.at.x - 24, y: m.at.y - 24, width: 48, height: 48 }))
  })

  test('the selected one gets the place under its medallion; a crowded label moves to another side, or waits', () => {
    const two = placeLabels([cand('a', 400, 300, 1), cand('b', 410, 304, 100)], screen, [])
    assert.equal(two.get('b'), 'below')
    assert.equal(two.get('a'), 'above')
    const boxed = [cand('x', 600, 400, 1), ...['n', 's', 'e', 'w'].map((k, i) => cand(k, 600 + [0, 0, 150, -150][i], 400 + [-60, 60, 0, 0][i], 50))]
    assert.ok(!placeLabels(boxed, screen, boxed.map((c) => ({ id: c.id, at: c.at, radius: c.radius }))).has('x'), 'no side left for it')
  })

  test('a label at the screen’s edge turns inward; one off screen, or under the heading, isn’t shown', () => {
    assert.equal(placeLabels([cand('c', 1170, 300)], screen, []).get('c'), 'left')
    assert.equal(placeLabels([cand('c', 1300, 300)], screen, []).size, 0)
    assert.equal(placeLabels([cand('d', 200, 100)], screen, [], [{ x: 0, y: 0, width: 600, height: 200 }]).size, 0)
  })
})

describe('the camera', () => {
  const view: View = { width: 1200, height: 800, insets: { top: 160, right: 28, bottom: 24, left: 28 } }

  test('fitting shows the whole rectangle inside what nothing covers', () => {
    const rect = { x: -600, y: -900, width: 1200, height: 1000 }
    const cam = fitRect(rect, view, { pad: 16 })
    const tl = toScreen(cam, view, { x: rect.x, y: rect.y })
    const br = toScreen(cam, view, { x: rect.x + rect.width, y: rect.y + rect.height })
    assert.ok(tl.x >= view.insets.left && tl.y >= view.insets.top - 0.01)
    assert.ok(br.x <= view.width - view.insets.right + 0.01 && br.y <= view.height - view.insets.bottom + 0.01)
  })

  test('zooming keeps the point under the pointer where it is, within the limits', () => {
    const cam = { x: 0, y: -400, k: 0.7 }
    const at = { x: 300, y: 500 }
    const before = toWorld(cam, view, at)
    const z = zoomAt(cam, 1.5, at, view, { minK: 0.3, maxK: 3 })
    const after = toWorld(z, view, at)
    assert.ok(Math.abs(before.x - after.x) < 1e-6 && Math.abs(before.y - after.y) < 1e-6)
    assert.equal(zoomAt(cam, 100, at, view, { minK: 0.3, maxK: 3 }).k, 3)
    assert.equal(clampCamera({ x: 1e6, y: 0, k: 9 }, { x: 0, y: 0, width: 100, height: 100 }, view, limitsFor({ x: 0, y: 0, k: 0.5 })).k, 2.2)
  })

  test('between two cameras, the zoom moves evenly (in its logarithm)', () => {
    const mid = between({ x: 0, y: 0, k: 0.5 }, { x: 100, y: 50, k: 2 }, 0.5)
    assert.deepEqual([mid.x, mid.y], [50, 25])
    assert.ok(Math.abs(mid.k - 1) < 1e-9)
  })
})

describe('what is open', () => {
  const { structure } = build(syntheticDetail({ lectures: 3 }))
  const branch = structure.nodes[structure.root].children[0]
  const leaf = structure.nodes[branch].children[0]
  const run = (...actions: Parameters<typeof reduceTree>[1][]) => actions.reduce<TreeUI>((ui, a) => reduceTree(ui, a, structure), initialUI)

  test('a branch opens alone and is selected; a skill opens its branch and is selected', () => {
    const other = structure.nodes[structure.root].children[1]
    assert.deepEqual(run({ type: 'open', id: branch }), { view: 'tree', selected: branch, expanded: [branch] })
    assert.deepEqual(run({ type: 'open', id: branch }, { type: 'open', id: other }).expanded, [other])
    assert.deepEqual(run({ type: 'open', id: leaf }), { view: 'tree', selected: leaf, expanded: [branch] })
  })

  test('back goes one level up: a skill to its branch, a branch to the whole tree', () => {
    const atLeaf = run({ type: 'open', id: leaf })
    const up = reduceTree(atLeaf, { type: 'back' }, structure)
    assert.deepEqual(up, { view: 'tree', selected: branch, expanded: [branch] })
    assert.deepEqual(reduceTree(up, { type: 'back' }, structure), { view: 'tree', selected: null, expanded: [] })
  })

  test('collapsing a branch lets go of a skill selected in it; reset closes everything; the view is kept apart', () => {
    assert.deepEqual(run({ type: 'open', id: leaf }, { type: 'collapse', id: branch }), { view: 'tree', selected: null, expanded: [] })
    assert.deepEqual(run({ type: 'view', view: 'list' }, { type: 'open', id: leaf }, { type: 'reset' }), { view: 'list', selected: null, expanded: [] })
  })

  test('once the course changes, nothing that no longer exists stays open', () => {
    const ui = { view: 'tree' as const, selected: 'skill:1', expanded: ['lecture:1', branch] }
    assert.deepEqual(pruneUI(ui, structure), { view: 'tree', selected: null, expanded: [branch] })
    const same = run({ type: 'open', id: leaf })
    assert.equal(pruneUI(same, structure), same)
  })
})

describe('what changed since the last visit', () => {
  const memory = (): SnapshotStore => {
    const m = new Map<string, string>()
    return { read: (k) => m.get(k) ?? null, write: (k, v) => void m.set(k, v) }
  }

  test('a first visit has nothing new and celebrates nothing', () => {
    const { structure } = build(syntheticDetail({ lectures: 10 }))
    const c = changesSince(null, snapshotOf(structure))
    assert.equal(c.firstVisit, true)
    assert.equal(c.newBranches.length + c.newLeaves.length + c.confirmed.length + c.kept.length, 0)
  })

  test('opening the page again shows no change; a lecture added, skills added and skills confirmed are each told apart', () => {
    const store = memory()
    for (const id of ['grow-lecture', 'grow-skills', 'mastery']) {
      const fx = treeFixtures().find((f) => f.id === id)!
      const key = `test:${id}`
      writeSnapshot(store, key, snapshotOf(build(fx.before!).structure))
      const again = changesSince(readSnapshot(store, key), snapshotOf(build(fx.before!).structure))
      assert.deepEqual([again.firstVisit, again.newBranches, again.newLeaves, again.confirmed, again.kept], [false, [], [], [], []], id)
      const c = changesSince(readSnapshot(store, key), snapshotOf(build(fx.detail!).structure))
      if (id === 'grow-lecture') assert.deepEqual([c.newBranches.length, c.confirmed.length + c.kept.length], [1, 0])
      if (id === 'grow-skills') assert.deepEqual([c.newBranches.length, c.newLeaves.length, c.confirmed.length], [0, 3, 0])
      if (id === 'mastery') assert.deepEqual([c.newBranches.length, c.newLeaves.length, c.confirmed.length + c.kept.length], [0, 0, 2])
    }
  })

  test('review to confirmed is a review that kept a skill; confirmed to review is no celebration', () => {
    const prev = { v: 1 as const, branches: [], leaves: { 'skill:1': 'review' as const, 'skill:2': 'confirmed' as const, 'skill:3': 'learning' as const } }
    const next = { v: 1 as const, branches: [], leaves: { 'skill:1': 'confirmed' as const, 'skill:2': 'review' as const, 'skill:3': 'confirmed' as const } }
    const c = changesSince(prev, next)
    assert.deepEqual([c.kept, c.lapsed, c.confirmed], [['skill:1'], ['skill:2'], ['skill:3']])
  })

  test('a broken or foreign memory reads as none', () => {
    const store = memory()
    store.write('k', '{nope')
    assert.equal(readSnapshot(store, 'k'), null)
    store.write('k', JSON.stringify({ v: 2 }))
    assert.equal(readSnapshot(store, 'k'), null)
    assert.equal(readSnapshot(null, 'k'), null)
  })
})

describe('what the tree says', () => {
  test('counts of the policy’s states, and a share said as a share of skills, never a percentage', () => {
    const { structure } = build(syntheticDetail({ lectures: 10 }))
    const t = tallyUnder(structure, structure.root)
    const sum = Object.values(t.counts).reduce((a, b) => a + b, 0)
    assert.equal(sum, t.skills)
    assert.match(confirmedLine(t), /^\d+ of \d+ skills confirmed$/)
    assert.ok(!/%/.test(confirmedLine(t)))
    assert.deepEqual(countsUnder(structure, structure.root), t.counts)
  })

  test('a branch is gold only when every skill on it is confirmed, limestone before any evidence', () => {
    const counts = (o: Partial<Record<'new' | 'learning' | 'needs_practice' | 'confirmed' | 'review', number>>) => {
      const c = { new: 0, learning: 0, needs_practice: 0, confirmed: 0, review: 0, ...o }
      return { skills: Object.values(c).reduce((a, b) => a + b, 0), counts: c, parts: [] }
    }
    assert.equal(branchFinish(counts({ confirmed: 3 })), 'gold')
    assert.equal(branchFinish(counts({ confirmed: 2, review: 1 })), 'patina')
    assert.equal(branchFinish(counts({ confirmed: 2, new: 1 })), 'enamel')
    assert.equal(branchFinish(counts({ new: 4 })), 'stone')
    assert.equal(branchFinish(counts({})), 'stone')
  })
})
