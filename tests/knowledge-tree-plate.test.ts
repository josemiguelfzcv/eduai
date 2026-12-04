import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { academicFromDetail } from '../app/lib/knowledge-tree/academic'
import { visibleCentre, type View } from '../app/lib/knowledge-tree/camera'
import { syntheticDetail } from '../app/lib/knowledge-tree/fixtures'
import {
  BRANCH_PLATE,
  clampToPlate,
  closeOf,
  inscribe,
  inscriptionReach,
  LIMB_PLATES,
  limbMedallion,
  limbShot,
  matrix3d,
  OLIVE_PLATE,
  pastRightEdge,
  plateKeep,
  plateOverview,
  plateScene,
  plateTransform,
  pushIn,
  quadMatrix,
  standsOver,
  throughQuad,
} from '../app/lib/knowledge-tree/plate'
import { plateFixtures } from '../app/lib/knowledge-tree/plate-fixtures'
import { academicRelations } from '../app/lib/knowledge-tree/relations'
import { lectureStructure, OTHER_GROUP, type TreeStructure } from '../app/lib/knowledge-tree/structure'
import { thematicStructure } from '../app/lib/knowledge-tree/thematic'
import type { CourseDetail } from '../app/lib/academy'

// The Tree of Knowledge on the approved overview: the picture is the delivered file, its five medallions are where
// they were approved, what was measured on it is sound, a course takes its limbs in a stable order, the camera never
// shows past the picture's edge and keeps its framing beside the menu, and the course's name lands on the pedestal.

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
const view = (width: number, height: number, panel = false, lead = 0): View => ({ width, height, lead, insets: { top: 80, bottom: 84, left: 26, right: panel ? 404 : 26 } })
const VIEWS: [number, number][] = [[744, 640], [1000, 720], [1190, 860], [1640, 1080], [2280, 1200], [900, 1300]]

// Where each limb's medallion was approved (the kit's branches.json, in the picture's 1672 × 941 pixels), by the limb
// the kit's area is on.
const APPROVED: Record<string, [number, number]> = { crown: [870, 176], 'east-high': [1136, 207], west: [613, 300], east: [1322, 283], 'west-low': [742, 428] }

describe('the picture as it was approved and measured', () => {
  test('the picture the scene shows is the delivered file itself, and what it loads with it is not heavy', () => {
    const picture = readFileSync(file(plate.plate))
    // tree-overview.webp of the approved kit (2026-12-04), byte for byte.
    assert.equal(picture.length, 744_178)
    assert.equal(createHash('sha256').update(picture).digest('hex'), '70a147211966356ae1e0b5341a18e3021857b891178bb3cd631919e77ff5084f')
    assert.deepEqual(plate.size, { width: 1672, height: 941 })
    assert.equal(plate.id, 'lyceum-olive-v2')
    const files = [plate.plate, plate.maps, plate.occlusion, plate.surface, plate.light, plate.trunk.energy!.src, ...plate.limbs.map((l) => l.energy!.src)]
    let total = 0
    for (const f of files) {
      assert.ok(existsSync(file(f)), f)
      total += statSync(file(f)).size
    }
    assert.ok(total < 1_500_000, `everything the scene loads stays under 1.5 MB (${total})`)
  })

  test('five limbs, each with its medallion where it was approved, and a close view of its own', () => {
    assert.deepEqual(plate.limbs.map((l) => l.id), ['crown', 'east-high', 'west', 'east', 'west-low'])
    for (const l of plate.limbs) {
      const s = l.anchor
      assert.deepEqual([s.x, s.y], APPROVED[l.id], `${l.id}: kept to the pixel`)
      assert.equal(s.size, 90, `${l.id}: the approved disc, 5.4% of the picture's width`)
      assert.equal(l.slots.length, 0, `${l.id}: the approved picture has no smaller places on the whole tree`)
      assert.ok(l.energy && l.energy.x >= 0 && l.energy.y >= 0 && l.energy.x + l.energy.width <= W && l.energy.y + l.energy.height <= H, `${l.id}: its light is inside the picture`)
      assert.ok(s.x > s.size / 2 && s.x < W - s.size / 2 && s.y > s.size / 2 && s.y < H - s.size / 2, 'whole on the picture')
      assert.ok(s.depth > plate.depth.far && s.depth < plate.depth.near, 'on the tree: nearer than the courtyard, farther than the leaves by the lens')
      assert.ok(Math.abs(Math.hypot(...s.light) - 1) < 0.01, 'its light has a direction')
      assert.ok(Math.abs(s.rx) <= 18 && Math.abs(s.ry) <= 18, 'it lies nearly flat to the viewer: the limbs are seen from the front')
      assert.ok(s.lit > 0.1 && s.lit < 0.7)
      assert.ok(s.hidden < 0.02, `${l.id}: no leaf of the picture hangs in front of it`)
      assert.match(s.route, /^M\d+ \d+( L\d+ \d+)+$/)
      assert.ok(s.routeLength > 200, 'the light comes all the way up from the roots')
      // What a camera holds to go to it: the medallion and the wood on either side.
      assert.ok(l.frame.x <= s.x && l.frame.x + l.frame.width >= s.x && l.frame.y <= s.y && l.frame.y + l.frame.height >= s.y, `${l.id}: its frame holds its medallion`)
      // Its own close view: the picture a branch that takes this limb opens in.
      assert.equal(l.close, LIMB_PLATES[l.id])
      assert.equal(closeOf(l, BRANCH_PLATE), LIMB_PLATES[l.id])
    }
    assert.equal(new Set(plate.limbs.map((l) => l.close!.id)).size, 5, 'five different pictures')
    // A limb without one opens in the close-up kept for that.
    assert.equal(closeOf({}, BRANCH_PLATE), BRANCH_PLATE)
    assert.equal(closeOf(null, BRANCH_PLATE), BRANCH_PLATE)
    for (let i = 0; i < plate.limbs.length; i++)
      for (let j = i + 1; j < plate.limbs.length; j++) {
        const a = plate.limbs[i].anchor
        const b = plate.limbs[j].anchor
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 150, 'the limbs’ own medallions stand well apart')
      }
  })

  test('every route of the light starts at the roots and ends under its medallion', () => {
    for (const l of plate.limbs) {
      const s = l.anchor
      const points = [...s.route.matchAll(/(\d+) (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])])
      const [first, last] = [points[0], points[points.length - 1]]
      assert.ok(first[1] > 560, `${l.id}: it starts low on the trunk (y ${first[1]})`)
      // A medallion sits where it was approved, which is not always the middle of its limb: the light, which keeps
      // to the wood, arrives under its disc.
      assert.ok(Math.hypot(last[0] - s.x, last[1] - s.y) < s.size / 2, `${l.id}: it ends under the medallion`)
    }
  })

  test('the approved medallion keeps its measure: 5.4% of the picture’s width, between 52 and 90 pixels on screen', () => {
    // Drawn at its own size, the disc is the 90 pixels it was measured at and its letters 18.
    assert.deepEqual(limbMedallion(plate.size, 1), { disc: 90, letters: 18 })
    // Drawn larger, both stop growing on screen; drawn small, neither falls under what still reads.
    for (const k of [0.4, 0.55, 0.8, 0.95, 1, 1.2, 1.6]) {
      const m = limbMedallion(plate.size, k)
      const disc = m.disc * k
      const letters = m.letters * k
      assert.ok(disc >= 52 - 1e-9 && disc <= 90 + 1e-9, `${k}: ${disc}`)
      assert.ok(letters >= 13 - 1e-9 && letters <= 18 + 1e-9, `${k}: ${letters}`)
    }
    const mid = limbMedallion(plate.size, 0.8)
    assert.ok(Math.abs(mid.disc * 0.8 - 0.054 * W * 0.8) < 1e-9 && Math.abs(mid.letters * 0.8 - 0.0111 * W * 0.8) < 1e-9, 'between the two, the approved share of the width')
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
      const cam = plateOverview(plate, v)
      assert.ok(covers(cam, v), `${w}×${h}`)
      // As small as it can be while covering: the approved picture is shown whole wherever the window allows, and
      // never drawn smaller than that (it already holds the wider field).
      assert.ok(Math.abs(cam.k - Math.max(w / W, h / H)) < 1e-9)
      assert.match(plateTransform(cam, v), /^translate3d\(-?[\d.]+px, -?[\d.]+px, 0\) scale\([\d.]+\)$/)
    }
    // In a scene of the picture's own shape nothing of it is cut at all.
    assert.deepEqual(plateOverview(plate, view(W, H)), { x: W / 2, y: H / 2, k: 1 })
  })

  test('every limb’s medallion stays in sight, with its name, wherever the scene can hold them all', () => {
    const keep = plateKeep(plate)
    for (const l of plate.limbs) assert.ok(keep.x < l.anchor.x - 100 && keep.x + keep.width > l.anchor.x + 100 && keep.y < l.anchor.y - 45 && keep.y + keep.height > l.anchor.y + 70, l.id)
    for (const [w, h] of [[1232, 982], [1436, 982], [1100, 900], [1000, 900], [1640, 1080], [2280, 1200], [2600, 900]] as [number, number][]) {
      const v = view(w, h)
      const cam = plateOverview(plate, v)
      assert.ok(covers(cam, v), `${w}×${h}`)
      const left = cam.x - w / 2 / cam.k
      const top = cam.y - h / 2 / cam.k
      assert.ok(left <= keep.x + 1e-6 && left + w / cam.k >= keep.x + keep.width - 1e-6, `${w}×${h}: none is cut at a side`)
      assert.ok(top <= keep.y + 1e-6 && top + h / cam.k >= keep.y + keep.height - 1e-6, `${w}×${h}: none is cut above or below`)
    }
    // Too narrow for them all: their middle is held, so what is cut is cut evenly.
    const narrow = view(640, 900)
    assert.ok(Math.abs(plateOverview(plate, narrow).x - (keep.x + keep.width / 2)) < 1e-6)
  })

  test('beside the menu it is framed against the window: opening or closing the menu moves nothing of the picture', () => {
    // The menu open (280) and as a rail (76), in three windows; the scene is what the menu leaves.
    for (const [win, h] of [[1512, 870], [1512, 982], [1728, 1000], [1920, 1080], [2560, 1200]] as [number, number][]) {
      const open = view(win - 280, h, false, 280)
      const rail = view(win - 76, h, false, 76)
      const a = plateOverview(plate, open)
      const b = plateOverview(plate, rail)
      assert.ok(covers(a, open) && covers(b, rail), `${win}×${h}`)
      assert.ok(Math.abs(a.k - b.k) < 1e-9, `${win}×${h}: the same size either way`)
      assert.ok(Math.abs(a.k - Math.max(win / W, h / H)) < 1e-9, `${win}×${h}: the picture covers the window, menu included`)
      // Where a point of the picture is in the window (the scene's own left edge is at the menu's width).
      const inWindow = (cam: { x: number; k: number }, v: View, x: number) => (v.lead ?? 0) + (x - cam.x) * cam.k + v.width / 2
      for (const x of [0, 613, 1010, 1322, W]) assert.ok(Math.abs(inWindow(a, open, x) - inWindow(b, rail, x)) < 1e-6, `${win}×${h}: x ${x} stays where it is`)
      // And it is the picture's middle that is at the window's middle.
      assert.ok(Math.abs(inWindow(a, open, W / 2) - win / 2) < 1e-6)
    }
    // With no menu beside it, it is framed against the scene alone, as before.
    assert.deepEqual(plateOverview(plate, view(1232, 982, false, 0)), plateOverview(plate, { ...view(1232, 982), lead: undefined }))
  })

  test('on a limb it comes closer and holds every medallion of the limb clear of the inspector', () => {
    for (const [w, h] of VIEWS.slice(1, 5)) {
      const v = view(w, h, true)
      const over = plateOverview(plate, v)
      for (const l of plate.limbs) {
        const cam = limbShot(l, plate.size, v, over.k)
        // The picture covers everything the inspector doesn't: its right edge may only come in under the inspector.
        assert.ok(covers(cam, v, pastRightEdge(v)), `${l.id} ${w}×${h}`)
        assert.ok(pastRightEdge(v) < v.insets.right, 'never as far as the inspector’s own edge')
        assert.ok(cam.k >= over.k * 1.2 && cam.k <= over.k * 1.86, `${l.id}: closer, and no closer than the picture can bear`)
        // Its medallion, which the camera goes toward, is in the part of the scene nothing covers.
        const s = l.anchor
        const x = (s.x - cam.x) * cam.k + w / 2
        const y = (s.y - cam.y) * cam.k + h / 2
        const r = (s.size / 2) * cam.k
        assert.ok(x - r > 0 && x + r < w - v.insets.right + 22 && y - r > -r && y + r < h, `${l.id} ${w}×${h}: a medallion at ${x.toFixed(0)},${y.toFixed(0)}`)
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
    assert.ok(tl[1] > 718 && bl[1] < 792, 'on the face, under the cornice and over the base')
    assert.ok(tl[0] > 672 && tr[0] < 1018, 'between the two laurels')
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

  test('the scene knows which stone a name’s letters take, and whether the page’s summary stands over them', () => {
    const reach = inscriptionReach(inscribe('Synthetic Control Systems', box), plate.pedestal)
    assert.ok(reach.x > quad[0][0] && reach.x + reach.width < quad[1][0], 'inside the band, with bare stone at either side')
    assert.ok(reach.y >= quad[1][1] && reach.y + reach.height <= quad[3][1])
    assert.ok(reach.width < (quad[1][0] - quad[0][0]) * 0.8, 'a name does not claim the whole face')
    const long = inscriptionReach(inscribe('Introduction to Computational Neuroscience and Machine Learning', box), plate.pedestal)
    assert.ok(long.width > reach.width, 'a longer name takes more of it')

    // The summary: a panel at the scene's lower left, standing on the Tree and List switch, measured with a little air.
    const summary = (v: View, width = 310, height = 108) => ({ x: 22 - 8, y: v.height - 84 - height - 6, width: width + 16, height: height + 12 })
    const under = (width: number, height: number, menu: number) => {
      const v = view(width - menu, height, false, menu)
      return standsOver(summary(v), reach, plateOverview(plate, v), v)
    }
    assert.equal(under(1512, 870, 280), false, 'a 14-inch window with the menu open: the name is clear of the summary')
    assert.equal(under(1728, 1000, 280), false)
    assert.equal(under(1024, 768, 280), true, 'a narrow window with the menu open: the summary is over the name, which is then left out')
    assert.equal(under(1024, 768, 76), false, 'the same window with the menu as a rail: clear again')
    // What stands elsewhere on the scene is not over it.
    const v = view(744, 768, false, 280)
    assert.equal(standsOver({ x: 14, y: 90, width: 326, height: 120 }, reach, plateOverview(plate, v), v), false)
  })
})
