import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { academicFromDetail } from '../app/lib/knowledge-tree/academic'
import type { View } from '../app/lib/knowledge-tree/camera'
import { syntheticDetail } from '../app/lib/knowledge-tree/fixtures'
import {
  BRANCH_PLATE,
  LIMB_PLATES,
  closeFits,
  closeFocus,
  closeShot,
  CLOSE_PUSH,
  coverOrigin,
  nameShift,
  nameSide,
  OLIVE_PLATE,
  onScreen,
  openNamePlace,
  openNameSide,
  pageItems,
  pageOf,
  pageRange,
  plateScene,
  threadsOn,
  whereShown,
  type ClosePlate,
  type PlateScene,
} from '../app/lib/knowledge-tree/plate'
import { eventSkillId, plateFixtures } from '../app/lib/knowledge-tree/plate-fixtures'
import { academicRelations } from '../app/lib/knowledge-tree/relations'
import { inGrowthOrder, lectureStructure, leavesUnder, OTHER_GROUP, pathTo, type TreeStructure } from '../app/lib/knowledge-tree/structure'
import { thematicStructure } from '../app/lib/knowledge-tree/thematic'

// Capacity: five limbs and five or six places are not a limit on what a course may hold. Its parts take the wood a
// page at a time, each always on the same page and at the same place, and every one of them can be reached there.
// A branch opens in the close view of the limb it is on, so how many places a page has is that picture's own.

const course = OLIVE_PLATE
/** The close-up for a limb without a picture of its own. */
const general = BRANCH_PLATE
/** Every close-up there is, by the limb it is the picture of. */
const CLOSES: [string, ClosePlate][] = [...Object.entries(LIMB_PLATES), ['general', general]]

const fixture = (id: string) => {
  const f = plateFixtures().find((x) => x.id === id)!
  const academic = academicFromDetail(f.detail)
  return f.outline ? thematicStructure(academic, f.outline) : lectureStructure(academic, academicRelations(academic))
}
const scene = (s: TreeStructure, selected: string | null, turned: Record<string, number> = {}): PlateScene => {
  const expanded = selected ? pathTo(s, selected).filter((n) => s.nodes[n].kind === 'branch') : []
  return plateScene(s, { selected, expanded }, turned, course, general)
}
/** The picture a scene's branch is shown in. */
const pictureOf = (sc: PlateScene) => {
  assert.ok(sc.close, 'a branch is open')
  return sc.close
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

    assert.equal(whole.close, null, 'the whole tree shows no close-up')

    const area = scene(s, 'topic:time')
    assert.equal(area.stage, 'close')
    assert.equal(area.branch, 'topic:time')
    // The second area is on the second limb: it opens in that limb's own picture.
    assert.equal(area.close, LIMB_PLATES['east-high'])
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
    assert.equal(open.beads!.per, pictureOf(open).seats[1].beads.length)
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
    // This area is on the second limb: a page holds as many concepts as that limb's picture has places.
    const places = pictureOf(first).seats.length
    assert.ok(places < 8)
    assert.equal(first.parts!.pages, 2)
    assert.deepEqual(first.parts!.items.map((i) => i.node), concepts.slice(0, places))
    const second = scene(s, area, { [area]: 1 })
    assert.deepEqual(second.parts!.items.map((i) => [i.node, i.place]), concepts.slice(places).map((c, i) => [c, i]))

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
    // The last concept is on the second page of its area: selecting it turns to that page by itself.
    const last = concepts[concepts.length - 1]
    const seventh = scene(s, last)
    assert.equal(seventh.parts!.page, 1)
    assert.equal(seventh.open, last)
    // Turning the area back to its first page while that concept is selected does nothing: the selection is shown.
    assert.equal(scene(s, last, { 'topic:analysis': 0 }).parts!.page, 1)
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
        assert.ok(open.parts!.items.length <= pictureOf(open).seats.length)
      }
    }
    assert.equal(scene(fixture('empty'), null).limbs.total, 0)
  })
})

describe('each branch in the picture of its limb', () => {
  test('the five areas open in five different pictures; a sixth branch, on the next page, opens in its limb’s again', () => {
    const s = fixture('areas')
    const opened = partsOf(s, s.root).map((area) => pictureOf(scene(s, area)))
    assert.deepEqual(opened, course.limbs.map((l) => LIMB_PLATES[l.id]))
    assert.equal(new Set(opened.map((c) => c.plate && c.base)).size, 5)
    // By lecture it is the same: the picture is the limb's, whatever the course. The sixth lecture is on the first
    // limb of the second page.
    const thirty = fixture('lectures-thirty')
    const lectures = partsOf(thirty, thirty.root)
    lectures.forEach((lecture, k) => assert.equal(pictureOf(scene(thirty, lecture)), LIMB_PLATES[course.limbs[k % 5].id], lecture))
  })

  test('a limb without a picture of its own opens in the close-up kept for that, as every limb did before', () => {
    const bare = { ...course, limbs: course.limbs.map((l) => ({ ...l, close: undefined })) }
    const s = fixture('areas')
    for (const area of partsOf(s, s.root)) {
      const sc = plateScene(s, { selected: area, expanded: [area] }, {}, bare, general)
      assert.equal(sc.close, general)
      assert.equal(sc.parts!.per, general.seats.length)
    }
  })
})

describe('where a node is on the wood', () => {
  const s = fixture('areas')
  const skill = `skill:${eventSkillId()}`
  const concept = s.nodes[skill].parent!

  test('a skill is found on its own small medallion, on its concept’s, or on its area’s, by what is open', () => {
    const whole = whereShown(s, scene(s, null), skill, course)!
    assert.deepEqual([whole.stage, whole.node], ['course', 'topic:time'])
    assert.equal(whole.seat, course.limbs[1].anchor)
    assert.equal(whole.energy, course.limbs[1].energy)

    // In the close view of that area's limb.
    const close = LIMB_PLATES[course.limbs[1].id]
    const area = whereShown(s, scene(s, 'topic:time'), skill, course)!
    assert.deepEqual([area.stage, area.node], ['close', concept])
    assert.equal(area.seat, close.seats[1])

    const open = whereShown(s, scene(s, concept), skill, course)!
    assert.deepEqual([open.stage, open.node], ['close', skill])
    assert.equal(open.seat, close.seats[1].beads[3])
    assert.equal(open.energy, close.limbs.find((l) => l.id === close.seats[1].limb)!.energy)
  })

  test('nothing is found for a skill of a branch the close-up isn’t showing, or of a page that isn’t turned to', () => {
    assert.equal(whereShown(s, scene(s, 'topic:modeling'), skill, course), null)
    const thirty = fixture('lectures-thirty')
    const lecture = partsOf(thirty, thirty.root)[12]
    const its = thirty.nodes[lecture].children[0]
    assert.equal(whereShown(thirty, scene(thirty, null), its, course), null)
    assert.equal(whereShown(thirty, scene(thirty, null, { [thirty.root]: 2 }), its, course)!.node, lecture)
    assert.equal(whereShown(s, scene(s, null), 'skill:1', course), null)
  })
})

describe('where the golden thread flows', () => {
  test('in each limb that carries a part of the course on the page shown, and in no other', () => {
    const all = threadsOn(scene(fixture('areas'), null), course)
    assert.deepEqual(all.course, [0, 1, 1, 1, 1, 1, 0, 0])
    assert.deepEqual(all.close, [0, 0, 0, 0, 0, 0, 0, 0], 'no branch is open: the close-up carries nothing')
    // Four areas: the fifth limb has no thread until a fifth area takes it.
    const f = plateFixtures().find((x) => x.id === 'area-added')!
    const four = thematicStructure(academicFromDetail(f.before!.detail), f.before!.outline!)
    assert.deepEqual(threadsOn(scene(four, null), course).course, [0, 1, 1, 1, 1, 0, 0, 0])
    // The last page of thirty-two lectures holds two.
    const thirty = fixture('lectures-thirty')
    assert.deepEqual(threadsOn(scene(thirty, null, { [thirty.root]: 6 }), course).course, [0, 1, 1, 0, 0, 0, 0, 0])
  })

  test('in the close-up, in the limbs its parts sit on; and it is the same whatever has been confirmed', () => {
    const s = fixture('areas')
    // Three concepts in the picture of the second limb: the first and third on its great limb, the second on its fork.
    const time = scene(s, 'topic:time')
    assert.deepEqual(pictureOf(time).seats.slice(0, 3).map((seat) => seat.limb), ['main', 'up', 'main'])
    assert.deepEqual(threadsOn(time, course).close, [0, 1, 1, 0, 0, 0, 0, 0])
    // An area nothing of which is confirmed has the same thread as one nearly all confirmed: it is not a measure.
    // (Each in its own picture, where three parts take two limbs too.)
    assert.deepEqual(threadsOn(scene(s, 'topic:design'), course).close, threadsOn(time, course).close)
    // As many limbs as its parts sit on, and no other.
    const one = fixture('lectures-ten')
    const other = scene(one, OTHER_GROUP, {})
    const taken = new Set(other.parts!.items.map((i) => pictureOf(other).seats[i.place].limb))
    assert.deepEqual(threadsOn(other, course).close.reduce((a, b) => a + b, 0), taken.size)
  })
})

describe('the camera on the close-up', () => {
  // What covers the scene in a branch: the top bar, the inspector, the controls along the bottom and, standing on
  // them at the lower left, the panel that says where the student is.
  const view = (width: number, height: number, panel = true): View => ({ width, height, insets: { top: 80, bottom: 84 + 104, left: 26, right: panel ? 404 : 26 } })
  // The scene on a 14-inch screen with the sidebar open (280) and as a rail (76), in a browser's window on that screen,
  // on a 16-inch one, on a 1080p projector.
  const SCREENS: [number, number][] = [[1232, 982], [1436, 982], [1232, 870], [1448, 1117], [1640, 1080]]

  test('the picture always covers the scene, a little closer than covering it', () => {
    for (const [limb, close] of CLOSES)
      for (const [w, h] of [...SCREENS, [744, 640], [900, 1300], [2280, 1200]] as [number, number][])
        for (const panel of [true, false]) {
          const v = view(w, h, panel)
          const c = closeShot(close, v)
          const cover = Math.max(w / close.size.width, h / close.size.height)
          assert.ok(Math.abs(c.k / cover - CLOSE_PUSH) < 1e-9)
          const left = onScreen(c, v, { x: 0, y: 0 })
          const right = onScreen(c, v, { x: close.size.width, y: close.size.height })
          assert.ok(left.x <= 0.5 && left.y <= 0.5 && right.x >= w - 0.5 && right.y >= h - 0.5, `${limb} ${w}×${h}: no edge of the picture inside the scene`)
        }
  })

  test('with the inspector open, every medallion of a limb’s picture is clear of it, of the panel at the lower left and of the scene’s edges', () => {
    for (const [limb, close] of Object.entries(LIMB_PLATES))
      for (const [w, h] of SCREENS) {
        const v = view(w, h)
        const c = closeShot(close, v)
        assert.ok(closeFits(close, v), `${limb} ${w}×${h} shows every place at once`)
        // A picture can't be raised past its own bottom edge: where that stops the camera, a place may stand a few
        // pixels into the gap over the panel, never onto the panel itself (its top is 94 over the controls).
        const lowered = Math.max(0, onScreen(c, v, { x: 0, y: close.frame.y + close.frame.height }).y - (h - v.insets.bottom))
        assert.ok(lowered <= 8, `${limb} ${w}×${h}: at most a few pixels (${lowered.toFixed(1)})`)
        for (const seat of close.seats)
          for (const p of [seat, ...seat.beads]) {
            const at = onScreen(c, v, p)
            const r = (p.size * c.k) / 2
            assert.ok(at.x - r >= 8, `${limb} ${w}×${h}: clear of the left edge`)
            assert.ok(at.x + r <= w - v.insets.right, `${limb} ${w}×${h}: clear of the inspector (${Math.round(at.x + r)} > ${w - v.insets.right})`)
            assert.ok(at.y - r >= 64, `${limb} ${w}×${h}: under the top bar`)
            assert.ok(at.y + r <= h - 84 - 94, `${limb} ${w}×${h}: above the panel that says where the student is (${Math.round(at.y + r)} > ${h - 84 - 94})`)
          }
      }
  })

  test('where every seat fits beside the inspector it never moves, whatever is being looked at', () => {
    for (const [limb, close] of CLOSES)
      for (const [w, h] of SCREENS) {
        const v = view(w, h)
        if (!closeFits(close, v)) continue
        const rest = closeShot(close, v)
        for (const seat of close.seats) for (const p of [seat, ...seat.beads]) assert.deepEqual(closeShot(close, v, p), rest, `${limb} ${w}×${h}`)
      }
    // The close-up kept for a limb without a picture was made for a heading at the top; under the panel it still
    // shows all six of its places on the larger screens.
    assert.ok(closeFits(general, view(1448, 1117)) && closeFits(general, view(1640, 1080)))
  })

  test('in a window too small for them all, it shows the stretch around what is looked at, clear of the inspector and the edges', () => {
    // A small laptop; a window beside another; a tall narrow one; a wide, short one (there it is the height that is short).
    for (const [limb, close] of CLOSES)
      for (const [w, h] of [[744, 768], [920, 982], [700, 1100], [1232, 500]] as [number, number][]) {
        const v = view(w, h)
        assert.ok(!closeFits(close, v), `${limb} ${w}×${h} can't show every place`)
        for (const seat of close.seats)
          for (const p of [seat, ...seat.beads]) {
            const c = closeShot(close, v, p)
            const at = onScreen(c, v, p)
            const r = (p.size * c.k) / 2
            assert.ok(at.x - r >= v.insets.left - 1 && at.x + r <= w - v.insets.right + 1, `${limb} ${w}×${h}: beside the inspector (${Math.round(at.x - r)}…${Math.round(at.x + r)})`)
            // Under the top bar and above the panel: unless the picture is already as high as it goes (its bottom
            // edge at the scene's), which a short window can ask for; then it is as far up as the picture allows.
            const floor = onScreen(c, v, { x: 0, y: close.size.height }).y
            assert.ok(at.y - r >= v.insets.top - 1, `${limb} ${w}×${h}: under the top bar (${Math.round(at.y - r)})`)
            assert.ok(at.y + r <= h - v.insets.bottom + 1 || floor <= h + 0.5, `${limb} ${w}×${h}: above the panel (${Math.round(at.y + r)})`)
            // The picture is no smaller for it, and still covers the scene.
            assert.equal(c.k, closeShot(close, v).k)
            const a = onScreen(c, v, { x: 0, y: 0 })
            const b = onScreen(c, v, { x: close.size.width, y: close.size.height })
            assert.ok(a.x <= 0.5 && a.y <= 0.5 && b.x >= w - 0.5 && b.y >= h - 0.5, `${limb} ${w}×${h}: no edge of the picture inside the scene`)
          }
        // It goes no further than it must: looking at the outermost seats, the seats' own edge is at the edge of what is free.
        const first = [...close.seats].sort((p, q) => p.x - q.x)[0]
        const last = [...close.seats].sort((p, q) => q.x - p.x)[0]
        if (close.frame.width * closeShot(close, v).k > w - v.insets.left - v.insets.right) {
          assert.ok(Math.abs(onScreen(closeShot(close, v, first), v, { x: close.frame.x, y: 0 }).x - v.insets.left) < 1, `${limb} ${w}×${h}`)
          assert.ok(Math.abs(onScreen(closeShot(close, v, last), v, { x: close.frame.x + close.frame.width, y: 0 }).x - (w - v.insets.right)) < 1, `${limb} ${w}×${h}`)
        }
      }
  })

  test('what it looks at: the part the keyboard is on; else the open part and its skills, as one; else the selected part; else the branch’s first', () => {
    const s = fixture('areas')
    const area = partsOf(s, s.root)[1]
    const [first, second] = partsOf(s, area)
    const skills = partsOf(s, second)
    const seat = (sc: PlateScene, id: string) => pictureOf(sc).seats[sc.parts!.items.find((i) => i.node === id)!.place]
    // A branch just opened: where it begins, its first part.
    const fresh = scene(s, area)
    assert.deepEqual(closeFocus(fresh, null, area), { x: seat(fresh, first).x, y: seat(fresh, first).y })
    // A concept open: it and the skills beside it, together. The same whichever of them is selected or has the keyboard.
    const open = scene(s, second)
    const group = closeFocus(open, null, second)!
    const xs = [seat(open, second), ...open.beads!.items.map((i) => seat(open, second).beads[i.place])].map((p) => p.x)
    assert.ok(group.x > Math.min(...xs) && group.x < Math.max(...xs), 'between the concept and its furthest skill')
    assert.deepEqual(closeFocus(scene(s, skills[0]), null, skills[0]), group)
    assert.deepEqual(closeFocus(scene(s, skills[1]), skills[1], skills[1]), group)
    assert.deepEqual(closeFocus(open, second, second), group)
    // The keyboard on another concept: that one, so that what has the focus is never under the inspector.
    assert.deepEqual(closeFocus(open, first, second), { x: seat(open, first).x, y: seat(open, first).y })
    // What isn't on the wood now (the keyboard on a medallion of the whole tree, or elsewhere) doesn't move it.
    assert.deepEqual(closeFocus(open, area, second), group)
    assert.deepEqual(closeFocus(open, 'lecture:nowhere', second), group)
    // By lectures a branch's parts are its skills: the one selected.
    const byLecture = fixture('lectures')
    const lecture = partsOf(byLecture, byLecture.root)[2]
    const skill = partsOf(byLecture, lecture)[1]
    const on = scene(byLecture, skill)
    assert.deepEqual(closeFocus(on, null, skill), { x: seat(on, skill).x, y: seat(on, skill).y })
    // The whole tree has no close-up to aim.
    assert.equal(closeFocus(scene(s, null), null, null), null)
  })

  test('it arrives by growing from just covering the scene, about a point that keeps every edge of the picture outside', () => {
    for (const [limb, close] of CLOSES)
      for (const [w, h] of [...SCREENS, [744, 640], [900, 1300], [2280, 1200]] as [number, number][])
        for (const panel of [true, false]) {
          const v = view(w, h, panel)
          const rest = closeShot(close, v)
          const o = coverOrigin(rest, v, close.size)
          assert.ok(o.x >= 0 && o.x <= 1 && o.y >= 0 && o.y <= 1)
          // Shrunk about that point to where it starts from (1 / CLOSE_PUSH), the picture still covers the scene.
          const s = 1 / CLOSE_PUSH
          const shrunk = (p: { x: number; y: number }) => ({ x: o.x * w + (p.x - o.x * w) * s, y: o.y * h + (p.y - o.y * h) * s })
          const a = shrunk(onScreen(rest, v, { x: 0, y: 0 }))
          const b = shrunk(onScreen(rest, v, { x: close.size.width, y: close.size.height }))
          assert.ok(a.x <= 0.5 && a.y <= 0.5 && b.x >= w - 0.5 && b.y >= h - 0.5, `${limb} ${w}×${h}: covered from its first frame`)
        }
  })

  test('the name of the part that is open covers none of the skills beside it, and stays clear of the inspector', () => {
    // In every limb's own picture. (The close-up kept for a limb without one was laid out for a heading at the top
    // of the scene: with the panel at the lower left, the name of its last place finds no clear spot on a 14-inch
    // screen and stands over one of its skills. No limb opens in it today.)
    for (const [limb, close] of Object.entries(LIMB_PLATES))
      for (const [w, h] of SCREENS) {
        const v = view(w, h)
        const c = closeShot(close, v)
        for (const [i, seat] of close.seats.entries()) {
          // Above or below it the name may stand to one side, where a limb that climbs leaves room.
          const { side, shift } = openNamePlace(seat, seat.beads, c, v)
          assert.equal(openNameSide(seat, seat.beads, c, v), side)
          const at = onScreen(c, v, seat)
          const half = (seat.size * c.k) / 2
          const mid = at.x + shift
          assert.ok(Math.abs(shift) <= 84 + Math.abs(nameShift(seat, 'above', c, v)), `${limb} ${w}×${h}, place ${i}: still over its own medallion`)
          const box =
            side === 'above'
              ? { x: mid - 89, y: at.y - half - 53, width: 178, height: 46 }
              : side === 'below'
                ? { x: mid - 89, y: at.y + half + 7, width: 178, height: 46 }
                : side === 'right'
                  ? { x: at.x + half - 13, y: at.y - 23, width: 178, height: 46 }
                  : { x: at.x - half - 165, y: at.y - 23, width: 178, height: 46 }
          assert.ok(box.x + box.width <= w - v.insets.right, `${limb} ${w}×${h}, place ${i}: its name is clear of the inspector at its ${side}`)
          for (const b of seat.beads) {
            const p = onScreen(c, v, b)
            const nx = Math.min(Math.max(p.x, box.x), box.x + box.width)
            const ny = Math.min(Math.max(p.y, box.y), box.y + box.height)
            assert.ok(Math.hypot(p.x - nx, p.y - ny) > (b.size * c.k) / 2, `${limb} ${w}×${h}, place ${i}: its name at its ${side} covers no skill`)
          }
        }
      }
  })

  test('a name goes at its seat’s right where there is room, and above or below it where the inspector leaves none', () => {
    for (const [limb, close] of CLOSES) {
      const narrow = view(1232, 982)
      const wide = view(2280, 1200)
      const far = close.seats.reduce((a, b) => (b.x > a.x ? b : a))
      const near = close.seats.reduce((a, b) => (b.x < a.x ? b : a))
      assert.equal(nameSide(near, closeShot(close, narrow), narrow), 'right', limb)
      assert.equal(nameSide(far, closeShot(close, narrow), narrow), far.fallback, limb)
      assert.equal(nameSide(far, closeShot(close, wide), wide), 'right', limb)
      // Below it, its name is moved sideways until it ends where the inspector begins.
      const shifted = nameShift(far, far.fallback, closeShot(close, narrow), narrow)
      assert.ok(shifted <= 0, limb)
      assert.ok(onScreen(closeShot(close, narrow), narrow, far).x + shifted + 89 <= 1232 - narrow.insets.right, limb)
      assert.equal(nameShift(near, 'right', closeShot(close, narrow), narrow), 0, limb)
    }
    // A place with no other side to fall back to keeps its own.
    const narrow = view(1232, 982)
    assert.equal(nameSide(course.limbs[0].anchor, closeShot(general, narrow), narrow), course.limbs[0].anchor.label)
  })
})
