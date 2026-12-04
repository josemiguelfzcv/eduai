// The tree's painted layers, as SVG in world units: the pedestal with the course's name, the canopy's shadowed mass,
// the trunk and its roots, the limbs, the light that runs along them to what is confirmed, the leaves, and the
// olives of the branches that are closed. Drawn from the layout alone; nothing here decides where anything goes.
//
// PROVISIONAL art (app/lib/knowledge-tree/assets.ts): the trunk, the pedestal and the leaves are drawn by code until
// the approved artwork arrives. The limbs are always drawn by code, because they grow with the course.

import { memo } from 'react'
import { TREE_ART } from '../../lib/knowledge-tree/assets'
import { tubeShape, type Tube, type TubeShape } from '../../lib/knowledge-tree/bark'
import type { Cluster } from '../../lib/knowledge-tree/foliage'
import { cubicPath, f, seeded, type Cubic, type Rect } from '../../lib/knowledge-tree/geometry'
import { TREE, type Limb, type TreeLayout } from '../../lib/knowledge-tree/placement'
import type { SkillStateName } from '../../lib/mastery'

type Wood = { base: string; shade: string; light: string; crevice: string; ridge: string }

const BARK: Wood = { base: '#6a563f', shade: '#2e2419', light: '#c9b391', crevice: '#2a2017', ridge: '#e0cfb0' }
const TRUNK_BARK: Wood = { base: '#655848', shade: '#2a231b', light: '#cdbfa5', crevice: '#251e17', ridge: '#e6dbc6' }

/** The trunk: three strands twisting around one another from the roots to where the limbs leave it. */
function trunkTubes(layout: TreeLayout, seed: number): Tube[] {
  const { height: H, baseWidth: bw, socketWidth: sw } = layout.trunk
  const r = seeded(seed ^ 0x7a11)
  const tubes: Tube[] = []
  for (let i = 0; i < 6; i++) {
    // Roots spread over the pedestal's top, thick where they leave the trunk.
    const side = i % 2 === 0 ? -1 : 1
    const x0 = side * bw * (0.1 + r() * 0.26)
    // They stay on the pedestal's top.
    const reach = Math.min(90 + r() * 150, TREE.pedestal.width / 2 - 24 - Math.abs(x0))
    tubes.push({
      key: `root:${i}`,
      curve: [
        { x: x0, y: -40 },
        { x: x0 + side * reach * 0.25, y: -6 },
        { x: x0 + side * reach * 0.68, y: 4 },
        { x: x0 + side * reach, y: 9 + r() * 4 },
      ],
      w0: 44 + r() * 20,
      w1: 6,
      seed: seed + 300 + i,
      ridges: 4,
      turns: 0.25,
      detail: 14,
    })
  }
  for (const k of [-1, 1, 0]) {
    const twist = (r() - 0.5) * 34
    tubes.push({
      key: `strand:${k}`,
      curve: [
        { x: k * bw * 0.26, y: 6 },
        { x: k * bw * 0.04 - k * 34 + twist, y: -H * 0.36 },
        { x: k * sw * 0.1 + k * 34 - twist, y: -H * 0.68 },
        { x: k * sw * 0.26, y: -H - 14 },
      ],
      w0: bw * (k === 0 ? 0.52 : 0.5),
      w1: sw * 0.5,
      seed: seed + 101 * (k + 2),
      ridges: 9,
      turns: 0.55 + r() * 0.2,
      detail: 30,
    })
  }
  return tubes
}

function limbTube(l: Limb): Tube {
  const twig = l.kind === 'twig'
  return {
    key: l.id,
    curve: l.curve,
    w0: l.w0,
    w1: l.w1,
    seed: l.seed,
    ridges: twig ? 0 : l.kind === 'scaffold' ? 6 : 4,
    turns: l.kind === 'scaffold' ? 0.45 : 0.3,
    detail: twig ? 10 : 22,
  }
}

/** Wood painted pass by pass across every limb, so where limbs meet the wood runs together. */
function Wood({ shapes, wood, soft }: { shapes: TubeShape[]; wood: Wood; soft: boolean }) {
  return (
    <>
      {shapes.map((s) => (
        <path key={s.key} d={s.outline} fill={wood.base} />
      ))}
      <g filter={soft ? 'url(#tok-shade)' : undefined}>
        <g opacity="0.62">
          {shapes.map((s) => (
            <path key={s.key} d={s.shade} fill={wood.shade} />
          ))}
        </g>
        <g opacity="0.5">
          {shapes.map((s) => (
            <path key={s.key} d={s.light} fill={wood.light} />
          ))}
        </g>
      </g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {shapes.flatMap((s) =>
          s.ridges.map((r, i) => (
            <path
              key={`${s.key}:${i}`}
              d={r.d}
              stroke={r.kind === 'crevice' ? wood.crevice : wood.ridge}
              strokeOpacity={(r.kind === 'crevice' ? 0.62 : 0.5) * r.alpha}
              strokeWidth={f(r.width)}
            />
          )),
        )}
      </g>
    </>
  )
}

const OLIVE: Record<SkillStateName, [string, string]> = {
  confirmed: ['#fff0b8', '#c9952f'],
  review: ['#efe1b4', '#9c8a52'],
  learning: ['#b4d08a', '#4d6b30'],
  needs_practice: ['#e6c49b', '#8a5a30'],
  new: ['#f3efe2', '#b7ae96'],
}

/** A spray of olive leaves along a short twig: [angle, along, length] of each leaf. */
const SPRAYS: [number, number, number][][] = [
  [[-36, 4, 23], [32, 9, 24], [-30, 15, 26], [28, 20, 26], [-26, 26, 25], [24, 31, 23], [-20, 36, 21], [18, 40, 19], [-4, 45, 18]],
  [[34, 4, 22], [-32, 10, 25], [30, 16, 27], [-28, 22, 26], [26, 28, 24], [-22, 33, 22], [20, 38, 20], [2, 44, 18]],
  [[-40, 6, 24], [36, 11, 25], [-32, 17, 26], [30, 23, 25], [-26, 29, 23], [22, 34, 21], [-14, 39, 19], [6, 43, 17]],
]

/** A clump: a few sprays from one point, fanned: [angle, spray, scale]. */
const CLUMPS: [number, number, number][][] = [
  [[-44, 0, 0.95], [-8, 1, 1.08], [30, 2, 0.98], [150, 1, 0.7]],
  [[-30, 1, 1.04], [6, 2, 1], [42, 0, 0.9], [-160, 2, 0.66]],
  [[-52, 2, 0.94], [-18, 0, 1.06], [16, 1, 1], [50, 2, 0.86], [180, 0, 0.62]],
]

function Defs() {
  return (
    <defs>
      {(Object.keys(OLIVE) as SkillStateName[]).map((s) => (
        <radialGradient key={s} id={`tok-olive-${s}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor={OLIVE[s][0]} />
          <stop offset="1" stopColor={OLIVE[s][1]} />
        </radialGradient>
      ))}
      <linearGradient id="tok-marble-face" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f8f3e9" />
        <stop offset="0.55" stopColor="#e7ddcc" />
        <stop offset="1" stopColor="#c6b9a1" />
      </linearGradient>
      <linearGradient id="tok-marble-top" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fdfaf3" />
        <stop offset="0.5" stopColor="#efe8da" />
        <stop offset="1" stopColor="#d8ccb7" />
      </linearGradient>
      <linearGradient id="tok-engraving" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ecce7e" />
        <stop offset="0.5" stopColor="#bb8e37" />
        <stop offset="1" stopColor="#8a6420" />
      </linearGradient>
      <filter id="tok-soft" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="3.2" />
      </filter>
      <filter id="tok-shade" x="-10%" y="-10%" width="120%" height="120%">
        <feGaussianBlur stdDeviation="2.6" />
      </filter>
      <filter id="tok-mass" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="10" />
      </filter>
      <filter id="tok-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="5" />
      </filter>
      {/* The grain of an olive's trunk: fine, long streaks along its height. */}
      <filter id="tok-grain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.42 0.018" numOctaves="2" seed="7" />
        <feColorMatrix values="0 0 0 0 0.13  0 0 0 0 0.1  0 0 0 0 0.07  0 0 0 1.5 -0.62" />
        <feComposite in2="SourceGraphic" operator="in" />
      </filter>
      {SPRAYS.map((leaves, v) => (
        <symbol key={v} id={`tok-spray-${v}`} overflow="visible">
          <path d="M0 0L0 -44" stroke="#4a4630" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
          {leaves.map(([a, at, len], i) => (
            <g key={i} transform={`translate(0 ${-at}) rotate(${a}) scale(${len / 28})`}>
              <path d="M0 0C4 -7 4.2 -20 0 -28C-4.2 -20 -4 -7 0 0Z" fill="currentColor" />
              <path d="M0 0C4 -7 4.2 -20 0 -28Z" fill="#e9eed6" fillOpacity="0.34" />
            </g>
          ))}
        </symbol>
      ))}
      {CLUMPS.map((sprays, v) => (
        <symbol key={v} id={`tok-clump-${v}`} overflow="visible">
          {sprays.map(([a, s, k], i) => (
            <use key={i} href={`#tok-spray-${s}`} transform={`rotate(${a}) scale(${k})`} />
          ))}
        </symbol>
      ))}
    </defs>
  )
}

/** From the olive's shaded green to its sunlit, silvery one. */
const leafGreen = (light: number) => {
  const a = [54, 70, 44]
  const b = [146, 160, 110]
  const t = Math.max(0, Math.min(1, light))
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(' ')})`
}

function Clumps({ clusters, dimmed }: { clusters: Cluster[]; dimmed: (branch: string | null) => boolean }) {
  return (
    <>
      {clusters.map((c, i) => (
        <use
          key={i}
          href={`#tok-clump-${c.variant}`}
          transform={`translate(${f(c.x)} ${f(c.y)}) rotate(${f(c.rotate)}) scale(${f(c.scale)})`}
          color={leafGreen(c.light)}
          className={dimmed(c.branch) ? 'is-dim' : undefined}
        />
      ))}
    </>
  )
}

/** The canopy's mass: soft shadowed volumes under the leaves, so the crown reads as one body. */
function Mass({ clusters }: { clusters: Cluster[] }) {
  return (
    <g filter="url(#tok-mass)" opacity="0.78">
      {clusters
        .filter((c) => c.branch === null)
        .map((c, i) => (
          <ellipse
            key={i}
            cx={f(c.x)}
            cy={f(c.y + 6)}
            rx={f(40 * c.scale)}
            ry={f(28 * c.scale)}
            fill={c.light > 0.62 ? '#617448' : c.light > 0.38 ? '#4b5d37' : '#3a4a2b'}
          />
        ))}
    </g>
  )
}

/** The pedestal the tree stands on, with the course's name cut into it in gold. */
function Pedestal({ name }: { name: string }) {
  const { width: W, height: H, top } = TREE.pedestal
  const text = name.toUpperCase()
  const room = W * 0.66
  const base = 42
  const est = text.length * base * 0.72
  const size = est > room * 1.5 ? Math.max(24, (base * room * 1.5) / est) : base
  const fit = est * (size / base) > room ? { textLength: room, lengthAdjust: 'spacingAndGlyphs' as const } : {}
  return (
    <g data-layer="pedestal" data-provisional={TREE_ART.pedestal.provisional || undefined}>
      <ellipse cx="0" cy={top + H + 12} rx={W * 0.6} ry="22" fill="#2c2214" opacity="0.32" filter="url(#tok-soft)" />
      <path d={`M${-W / 2} ${top + 20}L${W / 2} ${top + 20}L${W / 2 + 6} ${top + H}L${-W / 2 - 6} ${top + H}Z`} fill="url(#tok-marble-face)" />
      <path d={`M${-W / 2 - 16} ${top}L${W / 2 + 16} ${top}L${W / 2 + 6} ${top + 20}L${-W / 2 - 6} ${top + 20}Z`} fill="url(#tok-marble-top)" />
      <path d={`M${-W / 2 - 6} ${top + 20}L${W / 2 + 6} ${top + 20}`} stroke="#bcae92" strokeWidth="1.6" />
      <path d={`M${-W / 2 + 18} ${top + 34}H${W / 2 - 18}V${top + H - 16}H${-W / 2 + 18}Z`} fill="none" stroke="#cbbd9f" strokeWidth="1.2" opacity="0.8" />
      <path
        d={`M${-W * 0.36} ${top + 56}C${-W * 0.2} ${top + 50} ${-W * 0.05} ${top + 78} ${W * 0.12} ${top + 69}S${W * 0.3} ${top + 92} ${W * 0.42} ${top + 83}`}
        fill="none"
        stroke="#cfc2a9"
        strokeWidth="1"
        opacity="0.7"
      />
      <Laurel x={-room / 2 - 30} y={top + 76} side={-1} />
      <Laurel x={room / 2 + 30} y={top + 76} side={1} />
      <text
        x="0"
        y={top + 76 + size * 0.36}
        textAnchor="middle"
        fontSize={f(size)}
        letterSpacing="0.12em"
        fill="url(#tok-engraving)"
        stroke="#5e4413"
        strokeWidth="0.7"
        strokeOpacity="0.45"
        style={{ fontFamily: 'var(--font-display)', fontWeight: 600 }}
        {...fit}
      >
        {text}
      </text>
    </g>
  )
}

function Laurel({ x, y, side }: { x: number; y: number; side: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${side} 1)`} fill="url(#tok-engraving)" opacity="0.92">
      <path d="M14 20C5 9 3 -3 10 -18" fill="none" stroke="#a37a2c" strokeWidth="2" strokeLinecap="round" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} transform={`translate(${10 - i * 0.6} ${15 - i * 7}) rotate(${-40 + i * 6})`}>
          <path d="M0 0C5 -3 10 -2 13 1C9 3 4 3 0 0Z" />
          <path d="M0 0C-5 -3 -10 -2 -13 1C-9 3 -4 3 0 0Z" transform="rotate(-150)" />
        </g>
      ))}
    </g>
  )
}

export type TreeArtProps = {
  layout: TreeLayout
  /** The leaves' states, for the olives of closed branches. */
  states: Record<string, SkillStateName | null>
  /** Limbs the light runs along: those that lead to something confirmed. */
  litLimbs: ReadonlySet<string>
  clusters: Cluster[]
  /** The branch being explored: the others step back. */
  focusBranch: string | null
  courseName: string
  seed: number
  bounds: Rect
}

/** The painted tree. Memoised: the camera moves it without repainting it. */
export const TreeArt = memo(function TreeArt({ layout, states, litLimbs, clusters, focusBranch, courseName, seed, bounds }: TreeArtProps) {
  const dimmed = (branch: string | null) => !!focusBranch && !!branch && branch !== focusBranch
  const limbs = layout.limbOrder.map((id) => layout.limbs[id])
  const near: TubeShape[] = []
  const far: TubeShape[] = []
  for (const l of limbs) (dimmed(branchOf(layout, l)) ? far : near).push(tubeShape(limbTube(l)))
  const trunk = trunkTubes(layout, seed).map(tubeShape)
  const lit = [...litLimbs].map((id) => layout.limbs[id]).filter((l): l is Limb => !!l)
  const folded = Object.values(layout.nodes).filter((n) => n.kind === 'leaf' && !n.shown && n.olive)
  return (
    <svg
      className="tok-svg"
      style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }}
      viewBox={`${f(bounds.x)} ${f(bounds.y)} ${f(bounds.width)} ${f(bounds.height)}`}
      aria-hidden="true"
      focusable="false"
    >
      <Defs />
      <Pedestal name={courseName} />
      <g data-layer="foliage-mass" data-provisional={TREE_ART.foliage.provisional || undefined}>
        <Mass clusters={clusters} />
      </g>
      <g data-layer="foliage-back">
        <Clumps clusters={clusters.filter((c) => c.depth === 'back')} dimmed={dimmed} />
      </g>
      <g data-layer="trunk" data-provisional={TREE_ART.trunk.provisional || undefined}>
        <Wood shapes={trunk} wood={TRUNK_BARK} soft />
        <g filter="url(#tok-grain)" opacity="0.8">
          {trunk.map((s) => (
            <path key={s.key} d={s.outline} fill="#000" />
          ))}
        </g>
        <ellipse cx="0" cy={-layout.trunk.height - 6} rx={layout.trunk.socketWidth * 0.48} ry="22" fill="#2a2119" opacity="0.38" filter="url(#tok-soft)" />
      </g>
      <g data-layer="branches">
        {far.length > 0 && (
          <g className="is-dim">
            <Wood shapes={far} wood={BARK} soft />
          </g>
        )}
        <Wood shapes={near} wood={BARK} soft />
      </g>
      <g data-layer="energy">
        {lit.length > 0 && (
          <>
            <path d={trunkLine(layout)} stroke="#f3cf6e" strokeOpacity="0.42" strokeWidth="10" fill="none" filter="url(#tok-glow)" />
            <path d={trunkLine(layout)} stroke="#fff3c8" strokeOpacity="0.92" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          </>
        )}
        {lit.map((l) => (
          <g key={l.id} className={dimmed(branchOf(layout, l)) ? 'is-dim' : undefined}>
            <path d={cubicPath(l.curve)} stroke="#f3cf6e" strokeOpacity="0.45" strokeWidth={Math.max(6, l.w1 + 5)} fill="none" filter="url(#tok-glow)" />
            <path d={cubicPath(l.curve)} stroke="#fff1c1" strokeOpacity="0.95" strokeWidth={l.kind === 'twig' ? 1.3 : 2.1} fill="none" strokeLinecap="round" />
          </g>
        ))}
      </g>
      <g data-layer="foliage-front">
        <Clumps clusters={clusters.filter((c) => c.depth === 'front')} dimmed={dimmed} />
      </g>
      <g data-layer="olives">
        {folded.map((n) => {
          const state = states[n.id] ?? 'new'
          return (
            <g
              key={n.id}
              transform={`translate(${f(n.olive!.x)} ${f(n.olive!.y)}) rotate(${f((n.heading * 180) / Math.PI)})`}
              className={dimmed(n.parent) ? 'is-dim' : undefined}
            >
              {(state === 'confirmed' || state === 'review') && (
                <circle r={state === 'confirmed' ? 13 : 9} fill="#f6d98a" opacity={state === 'confirmed' ? 0.6 : 0.32} filter="url(#tok-soft)" />
              )}
              <ellipse rx={TREE.oliveSize * 0.5} ry={TREE.oliveSize * 0.66} fill={`url(#tok-olive-${state})`} stroke="#3a2d18" strokeOpacity="0.3" strokeWidth="0.8" />
              <ellipse cx="-1.7" cy="-2.6" rx="1.7" ry="2.3" fill="#fff" opacity="0.55" />
            </g>
          )
        })}
      </g>
    </svg>
  )
})

/** The branch a limb belongs to (its own node for a branch's limb; the branch above for a twig). */
function branchOf(layout: TreeLayout, l: Limb): string | null {
  if (!l.to) return null
  const n = layout.nodes[l.to]
  if (n?.kind === 'branch') return n.id
  return n?.parent ?? null
}

/** The line light rises by through the trunk. */
function trunkLine(layout: TreeLayout) {
  const H = layout.trunk.height
  const c: Cubic = [
    { x: 8, y: -10 },
    { x: -26, y: -H * 0.35 },
    { x: 22, y: -H * 0.7 },
    { x: 0, y: -H - 8 },
  ]
  return cubicPath(c)
}
