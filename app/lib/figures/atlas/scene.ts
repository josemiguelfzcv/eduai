// What a model of the 3D catalog is drawn with. A model is a short function that puts marks in a scene (faces,
// lines, balls and labels, each at points in space), once for each of its three steps. Nothing here knows about the
// page: the component that shows a model turns its marks into a drawing (components/figures/Atlas3d.tsx), and the
// same marks can be counted and checked without a browser.
//
// The scene's units are arbitrary: a model is a few units across, y is up, and the drawing fits whatever a model
// holds into its frame.

export type Vec3 = [x: number, y: number, z: number]

export type Mark =
  | { kind: 'face'; points: Vec3[]; color: string; width: number }
  | { kind: 'line'; points: [Vec3, Vec3]; color: string; width: number }
  | { kind: 'ball'; at: Vec3; radius: number; color: string }
  | { kind: 'label'; at: Vec3; text: string; color: string }

/** One entry of the catalog: what it is called, what it asks, what each of its three steps says, and its drawing. */
export type AtlasModel = {
  id: string
  title: string
  question: string
  /** One sentence for each step, in order. */
  notes: string[]
  /** Draws the model as it stands at a step (0, 1 or 2). */
  draw: (scene: Scene, step: number) => void
}

// The catalog's own colours. A model highlights with gold what the step is about.
export const GREEN = '#447c68'
export const GOLD = '#d8a446'
export const BLUE = '#568da8'
export const CLAY = '#bf7052'
export const SAND = '#e1cda0'
export const SLATE = '#596879'
export const VIOLET = '#9683ad'
const INK = '#263d38'

export const TAU = 2 * Math.PI
export const vec = (x: number, y: number, z: number): Vec3 => [x, y, z]
/** The point a share `t` of the way from `a` to `b`. */
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => vec(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
/** Calls `each` with 0, 1, … up to `count` - 1. */
export const times = (count: number, each: (i: number) => void) => {
  for (let i = 0; i < count; i++) each(i)
}
/** `count` values, the i-th made by `make(i)`. */
export const list = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i))

export class Scene {
  marks: Mark[] = []

  face(points: Vec3[], color = GREEN) {
    this.marks.push({ kind: 'face', points, color, width: 1 })
  }

  line(from: Vec3, to: Vec3, color = SLATE, width = 2) {
    this.marks.push({ kind: 'line', points: [from, to], color, width })
  }

  /** A line through every point, in order. */
  path(points: Vec3[], color = SLATE, width = 2) {
    for (let i = 1; i < points.length; i++) this.line(points[i - 1], points[i], color, width)
  }

  ball(at: Vec3, radius = 0.24, color = GOLD) {
    this.marks.push({ kind: 'ball', at, radius, color })
  }

  label(at: Vec3, text: string, color = INK) {
    this.marks.push({ kind: 'label', at, text, color })
  }

  /** A box standing on the height `y`: centred on (x, z), `w` wide, `h` tall and `d` deep. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color = GREEN) {
    const corner = list(8, (i) => vec(x + (i & 1 ? w : -w) / 2, y + (i & 2 ? h : 0), z + (i & 4 ? d : -d) / 2))
    for (const side of [
      [0, 4, 5, 1],
      [2, 3, 7, 6],
      [0, 1, 3, 2],
      [4, 6, 7, 5],
      [0, 2, 6, 4],
      [1, 5, 7, 3],
    ])
      this.face(
        side.map((i) => corner[i]),
        color,
      )
  }

  /** An upright column standing on the height `y`: `sides` flat sides, with its two ends. */
  column(x: number, y: number, z: number, radius: number, height: number, color = SAND, sides = 12) {
    const rim = (up: number) => list(sides, (i) => vec(x + radius * Math.cos((i * TAU) / sides), y + up, z + radius * Math.sin((i * TAU) / sides)))
    const foot = rim(0)
    const top = rim(height)
    times(sides, (i) => {
      const next = (i + 1) % sides
      this.face([foot[i], foot[next], top[next], top[i]], color)
    })
    this.face(top, color)
    this.face(foot, color)
  }

  /** A line from `from` to `to` with a head at `to`. */
  arrow(from: Vec3, to: Vec3, color = CLAY) {
    this.line(from, to, color, 3)
    const along = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
    const length = Math.hypot(...along)
    if (!length) return
    const [dx, dy, dz] = along.map((part) => part / length)
    // Across the arrow: sideways for an upright arrow, in the ground plane for any other.
    const across = Math.abs(dy) > 0.85 ? [1, 0, 0] : [-dz, 0, dx]
    const neck = mix(to, from, Math.min(0.32 / length, 0.28))
    for (const side of [-1, 1])
      this.line(to, vec(neck[0] + across[0] * 0.14 * side, neck[1] + across[1] * 0.14 * side, neck[2] + across[2] * 0.14 * side), color, 3)
  }

  /** A surface in patches: `at(u, v)` is its point for u and v from 0 to 1. */
  surface(at: (u: number, v: number) => Vec3, color = BLUE, across = 12, along = across) {
    const grid = list(across + 1, (i) => list(along + 1, (j) => at(i / across, j / along)))
    times(across, (i) => times(along, (j) => this.face([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]], color)))
  }
}

/** A catalog entry. `notes` holds the three steps' sentences, separated by "|". */
export function model(id: string, title: string, question: string, notes: string, draw: AtlasModel['draw']): AtlasModel {
  return { id, title, question, notes: notes.split('|'), draw }
}

// ---- pieces more than one subject draws with ----

/** A curve through 45 points: `at(t)` is its point for t from 0 to 1. */
export const curve = (scene: Scene, at: (t: number) => Vec3, color = GREEN) =>
  scene.path(
    list(45, (i) => at(i / 44)),
    color,
    3,
  )

/** The slab a model stands on. */
export function ground(scene: Scene, width = 6, depth = 3.4, color = SAND) {
  scene.box(0, -0.15, 0, width, 0.15, depth, color)
}

/** A row of bars of the given heights, one of them in gold, each with a label under it if it has one. */
export function bars(scene: Scene, heights: number[], marked: number, labels: string[] = [], color = BLUE) {
  const pitch = Math.min(1, 5.5 / heights.length)
  heights.forEach((height, i) => {
    const x = (i - (heights.length - 1) / 2) * pitch
    scene.box(x, 0, 0, pitch * 0.76, height, 0.72, i === marked ? GOLD : color)
    if (labels[i]) scene.label([x, -0.22, 0.48], labels[i])
  })
}

/** Points joined by edges: a ball at each point (gold for the marked ones), a label over it if it has one. */
export function network(scene: Scene, points: Vec3[], edges: number[][], marked: number[] = [], labels: string[] = []) {
  edges.forEach(([from, to]) => scene.line(points[from], points[to], SLATE, 2))
  points.forEach((point, i) => {
    scene.ball(point, 0.22, marked.includes(i) ? GOLD : GREEN)
    if (labels[i]) scene.label([point[0], point[1] + 0.38, point[2]], labels[i])
  })
}

/** A floor of tiles, `columns` by `rows`: each tile's colour, and its height where the tiles are not flat. */
export function tiles(
  scene: Scene,
  columns: number,
  rows: number,
  color: (column: number, row: number) => string,
  height: (column: number, row: number) => number = () => 0.18,
) {
  const pitch = Math.min(0.85, 5.5 / columns, 3.8 / rows)
  times(columns, (c) =>
    times(rows, (r) =>
      scene.box((c - (columns - 1) / 2) * pitch, 0, (r - (rows - 1) / 2) * pitch, pitch * 0.92, height(c, r), pitch * 0.92, color(c, r)),
    ),
  )
}

/** A path with a ball on it: at its start, its middle or its end, by the step. */
export function trail(scene: Scene, points: Vec3[], step: number) {
  scene.path(points, BLUE, 3)
  scene.ball(points[Math.round(((points.length - 1) * step) / 2)], 0.23, GOLD)
}

/** A level circle of a radius, at a height. */
export function ring(scene: Scene, radius: number, y: number, color = BLUE) {
  scene.path(
    list(41, (i) => vec(radius * Math.cos((TAU * i) / 40), y, radius * Math.sin((TAU * i) / 40))),
    color,
  )
}
