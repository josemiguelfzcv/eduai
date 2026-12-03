import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { academicFromDetail } from '../app/lib/knowledge-tree/academic'
import type { View } from '../app/lib/knowledge-tree/camera'
import { syntheticDetail } from '../app/lib/knowledge-tree/fixtures'
import {
  BRANCH_PLATE,
  closeShot,
  CLOSE_PUSH,
  nameSide,
  OLIVE_PLATE,
  onScreen,
  pageItems,
  pageOf,
  pageRange,
  plateScene,
  whereShown,
  type PlateScene,
} from '../app/lib/knowledge-tree/plate'
import { eventSkillId, plateFixtures } from '../app/lib/knowledge-tree/plate-fixtures'
import { academicRelations } from '../app/lib/knowledge-tree/relations'
import { inGrowthOrder, lectureStructure, leavesUnder, OTHER_GROUP, pathTo, type TreeStructure } from '../app/lib/knowledge-tree/structure'
import { thematicStructure } from '../app/lib/knowledge-tree/thematic'

// Capacity: five limbs and six places are not a limit on what a course may hold. Its parts take the wood a page at
// a time, each always on the same page and at the same place, and every one of them can be reached there.

const course = OLIVE_PLATE
const close = BRANCH_PLATE

const fixture = (id: string) => {
  const f = plateFixtures().find((x) => x.id === id)!
  const academic = academicFromDetail(f.detail)
  return f.outline ? thematicStructure(academic, f.outline) : lectureStructure(academic, academicRelations(academic))
}
const scene = (s: TreeStructure, selected: string | null, turned: Record<string, number> = {}): PlateScene => {
  const expanded = selected ? pathTo(s, selected).filter((n) => s.nodes[n].kind === 'branch') : []
  return plateScene(s, { selected, expanded }, turned, course, close)
}
const partsOf = (s: TreeStructure, id: string) => inGrowthOrder(s, s.nodes[id].children)

describe('pages', () => {
  test('a part is always on the same page and at the same place, whatever joins after it', () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `n${i}`)
    const thirteen = [...twelve, 'n12']
    for (let page = 0; page < 3; page++) {
      const a = pageItems('p', twelve, 5, page)
      const b = pageItems('p', thirteen, 5, page)
      assert.deepEqual(b.items.slice(0, a.items.length), a.items)
    }
    assert.deepEqual(pageItems('p', thirteen, 5, 2).items, [{ node: 'n10', place: 0 }, { node: 'n11', place: 1 }, { node: 'n12', place: 2 }])
    for (const [i, id] of thirteen.entries()) {
      const p = pageItems('p', thirteen, 5, pageOf(i, 5))
      assert.deepEqual(p.items.find((x) => x.node === id), { node: id, place: i % 5 })
    }
  })

  test('a page that doesn’t exist is the nearest that does; an empty parent still has one page', () => {
    assert.equal(pageItems('p', ['a', 'b'], 5, 9).page, 0)
    assert.equal(pageItems('p', Array(11).fill('x'), 5, 9).page, 2)
    assert.equal(pageItems('p', Array(11).fill('x'), 5, -3).page, 0)
    assert.deepEqual(pageItems('p', [], 5, 0), { parent: 'p', page: 0, pages: 1, per: 5, total: 0, items: [] })
    assert.equal(pageRange(0, 5, 32), '1–5')
    assert.equal(pageRange(6, 5, 32), '31–32')
    assert.equal(pageRange(2, 5, 11), '11')
  })
})

describe('a course by area on the wood', () => {
  test('the whole tree shows the areas on its limbs; a branch opened is shown in the close-up, its concepts on the seats', () => {
    const s = fixture('areas')
    const whole = scene(s, null)
    assert.equal(whole.stage, 'course')
    assert.deepEqual(whole.limbs.items.map((i) => i.node), ['topic:modeling', 'topic:time', 'topic:stability', 'topic:frequency', 'topic:design'])
    assert.equal(whole.limbs.pages, 1)
    assert.equal(whole.branch, null)

    const area = scene(s, 'topic:time')
    assert.equal(area.stage, 'close')
    assert.equal(area.branch, 'topic:time')
    assert.deepEqual(area.parts!.items.map((i) => [i.node, i.place]), partsOf(s, 'topic:time').map((n, i) => [n, i]))
    assert.equal(area.open, null)
    assert.equal(area.beads, null)
  })

  test('a concept opened shows its skills on the smaller places beside its seat', () => {
    const s = fixture('areas')
    const concept = partsOf(s, 'topic:time')[1]
    const open = scene(s, concept)
    assert.equal(open.open, concept)
    assert.equal(open.openPlace, 1)
    assert.deepEqual(open.beads!.items.map((i) => i.node), partsOf(s, concept))
    assert.equal(open.beads!.per, close.seats[1].beads.length)
    // A skill selected keeps its concept open and its area in the close-up.
    const skill = `skill:${eventSkillId()}`
    const picked = scene(s, skill)
    assert.equal(picked.branch, 'topic:time')
    assert.equal(picked.open, concept)
    assert.ok(picked.beads!.items.some((i) => i.node === skill))
  })

  test('an area with more concepts than the close-up has places, and a concept with more skills than its seat: both turn pages', () => {
    const s = fixture('dense')
    const area = 'topic:analysis'
    const concepts = partsOf(s, area)
    assert.equal(concepts.length, 8)
    const first = scene(s, area)
    assert.equal(first.parts!.pages, 2)
    assert.deepEqual(first.parts!.items.map((i) => i.node), concepts.slice(0, 6))
    const second = scene(s, area, { [area]: 1 })
    assert.deepEqual(second.parts!.items.map((i) => [i.node, i.place]), [[concepts[6], 0], [concepts[7], 1]])

    const big = concepts.find((c) => partsOf(s, c).length === 7)!
    const skills = partsOf(s, big)
    const open = scene(s, big)
    const per = open.beads!.per
    assert.ok(per < 7)
    const seen = new Set<string>()
    for (let p = 0; p < open.beads!.pages; p++) for (const i of scene(s, big, { [big]: p }).beads!.items) seen.add(i.node)
    assert.deepEqual([...seen].sort(), [...skills].sort(), 'every skill of the concept is on one of its pages')
  })

  test('the page of each level follows what is selected; a page turned to holds only while nothing of that level is', () => {
    const s = fixture('dense')
    const concepts = partsOf(s, 'topic:analysis')
    // The seventh concept is on the second page of its area: selecting it turns to that page by itself.
    const seventh = scene(s, concepts[6])
    assert.equal(seventh.parts!.page, 1)
    assert.equal(seventh.open, concepts[6])
    // Turning the area back to its first page while that concept is selected does nothing: the selection is shown.
    assert.equal(scene(s, concepts[6], { 'topic:analysis': 0 }).parts!.page, 1)
    // With the area itself selected, the page turned to is the one shown.
    assert.equal(scene(s, 'topic:analysis', { 'topic:analysis': 1 }).parts!.page, 1)
  })
})

describe('a course by lecture on the wood (what the records hold today)', () => {
  const s = fixture('lectures-thirty')
  const lectures = partsOf(s, s.root)

  test('thirty-two lectures take the five limbs a page at a time, each always the same page and limb', () => {
    assert.equal(lectures.length, 32)
    const first = scene(s, null)
    assert.equal(first.limbs.pages, 7)
    assert.deepEqual(first.limbs.items.map((i) => i.node), lectures.slice(0, 5))
    const reached = new Map<string, [number, number]>()
    for (let p = 0; p < first.limbs.pages; p++) for (const i of scene(s, null, { [s.root]: p }).limbs.items) reached.set(i.node, [p, i.place])
    assert.equal(reached.size, 32, 'every lecture is on a page')
    lectures.forEach((id, k) => assert.deepEqual(reached.get(id), [Math.floor(k / 5), k % 5], id))
    // A thirty-third lecture moves none of them.
    const grown = academicFromDetail(syntheticDetail({ lectures: 33 }))
    const more = lectureStructure(grown, academicRelations(grown))
    for (let p = 0; p < 7; p++) {
      const before = scene(s, null, { [s.root]: p }).limbs.items
      const after = scene(more, null, { [more.root]: p }).limbs.items
      assert.deepEqual(after.slice(0, before.length), before)
    }
  })

  test('every skill of every lecture can be reached on the wood: its lecture’s limb, then a place of the close-up', () => {
    let skills = 0
    for (const lecture of lectures) {
      const open = scene(s, lecture)
      assert.equal(open.stage, 'close')
      assert.equal(open.branch, lecture)
      const seen = new Set<string>()
      for (let p = 0; p < open.parts!.pages; p++) for (const i of scene(s, lecture, { [lecture]: p }).parts!.items) seen.add(i.node)
      assert.deepEqual([...seen].sort(), [...s.nodes[lecture].children].sort(), lecture)
      skills += seen.size
      // A lecture's skills are leaves: they take the seats themselves, and nothing opens beside them.
      assert.equal(open.open, null)
    }
    assert.equal(skills, leavesUnder(s, s.root).length)
    assert.ok(lectures.some((l) => scene(s, l).parts!.pages > 1), 'some lecture has more skills than the close-up has places')
  })

  test('ideas no lecture teaches come after the lectures, on a page of their own if need be, and are reached the same way', () => {
    const ten = fixture('lectures-ten')
    const parts = partsOf(ten, ten.root)
    assert.equal(parts[parts.length - 1], OTHER_GROUP)
    const last = scene(ten, OTHER_GROUP)
    assert.equal(last.limbs.page, 2)
    assert.deepEqual(last.limbs.items, [{ node: OTHER_GROUP, place: 0 }])
    assert.deepEqual(last.parts!.items.map((i) => i.node), partsOf(ten, OTHER_GROUP))
  })

  test('paging shows what the structure holds and nothing else: no part or relation is made up to fill a place', () => {
    for (const id of ['areas', 'dense', 'lectures', 'lectures-thirty', 'lectures-ten', 'empty']) {
      const st = fixture(id)
      const whole = scene(st, null)
      for (const i of whole.limbs.items) assert.equal(st.nodes[i.node].parent, st.root, id)
      assert.ok(whole.limbs.items.length <= course.limbs.length)
      for (const branch of partsOf(st, st.root)) {
        const open = scene(st, branch)
        for (const i of open.parts!.items) assert.equal(st.nodes[i.node].parent, branch)
        assert.ok(open.parts!.items.length <= close.seats.length)
      }
    }
    assert.equal(scene(fixture('empty'), null).limbs.total, 0)
  })
})

describe('where a node is on the wood', () => {
  const s = fixture('areas')
  const skill = `skill:${eventSkillId()}`
  const concept = s.nodes[skill].parent!

  test('a skill is found on its own small medallion, on its concept’s, or on its area’s, by what is open', () => {
    const whole = whereShown(s, scene(s, null), skill, course, close)!
    assert.deepEqual([whole.stage, whole.node], ['course', 'topic:time'])
    assert.equal(whole.seat, course.limbs[1].anchor)
    assert.equal(whole.energy, course.limbs[1].energy)

    const area = whereShown(s, scene(s, 'topic:time'), skill, course, close)!
    assert.deepEqual([area.stage, area.node], ['close', concept])
    assert.equal(area.seat, close.seats[1])

    const open = whereShown(s, scene(s, concept), skill, course, close)!
    assert.deepEqual([open.stage, open.node], ['close', skill])
    assert.equal(open.seat, close.seats[1].beads[3])
    assert.equal(open.energy, close.limbs.find((l) => l.id === close.seats[1].limb)!.energy)
  })

  test('nothing is found for a skill of a branch the close-up isn’t showing, or of a page that isn’t turned to', () => {
    assert.equal(whereShown(s, scene(s, 'topic:modeling'), skill, course, close), null)
    const thirty = fixture('lectures-thirty')
    const lecture = partsOf(thirty, thirty.root)[12]
    const its = thirty.nodes[lecture].children[0]
    assert.equal(whereShown(thirty, scene(thirty, null), its, course, close), null)
    assert.equal(whereShown(thirty, scene(thirty, null, { [thirty.root]: 2 }), its, course, close)!.node, lecture)
    assert.equal(whereShown(s, scene(s, null), 'skill:1', course, close), null)
  })
})

describe('the camera on the close-up', () => {
  const view = (width: number, height: number, panel = true): View => ({ width, height, insets: { top: 104, bottom: 84, left: 26, right: panel ? 404 : 26 } })
  // The scene on a 14-inch screen with the sidebar open and as a rail, on a 16-inch one, on a 1080p projector.
  const SCREENS: [number, number][] = [[1264, 982], [1440, 982], [1480, 1117], [1672, 1080]]

  test('the picture always covers the scene, a little closer than covering it', () => {
    for (const [w, h] of [...SCREENS, [744, 640], [900, 1300], [2280, 1200]] as [number, number][])
      for (const panel of [true, false]) {
        const v = view(w, h, panel)
        const c = closeShot(close, v)
        const cover = Math.max(w / close.size.width, h / close.size.height)
        assert.ok(Math.abs(c.k / cover - CLOSE_PUSH) < 1e-9)
        const left = onScreen(c, v, { x: 0, y: 0 })
        const right = onScreen(c, v, { x: close.size.width, y: close.size.height })
        assert.ok(left.x <= 0.5 && left.y <= 0.5 && right.x >= w - 0.5 && right.y >= h - 0.5, `${w}×${h}: no edge of the picture inside the scene`)
      }
  })

  test('with the inspector open, every medallion of the close-up is clear of it and of the scene’s edges', () => {
    for (const [w, h] of SCREENS) {
      const v = view(w, h)
      const c = closeShot(close, v)
      for (const seat of close.seats)
        for (const p of [seat, ...seat.beads]) {
          const at = onScreen(c, v, p)
          const r = (p.size * c.k) / 2
          assert.ok(at.x - r >= 8, `${w}×${h}: clear of the left edge`)
          assert.ok(at.x + r <= w - v.insets.right, `${w}×${h}: clear of the inspector (${Math.round(at.x + r)} > ${w - v.insets.right})`)
          assert.ok(at.y - r >= 64 && at.y + r <= h - 8, `${w}×${h}: under the top bar and above the scene's foot`)
        }
    }
  })

  test('a name goes at its seat’s right where there is room, and above or below it where the inspector leaves none', () => {
    const narrow = view(1264, 982)
    const wide = view(2280, 1200)
    const far = close.seats.reduce((a, b) => (b.x > a.x ? b : a))
    const near = close.seats.reduce((a, b) => (b.x < a.x ? b : a))
    assert.equal(nameSide(near, closeShot(close, narrow), narrow), 'right')
    assert.equal(nameSide(far, closeShot(close, narrow), narrow), far.fallback)
    assert.equal(nameSide(far, closeShot(close, wide), wide), 'right')
    // A place with no other side to fall back to keeps its own.
    assert.equal(nameSide(course.limbs[0].anchor, closeShot(close, narrow), narrow), course.limbs[0].anchor.label)
  })
})
