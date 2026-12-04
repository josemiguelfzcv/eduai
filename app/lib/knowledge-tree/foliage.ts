// Where the olive leaves go: a canopy over the crown and clusters at the ends of the branches. Art, not data: it
// follows the layout (a bigger course, a bigger crown) and is the same on every visit, but no leaf stands for
// anything. Deterministic, so the picture doesn't shimmer from one render to the next.

import { cubicAt, distance, fromHeading, headingOf, hashString, LIGHT, normalize, seeded, sub, type Point } from './geometry'
import type { TreeLayout } from './placement'

export type Cluster = {
  x: number
  y: number
  /** Which of the leaf shapes (0, 1, 2). */
  variant: number
  rotate: number
  scale: number
  /** 0 (in shade) to 1 (in the sun). */
  light: number
  /** Behind the limbs, or in front of them. */
  depth: 'back' | 'front'
  /** The branch it grows on, if any (for dimming the branches not being explored). */
  branch: string | null
}

const GOLDEN = 2.399963229728653

export function foliageFor(layout: TreeLayout, seed: number): Cluster[] {
  const { cx, cy, rx, ry } = layout.crown
  const r = seeded(seed ^ 0x51ed27)
  const out: Cluster[] = []
  // Toward the sun (the upper left) a leaf is lit; away from it, in shade.
  const lit = (p: Point) => {
    const v = normalize(sub(p, { x: cx, y: cy }))
    return Math.max(0, Math.min(1, 0.5 + 0.5 * (v.x * LIGHT.x + v.y * LIGHT.y)))
  }

  // The canopy: a dome over the crown, its edge a little ragged. A young course's tree is sparser; it fills in as
  // lectures grow branches.
  const branches = layout.limbOrder.filter((id) => layout.limbs[id].kind === 'branch').length
  const fullness = Math.min(1, 0.38 + branches * 0.13)
  const count = Math.round(Math.max(80, Math.min(300, (Math.PI * rx * ry) / 2 / 1900)) * fullness)
  for (let i = 0; i < count; i++) {
    const d = Math.sqrt((i + 0.5) / count)
    const a = i * GOLDEN
    const edge = 0.9 + 0.1 * Math.sin(a * 3 + seed) * Math.cos(a * 5)
    if (d > edge) continue
    const up = Math.sin(a)
    const p = { x: cx + d * rx * Math.cos(a), y: cy - d * ry * (up >= 0 ? up : up * 0.3) }
    out.push({
      x: p.x,
      y: p.y,
      variant: Math.floor(r() * 3),
      rotate: (headingOf(sub(p, { x: cx, y: cy + ry * 0.2 })) * 180) / Math.PI + (r() - 0.5) * 70,
      scale: 1 + r() * 0.45,
      light: lit(p) * 0.8 + (1 - d) * 0.15,
      depth: r() < 0.18 ? 'front' : 'back',
      branch: null,
    })
  }

  // Each branch ends in leaves, and so does each twig of an open branch.
  for (const id of layout.limbOrder) {
    const limb = layout.limbs[id]
    const rl = seeded(limb.seed)
    const stops = limb.kind === 'twig' ? [0.62] : limb.kind === 'scaffold' ? [0.78, 0.97] : [0.5, 0.7, 0.86]
    for (const t of stops) {
      const p = cubicAt(limb.curve, t)
      const side = rl() < 0.5 ? -1 : 1
      const n = fromHeading(headingOf(sub(limb.curve[3], limb.curve[0])) + side * Math.PI / 2)
      out.push({
        x: p.x + n.x * (10 + rl() * 12),
        y: p.y + n.y * (10 + rl() * 12),
        variant: Math.floor(rl() * 3),
        rotate: (headingOf(sub(limb.curve[3], limb.curve[0])) * 180) / Math.PI + side * (25 + rl() * 40),
        scale: limb.kind === 'twig' ? 0.75 + rl() * 0.2 : 0.95 + rl() * 0.35,
        light: lit(p),
        depth: rl() < 0.35 ? 'front' : 'back',
        branch: limb.to,
      })
    }
  }

  // Nothing in front of a medallion: leaves that would sit on one go behind the limbs.
  const shown = Object.values(layout.nodes).filter((n) => n.shown && n.kind !== 'root')
  for (const c of out) if (c.depth === 'front' && shown.some((n) => distance(c, n) < n.size * 0.9)) c.depth = 'back'
  return out
}

/** The seed of a course's foliage, from its id. */
export const foliageSeed = (courseId: number) => hashString(`foliage:${courseId}`)
