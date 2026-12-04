// The approved pictures of the Lyceum olive, read as places: the whole tree on its pedestal (Course View) and the
// close view of each of its five limbs (Branch View). Where their limbs run, where a medallion can sit on them and
// how the bark faces there, where the pedestal's face is, where the sun is. Everything is measured on the pictures
// by scripts/art/tree_plate_maps.py and kept in plate/olive.json, plate/limb-*.json and plate/branch.json. Nothing
// here is drawn or repainted.
//
// A picture's wood doesn't grow: the whole tree offers five limbs, a close-up five or six places along its wood and
// three or four smaller places beside each. So the parts of a course take those places a page at a time (see
// "Pages" below): every part can be reached on the wood itself, and no more than a page is on it at once.

import closeUp from './plate/branch.json'
import crown from './plate/limb-crown.json'
import eastHigh from './plate/limb-east-high.json'
import east from './plate/limb-east.json'
import westLow from './plate/limb-west-low.json'
import west from './plate/limb-west.json'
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
  /** The place of the limb's own medallion. `slots`: smaller places along it, where a picture was given some. */
  anchor: PlateSeat
  slots: PlateSeat[]
  path: string
  /** Its usual width. */
  tube: number
  /** What a camera must hold to show the limb's medallions. */
  frame: Rect
  /** The bark's own grooves along the limb: where the golden light runs. */
  energy: PlateSprite | null
  /**
   * The close view of this limb: the picture a branch that took it opens in. A limb without one opens in the
   * close-up the scene keeps for that (see closeOf).
   */
  close?: ClosePlate
}

/** What every picture has: what the living picture and the layers over it need. */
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

/** A close-up (Branch View): the wood a branch's parts sit on while that branch is open. */
export type ClosePlate = PlateBase & {
  limbs: CloseLimb[]
  /** In the order a branch's parts take them. */
  seats: CloseSeat[]
  /** What a camera must keep clear of the inspector: every seat and every smaller place. */
  frame: Rect
  /**
   * Whether the approved hanging foliage is hung in front of it: only for a picture made without a foreground of
   * its own. A limb's own close-up is shown as it was approved, nothing in front of it.
   */
  fronds?: boolean
}

const closeAt = (json: unknown, base: string): ClosePlate => ({ ...(json as Omit<ClosePlate, 'base'>), base })

/**
 * The close view of each limb of the whole tree, by the limb's id. The five pictures were approved with the overview
 * (2026-12-04), each named after the area the synthetic course SYN 210 has on that limb: "modeling" is the crown,
 * "time-response" the upper east limb, "stability" the west limb, "frequency-methods" the east limb and
 * "control-design" the lower west limb. They are pictures of the tree's limbs, so they go by the limb: whichever
 * branch of whichever course takes a limb opens in that limb's picture.
 */
export const LIMB_PLATES: Record<string, ClosePlate> = {
  crown: closeAt(crown, '/images/lyceo/tree/limbs/crown/'),
  'east-high': closeAt(eastHigh, '/images/lyceo/tree/limbs/east-high/'),
  west: closeAt(west, '/images/lyceo/tree/limbs/west/'),
  east: closeAt(east, '/images/lyceo/tree/limbs/east/'),
  'west-low': closeAt(westLow, '/images/lyceo/tree/limbs/west-low/'),
}

const whole = scene as unknown as Omit<Plate, 'base'>

export const OLIVE_PLATE: Plate = { ...whole, base: '/images/lyceo/tree/olive/', limbs: whole.limbs.map((l) => (LIMB_PLATES[l.id] ? { ...l, close: LIMB_PLATES[l.id] } : l)) }

/**
 * The close-up made before the limbs had pictures of their own: one place, shown for a limb that has none. Every
 * limb of the approved overview has its own, so today no course opens in this one.
 */
export const BRANCH_PLATE: ClosePlate = { ...closeAt(closeUp, '/images/lyceo/tree/branch/'), fronds: true }

/** The picture a limb's branch opens in: the limb's own close view, or the one kept for a limb without. */
export const closeOf = (limb: Pick<PlateLimb, 'close'> | null | undefined, general: ClosePlate): ClosePlate => limb?.close ?? general

export const plateUrl = (plate: Pick<PlateBase, 'base'>, file: string) => `${plate.base}${file}`

/**
 * The medallion of a limb, as approved with the overview (the kit's medallion.css): a disc 5.4% of the picture's
 * width, between 52 and 90 pixels on screen, with its name on a tag under it in letters 1.11% of that width, between
 * 13 and 18 pixels. Given the scale the whole picture is drawn at, both in pixels of the picture.
 */
export function limbMedallion(size: PlateBase['size'], k: number): { disc: number; letters: number } {
  const scale = k > 0 ? k : 1
  return { disc: clamp(0.054 * size.width * scale, 52, 90) / scale, letters: clamp(0.0111 * size.width * scale, 13, 18) / scale }
}

/**
 * The medallion of a part or a skill in a close-up (a travertine face in an antique brass rim), and where its stone
 * face is inside its square, as shares of the square's side: measured by scripts/art/tree_props.py. A state's
 * material and an engraving are laid on that face; the picture itself is one, the same for every part.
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
  /** The main branch the close-up shows, the picture it is shown in (its limb's), and its parts on that picture's seats. */
  branch: string | null
  close: ClosePlate | null
  parts: Page | null
  /** The part that is open in the close-up (one with parts of its own), the place it is at, and those parts beside it. */
  open: string | null
  openPlace: number | null
  beads: Page | null
}

/**
 * What is on the wood, from what the student has open. The page of each level follows the selection (the page that
 * holds what is open or selected); where nothing of a level is selected, it is the page the student turned to.
 * A branch opens in the close view of the limb it is on; `general` is the close-up for a limb that has none.
 */
export function plateScene(
  structure: TreeStructure,
  ui: Pick<TreeUI, 'selected' | 'expanded'>,
  turned: Record<string, number>,
  course: Plate,
  general: ClosePlate,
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
  if (!branch) return { stage: 'course', limbs, branch: null, close: null, parts: null, open: null, openPlace: null, beads: null }
  const taken = limbs.items.find((i) => i.node === branch)
  const close = closeOf(taken ? course.limbs[taken.place] : null, general)
  const parts = page(branch, close.seats.length)
  const second = ui.expanded[1]
  const at = second ? parts.items.find((i) => i.node === second) : undefined
  const open = at && nodes[at.node]?.kind === 'branch' ? at.node : null
  const openPlace = open && at ? at.place : null
  const places = openPlace === null ? 0 : close.seats[openPlace].beads.length
  return { stage: 'close', limbs, branch, close, parts, open, openPlace, beads: open && places > 0 ? page(open, places) : null }
}

/**
 * Where the golden thread flows, for each picture: by a limb's number in the thread map, 1 where the limb carries a
 * part of the course on the page shown and 0 where it carries none. The thread is the tree's own ambient light,
 * the same whatever has been confirmed; it only keeps to the wood that holds something.
 */
export function threadsOn(s: PlateScene, course: Plate): { course: number[]; close: number[] } {
  const whole = Array<number>(8).fill(0)
  for (const i of s.limbs.items) whole[course.limbs[i.place].thread] = 1
  const near = Array<number>(8).fill(0)
  const close = s.close
  if (close)
    for (const i of s.parts?.items ?? []) {
      const limb = close.limbs.find((l) => l.id === close.seats[i.place].limb)
      if (limb) near[limb.thread] = 1
    }
  return { course: whole, close: near }
}

export type Shown = { stage: 'course' | 'close'; node: string; seat: PlateSeat; energy: PlateSprite | null }

/**
 * Where a node is on the wood right now: its own medallion, or that of the nearest part above it that has one on the
 * page shown. Null when none is (it is on another page, or the close-up shows another branch).
 */
export function whereShown(structure: TreeStructure, s: PlateScene, id: string, course: Plate): Shown | null {
  let at: string | null = id
  const close = s.close
  for (let guard = 0; at && guard < 16; guard++) {
    if (s.stage === 'close' && close) {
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
export function clampToPlate(cam: Camera, size: PlateBase['size'], view: View, past = 0): Camera {
  const k = Math.max(cam.k, view.width / size.width, view.height / size.height)
  const hw = view.width / 2 / k
  const hh = view.height / 2 / k
  return { k, x: clamp(cam.x, hw, size.width - hw + past / k), y: clamp(cam.y, hh, size.height - hh) }
}

/** How far the picture's right edge may come in under the inspector: all but a margin of what the inspector covers. */
export const pastRightEdge = (view: View) => Math.max(0, view.insets.right - 64)

/**
 * What has to stay in sight of the whole tree when the scene cuts its sides: every limb's medallion, with the room
 * its name takes under it. In the picture's pixels.
 */
export function plateKeep(plate: Pick<Plate, 'limbs'>): Rect {
  const seats = plate.limbs.map((l) => l.anchor)
  if (!seats.length) return { x: 0, y: 0, width: 0, height: 0 }
  const half = Math.max(...seats.map((s) => s.size)) / 2
  // A name is at most 13 letters' height wide, in letters a fifth of the disc: about 1.3 discs to each side.
  const side = half * 2.6
  const x0 = Math.min(...seats.map((s) => s.x)) - side
  const x1 = Math.max(...seats.map((s) => s.x)) + side
  const y0 = Math.min(...seats.map((s) => s.y)) - half - 12
  const y1 = Math.max(...seats.map((s) => s.y)) + half + 44
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

/**
 * The whole picture, covering the scene: the approved framing, as small as the picture can be drawn.
 *
 * It is framed against the window, not against the scene alone: where a menu stands at the scene's left (`view.lead`
 * pixels of it), the picture is laid out as if it reached under that menu, its middle at the middle of the two
 * together. So opening or closing the menu moves nothing of the picture: the menu covers more or less of its left.
 * What the scene itself shows is then kept on the medallions: if its sides would cut one, it moves over just enough
 * to hold them all; in a scene too narrow for all of them, it holds their middle.
 */
export function plateOverview(plate: Pick<Plate, 'size' | 'limbs'>, view: View): Camera {
  const { width: W, height: H } = plate.size
  const lead = Math.max(0, view.lead ?? 0)
  const k = Math.max((view.width + lead) / W, view.height / H)
  const keep = plateKeep(plate)
  // Along one way: the point wanted at the scene's middle, moved only as far as keeps `from … from + length` in sight.
  const hold = (wanted: number, half: number, from: number, length: number) => {
    const least = from + length - half
    const most = from + half
    return least <= most ? clamp(wanted, least, most) : from + length / 2
  }
  const x = hold(W / 2 + lead / 2 / k, view.width / 2 / k, keep.x, keep.width)
  const y = hold(H / 2, view.height / 2 / k, keep.y, keep.height)
  return clampToPlate({ x, y, k }, plate.size, view)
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

const closeScale = (plate: ClosePlate, view: View) => Math.max(view.width / plate.size.width, view.height / plate.size.height) * CLOSE_PUSH
/** The part of the scene nothing covers, in pixels of a picture drawn at scale k. */
const roomIn = (view: View, k: number) => ({ width: (view.width - view.insets.left - view.insets.right) / k, height: (view.height - view.insets.top - view.insets.bottom) / k })

/**
 * Whether the scene shows all the close-up's seats at once, beside whatever covers part of it. A picture can't be
 * drawn smaller than covering the scene, so a narrow window beside the inspector may not.
 */
export function closeFits(plate: ClosePlate, view: View): boolean {
  const room = roomIn(view, closeScale(plate, view))
  return plate.frame.width <= room.width && plate.frame.height <= room.height
}

/**
 * The camera on the close-up: the picture covering the scene, its seats in the part nothing covers. Where they all
 * fit there it doesn't move while the close-up is explored: this picture is already near. Where they don't (a small
 * window), it shows the stretch of them around `focus`, what is being looked at, and no more of what lies past the
 * outermost seat than it must; with nothing looked at, their middle.
 */
export function closeShot(plate: ClosePlate, view: View, focus: Point | null = null): Camera {
  const k = closeScale(plate, view)
  const c = visibleCentre(view)
  const room = roomIn(view, k)
  const along = (from: number, length: number, space: number, at: number | undefined) =>
    length <= space || at === undefined ? from + length / 2 : clamp(at, from + space / 2, from + length - space / 2)
  const fx = along(plate.frame.x, plate.frame.width, room.width, focus?.x)
  const fy = along(plate.frame.y, plate.frame.height, room.height, focus?.y)
  return clampToPlate({ x: fx + (view.width / 2 - c.x) / k, y: fy + (view.height / 2 - c.y) / k, k }, plate.size, view)
}

/**
 * What the close-up's camera keeps in sight in a scene too small for all its seats: the part the keyboard is on;
 * else the part that is open, together with the skills beside it (so the camera stays put from one skill to the
 * next); else the part that is selected; else, in a branch just opened, its first part, so that such a scene shows
 * where the branch begins and not a stretch of wood between two of its places. Null where there is no part to look
 * at. In the picture's pixels.
 */
export function closeFocus(s: PlateScene, focused: string | null, selected: string | null): Point | null {
  const parts = s.parts
  const close = s.close
  if (!parts || !close) return null
  const seatOf = (id: string | null) => {
    const part = id ? parts.items.find((i) => i.node === id) : undefined
    return part ? close.seats[part.place] : null
  }
  const open = s.openPlace !== null ? close.seats[s.openPlace] : null
  const beads = open && s.beads ? s.beads.items : []
  const ofOpen = (id: string | null) => !!id && !!open && (id === s.open || beads.some((i) => i.node === id))
  const on = ofOpen(focused) ? null : seatOf(focused)
  if (on) return { x: on.x, y: on.y }
  if (open) {
    const all = [open, ...beads.map((i) => open.beads[i.place])]
    const xs = all.map((p) => p.x)
    const ys = all.map((p) => p.y)
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  }
  const chosen = seatOf(selected) ?? (parts.items[0] ? close.seats[parts.items[0].place] : null)
  return chosen ? { x: chosen.x, y: chosen.y } : null
}

/**
 * The point of the scene a picture can be shrunk about, down to just covering it, without an edge of it coming
 * inside: the one that splits the scene as the picture's overhang is split between its two sides. As shares of the
 * scene's width and height. The close-up arrives by growing from there (see CLOSE_PUSH).
 */
export function coverOrigin(cam: Camera, view: View, size: PlateBase['size']): Point {
  const left = cam.x * cam.k - view.width / 2
  const right = (size.width - cam.x) * cam.k - view.width / 2
  const top = cam.y * cam.k - view.height / 2
  const bottom = (size.height - cam.y) * cam.k - view.height / 2
  const split = (a: number, b: number) => (a + b > 1e-6 ? clamp(a / (a + b), 0, 1) : 0.5)
  return { x: split(left, right), y: split(top, bottom) }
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

/** The room a name takes on screen at a side of its medallion (pixels; a name is at most this large). */
const NAME = { width: 178, height: 46, gap: 7 }

/**
 * How far a name above or below its medallion is moved sideways (screen pixels) so it stays in the part of the scene
 * nothing covers: a medallion right beside the inspector has its name end where the inspector begins.
 */
export function nameShift(seat: PlateSeat, side: LabelSide, cam: Camera, view: View): number {
  if (side !== 'above' && side !== 'below') return 0
  const x = onScreen(cam, view, seat).x
  const max = view.width - view.insets.right - 6 - NAME.width / 2
  const min = Math.min(max, view.insets.left - 14 + NAME.width / 2)
  return Math.round(clamp(x, min, max) - x)
}

/**
 * Where the name of the part that is open goes, now that its skills sit beside it: the first place where the name
 * covers none of them and stays in the part of the scene nothing covers. Above it, below it, at its right, at its
 * left; then above or below it moved to one side, which is what a limb that climbs across the picture leaves free
 * (its skills then sit up one side of the part and down the other). `shift`: how far it is moved sideways, in screen
 * pixels, where it is above or below.
 */
export function openNamePlace(seat: PlateSeat, beside: PlateSeat[], cam: Camera, view: View): { side: LabelSide; shift: number } {
  const at = onScreen(cam, view, seat)
  const half = (seat.size * cam.k) / 2
  const held = nameShift(seat, 'above', cam, view)
  const box = (side: LabelSide, shift: number): Rect =>
    side === 'above'
      ? { x: at.x + shift - NAME.width / 2, y: at.y - half - NAME.gap - NAME.height, width: NAME.width, height: NAME.height }
      : side === 'below'
        ? { x: at.x + shift - NAME.width / 2, y: at.y + half + NAME.gap, width: NAME.width, height: NAME.height }
        : side === 'right'
          ? { x: at.x + half - 13, y: at.y - NAME.height / 2, width: NAME.width, height: NAME.height }
          : { x: at.x - half + 13 - NAME.width, y: at.y - NAME.height / 2, width: NAME.width, height: NAME.height }
  const clear = (b: Rect) =>
    b.x >= view.insets.left - 14 &&
    b.x + b.width <= view.width - view.insets.right &&
    b.y >= 64 &&
    b.y + b.height <= view.height - view.insets.bottom + 6 &&
    beside.every((p) => {
      const c = onScreen(cam, view, p)
      const r = (p.size * cam.k) / 2 + 3
      // The nearest point of the box to the small medallion's middle is farther than its radius.
      const nx = clamp(c.x, b.x, b.x + b.width)
      const ny = clamp(c.y, b.y, b.y + b.height)
      return Math.hypot(c.x - nx, c.y - ny) > r
    })
  const places: [LabelSide, number][] = [
    ['above', held],
    ['below', held],
    ['right', 0],
    ['left', 0],
  ]
  // To one side: still over part of its medallion, so it reads as that medallion's name.
  for (const aside of [48, -48, 84, -84]) places.push(['above', held + aside], ['below', held + aside])
  for (const [side, shift] of places) if (clear(box(side, shift))) return { side, shift }
  return { side: 'above', shift: held }
}

/** The side of that place alone. */
export const openNameSide = (seat: PlateSeat, beside: PlateSeat[], cam: Camera, view: View): LabelSide => openNamePlace(seat, beside, cam, view).side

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

/**
 * The part of the picture a carved name's letters take: the box around them, in the picture's pixels. They stand in
 * the middle of the pedestal's band, in its perspective (a line is 1.12 of the size tall).
 */
export function inscriptionReach(carved: Inscription, pedestal: { quad: [number, number][]; box: { width: number; height: number } }): Rect {
  const { box } = pedestal
  const longest = Math.max(...carved.lines.map((l) => l.length))
  const w = Math.min(box.width, longest * (0.66 + carved.spacing) * carved.size)
  const h = Math.min(box.height, carved.lines.length * carved.size * 1.12)
  const m = quadMatrix(pedestal.quad, box)
  const corners = [
    { x: (box.width - w) / 2, y: (box.height - h) / 2 },
    { x: (box.width + w) / 2, y: (box.height - h) / 2 },
    { x: (box.width + w) / 2, y: (box.height + h) / 2 },
    { x: (box.width - w) / 2, y: (box.height + h) / 2 },
  ].map((p) => throughQuad(m, p))
  const x = Math.min(...corners.map((p) => p.x))
  const y = Math.min(...corners.map((p) => p.y))
  return { x, y, width: Math.max(...corners.map((p) => p.x)) - x, height: Math.max(...corners.map((p) => p.y)) - y }
}

/** Whether something that stands over the scene (a box in screen pixels) is over a part of the picture, as a camera shows it. */
export function standsOver(over: Rect, part: Rect, cam: Camera, view: View): boolean {
  const a = onScreen(cam, view, { x: part.x, y: part.y })
  const b = onScreen(cam, view, { x: part.x + part.width, y: part.y + part.height })
  return over.x < b.x && over.x + over.width > a.x && over.y < b.y && over.y + over.height > a.y
}
