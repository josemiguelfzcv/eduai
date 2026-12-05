import { BLUE, CLAY, curve, GOLD, GREEN, model, ring, SAND, SLATE, TAU, tiles, times, vec, type AtlasModel, type Scene } from './scene'

// Mathematics: surfaces, solids, vectors and counts, as models to turn.

/** The three axes from the origin. */
function axes(scene: Scene) {
  scene.arrow([-2.4, 0, 0], [2.4, 0, 0], SLATE)
  scene.arrow([0, 0, -1.6], [0, 0, 1.6], SLATE)
  scene.arrow([0, 0, 0], [0, 2.1, 0], SLATE)
}

/** A surface z = height(x, y) over a square, with the slice the step picks drawn on it in gold. */
function surfaceModel(id: string, title: string, question: string, notes: string, height: (x: number, y: number) => number) {
  return model(id, title, question, notes, (scene, step) => {
    const on = (x: number, y: number) => vec(x, height(x, y), y)
    scene.surface((u, v) => on(u * 3 - 1.5, v * 3 - 1.5), BLUE)
    const slice = step - 1
    curve(scene, (t) => on(slice, t * 3 - 1.5), GOLD)
    scene.ball(on(slice, 0), 0.11, CLAY)
  })
}

const ORIGIN = vec(0, 0, 0)
const VECTOR_A = vec(2, 0, 0.3)
const VECTOR_B = vec(0.45, 1.5, 1.2)

export const MATHEMATICS: AtlasModel[] = [
  surfaceModel(
    'paraboloid',
    'Slices through a paraboloid',
    'How does a parallel slice change as it crosses the vertex?',
    'A side slice misses the vertex.|The central slice passes through the minimum.|Symmetric slices have equal heights.',
    (scene, step) => (scene * scene + step * step) * 0.45,
  ),
  surfaceModel(
    'saddle',
    'A saddle in two directions',
    'Is the center a minimum in every direction?',
    'The highlighted slice opens downward along z.|Across x the surface rises from the origin.|Parallel slices reveal the same downward curvature.',
    (scene, step) => (scene * scene - step * step) * 0.45,
  ),
  surfaceModel(
    'plane',
    'Level changes on a plane',
    'Does the slope of a slice vary across a plane?',
    'Inspect the first straight slice.|The central slice is parallel to it.|The last slice has the same slope.',
    (scene, step) => 0.7 + scene * 0.38 + step * 0.24,
  ),
  surfaceModel(
    'cone',
    'Distance as a cone',
    'What do equal distances from the origin have in common?',
    'The outer slice is curved.|At the origin the slice has a sharp point.|Equal radii on opposite sides have equal height.',
    (scene, step) => Math.hypot(scene, step) * 0.8,
  ),
  surfaceModel(
    'wave-surface',
    'A periodic surface',
    'How can two directions contribute separate oscillations?',
    'The first slice varies with depth.|Shifting x changes its vertical offset.|The wave along depth keeps its period.',
    (scene, step) => 0.85 + Math.sin(scene * 2) * 0.45 + Math.cos(step * 2) * 0.42,
  ),
  model(
    'unit-cube',
    'Counting cubic units',
    'How many layers complete a two-by-two-by-two cube?',
    'The first layer contains four unit cubes.|A second layer sits above the first.|Separate the layers to see all eight cells.',
    (scene, step) => {
      times(step === 0 ? 1 : 2, (n) =>
        times(4, (r) => scene.box((r % 2) - 0.5, n * (step === 2 ? 1.35 : 1), Math.floor(r / 2) - 0.5, 0.96, 0.96, 0.96, n ? GOLD : GREEN)),
      )
    },
  ),
  model(
    'cross-product',
    'The cross product',
    'Which direction is perpendicular to both source vectors?',
    'Inspect the first vector in the ground plane.|The second vector spans a parallelogram with it.|The normal leaves the plane at a right angle.',
    (scene, step) => {
      scene.arrow(ORIGIN, [2, 0, 0], BLUE)
      if (step > 0) {
        scene.face([ORIGIN, vec(2, 0, 0), vec(2, 0, -1.4), vec(0, 0, -1.4)], SAND)
        scene.arrow(ORIGIN, [0, 0, -1.4], GREEN)
      }
      if (step === 2) {
        scene.arrow(ORIGIN, [0, 2.8, 0], CLAY)
      }
    },
  ),
  model(
    'vector-sum',
    'Adding vectors head to tail',
    'Where does the resultant end?',
    'Start with the blue displacement.|Translate the second vector to its head.|The resultant joins the original tail to the final head.',
    (scene, step) => {
      scene.arrow(ORIGIN, VECTOR_A, BLUE)
      const n = vec(VECTOR_A[0] + VECTOR_B[0], VECTOR_B[1], VECTOR_A[2] + VECTOR_B[2])
      if (step > 0) {
        scene.arrow(VECTOR_A, n, GREEN)
      }
      if (step === 2) {
        scene.arrow(ORIGIN, n, CLAY)
      }
    },
  ),
  model(
    'projection',
    'Projecting onto a line',
    'Which part of a vector is perpendicular to the line?',
    'Compare the oblique vector and the axis.|Drop the perpendicular to the line.|The gold segment is the component along the axis.',
    (scene, step) => {
      scene.line([-2, 0, 0], [2.4, 0, 0])
      scene.arrow(ORIGIN, [1.65, 1.1, 1], BLUE)
      if (step > 0) {
        scene.line([1.65, 1.1, 1], [1.65, 0, 0], CLAY)
      }
      if (step === 2) {
        scene.arrow(ORIGIN, [1.65, 0, 0], GOLD)
      }
    },
  ),
  model(
    'tetra-volume',
    'Pyramid cross-sections',
    'How do square sections change toward the apex?',
    'The base is the largest section.|Halfway up, edge lengths halve.|Near the apex the section is very small.',
    (scene, step) => {
      for (const i of [-1, 1]) {
        for (const s of [-1, 1]) {
          scene.line([i, 0, s], [0, 2.4, 0])
        }
      }
      const r = [0, 0.5, 0.85][step]
      const a = 1 - r
      scene.face([vec(-a, r * 2.4, -a), vec(a, r * 2.4, -a), vec(a, r * 2.4, a), vec(-a, r * 2.4, a)], GOLD)
    },
  ),
  model(
    'cylinder-sections',
    'Equal slices of a cylinder',
    'Does the area of a parallel cross-section depend on height?',
    'Inspect the bottom circle.|Move halfway up.|Compare the same radius near the top.',
    (scene, step) => {
      for (const n of [0, 2]) {
        ring(scene, 1.1, n)
      }
      times(8, (n) => {
        const r = Math.cos((n * TAU) / 8) * 1.1
        const a = Math.sin((n * TAU) / 8) * 1.1
        scene.line([r, 0, a], [r, 2, a], SAND)
      })
      scene.column(0, [0.02, 0.97, 1.9][step], 0, 1.1, 0.06, GOLD)
    },
  ),
  model(
    'sphere-sections',
    'Slicing a sphere',
    'Where is the circular section widest?',
    'A low slice is small.|The equatorial slice has the full radius.|An equally high slice matches the low one.',
    (scene, step) => {
      for (const r of [-1, -0.5, 0, 0.5, 1]) {
        ring(scene, Math.sqrt(1.69 - r * r), r, SAND)
      }
      const n = [-0.95, 0, 0.95][step]
      scene.column(0, n, 0, Math.sqrt(1.69 - n * n), 0.045, GOLD)
    },
  ),
  model(
    'torus',
    'Sweeping a ring into a torus',
    'How does revolving an offset circle produce a hole?',
    'Sweep one quarter-turn.|Continue to a half-turn.|A full sweep closes the tube.',
    (scene, step) =>
      scene.surface(
        (n, r) => {
          const a = n * TAU * [0.25, 0.5, 1][step]
          const i = 1.25 + Math.cos(r * TAU) * 0.4
          return vec(i * Math.cos(a), Math.sin(r * TAU) * 0.4, i * Math.sin(a))
        },
        GREEN,
        20,
        12,
      ),
  ),
  model(
    'helix',
    'A helix and its pitch',
    'What rises once per full turn?',
    'Follow the first turn.|The second turn adds the same height.|The third turn keeps radius and pitch constant.',
    (scene, step) => {
      curve(scene, (n) => {
        const r = n * TAU * (step + 1)
        return vec(Math.cos(r), n * 0.7 * (step + 1), Math.sin(r))
      })
      scene.line([0, 0, 0], [0, 2.2, 0], SLATE)
    },
  ),
  model(
    'riemann',
    'Rectangles under a curve',
    'How does increasing the number of slices affect a left sum?',
    'Use two rectangles.|Compare four rectangles.|Eight rectangles reduce the missing slivers.',
    (scene, step) => {
      const n = 2 ** (step + 1)
      times(n, (r) => scene.box(-2 + ((r + 0.5) * 4) / n, 0, 0, (4 / n) * 0.97, 0.2 + (r / n) ** 2 * 2, 0.85, BLUE))
      curve(scene, (r) => vec(-2 + r * 4, 0.2 + r * 2 * r, 0.45), GOLD)
    },
  ),
  model(
    'linear-shear',
    'Shearing a prism',
    'Can a shape change while its horizontal sections keep their area?',
    'Start with an upright prism.|Shift each level in proportion to height.|A larger shear keeps horizontal sections congruent.',
    (scene, step) => {
      times(8, (n) => scene.box(n * 0.09 * step, n * 0.22, 0, 1.7, 0.22, 1.3, n === 7 ? GOLD : GREEN))
    },
  ),
  model(
    'matrix-basis',
    'A linear map of a grid',
    'Where do the two basis directions go?',
    'Start with a square lattice.|Double its first basis vector.|Add a shear in the second basis direction.',
    (scene, step) => {
      const n = (r: number, a: number) => vec(r * (step ? 1.5 : 1) + (step === 2 ? a * 0.55 : 0), 0.1, a)
      times(5, (r) => {
        const a = (r - 2) * 0.55
        scene.line(n(-1.1, a), n(1.1, a), SLATE)
        scene.line(n(a, -1.1), n(a, 1.1), SLATE)
      })
      scene.arrow(ORIGIN, n(1, 0), CLAY)
      scene.arrow(ORIGIN, n(0, 1), GREEN)
    },
  ),
  model(
    'unit-circle',
    'Lifting the unit circle',
    'How are sine and cosine recovered from a point on a circle?',
    'At zero angle the x component is one.|At 45 degrees the components match.|At 90 degrees the x component vanishes.',
    (scene, step) => {
      ring(scene, 1.6, 0)
      const n = (step * Math.PI) / 4
      const r = Math.cos(n) * 1.6
      const a = Math.sin(n) * 1.6
      scene.arrow(ORIGIN, [r, 0, a])
      scene.line([r, 0, a], [r, 0, 0], GOLD)
      scene.ball([r, 0, a], 0.14, BLUE)
    },
  ),
  model(
    'lattice-paths',
    'Monotone lattice paths',
    'Which route can change without changing the endpoints?',
    'Take both east steps first.|Alternate east and north.|Take both north steps first.',
    (scene, step) => {
      tiles(scene, 3, 3, () => SAND)
      const n = [
        [0, 1, 2, 5, 8],
        [0, 1, 4, 5, 8],
        [0, 3, 6, 7, 8],
      ][step]
      scene.path(
        n.map((r) => vec(((r % 3) - 1) * 0.85, 0.24, (Math.floor(r / 3) - 1) * 0.85)),
        CLAY,
        4,
      )
    },
  ),
  model(
    'tangent',
    'Secants approaching a tangent',
    'How does the secant change as its points approach?',
    'Begin with a wide secant.|Move the second point closer.|The secant approaches the local slope at the fixed point.',
    (scene, step) => {
      axes(scene)
      curve(scene, (i) => {
        const s = i * 3 - 1.5
        return vec(s, s * s * 0.65, 0)
      })
      const n = 0.35
      const r = n + [1, 0.55, 0.15][step]
      scene.ball([n, n * n * 0.65, 0], 0.1)
      scene.ball([r, r * r * 0.65, 0], 0.1)
      const a = (n + r) * 0.65
      scene.line([-1, n * n * 0.65 + a * (-1 - n), 0], [2, n * n * 0.65 + a * (2 - n), 0], CLAY, 3)
    },
  ),
]
