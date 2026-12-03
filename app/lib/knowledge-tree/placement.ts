// Where each part of the tree sits, and the limbs that carry it. Deterministic and stable: a branch's place depends
// only on the order it grew in and on its own identity, never on how many others there are, so a lecture added to the
// course grows a branch where none was and every other branch stays exactly where it was.
//
// The crown fills like a sunflower head (Vogel's model): branch i sits at a radius that grows with √i and an angle
// that steps by the golden ratio, so the crown is evenly filled at every size, from one branch to fifty, and grows
// outward. Leaves open around their branch the same way. World units are CSS pixels at a zoom of 1; y grows down;
// the trunk's base is at (0, 0).

import {
  add,
  clamp,
  cubicAt,
  cubicTangent,
  distance,
  frac,
  fromHeading,
  hashString,
  headingOf,
  lerp,
  PHI,
  rectOfPoints,
  scale,
  seeded,
  sub,
  unionRect,
  type Cubic,
  type Point,
  type Rect,
} from './geometry'
import { inGrowthOrder, type TreeNodeKind, type TreeStructure } from './structure'

export const TREE = {
  trunkHeight: 272,
  baseWidth: 196,
  socketWidth: 150,
  /** The crown's centre, above the socket where the limbs leave the trunk. */
  crownLift: 16,
  /** The first branch's distance from the crown's centre, and the crown each branch is given. */
  r0: 205,
  areaPerBranch: 17_500,
  /** The crown's opening, and how much wider than tall it spreads. */
  span: 2.97,
  ax: 1.5,
  ay: 0.76,
  /** The smallest crown, so a young course still stands under a full tree. */
  minCrownRadius: 300,
  branchSize: 64,
  leafSize: 48,
  leafR0: 104,
  areaPerLeaf: 6_800,
  leafSpan: 2.7,
  oliveR0: 42,
  oliveStep: 8,
  oliveSize: 11,
  /** The trunk's main limbs: anatomy, carrying no lecture of their own. */
  scaffolds: [-1.02, -0.5, 0, 0.5, 1.02],
  scaffoldReach: 0.8,
  pedestal: { width: 620, height: 120, top: 2 },
  /** Room a label may need around a medallion, for framing the camera. */
  label: { below: 44, side: 70 },
} as const

const CROWN_K = (2 * TREE.areaPerBranch) / (TREE.span * TREE.ax * TREE.ay)
const LEAF_K = (2 * TREE.areaPerLeaf) / TREE.leafSpan

export type LaidNode = {
  id: string
  kind: TreeNodeKind
  depth: number
  x: number
  y: number
  /** The direction it grows away from the trunk in (a heading: 0 up, positive to the right). */
  heading: number
  /** Its medallion's size in world units. */
  size: number
  /** Drawn as a medallion. A leaf of a closed branch isn't: it shows as an olive on its branch. */
  shown: boolean
  /** The olive a leaf folds into on its branch (and grows out of when the branch opens). */
  olive: Point | null
  /** The limb that carries it. */
  limb: string | null
  parent: string | null
}

export type LimbKind = 'scaffold' | 'branch' | 'twig' | 'shoot'

export type Limb = {
  id: string
  kind: LimbKind
  curve: Cubic
  /** Width where it leaves its parent, and at its tip. */
  w0: number
  w1: number
  /** The node it carries, if any (a scaffold carries none). */
  to: string | null
  /** The limb it grows from (none for a scaffold or a shoot: they grow from the trunk). */
  from: string | null
  seed: number
}

export type TreeLayout = {
  nodes: Record<string, LaidNode>
  limbs: Record<string, Limb>
  /** Drawing order: the trunk's limbs first, the finest twigs last. */
  limbOrder: string[]
  trunk: { base: Point; socket: Point; baseWidth: number; socketWidth: number; height: number }
  crown: { cx: number; cy: number; rx: number; ry: number }
  /** Everything the tree draws, labels' room included: what the camera frames to show it whole. */
  bounds: Rect
}

/** Branch i's place in the crown: an angle across the crown's opening and a distance from its centre. */
export function crownSlot(i: number, id: string): { angle: number; radius: number } {
  const r = seeded(hashString(id))
  const u = frac(0.5 + i * PHI)
  return {
    angle: (u - 0.5) * TREE.span + (r() - 0.5) * 0.04,
    radius: Math.sqrt(TREE.r0 * TREE.r0 + CROWN_K * i) * (1 + (r() - 0.5) * 0.05),
  }
}

/** Leaf j's place around its branch: an angle off the branch's heading and a distance from it. */
export function leafSlot(j: number, id: string): { offset: number; radius: number } {
  const r = seeded(hashString(id))
  const u = frac(0.5 + j * PHI)
  return {
    offset: (u - 0.5) * TREE.leafSpan + (r() - 0.5) * 0.05,
    radius: Math.sqrt(TREE.leafR0 * TREE.leafR0 + LEAF_K * j) * (1 + (r() - 0.5) * 0.04),
  }
}

export function oliveSlot(j: number): { offset: number; radius: number } {
  const u = frac(0.5 + j * PHI)
  return { offset: (u - 0.5) * Math.PI * 1.45, radius: TREE.oliveR0 + TREE.oliveStep * Math.sqrt(j) }
}

const ASIDE = { x: -(TREE.baseWidth / 2 + 176), y: -TREE.trunkHeight * 0.46, heading: -1.12 }

export function layoutTree(
  structure: TreeStructure,
  opts: { expanded: ReadonlySet<string>; seed: number },
): TreeLayout {
  const socket: Point = { x: 0, y: -TREE.trunkHeight }
  const centre: Point = { x: 0, y: socket.y - TREE.crownLift }
  const nodes: Record<string, LaidNode> = {}
  const limbs: Record<string, Limb> = {}
  const order: { id: string; rank: number }[] = []
  const put = (l: Limb, rank: number) => {
    limbs[l.id] = l
    order.push({ id: l.id, rank })
  }
  const root = structure.nodes[structure.root]
  nodes[root.id] = {
    id: root.id,
    kind: 'root',
    depth: 0,
    x: socket.x,
    y: socket.y,
    heading: 0,
    size: 0,
    shown: false,
    olive: null,
    limb: null,
    parent: null,
  }

  // The trunk's main limbs. Their slight differences come from the course, so each course's tree is its own.
  const rs = seeded(opts.seed ^ 0x9e3779b9)
  const scaffolds = TREE.scaffolds.map((a0, s) => {
    const a = a0 + (rs() - 0.5) * 0.08
    const reach = TREE.r0 * TREE.scaffoldReach * (0.92 + rs() * 0.12)
    const p0 = { x: Math.sin(a) * TREE.socketWidth * 0.3, y: socket.y + 8 }
    const end = { x: centre.x + Math.sin(a) * reach * TREE.ax, y: centre.y - Math.cos(a) * reach * TREE.ay }
    const bend = (rs() - 0.5) * 0.5
    const curve: Cubic = [
      p0,
      add(p0, scale(fromHeading(a * 0.55 + bend * 0.4), reach * 0.42)),
      sub(end, scale(fromHeading(a * 0.8 - bend), reach * 0.38)),
      end,
    ]
    const limb: Limb = {
      id: `scaffold:${s}`,
      kind: 'scaffold',
      curve,
      w0: 74 - Math.abs(a0) * 10,
      w1: 18,
      to: null,
      from: null,
      seed: hashString(`scaffold:${s}:${opts.seed}`),
    }
    put(limb, 0)
    return { limb, angle: a }
  })

  const crownKids = inGrowthOrder(
    structure,
    root.children.filter((c) => structure.nodes[c].placement === 'crown'),
  )
  let maxRadius = 0
  crownKids.forEach((id, i) => {
    const slot = crownSlot(structure.nodes[id].growth ?? i, id)
    maxRadius = Math.max(maxRadius, slot.radius)
    const p = {
      x: centre.x + Math.sin(slot.angle) * slot.radius * TREE.ax,
      y: centre.y - Math.cos(slot.angle) * slot.radius * TREE.ay,
    }
    const heading = headingOf(sub(p, centre))
    const sc = scaffolds.reduce((best, s) => (Math.abs(s.angle - slot.angle) < Math.abs(best.angle - slot.angle) ? s : best))
    const r = seeded(hashString(id))
    const t = 0.82 + r() * 0.14
    const fork = cubicAt(sc.limb.curve, t)
    const along = cubicTangent(sc.limb.curve, t)
    const d = distance(fork, p)
    const limb: Limb = {
      id: `limb:${id}`,
      kind: 'branch',
      curve: [fork, add(fork, scale(along, d * 0.42)), sub(p, scale(fromHeading(heading), d * 0.3)), p],
      w0: lerp(sc.limb.w0, sc.limb.w1, t) * 0.78,
      w1: 9,
      to: id,
      from: sc.limb.id,
      seed: hashString(`limb:${id}`),
    }
    put(limb, 1)
    nodes[id] = node(id, 1, p, heading, limb.id, root.id)
    grow(id, p, heading, 2)
  })

  for (const id of root.children.filter((c) => structure.nodes[c].placement === 'aside')) {
    const p = { x: ASIDE.x, y: ASIDE.y }
    const start = { x: -TREE.baseWidth * 0.36, y: -TREE.trunkHeight * 0.32 }
    const limb: Limb = {
      id: `limb:${id}`,
      kind: 'shoot',
      curve: [start, add(start, scale(fromHeading(-1.5), 72)), sub(p, scale(fromHeading(ASIDE.heading), 58)), p],
      w0: 24,
      w1: 7,
      to: id,
      from: null,
      seed: hashString(`limb:${id}`),
    }
    put(limb, 1)
    nodes[id] = node(id, 1, p, ASIDE.heading, limb.id, root.id)
    grow(id, p, ASIDE.heading, 2)
  }

  function node(id: string, depth: number, p: Point, heading: number, limb: string | null, parent: string): LaidNode {
    const kind = structure.nodes[id].kind
    return {
      id,
      kind,
      depth,
      x: p.x,
      y: p.y,
      heading,
      size: kind === 'leaf' ? TREE.leafSize : TREE.branchSize,
      shown: true,
      olive: null,
      limb,
      parent,
    }
  }

  // A branch's children: open, they stand around it as medallions on twigs; closed, they are olives on it.
  function grow(parentId: string, at: Point, heading: number, depth: number) {
    const parent = structure.nodes[parentId]
    const open = opts.expanded.has(parentId)
    inGrowthOrder(structure, parent.children).forEach((id, j) => {
      const o = oliveSlot(j)
      const olive = add(at, scale(fromHeading(heading + o.offset), o.radius))
      if (!open) {
        fold(id, olive, heading, depth, parentId)
        return
      }
      const s = leafSlot(j, id)
      const a = heading + s.offset
      const p = add(at, scale(fromHeading(a), s.radius))
      const start = add(at, scale(fromHeading(lerp(heading, a, 0.5)), TREE.branchSize * 0.3))
      const limb: Limb = {
        id: `limb:${id}`,
        kind: 'twig',
        curve: [
          start,
          add(start, scale(fromHeading(lerp(heading, a, 0.4)), s.radius * 0.38)),
          sub(p, scale(fromHeading(a), s.radius * 0.3)),
          p,
        ],
        w0: 6,
        w1: 2.6,
        to: id,
        from: nodes[parentId].limb,
        seed: hashString(`limb:${id}`),
      }
      put(limb, 2)
      nodes[id] = { ...node(id, depth, p, a, limb.id, parentId), olive }
      if (structure.nodes[id].children.length) grow(id, p, a, depth + 1)
    })
  }

  function fold(id: string, olive: Point, heading: number, depth: number, parent: string) {
    nodes[id] = { ...node(id, depth, olive, heading, null, parent), shown: false, olive }
    for (const c of structure.nodes[id].children) fold(c, olive, heading, depth + 1, id)
  }

  const crownRadius = Math.max(TREE.minCrownRadius, maxRadius + 60)
  const crown = { cx: centre.x, cy: centre.y, rx: crownRadius * TREE.ax, ry: crownRadius * TREE.ay }
  const base = { x: 0, y: 0 }
  const trunkBox: Rect = {
    x: -TREE.pedestal.width / 2,
    y: socket.y,
    width: TREE.pedestal.width,
    height: TREE.trunkHeight + TREE.pedestal.top + TREE.pedestal.height,
  }
  // The frame holds the trunk, the medallions with their labels, and most of the canopy; leaves may reach past it.
  const crownBox: Rect = {
    x: crown.cx - crown.rx * 0.82,
    y: crown.cy - crown.ry * 0.8,
    width: crown.rx * 1.64,
    height: crown.ry * 0.8,
  }
  let bounds = unionRect(trunkBox, crownBox)
  for (const n of Object.values(nodes)) if (n.shown && n.kind !== 'root') bounds = unionRect(bounds, roomOf(n))
  return {
    nodes,
    limbs,
    limbOrder: order.sort((a, b) => a.rank - b.rank).map((o) => o.id),
    trunk: { base, socket, baseWidth: TREE.baseWidth, socketWidth: TREE.socketWidth, height: TREE.trunkHeight },
    crown,
    bounds,
  }
}

/** The room a shown node takes, its label's included. */
export function roomOf(n: Pick<LaidNode, 'x' | 'y' | 'size'>): Rect {
  return {
    x: n.x - n.size / 2 - TREE.label.side,
    y: n.y - n.size / 2 - 8,
    width: n.size + TREE.label.side * 2,
    height: n.size + 8 + TREE.label.below,
  }
}

/** What the camera frames to explore a branch: the branch with every part of it that shows. A leaf: its branch. */
export function focusRect(layout: TreeLayout, structure: TreeStructure, id: string): Rect {
  const start = structure.nodes[id]?.kind === 'leaf' ? structure.nodes[id].parent : id
  const n = start ? layout.nodes[start] : null
  if (!n || n.kind === 'root') return layout.bounds
  const points: Point[] = []
  let rect = roomOf(n)
  const visit = (nid: string) => {
    for (const c of structure.nodes[nid]?.children ?? []) {
      const ln = layout.nodes[c]
      if (ln?.shown) {
        rect = unionRect(rect, roomOf(ln))
        points.push(ln)
      }
      visit(c)
    }
  }
  visit(n.id)
  return points.length ? unionRect(rect, rectOfPoints(points, 30)) : rect
}

/** The limbs from the trunk out to a node, trunk side first: the path light takes to it. */
export function limbsTo(layout: TreeLayout, id: string): string[] {
  const out: string[] = []
  let limb = layout.nodes[id]?.limb ?? null
  for (let guard = 0; limb && guard < 32; guard++) {
    out.unshift(limb)
    limb = layout.limbs[limb]?.from ?? null
  }
  return out
}

/** How large a medallion is drawn at a zoom: it grows and shrinks with the tree, within limits, to stay legible. */
export const nodeZoom = (k: number) => clamp(k, 0.66, 1.18)
