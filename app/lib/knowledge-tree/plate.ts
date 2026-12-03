// The two approved pictures of the Lyceum olive, read as places: the whole tree on its pedestal (Course View) and
// the close-up under its canopy (Branch View). Where their limbs run, where a medallion can sit on them and how the
// bark faces there, where the pedestal's face is, where the sun is. Everything is measured on the pictures by
// scripts/art/tree_plate_maps.py and kept in plate/olive.json and plate/branch.json. Nothing here is drawn or
// repainted.
//
// A picture's wood doesn't grow: the whole tree offers five limbs, the close-up six places along its two limbs and
// three or four smaller places beside each. So the parts of a course take those places a page at a time (see
// "Pages" below): every part can be reached on the wood itself, and no more than a page is on it at once.

import closeUp from './plate/branch.json'
import scene from './plate/olive.json'
import { fitRect, visibleCentre, type Camera, type View } from './camera'
import { clamp, type Point, type Rect } from './geometry'
import type { TreeUI } from './interaction'
import type { LabelSide } from './labels'
import { inGrowthOrder, pathTo, type TreeStructure } from './structure'

/** A place on the bark where a medallion sits. Pixels of the picture. */
export type PlateSeat = {
  x: number
  y: number
  /** Its diameter there: nearer wood carries a larger medallion. */
  size: number
  /** How near the bark is (0 far … 1 nearest), from the depth estimate. */
  depth: number
  /** How the bark faces under it, in degrees: the medallion lies flat on it. */
  rx: number
  ry: number
  /** How lit the bark under it is in the picture (0 … 1). */
  lit: number
  /** Where its light comes from on screen (a unit vector). */
  light: [number, number]
  /** The limb's width there. */
  width: number
  /** The share of it that foliage hanging in front of the limb hides. */
  hidden: number
  /** Which side of it has room for its name. */
  label: LabelSide
  /** The way the golden light takes along the wood to reach it, from where its limb leaves the trunk. */
  route: string
  routeLength: number
}

export type PlateSprite = { src: string; x: number; y: number; width: number; height: number }

export type PlateLimb = {
  id: string
  /** Its number in the picture's thread map (see PlateBase.thread). */
  thread: number
  /** The place of the limb's own medallion, and of the smaller ones along it. */
  anchor: PlateSeat
  slots: PlateSeat[]
  path: string
  /** Its usual width. */
  tube: number
  /** What a camera must hold to show the limb's medallions. */
  frame: Rect
  /** The bark's own grooves along the limb: where the golden light runs. */
  energy: PlateSprite | null
}

/** What both pictures have: what the living picture and the layers over it need. */
export type PlateBase = {
  id: string
  /** Where its files are served from. */
  base: string
  size: { width: number; height: number }
  sun: Point
  plate: string
  /** R: nearness, G: how much a pixel sways (foliage), B: where the light shafts are. Half the picture's size. */
  maps: string
  /**
   * The golden thread. R: how bright (a thin vein in the bark's grooves along each limb, with its glow), G: which
   * limb (its number times 32), B: how far along the way from the roots, as a share of `threadSpan` pixels.
   */
  thread: string
  threadSpan: number
  /** Alpha: what a medallion shows through (clear where foliage hangs in front of its limb). */
  occlusion: string
  /** Alpha: the bark, where a shadow or the golden light can fall. */
  surface: string
  /** The picture's own light, blurred. */
  light: string
  depth: { tree: number; far: number; near: number }
}

/** The whole tree (Course View). */
export type Plate = PlateBase & {
  trunk: { path: string; width: number; length: number; energy: PlateSprite | null }
  /** The band of the pedestal's face the course's name is carved in: its corners on the picture, and its own size. */
  pedestal: { quad: [number, number][]; box: { width: number; height: number }; depth: number }
  limbs: PlateLimb[]
}

/** A place for a part of a branch in the close-up, with the smaller places beside it along the same limb. */
export type CloseSeat = PlateSeat & {
  limb: string
  /** Where its name goes when there is no room at its usual side. */
  fallback: LabelSide
  beads: PlateSeat[]
}

export type CloseLimb = { id: string; thread: number; path: string; tube: number; energy: PlateSprite | null }

/** The close-up under the canopy (Branch View): one place, shown for whichever main branch is open. */
export type ClosePlate = PlateBase & {
  limbs: CloseLimb[]
  /** In the order a branch's parts take them. */
  seats: CloseSeat[]
  /** What a camera must keep clear of the inspector: every seat and every smaller place. */
  frame: Rect
}

export const OLIVE_PLATE: Plate = { ...(scene as unknown as Omit<Plate, 'base'>), base: '/images/lyceo/tree/olive/' }

export const BRANCH_PLATE: ClosePlate = { ...(closeUp as unknown as Omit<ClosePlate, 'base'>), base: '/images/lyceo/tree/branch/' }

export const plateUrl = (plate: Pick<PlateBase, 'base'>, file: string) => `${plate.base}${file}`

/**
 * The approved medallion (a travertine face in an antique brass rim), and where its stone face is inside its square,
 * as shares of the square's side: measured by scripts/art/tree_props.py. A state's material and an engraving are
 * laid on that face; the picture itself is one, the same for every part of every course.
 */
export const MEDALLION = {
  src: '/images/lyceo/tree/props/medallion.webp',
  face: { cx: 0.5144, cy: 0.4941, rx: 0.4001, ry: 0.4271, turn: -3.4 },
}

/** The approved hanging foliage: sharp, and small and out of focus (a frond right by the lens). */
export const FROND = {
  src: '/images/lyceo/tree/props/frond.webp',
  soft: '/images/lyceo/tree/props/frond-soft.webp',
  /** Its width over its height. */
  aspect: 760 / 888,
}

// ---------------------------------------------------------------------------------------------------------------
// Which part of a course sits where
// ---------------------------------------------------------------------------------------------------------------

export type PlatePlacement = {
  limbs: {
    limb: PlateLimb
    /** The branch that took this limb. */
    node: string
    /** Its first parts, on the places along the limb. */
    slots: { seat: PlateSeat; node: string }[]
    /** Parts of the branch the limb has no place for: they are in the inspector and the list. */
    more: number
  }[]
  /** Branches the picture has no limb for. */
  unplaced: string[]
}

/**
 * The course's branches on the picture's limbs, in the order they joined the course: a branch keeps its limb when
 * others join, and the parts of a branch keep their places along it.
 */
export function placeOnPlate(structure: TreeStructure, plate: Plate): PlatePlacement {
  const root = structure.nodes[structure.root]
  const branches = root ? inGrowthOrder(structure, root.children) : []
  const out: PlatePlacement = { limbs: [], unplaced: branches.slice(plate.limbs.length) }
  branches.slice(0, plate.limbs.length).forEach((id, i) => {
    const limb = plate.limbs[i]
    const kids = inGrowthOrder(structure, structure.nodes[id].children)
    out.limbs.push({
      limb,
      node: id,
      slots: kids.slice(0, limb.slots.length).map((node, j) => ({ seat: limb.slots[j], node })),
      more: Math.max(0, kids.length - limb.slots.length),
    })
  })
  return out
}

/** The seat a node is shown on, if it is on the picture: its own, or the nearest part above it that has one. */
export function seatOf(structure: TreeStructure, placement: PlatePlacement, id: string, open: string | null) {
  let at: string | null = id
  for (let guard = 0; at && guard < 16; guard++) {
    for (const l of placement.limbs) {
      if (l.node === at) return { limb: l.limb, seat: l.limb.anchor, node: at }
      if (l.node === open) {
        const slot = l.slots.find((s) => s.node === at)
        if (slot) return { limb: l.limb, seat: slot.seat, node: at }
      }
    }
    at = structure.nodes[at]?.parent ?? null
  }
  return null
}

// ---------------------------------------------------------------------------------------------------------------
// Pages: every part of a course on the wood, a page at a time, each part always on the same page and at the same
// place. The part that joined i-th is on page ⌊i / places⌋, at place i mod places: it keeps both when others join.
// ---------------------------------------------------------------------------------------------------------------

/** The page a part is on, by the order it joined its parent in. */
export const pageOf = (index: number, per: number) => (per > 0 ? Math.floor(index / per) : 0)

export type Page = {
  /** Whose parts these are. */
  parent: string
  page: number
  pages: number
  /** How many places a page has. */
  per: number
  total: number
  /** The parts on this page, each at its place (0 … per - 1). */
  items: { node: string; place: number }[]
}

/** One page of a parent's parts (given in the order they joined). A page that doesn't exist becomes the nearest. */
export function pageItems(parent: string, parts: string[], per: number, page: number): Page {
  const places = Math.max(1, per)
  const pages = Math.max(1, Math.ceil(parts.length / places))
  const at = clamp(Math.round(page) || 0, 0, pages - 1)
  return { parent, page: at, pages, per: places, total: parts.length, items: parts.slice(at * places, (at + 1) * places).map((node, place) => ({ node, place })) }
}

/** What a page holds, in words: "1–5" or "7". */
export const pageRange = (page: number, per: number, total: number) => {
  const from = page * per + 1
  const to = Math.min(total, (page + 1) * per)
  return from === to ? `${from}` : `${from}–${to}`
}

export type PlateScene = {
  /** The whole tree, or the close-up of one main branch. */
  stage: 'course' | 'close'
  /** The course's main branches on the limbs of the whole tree. */
  limbs: Page
  /** The main branch the close-up shows, and its parts on the close-up's seats. */
  branch: string | null
  parts: Page | null
  /** The part that is open in the close-up (one with parts of its own), the place it is at, and those parts beside it. */
  open: string | null
  openPlace: number | null
  beads: Page | null
}

/**
 * What is on the wood, from what the student has open. The page of each level follows the selection (the page that
 * holds what is open or selected); where nothing of a level is selected, it is the page the student turned to.
 */
export function plateScene(
  structure: TreeStructure,
  ui: Pick<TreeUI, 'selected' | 'expanded'>,
  turned: Record<string, number>,
  course: Plate,
  close: ClosePlate,
): PlateScene {
  const nodes = structure.nodes
  const on = new Set<string>([...ui.expanded, ...(ui.selected ? pathTo(structure, ui.selected) : [])])
  const page = (parent: string, per: number) => {
    const parts = inGrowthOrder(structure, nodes[parent]?.children ?? [])
    const held = parts.findIndex((p) => on.has(p))
    return pageItems(parent, parts, per, held >= 0 ? pageOf(held, per) : (turned[parent] ?? 0))
  }
  const limbs = page(structure.root, course.limbs.length)
  const first = ui.expanded[0]
  const branch = first && nodes[first]?.kind === 'branch' && nodes[first].parent === structure.root ? first : null
  if (!branch) return { stage: 'course', limbs, branch: null, parts: null, open: null, openPlace: null, beads: null }
  const parts = page(branch, close.seats.length)
  const second = ui.expanded[1]
  const at = second ? parts.items.find((i) => i.node === second) : undefined
  const open = at && nodes[at.node]?.kind === 'branch' ? at.node : null
  const openPlace = open && at ? at.place : null
  const places = openPlace === null ? 0 : close.seats[openPlace].beads.length
  return { stage: 'close', limbs, branch, parts, open, openPlace, beads: open && places > 0 ? page(open, places) : null }
}

export type Shown = { stage: 'course' | 'close'; node: string; seat: PlateSeat; energy: PlateSprite | null }

/**
 * Where a node is on the wood right now: its own medallion, or that of the nearest part above it that has one on the
 * page shown. Null when none is (it is on another page, or the close-up shows another branch).
 */
export function whereShown(structure: TreeStructure, s: PlateScene, id: string, course: Plate, close: ClosePlate): Shown | null {
  let at: string | null = id
  for (let guard = 0; at && guard < 16; guard++) {
    if (s.stage === 'close') {
      const bead = s.beads?.items.find((i) => i.node === at)
      if (bead && s.openPlace !== null) {
        const seat = close.seats[s.openPlace]
        return { stage: 'close', node: at, seat: seat.beads[bead.place], energy: close.limbs.find((l) => l.id === seat.limb)?.energy ?? null }
      }
      const part = s.parts?.items.find((i) => i.node === at)
      if (part) {
        const seat = close.seats[part.place]
        return { stage: 'close', node: at, seat, energy: close.limbs.find((l) => l.id === seat.limb)?.energy ?? null }
      }
    } else {
      const limb = s.limbs.items.find((i) => i.node === at)
      if (limb) return { stage: 'course', node: at, seat: course.limbs[limb.place].anchor, energy: course.limbs[limb.place].energy }
    }
    at = structure.nodes[at]?.parent ?? null
  }
  return null
}

// ---------------------------------------------------------------------------------------------------------------
// The camera: on rails. The whole picture, or one limb; never a free orbit.
// ---------------------------------------------------------------------------------------------------------------

// A camera here says which point of the picture is at the middle of the scene, and how large the picture is drawn.

/**
 * Keeps the picture over the scene: no edge of it may come inside. `past` lets its right edge come in by that many
 * screen pixels, for the part of the scene the inspector covers (the scene continues the picture there, mirrored).
 */
export function clampToPlate(cam: Camera, size: Plate['size'], view: View, past = 0): Camera {
  const k = Math.max(cam.k, view.width / size.width, view.height / size.height)
  const hw = view.width / 2 / k
  const hh = view.height / 2 / k
  return { k, x: clamp(cam.x, hw, size.width - hw + past / k), y: clamp(cam.y, hh, size.height - hh) }
}

/** How far the picture's right edge may come in under the inspector: all but a margin of what the inspector covers. */
export const pastRightEdge = (view: View) => Math.max(0, view.insets.right - 64)

/** The whole picture, covering the scene. `focusX` says which part stays in sight when its sides are cut. */
export function plateOverview(size: Plate['size'], view: View, focusX = 0.545): Camera {
  const k = Math.max(view.width / size.width, view.height / size.height)
  return clampToPlate({ x: size.width * focusX, y: size.height / 2, k }, size, view)
}

/**
 * The camera on one limb: close enough to read its medallions, in the part of the scene nothing covers. Given as the
 * point of the picture at the middle of the scene, like the overview, so the two can be glided between.
 */
export function limbShot(limb: PlateLimb, size: Plate['size'], view: View, overviewK: number): Camera {
  const pad = 96
  const rect: Rect = { x: limb.frame.x - pad, y: limb.frame.y - pad, width: limb.frame.width + pad * 2, height: limb.frame.height + pad * 2 }
  const shot = fitRect(rect, view, { pad: 8, minK: overviewK * 1.22, maxK: overviewK * 1.85 })
  // fitRect centres in the uncovered part; say it as the point at the scene's own middle.
  const c = visibleCentre(view)
  const middle = { x: shot.x + (view.width / 2 - c.x) / shot.k, y: shot.y + (view.height / 2 - c.y) / shot.k, k: shot.k }
  // A limb at the picture's right edge can only be brought clear of the inspector by letting that edge come in
  // under it.
  return clampToPlate(middle, size, view, pastRightEdge(view))
}

/**
 * How much closer than "the picture covers the scene" the close-up rests: it arrives still pushing in, by this much,
 * so the move toward the limb carries through the change of picture.
 */
export const CLOSE_PUSH = 1.03

/**
 * The camera on the close-up: the picture covering the scene, its seats in the part nothing covers. It doesn't move
 * while the close-up is explored: this picture is already near.
 */
export function closeShot(plate: ClosePlate, view: View): Camera {
  const k = Math.max(view.width / plate.size.width, view.height / plate.size.height) * CLOSE_PUSH
  const c = visibleCentre(view)
  const fx = plate.frame.x + plate.frame.width / 2
  const fy = plate.frame.y + plate.frame.height / 2
  return clampToPlate({ x: fx + (view.width / 2 - c.x) / k, y: fy + (view.height / 2 - c.y) / k, k }, plate.size, view)
}

/** Where a point of a picture is on screen under a camera given as the point at the scene's middle. */
export const onScreen = (cam: Camera, view: View, p: Point): Point => ({ x: (p.x - cam.x) * cam.k + view.width / 2, y: (p.y - cam.y) * cam.k + view.height / 2 })

/**
 * The side a seat's name goes on: its usual side while the name stays clear of the inspector there, its other side
 * otherwise. `room` is the widest a name is, in screen pixels.
 */
export function nameSide(seat: PlateSeat & { fallback?: LabelSide }, cam: Camera, view: View, room = 190): LabelSide {
  if (seat.label !== 'right' || !seat.fallback) return seat.label
  const edge = onScreen(cam, view, seat).x + (seat.size * cam.k) / 2 + 8 + room
  return edge <= view.width - view.insets.right - 6 ? 'right' : seat.fallback
}

/** How far the camera has pushed in from the overview, 0 … 1 (drives depth of field and the parallax of the push). */
export const pushIn = (k: number, overviewK: number) => clamp((k / overviewK - 1) / 0.5, 0, 1)

/** The CSS transform that puts the picture under a camera (origin at its top left). */
export function plateTransform(cam: Camera, view: View): string {
  const tx = view.width / 2 - cam.x * cam.k
  const ty = view.height / 2 - cam.y * cam.k
  return `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${cam.k.toFixed(5)})`
}

// ---------------------------------------------------------------------------------------------------------------
// The pedestal: the course's name on its face, in the face's own perspective
// ---------------------------------------------------------------------------------------------------------------

/**
 * The CSS matrix3d that lays a `box` (its origin at its top left) onto four corners of the picture, given clockwise
 * from the top left. A plane seen in perspective: text on it narrows as the stone recedes.
 */
export function quadMatrix(quad: [number, number][], box: { width: number; height: number }): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad
  const dx1 = x1 - x2
  const dx2 = x3 - x2
  const dx3 = x0 - x1 + x2 - x3
  const dy1 = y1 - y2
  const dy2 = y3 - y2
  const dy3 = y0 - y1 + y2 - y3
  const det = dx1 * dy2 - dx2 * dy1
  const g = det === 0 ? 0 : (dx3 * dy2 - dx2 * dy3) / det
  const h = det === 0 ? 0 : (dx1 * dy3 - dx3 * dy1) / det
  const a = x1 - x0 + g * x1
  const b = x3 - x0 + h * x3
  const d = y1 - y0 + g * y1
  const e = y3 - y0 + h * y3
  const w = box.width
  const t = box.height
  // Column-major, as CSS takes it.
  return [a / w, d / w, 0, g / w, b / t, e / t, 0, h / t, 0, 0, 1, 0, x0, y0, 0, 1]
}

/** Where a point of the box lands on the picture under that matrix. */
export function throughQuad(m: number[], p: Point): Point {
  const w = m[3] * p.x + m[7] * p.y + m[15]
  return { x: (m[0] * p.x + m[4] * p.y + m[12]) / w, y: (m[1] * p.x + m[5] * p.y + m[13]) / w }
}

export const matrix3d = (m: number[]) => `matrix3d(${m.map((v) => Number(v.toFixed(6))).join(',')})`

export type Inscription = { lines: string[]; size: number; spacing: number }

/**
 * A course's name as it is carved: capitals, on one line when it fits at a size that reads, on two otherwise. The
 * size is in the box's own pixels; a capital with its spacing takes about `0.66 + spacing` of it.
 */
export function inscribe(name: string, box: { width: number; height: number }): Inscription {
  const text = name.trim().replace(/\s+/g, ' ').toUpperCase() || ' '
  const room = box.width * 0.94
  const widthOf = (s: string, spacing: number) => s.length * (0.66 + spacing)
  const one = Math.min(box.height * 0.62, room / widthOf(text, 0.14))
  if (one >= box.height * 0.36 || !text.includes(' ')) return { lines: [text], size: one, spacing: 0.14 }
  // Two lines, split at the space nearest the middle.
  const words = text.split(' ')
  let best = 1
  let bestGap = Infinity
  for (let i = 1; i < words.length; i++) {
    const gap = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length)
    if (gap < bestGap) {
      bestGap = gap
      best = i
    }
  }
  const lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')]
  const longest = Math.max(lines[0].length, lines[1].length)
  const size = Math.min(box.height * 0.4, room / (longest * (0.66 + 0.1)))
  return { lines, size, spacing: 0.1 }
}
