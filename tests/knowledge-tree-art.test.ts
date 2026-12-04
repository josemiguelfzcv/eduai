import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { academicFromDetail } from '../app/lib/knowledge-tree/academic'
import { provisionalLayers, TREE_ART } from '../app/lib/knowledge-tree/assets'
import { tubeShape } from '../app/lib/knowledge-tree/bark'
import { SYNTHETIC_COURSE_ID, syntheticDetail } from '../app/lib/knowledge-tree/fixtures'
import { foliageFor, foliageSeed } from '../app/lib/knowledge-tree/foliage'
import { distance } from '../app/lib/knowledge-tree/geometry'
import { layoutTree } from '../app/lib/knowledge-tree/placement'
import { academicRelations } from '../app/lib/knowledge-tree/relations'
import { lectureStructure } from '../app/lib/knowledge-tree/structure'
import type { CourseDetail } from '../app/lib/academy'

// The tree's art, as geometry: the leaves follow the crown, nothing is drawn over a medallion, a limb's bark turns
// with it, and every stand-in layer says it is one.

const build = (detail: CourseDetail, expanded: string[] = []) => {
  const course = academicFromDetail(detail)
  const structure = lectureStructure(course, academicRelations(course))
  return { layout: layoutTree(structure, { expanded: new Set(expanded), seed: course.id }) }
}

describe('the art', () => {
  test('foliage follows the crown: more lectures, more leaves; the same course, the same leaves', () => {
    const small = build(syntheticDetail({ lectures: 1 })).layout
    const big = build(syntheticDetail({ lectures: 30 })).layout
    const a = foliageFor(small, foliageSeed(SYNTHETIC_COURSE_ID))
    const b = foliageFor(big, foliageSeed(SYNTHETIC_COURSE_ID))
    assert.ok(b.length > a.length)
    assert.deepEqual(a, foliageFor(small, foliageSeed(SYNTHETIC_COURSE_ID)))
    assert.ok(b.length < 1200, 'a bounded number of leaf clumps')
  })

  test('nothing is drawn in front of a medallion', () => {
    const d = syntheticDetail({ lectures: 10 })
    const { layout } = build(d, ['lecture:700002'])
    const front = foliageFor(layout, 1).filter((c) => c.depth === 'front')
    for (const n of Object.values(layout.nodes)) if (n.shown && n.kind !== 'root') for (const c of front) assert.ok(distance(c, n) >= n.size * 0.9)
  })

  test('a limb’s bark: an outline, two bands, and ridges only where they face the viewer', () => {
    const s = tubeShape({ key: 'x', curve: [{ x: 0, y: 0 }, { x: 0, y: -50 }, { x: 40, y: -100 }, { x: 80, y: -140 }], w0: 40, w1: 10, seed: 3, ridges: 6, turns: 0.6, detail: 20 })
    assert.ok(s.outline.startsWith('M') && s.outline.endsWith('Z'))
    assert.ok(s.ridges.length > 0 && s.ridges.every((r) => r.alpha > 0 && r.alpha <= 1 && r.width > 0))
  })

  test('every provisional layer says so, and none is a mockup', () => {
    assert.ok(provisionalLayers().includes('trunk'))
    assert.ok(provisionalLayers().includes('environment'))
    assert.equal(TREE_ART.branches.kind, 'procedural')
    for (const a of Object.values(TREE_ART)) assert.ok(!a.src || a.src.startsWith('/images/lyceo/'), a.layer)
  })
})
