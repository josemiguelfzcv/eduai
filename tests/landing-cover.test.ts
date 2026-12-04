import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { HERO_SCENE, LANDING } from '../app/lib/art'
import { WIND, farthestCarry, partShown } from '../app/components/landing/HeroScene'

// The landing's cover: the terrace at sunset, and what moves in it. The pictures are made by scripts/art (run by
// hand, with the founder's design); these tests hold the app to the pictures those scripts made, and the scene's
// wind to what its map was made for.

const root = join(__dirname, '..')
const file = (path: string) => readFileSync(join(root, 'public', path))
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const script = readFileSync(join(root, 'scripts/art/cover_scene.py'), 'utf8')
const scene = readFileSync(join(root, 'app/components/landing/HeroScene.tsx'), 'utf8')

/** The size a WebP file says it has: a lossy picture ("VP8 ") or a lossless one ("VP8L"). */
function size(bytes: Buffer) {
  assert.equal(bytes.subarray(0, 4).toString('latin1'), 'RIFF')
  assert.equal(bytes.subarray(8, 12).toString('latin1'), 'WEBP')
  const kind = bytes.subarray(12, 16).toString('latin1')
  if (kind === 'VP8 ') return { kind, width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff }
  const bits = bytes.readUInt32LE(21)
  return { kind, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
}

describe('the cover’s pictures', () => {
  test('the cover is the terrace at sunset, at its own size and at twice that', () => {
    assert.equal(LANDING.hero, HERO_SCENE.src)
    const small = file(HERO_SCENE.src)
    const large = file(HERO_SCENE.large)
    assert.deepEqual(size(small), { kind: 'VP8 ', width: 1668, height: 1082 })
    assert.deepEqual(size(large), { kind: 'VP8 ', width: 3336, height: 2164 })
    assert.deepEqual([HERO_SCENE.width, HERO_SCENE.height], [1668, 1082])
    // As scripts/art/cover_plate.py writes them from the design the founder delivered.
    assert.equal(sha(small), '4eb4f57920aacf25f46709baa5e526b87ea9730416b3fea67403219a175bd8a4')
    assert.equal(sha(large), '80bf31fd51f176929ff853aa330c0e765ab161afb53e14d3a613f9456aa5ab23')
  })

  test('what moves is read from that picture, and kept exactly', () => {
    const motion = file(HERO_SCENE.motion)
    const clouds = file(HERO_SCENE.clouds)
    // Lossless, both: the map must be exactly zero on everything still, and the belt exactly clear between clouds.
    assert.deepEqual(size(motion), { kind: 'VP8L', width: 1000, height: 648 })
    assert.deepEqual(size(clouds), { kind: 'VP8L', width: 2000, height: 384 })
    // As scripts/art/cover_scene.py writes them from the larger picture above (it refuses to write a map that
    // would move the tree's wood, the land or the pergola's stone).
    assert.equal(sha(motion), 'e7ec7f81728a0f0fb9eb2a5bef52538e85b6db429ad8cdf3aaae1dec43884fb4')
    assert.equal(sha(clouds), '3864051b7a6424cc76370732316c4384ed03e9f4dcf498ce5383875652f6d1da')
    assert.match(script, /assert worst == 0, 'the map would move something that must stay still'/)
  })

  test('the cover it replaces is gone, with its maps', () => {
    assert.ok(!existsSync(join(root, 'public/images/lyceo/landing/01_hero_for_minds_in_motion.webp')))
    const derived = readdirSync(join(root, 'public/images/lyceo/derived')).sort()
    assert.deepEqual(derived, ['cover-clouds.webp', 'cover-motion.webp', 'temple-hill.webp'])
  })
})

describe('the cover’s scene', () => {
  test('the wind never carries a leaf farther than the map was made for', () => {
    const carry = Number(/^CARRY = ([\d.]+)$/m.exec(script)?.[1])
    assert.equal(carry, 34)
    assert.ok(farthestCarry() <= carry, `${farthestCarry()} > ${carry}`)
    // and not so little that the leaves hardly stir
    assert.ok(farthestCarry() > 0.9 * carry)
    // the shader is written with these strengths, not with figures of its own
    assert.match(scene, /vec2 shift = vec2\(-\$\{n\(WIND\.lean\[0\]\)\}, \$\{n\(WIND\.lean\[1\]\)\}\) \* gust \* gust \+ live \* \(\$\{n\(WIND\.swing\)\} \* sway \+ flutter\);/)
    assert.deepEqual(WIND, { lean: [13, 1.4], swing: 8.6, flutter: [120, 48] })
  })

  test('the scene and the script agree on the maps’ size, the clouds’ rows and how the belt is written', () => {
    assert.match(script, /^W, H = 2000, 1297$/m)
    assert.match(scene, /const vec2 SIZE = vec2\(2000\.0, 1297\.0\);/)
    assert.match(script, /^ROWS = \(268, 652\)$/m)
    assert.match(scene, /const vec2 ROWS = vec2\(268\.0, 652\.0\) \/ 1297\.0;/)
    assert.match(script, /^LOW = 0\.6$/m)
    assert.match(scene, /texture2D\(clouds, vec2\(fract\(at\.x \+ moved\), row\)\)\.rgb - 0\.6;/)
  })

  test('only leaves are carried: the picture is taken from where the map’s red says, and red alone', () => {
    assert.match(scene, /float sways = texture2D\(motion, at\)\.r;/)
    assert.match(scene, /vec2 leaf = at - sways \* ease \* shift \/ SIZE;/)
    // clouds and rays are laid over what stands at the place the picture was taken from, by the map's green and blue
    assert.match(scene, /vec2 there = texture2D\(motion, leaf\)\.gb;/)
    assert.match(scene, /if \(there\.x > 0\.002\) color \+= there\.x \* \(cloud\(at, drift\) - cloud\(leaf, 0\.0\)\);/)
    assert.match(scene, /color \+= there\.y \* ease \* reach \* shafts \* vec3\(/)
  })

  test('nothing moves for people who prefer reduced motion', () => {
    assert.match(scene, /window\.matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\) return/)
  })

  test('the canvas shows the same part of the picture as the image under it', () => {
    const picture = 1668 / 1082
    // A window wider than the picture: all of its width, its top kept (the leaves), the foot cut.
    const wide = partShown(1512 / 870, picture, [0.5, 0])
    assert.ok(Math.abs(wide.cover[0] - 1 / 1.02) < 1e-9)
    assert.ok(Math.abs(wide.cover[1] - picture / (1512 / 870) / 1.02) < 1e-9)
    assert.ok(wide.from[1] < 0.01 && wide.from[1] > 0)
    assert.ok(wide.from[1] + wide.cover[1] < 0.9)
    // Both hide the same sliver at every edge (the overscan), whatever the shape.
    for (const frame of [1.2, picture, 1.6, 1.9, 2.4]) {
      const part = partShown(frame, picture, [0.5, 0])
      assert.ok(part.from[0] >= 0 && part.from[0] + part.cover[0] <= 1, String(frame))
      assert.ok(part.from[1] >= 0 && part.from[1] + part.cover[1] <= 1, String(frame))
      assert.ok(Math.abs(part.from[0] + part.cover[0] / 2 - 0.5) < 1e-9, 'centred across')
    }
    // A window of the picture's own shape shows all of it but the overscan.
    const same = partShown(picture, picture, [0.5, 0])
    assert.ok(Math.abs(same.cover[0] - same.cover[1]) < 1e-9)
    assert.ok(Math.abs(same.from[0] - same.from[1]) < 1e-9)
  })
})
