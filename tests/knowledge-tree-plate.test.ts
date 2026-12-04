import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { academicFromDetail } from '../app/lib/knowledge-tree/academic'
import { visibleCentre, type View } from '../app/lib/knowledge-tree/camera'
import { syntheticDetail } from '../app/lib/knowledge-tree/fixtures'
import {
  BRANCH_PLATE,
  clampToPlate,
  inscribe,
  limbShot,
  matrix3d,
  OLIVE_PLATE,
  pastRightEdge,
  plateFraming,
  plateOverview,
  plateScene,
  plateTransform,
  pushIn,
  quadMatrix,
  throughQuad,
  type PlateSeat,
} from '../app/lib/knowledge-tree/plate'
import { plateFixtures } from '../app/lib/knowledge-tree/plate-fixtures'
import { academicRelations } from '../app/lib/knowledge-tree/relations'
import { lectureStructure, OTHER_GROUP, type TreeStructure } from '../app/lib/knowledge-tree/structure'
import { thematicStructure } from '../app/lib/knowledge-tree/thematic'
import type { CourseDetail } from '../app/lib/academy'

// The Tree of Knowledge on the approved picture (a development prototype): what was measured on the picture is
// sound, a course takes its limbs in a stable order, the camera never shows past the picture's edge where it can be
// seen, and the course's name lands on the pedestal's face.

const ROOT = join(import.meta.dirname, '..')
const plate = OLIVE_PLATE
const { width: W, height: H } = plate.size
const file = (name: string) => join(ROOT, 'public', plate.base, name)

const lectures = (detail: CourseDetail) => {
  const course = academicFromDetail(detail)
  return { course, structure: lectureStructure(course, academicRelations(course)) }
}
const areas = (id = 'areas', before = false) => {
  const f = plateFixtures().find((x) => x.id === id)!
  const stage = before && f.before ? f.before : f
  const course = academicFromDetail(stage.detail)
  return { course, structure: thematicStructure(course, stage.outline!), outline: stage.outline!, detail: stage.detail }
}
const view = (width: number, height: number, panel = false): View => ({ width, height, insets: { top: 104, bottom: 84, left: 26, right: panel ? 404 : 26 } })
const VIEWS: [number, number][] = [[744, 640], [1000, 720], [1190, 860], [1640, 1080], [2280, 1200], [900, 1300]]

describe('the picture as it was measured', () => {
  test('its files are there, and none is heavy', () => {
    const files = [plate.plate, plate.maps, plate.occlusion, plate.surface, plate.light, plate.trunk.energy!.src, ...plate.limbs.map((l) => l.energy!.src)]
    let total = 0
    for (const f of files) {
      assert.ok(existsSync(file(f)), f)
      total += statSync(file(f)).size
    }
    assert.ok(statSync(file(plate.plate)).size < 700_000, 'the picture itself stays under 700 KB')
    assert.ok(total < 1_500_000, `everything the scene loads stays under 1.5 MB (${total})`)
  })

  test('five limbs, each with a medallion and three places along it, all on the picture', () => {
    assert.equal(plate.limbs.length, 5)
    assert.equal(new Set(plate.limbs.map((l) => l.id)).size, 5)
    const seats: PlateSeat[] = []
    for (const l of plate.limbs) {
      assert.equal(l.slots.length, 3, l.id)
      seats.push(l.anchor, ...l.slots)
      assert.ok(l.anchor.size >= 50 && l.anchor.size <= 84, `${l.id}: its own medallion reads from afar`)
      for (const s of l.slots) assert.ok(s.size < l.anchor.size, `${l.id}: the parts are smaller than the limb's own medallion`)
      assert.ok(l.energy && l.energy.x >= 0 && l.energy.y >= 0 && l.energy.x + l.energy.width <= W && l.energy.y + l.energy.height <= H, `${l.id}: its light is inside the picture`)
    }
    for (const s of seats) {
      assert.ok(s.x > s.size / 2 && s.x < W - s.size / 2 && s.y > s.size / 2 && s.y < H - s.size / 2, 'whole on the picture')
      assert.ok(s.depth > plate.depth.far && s.depth < plate.depth.near, 'on the tree: nearer than the courtyard, farther than the leaves by the lens')
      assert.ok(Math.abs(Math.hypot(...s.light) - 1) < 0.01, 'its light has a direction')
      assert.ok(Math.abs(s.rx) <= 18 && Math.abs(s.ry) <= 18, 'it lies nearly flat to the viewer: the limbs are seen from the front')
      assert.ok(s.lit > 0.1 && s.lit < 0.7)
      assert.ok(s.hidden >= 0 && s.hidden < 0.6)
      assert.ok(['below', 'above', 'left', 'right'].includes(s.label))
      assert.match(s.route, /^M\d+ \d+( L\d+ \d+)+$/)
      assert.ok(s.routeLength > 200, 'the light comes all the way up from the roots')
    }
    // No two medallions that can show together sit on each other.
    for (const l of plate.limbs) {
      const together = [l.anchor, ...l.slots]
      for (let i = 0; i < together.length; i++)
        for (let j = i + 1; j < together.length; j++)
          assert.ok(Math.hypot(together[i].x - together[j].x, together[i].y - together[j].y) > (together[i].size + together[j].size) / 2, `${l.id}: ${i} and ${j} don't overlap`)
    }
    for (let i = 0; i < plate.limbs.length; i++)
      for (let j = i + 1; j < plate.limbs.length; j++) {
        const a = plate.limbs[i].anchor
        const b = plate.limbs[j].anchor
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 150, 'the limbs’ own medallions stand well apart')
      }
  })

  test('every route of the light starts at the roots and ends at its medallion', () => {
    for (const l of plate.limbs)
      for (const s of [l.anchor, ...l.slots]) {
        const points = [...s.route.matchAll(/(\d+) (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])])
        const [first, last] = [points[0], points[points.length - 1]]
        assert.ok(first[1] > 600, `${l.id}: it starts low on the trunk (y ${first[1]})`)
        assert.ok(Math.hypot(last[0] - s.x, last[1] - s.y) < 12, `${l.id}: it ends at the medallion`)
      }
  })

  test('at least one place is partly behind foliage, so the picture’s own leaves cover a medallion', () => {
    const hidden = plate.limbs.flatMap((l) => l.slots).filter((s) => s.hidden > 0.15)
    assert.ok(hidden.length >= 1)
    // The limbs' own medallions are never covered.
    for (const l of plate.limbs) assert.ok(l.anchor.hidden < 0.02, l.id)
  })
})

describe('a course on the picture', () => {
  const whole = (structure: TreeStructure, page = 0) => plateScene(structure, { selected: null, expanded: [] }, { [structure.root]: page }, plate, BRANCH_PLATE).limbs

  test('its branches take the limbs in the order they joined, and keep them when another joins', () => {
    const four = whole(areas('area-added', true).structure)
    const five = whole(areas('area-added').structure)
    assert.equal(four.items.length, 4)
    assert.equal(five.items.length, 5)
    assert.deepEqual(five.items.slice(0, 4), four.items)
    assert.deepEqual(five.items.map((i) => plate.limbs[i.place].id), plate.limbs.map((l) => l.id))
    assert.equal(five.pages, 1)
  })

  test('what one page of the tree has no limb for is on the next, never dropped or squeezed in', () => {
    const { structure } = lectures(syntheticDetail({ lectures: 10, assignment: true }))
    const first = whole(structure)
    // Ten lectures and the group of other ideas: three pages of five limbs.
    assert.equal(first.total, 11)
    assert.equal(first.pages, 3)
    assert.deepEqual(first.items.map((i) => i.node), ['lecture:700000', 'lecture:700001', 'lecture:700002', 'lecture:700003', 'lecture:700004'])
    const every = [0, 1, 2].flatMap((p) => whole(structure, p).items.map((i) => i.node))
    assert.equal(new Set(every).size, 11)
    assert.equal(every[every.length - 1], OTHER_GROUP, 'the lectures come first; the other ideas after them')
    for (const p of [0, 1, 2]) assert.ok(whole(structure, p).items.length <= plate.limbs.length)
    assert.equal(whole(lectures(syntheticDetail({ lectures: 0 })).structure).items.length, 0)
  })
})

describe('the camera on the picture', () => {
  /** The picture covers the scene; `past`: how far its right edge may come in (under the inspector). */
  const covers = (cam: { x: number; y: number; k: number }, v: View, past = 0) => {
    const left = v.width / 2 - cam.x * cam.k
    const top = v.height / 2 - cam.y * cam.k
    return left <= 0.5 && top <= 0.5 && left + W * cam.k >= v.width - past - 0.5 && top + H * cam.k >= v.height - 0.5
  }

  test('the whole picture always covers the scene, whatever the window', () => {
    for (const [w, h] of VIEWS) {
      const v = view(w, h)
      const cam = plateOverview(plate.size, v)
      assert.ok(covers(cam, v), `${w}×${h}`)
      // As small as it can be while covering: nothing is cut that needn't be.
      assert.ok(Math.abs(cam.k - Math.max(w / W, h / H)) < 1e-9)
      assert.match(plateTransform(cam, v), /^translate3d\(-?[\d.]+px, -?[\d.]+px, 0\) scale\([\d.]+\)$/)
    }
  })

  test('on a limb it comes closer and holds every medallion of the limb clear of the inspector', () => {
    for (const [w, h] of VIEWS.slice(1, 5)) {
      const v = view(w, h, true)
      const over = plateOverview(plate.size, v)
      for (const l of plate.limbs) {
        const cam = limbShot(l, plate.size, v, over.k)
        // The picture covers everything the inspector doesn't: its right edge may only come in under the inspector.
        assert.ok(covers(cam, v, pastRightEdge(v)), `${l.id} ${w}×${h}`)
        assert.ok(pastRightEdge(v) < v.insets.right, 'never as far as the inspector’s own edge')
        assert.ok(cam.k >= over.k * 1.2 && cam.k <= over.k * 1.86, `${l.id}: closer, and no closer than the picture can bear`)
        for (const s of [l.anchor, ...l.slots]) {
          const x = (s.x - cam.x) * cam.k + w / 2
          const y = (s.y - cam.y) * cam.k + h / 2
          const r = (s.size / 2) * cam.k
          assert.ok(x - r > 0 && x + r < w - v.insets.right + 22 && y - r > -r && y + r < h, `${l.id} ${w}×${h}: a medallion at ${x.toFixed(0)},${y.toFixed(0)}`)
        }
      }
    }
    // With nothing covering the scene, the picture's edge never comes in.
    assert.equal(pastRightEdge(view(1190, 860)), 0)
  })

  test('a camera asked for past the edge is brought back; pushing in is counted from 0 to 1', () => {
    const v = view(1190, 860)
    const c = clampToPlate({ x: -500, y: 5000, k: 0.1 }, plate.size, v)
    assert.ok(covers(c, v))
    assert.equal(pushIn(1, 1), 0)
    assert.equal(pushIn(1.25, 1), 0.5)
    assert.equal(pushIn(3, 1), 1)
    assert.equal(pushIn(0.5, 1), 0)
    assert.ok(visibleCentre(view(1190, 860, true)).x < 1190 / 2)
  })

  test('an experiment of the gallery: framed looser, the picture stands on the scene’s bottom edge, and what it leaves above is said', () => {
    // The scene beside the open sidebar on a 14-inch screen: taller than the picture's own shape, as every scene there is.
    const v = view(1232, 982)
    const over = plateOverview(plate.size, v)
    // Nothing asked: the overview itself. It is already the smallest the picture covers the scene at.
    const whole = plateFraming(plate.size, v, 1)
    assert.deepEqual(whole.camera, over)
    assert.deepEqual([whole.reached, whole.short, whole.upright], [1, 0, 1])
    assert.ok(Math.abs(whole.across - v.width / over.k / W) < 1e-9 && whole.across < 0.72, 'beside the sidebar, less than three quarters of its width is in sight')
    for (const level of [0.9, 0.85, 0.8]) {
      const f = plateFraming(plate.size, v, level)
      assert.ok(Math.abs(f.camera.k - over.k * level) < 1e-9 && Math.abs(f.reached - level) < 1e-9, `${level}: drawn at that size against the overview`)
      const left = v.width / 2 - f.camera.x * f.camera.k
      const top = v.height / 2 - f.camera.y * f.camera.k
      // Its sides are still outside the scene; its bottom edge is the scene's, where the pedestal is; it stops short above.
      assert.ok(left <= 0.5 && left + W * f.camera.k >= v.width - 0.5, `${level}: the scene's whole width has picture`)
      assert.ok(Math.abs(top + H * f.camera.k - v.height) < 1e-6, `${level}: it stands on the scene's bottom edge`)
      assert.ok(Math.abs(top - f.short) < 1e-6 && Math.abs(f.short - (1 - level) * v.height) < 1e-6, `${level}: ${f.short.toFixed(0)} px of the scene above it have no picture`)
      // The same part of the tree stays in the middle, and more of the picture's width comes into sight.
      assert.ok(Math.abs(f.camera.x - over.x) < 1e-9)
      assert.ok(f.across > whole.across && Math.abs(f.across - whole.across / level) < 1e-9)
    }
    // It is never drawn narrower than the scene. Without the sidebar the same window is wider: 80% stops where the
    // picture's whole width is in sight.
    const wide = view(1512, 982)
    const stopped = plateFraming(plate.size, wide, 0.8)
    assert.ok(Math.abs(stopped.camera.k - wide.width / W) < 1e-9 && stopped.across === 1)
    assert.ok(stopped.reached > 0.86 && stopped.reached < 0.87, 'about 87% there, not the 80% asked')
    assert.ok(Math.abs(stopped.camera.x - W / 2) < 1e-6)
    // In a scene of the picture's own shape, or wider, nothing under 1 is reached at all.
    for (const [w, h] of [[1672, 941], [1920, 1000], [2400, 1000]] as [number, number][]) {
      const f = plateFraming(plate.size, view(w, h), 0.8)
      assert.deepEqual([f.reached, f.short, f.across], [1, 0, 1], `${w}×${h}`)
      assert.deepEqual(f.camera, plateOverview(plate.size, view(w, h)))
      // There it is the picture's height that is cut, not its width.
      assert.ok(w / h > W / H + 0.01 ? f.upright < 1 : f.upright > 0.999, `${w}×${h}`)
    }
    // What is asked is held between half and the whole: an absurd level can't turn the picture inside out.
    assert.ok(Math.abs(plateFraming(plate.size, v, 0.01).reached - v.width / W / over.k) < 1e-9, 'no smaller than the picture as wide as the scene')
    assert.equal(plateFraming(plate.size, v, 3).reached, 1)
  })
})

describe('the course’s name on the pedestal', () => {
  const { quad, box } = plate.pedestal
  const m = quadMatrix(quad, box)

  test('the band lies on the pedestal’s face, between its laurels, wider and taller where the stone is nearer', () => {
    const [tl, tr, br, bl] = quad
    assert.ok(tl[0] === bl[0] && tr[0] === br[0] && tl[0] < tr[0])
    assert.ok(tl[1] > 780 && bl[1] < H, 'on the face, under the cornice and over the base')
    assert.ok(br[1] - tr[1] > bl[1] - tl[1], 'taller at the right, where the face is nearer')
    assert.ok(tr[1] < tl[1] && br[1] < bl[1], 'its lines climb to the right, as the cornice does')
  })

  test('the matrix lays the box’s corners on the band’s corners, and its middle inside it', () => {
    const corners = [{ x: 0, y: 0 }, { x: box.width, y: 0 }, { x: box.width, y: box.height }, { x: 0, y: box.height }]
    corners.forEach((c, i) => {
      const p = throughQuad(m, c)
      assert.ok(Math.abs(p.x - quad[i][0]) < 1e-6 && Math.abs(p.y - quad[i][1]) < 1e-6, `corner ${i}`)
    })
    const mid = throughQuad(m, { x: box.width / 2, y: box.height / 2 })
    assert.ok(mid.x > quad[0][0] && mid.x < quad[1][0] && mid.y > quad[1][1] && mid.y < quad[3][1])
    // Perspective: the box's middle falls left of the band's middle (the far half is drawn smaller).
    assert.ok(mid.x < (quad[0][0] + quad[1][0]) / 2)
    assert.match(matrix3d(m), /^matrix3d\((-?[\d.e-]+,){15}-?[\d.e-]+\)$/)
  })

  test('any name is carved in capitals and fits the band: one line when it reads, two when it is long', () => {
    const short = inscribe('Responsible AI', box)
    assert.deepEqual(short.lines, ['RESPONSIBLE AI'])
    const long = inscribe('Introduction to Computational Neuroscience and Machine Learning', box)
    assert.equal(long.lines.length, 2)
    assert.equal(long.lines.join(' '), 'INTRODUCTION TO COMPUTATIONAL NEUROSCIENCE AND MACHINE LEARNING')
    assert.ok(Math.abs(long.lines[0].length - long.lines[1].length) < 12, 'split near its middle')
    for (const name of ['Responsible AI', 'Synthetic Control Systems', 'A', '', 'Organic Chemistry II: Mechanisms', long.lines.join(' '), 'Supercalifragilisticexpialidocious']) {
      const c = inscribe(name, box)
      const widest = Math.max(...c.lines.map((l) => l.length)) * (0.66 + c.spacing) * c.size
      assert.ok(widest <= box.width, `${name}: ${widest.toFixed(0)} of ${box.width}`)
      assert.ok(c.lines.length * c.size * 1.12 <= box.height, `${name}: as tall as the band at most`)
      assert.ok(c.size > 0)
    }
  })
})
