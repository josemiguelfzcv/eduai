import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { BRANCH_PLATE, FROND, MEDALLION, OLIVE_PLATE, type PlateSeat } from '../app/lib/knowledge-tree/plate'

// The close-up under the canopy (Branch View), the golden thread of both pictures, and the two approved props, as
// they were measured: what a scene will rely on is sound before any scene uses it.

const ROOT = join(import.meta.dirname, '..')
const close = BRANCH_PLATE
const { width: W, height: H } = close.size
const file = (base: string, name: string) => join(ROOT, 'public', base, name)
const publicFile = (path: string) => join(ROOT, 'public', path)

/** A PNG's size, read from its header. */
const pngSize = (path: string) => {
  const b = readFileSync(path)
  assert.equal(b.toString('latin1', 1, 4), 'PNG')
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
}

const points = (route: string) => [...route.matchAll(/(\d+) (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])])
const apart = (a: PlateSeat, b: PlateSeat) => Math.hypot(a.x - b.x, a.y - b.y) - (a.size + b.size) / 2

describe('the close-up as it was measured', () => {
  test('its files are there, and none is heavy', () => {
    const files = [close.plate, close.maps, close.thread, close.occlusion, close.surface, close.light, ...close.limbs.map((l) => l.energy!.src)]
    let total = 0
    for (const f of files) {
      assert.ok(existsSync(file(close.base, f)), f)
      total += statSync(file(close.base, f)).size
    }
    assert.ok(statSync(file(close.base, close.plate)).size < 700_000, 'the picture itself stays under 700 KB')
    assert.ok(total < 1_500_000, `everything the close-up loads stays under 1.5 MB (${total})`)
    assert.deepEqual(close.size, OLIVE_PLATE.size, 'the two approved pictures are the same size')
  })

  test('two limbs, six places for a branch’s parts over both, all on the picture', () => {
    assert.deepEqual(close.limbs.map((l) => l.id), ['high', 'low'])
    assert.equal(close.seats.length, 6)
    for (const limb of close.limbs) assert.equal(close.seats.filter((s) => s.limb === limb.id).length, 3, limb.id)
    // The first three places are not all on one limb: a branch with three parts is spread over the picture.
    assert.equal(new Set(close.seats.slice(0, 3).map((s) => s.limb)).size, 2)
    for (const s of close.seats) {
      assert.ok(s.x > s.size / 2 && s.x < W - s.size / 2 && s.y > s.size / 2 && s.y < H - s.size / 2, 'whole on the picture')
      assert.ok(s.size >= 64 && s.size <= 92, `a part's medallion reads from the seat (${s.size})`)
      assert.ok(s.depth > close.depth.far && s.depth < close.depth.near, 'on the tree: nearer than the courtyard, farther than the leaves by the lens')
      assert.ok(Math.abs(Math.hypot(...s.light) - 1) < 0.01, 'its light has a direction')
      assert.ok(Math.abs(s.rx) <= 18 && Math.abs(s.ry) <= 18)
      assert.ok(s.lit > 0.1 && s.lit < 0.7)
      assert.ok(s.hidden < 0.1, 'no leaf of the picture covers a part’s medallion')
      assert.equal(s.label, 'right', 'its name goes at its right, as approved')
      assert.ok(['above', 'below'].includes(s.fallback), 'and above or below it where the inspector leaves no room')
    }
    for (let i = 0; i < close.seats.length; i++)
      for (let j = i + 1; j < close.seats.length; j++) assert.ok(apart(close.seats[i], close.seats[j]) > 100, `places ${i} and ${j} stand well apart`)
  })

  test('each place has three or four smaller ones beside it on the same limb, none on another medallion', () => {
    for (const [i, seat] of close.seats.entries()) {
      assert.ok(seat.beads.length >= 3 && seat.beads.length <= 4, `place ${i}: ${seat.beads.length}`)
      // Left to right, so skills read in order along the limb.
      assert.deepEqual(seat.beads.map((b) => b.x), [...seat.beads.map((b) => b.x)].sort((a, b) => a - b))
      for (const b of seat.beads) {
        assert.ok(b.size < seat.size * 0.6, 'a skill’s medallion is clearly the smaller')
        assert.ok(b.size >= 32, 'and still large enough to press')
        assert.ok(b.hidden < 0.1)
        assert.ok(apart(b, seat) > 0, 'beside its seat, not on it')
        for (const other of close.seats) if (other !== seat && other.limb === seat.limb) assert.ok(apart(b, other) > 0, 'nor on a neighbour’s')
      }
      for (let a = 0; a < seat.beads.length; a++)
        for (let b = a + 1; b < seat.beads.length; b++) assert.ok(apart(seat.beads[a], seat.beads[b]) > 0, `place ${i}: its smaller places don't overlap`)
    }
  })

  test('everything a student must press fits beside the inspector on a 14-inch screen', () => {
    const { frame } = close
    const every = close.seats.flatMap((s) => [s, ...s.beads])
    for (const p of every) {
      assert.ok(p.x - p.size / 2 >= frame.x - 0.5 && p.x + p.size / 2 <= frame.x + frame.width + 0.5)
      assert.ok(p.y - p.size / 2 >= frame.y - 0.5 && p.y + p.size / 2 <= frame.y + frame.height + 0.5)
    }
    // A 1512 × 982 window, the sidebar open, the inspector open: about 770 pixels of the picture's width are clear.
    assert.ok(frame.width <= 770, `the frame is ${frame.width} wide`)
  })

  test('every route of the light starts where its limb leaves the trunk and ends at its medallion', () => {
    for (const seat of close.seats)
      for (const p of [seat, ...seat.beads]) {
        const way = points(p.route)
        const [first, last] = [way[0], way[way.length - 1]]
        assert.ok(first[0] > 1000 && first[1] > 880, `it starts low in the trunk, at the right (${first})`)
        assert.ok(Math.hypot(last[0] - p.x, last[1] - p.y) < 12, 'it ends at the medallion')
        assert.ok(p.routeLength > 250)
      }
  })
})

describe('the golden thread of both pictures', () => {
  test('one map per picture, as large as the picture, each limb with a number of its own', () => {
    for (const plate of [OLIVE_PLATE, close]) {
      const path = file(plate.base, plate.thread)
      assert.ok(existsSync(path), plate.id)
      assert.deepEqual(pngSize(path), plate.size, `${plate.id}: a thin vein needs every pixel`)
      assert.ok(statSync(path).size < 320_000, plate.id)
      assert.ok(plate.threadSpan > 600 && plate.threadSpan < 2040, `${plate.id}: the longest way fits the map's scale`)
    }
    assert.deepEqual(OLIVE_PLATE.limbs.map((l) => l.thread), [1, 2, 3, 4, 5])
    assert.deepEqual(close.limbs.map((l) => l.thread), [1, 2])
  })

  test('adding the thread left what was measured on the whole tree as it was', () => {
    // Five limbs, each still with its own medallion's place and three along it (the first prototype's measure).
    assert.equal(OLIVE_PLATE.limbs.length, 5)
    for (const l of OLIVE_PLATE.limbs) assert.equal(l.slots.length, 3)
    assert.equal(statSync(file(OLIVE_PLATE.base, OLIVE_PLATE.plate)).size, 511_716, 'the approved picture is the same file')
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
  })
})
