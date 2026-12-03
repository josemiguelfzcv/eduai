import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { academicFromDetail } from '../app/lib/knowledge-tree/academic'
import { visibleCentre, type View } from '../app/lib/knowledge-tree/camera'
import { syntheticDetail } from '../app/lib/knowledge-tree/fixtures'
import {
  clampToPlate,
  inscribe,
  limbShot,
  matrix3d,
  OLIVE_PLATE,
  pastRightEdge,
  placeOnPlate,
  plateOverview,
  plateTransform,
  pushIn,
  quadMatrix,
  seatOf,
  throughQuad,
  type PlateSeat,
} from '../app/lib/knowledge-tree/plate'
import { plateFixtures } from '../app/lib/knowledge-tree/plate-fixtures'
import { academicRelations } from '../app/lib/knowledge-tree/relations'
import { lectureStructure, OTHER_GROUP } from '../app/lib/knowledge-tree/structure'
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
  test('its branches take the limbs in the order they joined, and keep them when another joins', () => {
    const four = placeOnPlate(areas('area-added', true).structure, plate)
    const five = placeOnPlate(areas('area-added').structure, plate)
    assert.equal(four.limbs.length, 4)
    assert.equal(five.limbs.length, 5)
    assert.deepEqual(five.limbs.slice(0, 4).map((l) => [l.limb.id, l.node]), four.limbs.map((l) => [l.limb.id, l.node]))
    assert.deepEqual(five.limbs.map((l) => l.limb.id), plate.limbs.map((l) => l.id))
    assert.deepEqual(five.unplaced, [])
    // Each area's first three concepts are on the three places of its limb, in order; a fourth is counted.
    for (const l of five.limbs) {
      assert.equal(l.slots.length, 3)
      assert.equal(l.slots.length + l.more, areas('area-added').structure.nodes[l.node].children.length)
      assert.deepEqual(l.slots.map((s) => s.seat), l.limb.slots)
    }
  })

  test('what the picture has no wood for is counted, never dropped or squeezed in', () => {
    const { structure } = lectures(syntheticDetail({ lectures: 10, assignment: true }))
    const p = placeOnPlate(structure, plate)
    assert.equal(p.limbs.length, 5)
    // Ten lectures and the group of other ideas: six branches have no limb.
    assert.equal(p.unplaced.length, 6)
    assert.ok(p.unplaced.includes(OTHER_GROUP), 'the lectures come first; the other ideas wait with the rest')
    assert.deepEqual(p.limbs.map((l) => l.node), ['lecture:700000', 'lecture:700001', 'lecture:700002', 'lecture:700003', 'lecture:700004'])
    for (const l of p.limbs) assert.equal(l.slots.length + l.more, structure.nodes[l.node].children.length)
    assert.equal(placeOnPlate(lectures(syntheticDetail({ lectures: 0 })).structure, plate).limbs.length, 0)
  })

  test('a skill is found on the medallion that holds it: its concept’s while the area is open, the area’s otherwise', () => {
    const { structure, outline } = areas()
    const p = placeOnPlate(structure, plate)
    const skill = `skill:${outline[1].concepts[1].skills[0]}`
    const closed = seatOf(structure, p, skill, null)
    assert.equal(closed?.node, 'topic:time')
    assert.equal(closed?.seat, p.limbs[1].limb.anchor)
    const open = seatOf(structure, p, skill, 'topic:time')
    assert.equal(open?.node, `concept:${outline[1].concepts[1].id}`)
    assert.equal(open?.seat, p.limbs[1].limb.slots[1])
    // Another area open: still the area's own medallion.
    assert.equal(seatOf(structure, p, skill, 'topic:modeling')?.node, 'topic:time')
    assert.equal(seatOf(structure, p, 'skill:1', null), null)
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
