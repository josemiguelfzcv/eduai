import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { BRANCH_PLATE, FROND, LIMB_PLATES, MEDALLION, OLIVE_PLATE, type ClosePlate, type PlateSeat } from '../app/lib/knowledge-tree/plate'

// The close views (Branch View): one picture for each limb of the whole tree, approved with the overview, and the
// close-up kept for a limb without one. Then the golden thread of every picture and the two approved props. As they
// were measured: what a scene will rely on is sound before any scene uses it.

const ROOT = join(import.meta.dirname, '..')
const file = (base: string, name: string) => join(ROOT, 'public', base, name)
const publicFile = (path: string) => join(ROOT, 'public', path)

/** Every close-up, by the limb it is the picture of; "general": the one for a limb that has none. */
const LIMBS = Object.entries(LIMB_PLATES)
const CLOSES: [string, ClosePlate][] = [...LIMBS, ['general', BRANCH_PLATE]]

// The five pictures as they were delivered (the approved kit of 2026-12-04, by the name each had there).
const DELIVERED: Record<string, { kit: string; bytes: number; sha256: string }> = {
  crown: { kit: 'modeling.webp', bytes: 688_872, sha256: 'ccce60f576b85aeba9ec1a7d99d899cc8daa395769c7fa5921cc28b0af3a5f68' },
  'east-high': { kit: 'time-response.webp', bytes: 602_746, sha256: '3543e089f673d0fd439461ec40ee7f3f14834e17bb36d55a08e4997332bd0f28' },
  west: { kit: 'stability.webp', bytes: 605_430, sha256: 'a0a39ffff76cd971d144e4bbffd1a44808446fcfb062ceb873658c5a6b6d7faf' },
  east: { kit: 'frequency-methods.webp', bytes: 544_646, sha256: 'd8fe42da074babfc9ca319fdcc0410bed514edcb9bc7f466f80315ff647786e5' },
  'west-low': { kit: 'control-design.webp', bytes: 640_014, sha256: 'f7890963fcc8f76491e8653acaa30afedf9b13a4cdd1171375e524bf5e8b8288' },
}

/** A PNG's size, read from its header. */
const pngSize = (path: string) => {
  const b = readFileSync(path)
  assert.equal(b.toString('latin1', 1, 4), 'PNG')
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
}

const points = (route: string) => [...route.matchAll(/(\d+) (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])])
const apart = (a: PlateSeat, b: PlateSeat) => Math.hypot(a.x - b.x, a.y - b.y) - (a.size + b.size) / 2

describe('each limb has a close view of its own', () => {
  test('five pictures, one for each limb of the whole tree, each the delivered file itself', () => {
    assert.deepEqual(LIMBS.map(([limb]) => limb).sort(), OLIVE_PLATE.limbs.map((l) => l.id).sort())
    assert.equal(new Set(CLOSES.map(([, c]) => c.id)).size, 6)
    assert.equal(new Set(CLOSES.map(([, c]) => c.base)).size, 6, 'each from its own folder')
    for (const [limb, close] of LIMBS) {
      assert.equal(close.id, `lyceum-limb-${limb}-v1`)
      assert.equal(close.base, `/images/lyceo/tree/limbs/${limb}/`)
      const picture = readFileSync(file(close.base, close.plate))
      assert.equal(picture.length, DELIVERED[limb].bytes, `${limb}: ${DELIVERED[limb].kit}, byte for byte`)
      assert.equal(createHash('sha256').update(picture).digest('hex'), DELIVERED[limb].sha256, limb)
      // Shown as approved: nothing is hung in front of it.
      assert.ok(!close.fronds, limb)
    }
    // The one made without a foreground of its own is the one the hanging foliage belongs to.
    assert.equal(BRANCH_PLATE.fronds, true)
    assert.equal(BRANCH_PLATE.id, 'lyceum-branch-v1')
  })

  test('their files are there, and none is heavy', () => {
    for (const [limb, close] of CLOSES) {
      const files = [close.plate, close.maps, close.thread, close.occlusion, close.surface, close.light, ...close.limbs.map((l) => l.energy!.src)]
      let total = 0
      for (const f of files) {
        assert.ok(existsSync(file(close.base, f)), `${limb}: ${f}`)
        total += statSync(file(close.base, f)).size
      }
      assert.ok(statSync(file(close.base, close.plate)).size < 700_000, `${limb}: the picture itself stays under 700 KB`)
      assert.ok(total < 1_500_000, `${limb}: everything the close-up loads stays under 1.5 MB (${total})`)
      assert.deepEqual(close.size, OLIVE_PLATE.size, `${limb}: the same size as the overview`)
      // Nothing in its folder that the scene doesn't load.
      assert.deepEqual(readdirSync(join(ROOT, 'public', close.base)).sort(), [...files].sort(), limb)
    }
  })
})

describe('the close-ups as they were measured', () => {
  test('five or six places for a branch’s parts, over more than one limb, all on the picture', () => {
    for (const [limb, close] of CLOSES) {
      const { width: W, height: H } = close.size
      assert.ok(close.seats.length === 5 || close.seats.length === 6, `${limb}: ${close.seats.length}`)
      assert.ok(close.limbs.length >= 2 && close.limbs.length <= 3, limb)
      for (const s of close.seats) assert.ok(close.limbs.some((l) => l.id === s.limb), `${limb}: a place is on one of the picture's limbs`)
      // The first three places are not all on one limb: a branch with three parts is spread over the picture.
      assert.ok(new Set(close.seats.slice(0, 3).map((s) => s.limb)).size >= 2, limb)
      for (const s of close.seats) {
        assert.ok(s.x > s.size / 2 && s.x < W - s.size / 2 && s.y > s.size / 2 && s.y < H - s.size / 2, `${limb}: whole on the picture`)
        assert.ok(s.size >= 64 && s.size <= 92.05, `${limb}: a part's medallion reads from the seat (${s.size})`)
        assert.ok(s.depth > close.depth.far && s.depth < close.depth.near, `${limb}: on the tree: nearer than the courtyard, farther than the leaves by the lens`)
        assert.ok(Math.abs(Math.hypot(...s.light) - 1) < 0.01, 'its light has a direction')
        assert.ok(Math.abs(s.rx) <= 18 && Math.abs(s.ry) <= 18)
        assert.ok(s.lit > 0.1 && s.lit < 0.7)
        assert.ok(s.hidden < 0.1, `${limb}: no leaf of the picture covers a part’s medallion`)
        assert.equal(s.label, 'right', 'its name goes at its right, as approved')
        assert.ok(['above', 'below'].includes(s.fallback), 'and above or below it where the inspector leaves no room')
      }
      for (let i = 0; i < close.seats.length; i++)
        for (let j = i + 1; j < close.seats.length; j++) assert.ok(apart(close.seats[i], close.seats[j]) > 90, `${limb}: places ${i} and ${j} stand well apart`)
    }
  })

  test('a name at a place’s right, as wide as a name gets, lies over no other place', () => {
    // A name is at most 178 pixels wide and 46 high on screen, tucked 13 behind its medallion's edge; the close-up is
    // drawn a little larger than its own size, so in the picture's pixels a name is no larger than that.
    for (const [limb, close] of LIMBS)
      for (const [i, a] of close.seats.entries()) {
        const box = { x: a.x + a.size / 2 - 13, y: a.y - 23, width: 178, height: 46 }
        for (const [j, b] of close.seats.entries()) {
          if (i === j) continue
          const nx = Math.min(Math.max(b.x, box.x), box.x + box.width)
          const ny = Math.min(Math.max(b.y, box.y), box.y + box.height)
          assert.ok(Math.hypot(b.x - nx, b.y - ny) > b.size / 2, `${limb}: the name of place ${i} would lie over place ${j}`)
        }
      }
  })

  test('each place has smaller ones beside it on the same limb (three or four; two where the wood has no more), none on another medallion', () => {
    for (const [limb, close] of CLOSES)
      for (const [i, seat] of close.seats.entries()) {
        assert.ok(seat.beads.length >= 2 && seat.beads.length <= 4, `${limb}, place ${i}: ${seat.beads.length}`)
        // Near enough to read as beside it.
        for (const b of seat.beads) assert.ok(Math.hypot(b.x - seat.x, b.y - seat.y) <= 235, `${limb}, place ${i}`)
        // Left to right, so skills read in order along the limb.
        assert.deepEqual(seat.beads.map((b) => b.x), [...seat.beads.map((b) => b.x)].sort((a, b) => a - b))
        for (const b of seat.beads) {
          assert.ok(b.size < seat.size * 0.63, `${limb}, place ${i}: a skill’s medallion is clearly the smaller`)
          assert.ok(b.size >= 32, 'and still large enough to press')
          assert.ok(b.hidden < 0.13, `${limb}, place ${i}: the picture's leaves leave it in sight`)
          assert.ok(apart(b, seat) > 0, 'beside its seat, not on it')
          for (const other of close.seats) if (other !== seat && other.limb === seat.limb) assert.ok(apart(b, other) > 0, 'nor on a neighbour’s')
        }
        for (let a = 0; a < seat.beads.length; a++)
          for (let b = a + 1; b < seat.beads.length; b++) assert.ok(apart(seat.beads[a], seat.beads[b]) > 0, `${limb}, place ${i}: its smaller places don't overlap`)
      }
    // In a limb's own picture a smaller place is clear of every place, whichever limb that one is on.
    for (const [limb, close] of LIMBS)
      for (const seat of close.seats) for (const b of seat.beads) for (const other of close.seats) if (other !== seat) assert.ok(apart(b, other) > 0, `${limb}: clear of the places of the other limbs too`)
  })

  test('everything a student must press fits beside the inspector and above the panel on a 14-inch screen', () => {
    for (const [limb, close] of CLOSES) {
      const { frame } = close
      const every = close.seats.flatMap((s) => [s, ...s.beads])
      for (const p of every) {
        assert.ok(p.x - p.size / 2 >= frame.x - 0.5 && p.x + p.size / 2 <= frame.x + frame.width + 0.5, limb)
        assert.ok(p.y - p.size / 2 >= frame.y - 0.5 && p.y + p.size / 2 <= frame.y + frame.height + 0.5, limb)
      }
      // A 1512 × 982 window, the sidebar open, the inspector open: about 746 pixels of the picture's width are clear
      // (770 before the close-up was drawn a little nearer); and, in a browser's window on that screen (870 high),
      // about 630 of its height between the top bar and the panel that says where the student is.
      assert.ok(frame.width <= (limb === 'general' ? 770 : 746), `${limb}: the frame is ${frame.width} wide`)
      assert.ok(frame.height <= 630, `${limb}: the frame is ${frame.height} high`)
      // And none of it is so far right that the inspector would cover it in a short window: a picture can't be
      // moved past its own edge to bring a place back from under it.
      assert.ok(frame.x + frame.width <= 1150, `${limb}: the frame ends at ${frame.x + frame.width}`)
    }
  })

  test('every route of the light starts where the wood comes into the picture and ends at its medallion', () => {
    for (const [limb, close] of CLOSES) {
      const { width: W, height: H } = close.size
      for (const seat of close.seats)
        for (const p of [seat, ...seat.beads]) {
          const way = points(p.route)
          const [first, last] = [way[0], way[way.length - 1]]
          assert.ok(Math.min(first[0], W - first[0], first[1], H - first[1]) <= 12, `${limb}: it starts at the picture's edge, on the side the trunk is (${first})`)
          assert.ok(Math.hypot(last[0] - p.x, last[1] - p.y) < 12, `${limb}: it ends at the medallion`)
          assert.ok(p.routeLength > 250, limb)
        }
    }
  })
})

describe('the golden thread of every picture', () => {
  test('one map per picture, as large as the picture, each limb with a number of its own', () => {
    for (const plate of [OLIVE_PLATE, ...CLOSES.map(([, c]) => c)]) {
      const path = file(plate.base, plate.thread)
      assert.ok(existsSync(path), plate.id)
      assert.deepEqual(pngSize(path), plate.size, `${plate.id}: a thin vein needs every pixel`)
      assert.ok(statSync(path).size < 320_000, plate.id)
      assert.ok(plate.threadSpan > 600 && plate.threadSpan < 2040, `${plate.id}: the longest way fits the map's scale`)
    }
    assert.deepEqual(OLIVE_PLATE.limbs.map((l) => l.thread), [1, 2, 3, 4, 5])
    // The living picture keeps a level for each of seven limbs at most.
    for (const [limb, close] of CLOSES) assert.deepEqual(close.limbs.map((l) => l.thread), close.limbs.map((_, i) => i + 1), limb)
  })

  test('a limb’s light at rest is a picture of its own, inside the picture it belongs to', () => {
    for (const [limb, close] of CLOSES)
      for (const l of close.limbs) {
        const e = l.energy!
        assert.ok(e.x >= 0 && e.y >= 0 && e.x + e.width <= close.size.width && e.y + e.height <= close.size.height, `${limb}, ${l.id}`)
        assert.ok(statSync(file(close.base, e.src)).size < 160_000, `${limb}, ${l.id}: a soft glow, kept light`)
      }
  })
})

describe('the approved props', () => {
  test('the medallion and the foliage are there, small, and the medallion’s face is inside its rim', () => {
    for (const src of [MEDALLION.src, FROND.src, FROND.soft]) assert.ok(existsSync(publicFile(src)), src)
    assert.ok(statSync(publicFile(MEDALLION.src)).size < 80_000)
    assert.ok(statSync(publicFile(FROND.src)).size + statSync(publicFile(FROND.soft)).size < 320_000)
    const f = MEDALLION.face
    assert.ok(f.cx - f.rx > 0.05 && f.cx + f.rx < 0.97 && f.cy - f.ry > 0.04 && f.cy + f.ry < 0.96, 'a rim shows all round the face')
    assert.ok(Math.abs(f.turn) < 10)
  })

  test('one medallion picture serves every part: no picture per concept', () => {
    const props = join(ROOT, 'public/images/lyceo/tree/props')
    // The prop folder holds the medallion and the foliage, and nothing named after a subject.
    assert.deepEqual(readdirSync(props).sort(), ['frond-soft.webp', 'frond.webp', 'medallion.webp'])
    // The pictures of the tree are by its limbs, never by a course's subject.
    assert.deepEqual(readdirSync(join(ROOT, 'public/images/lyceo/tree/limbs')).sort(), ['crown', 'east', 'east-high', 'west', 'west-low'])
  })
})
