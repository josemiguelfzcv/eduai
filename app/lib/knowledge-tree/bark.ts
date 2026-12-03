// How a limb's wood is drawn, as geometry: its outline, two soft bands of light and shade, and the ridges of bark
// that wind around it. A limb is treated as a twisting cylinder seen from the front: a ridge that turns to the back
// disappears, and a ridge on the side facing the sun is lit. Pure, so it can be tested and drawn anywhere.

import { add, f, ribbonPath, sampleCubic, scale, seeded, towardLight, type Cubic, type Point, type Sample } from './geometry'

export type Tube = {
  key: string
  curve: Cubic
  w0: number
  w1: number
  seed: number
  /** Ridges around the limb, and how many times they turn around it from end to end. */
  ridges: number
  turns: number
  /** Samples along the curve: more for the trunk, fewer for a twig. */
  detail: number
}

export type Ridge = { d: string; kind: 'crevice' | 'ridge'; width: number; alpha: number }

export type TubeShape = {
  key: string
  outline: string
  /** The band on the side away from the sun, and the band facing it (both drawn softened). */
  shade: string
  light: string
  ridges: Ridge[]
}

export function tubeWidth(t: Tube) {
  const r = seeded(t.seed)
  const knot = r() * 6
  return (u: number) => Math.max(0.5, (t.w0 + (t.w1 - t.w0) * Math.pow(u, 0.85)) * (1 + 0.06 * Math.sin(u * 9 + knot)))
}

export function tubeShape(t: Tube): TubeShape {
  const samples = sampleCubic(t.curve, t.detail)
  const width = tubeWidth(t)
  const r = seeded(t.seed ^ 0x5bd1)
  const ridges: Ridge[] = []
  for (let i = 0; i < t.ridges; i++) {
    const phase0 = (i / t.ridges) * Math.PI * 2 + (r() - 0.5) * 0.6
    const kind: Ridge['kind'] = i % 2 === 0 ? 'crevice' : 'ridge'
    ridges.push(...ridgeOf(samples, width, phase0, t.turns * (0.85 + r() * 0.3), kind))
  }
  return {
    key: t.key,
    outline: ribbonPath(samples, width),
    shade: ribbonPath(samples, (u) => width(u) * 0.56, (u, n) => -Math.sign(towardLight(n) || 1) * width(u) * 0.23),
    light: ribbonPath(samples, (u) => width(u) * 0.4, (u, n) => Math.sign(towardLight(n) || 1) * width(u) * 0.2),
    ridges,
  }
}

/** One ridge winding around the limb, cut where it turns away, in short runs that each carry their own light. */
function ridgeOf(samples: Sample[], width: (u: number) => number, phase0: number, turns: number, kind: Ridge['kind']): Ridge[] {
  const out: Ridge[] = []
  let run: Point[] = []
  let lit = 0
  let w = 0
  const flush = () => {
    if (run.length >= 2) {
      const n = run.length
      out.push({
        d: run.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join(''),
        kind,
        width: Math.max(0.5, w / n),
        alpha: Math.max(0.05, Math.min(1, lit / n)),
      })
    }
    run = []
    lit = 0
    w = 0
  }
  samples.forEach((s, i) => {
    const phi = phase0 + Math.PI * 2 * turns * s.t
    const front = Math.cos(phi)
    if (front < 0.18) {
      flush()
      return
    }
    const n = { x: -s.tangent.y, y: s.tangent.x }
    const side = Math.sign(towardLight(n) || 1)
    const half = width(s.t) / 2
    run.push(add(s.p, scale(n, Math.sin(phi) * half * 0.93)))
    const sun = 0.5 + 0.5 * Math.sin(phi) * side
    lit += kind === 'ridge' ? sun * front : (1 - sun * 0.6) * front
    w += half * (kind === 'crevice' ? 0.09 : 0.06)
    // Short runs, so the light along a ridge can change.
    if (run.length >= 5 && i < samples.length - 1) {
      const last = run[run.length - 1]
      flush()
      run.push(last)
    }
  })
  flush()
  return out
}
