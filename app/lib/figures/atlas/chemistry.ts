import { BLUE, CLAY, GOLD, GREEN, list, model, SAND, SLATE, TAU, times, vec, VIOLET, type AtlasModel, type Scene, type Vec3 } from './scene'

// Chemistry: molecular shapes, lattices and changes of state, as models to turn. Bond lengths and atom sizes are
// drawn to be read, not to scale.

const CENTRE = vec(0, 0.65, 0)
const ELEMENT_COLORS: Record<string, string> = { O: CLAY, C: SLATE, H: '#c5c9bb', N: BLUE, F: GREEN, B: VIOLET, P: GOLD, S: GOLD, Cl: GREEN }
const plus = (a: Vec3, b: Vec3 | number[]) => vec(a[0] + b[0], a[1] + b[1], a[2] + b[2])
// Directions from a central atom: to the corners of a tetrahedron, and to three corners of a level triangle.
const TETRAHEDRAL = [vec(1, 1, 1), vec(1, -1, -1), vec(-1, 1, -1), vec(-1, -1, 1)]
const TRIGONAL = list(3, (i) => vec(Math.cos((i * TAU) / 3) * 1.5, 0, Math.sin((i * TAU) / 3) * 1.5))
const CUBE_CORNERS = list(8, (i) => vec(i & 1 ? 1 : -1, (i & 2 ? 1 : -1) + 0.7, i & 4 ? 1 : -1))

/** An atom: a ball in its element's colour (hydrogen smaller), with the element's symbol over it. */
function atom(scene: Scene, at: Vec3, element: string) {
  scene.ball(at, element === 'H' ? 0.23 : 0.34, ELEMENT_COLORS[element] ?? BLUE)
  scene.label([at[0], at[1] + 0.43, at[2]], element)
}

/**
 * A central atom and the atoms bonded to it, added step by step: one bond, then about two thirds of them, then all.
 * With two bonds, the last step also draws each bond's dipole, pointing toward the more electronegative atom.
 */
function moleculeModel(id: string, title: string, question: string, notes: string, centre: string, outer: string, bonds: (Vec3 | number[])[]) {
  return model(id, title, question, notes, (scene, step) => {
    atom(scene, CENTRE, centre)
    const shown = [1, Math.ceil((bonds.length * 2) / 3), bonds.length][step]
    bonds.slice(0, shown).forEach((bond) => {
      const at = plus(CENTRE, bond)
      scene.line(CENTRE, at, SLATE, 4)
      atom(scene, at, outer)
      if (step === 2 && bonds.length === 2) {
        const near = plus(CENTRE, [bond[0] * 0.28, bond[1] * 0.28, 0.22])
        const far = plus(CENTRE, [bond[0] * 0.78, bond[1] * 0.78, 0.22])
        if (centre === 'O') scene.arrow(far, near, GOLD)
        else scene.arrow(near, far, GOLD)
      }
    })
  })
}

/** The twelve edges of a unit cell. */
function cubeFrame(scene: Scene) {
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1]) {
        const corner = vec(x, y + 0.7, z)
        if (x === -1) scene.line(corner, [1, y + 0.7, z], SAND)
        if (y === -1) scene.line(corner, [x, 1.7, z], SAND)
        if (z === -1) scene.line(corner, [x, y + 0.7, 1], SAND)
      }
}

export const CHEMISTRY: AtlasModel[] = [
  moleculeModel(
    'water',
    'The bent shape of water',
    'Can two tilted O–H bond dipoles cancel?',
    'Identify one O–H direction.|The other hydrogen completes a bent shape.|Inspect the complete bent molecule. The two bond dipoles have a nonzero vector sum.',
    'O',
    'H',
    [vec(-1.14, 0.88, 0), vec(1.14, 0.88, 0)],
  ),
  moleculeModel(
    'carbon-dioxide',
    'The linear shape of carbon dioxide',
    'What does symmetry do to the two C–O bond dipoles?',
    'Identify one carbon–oxygen direction.|The other oxygen lies opposite on the same line.|The complete, symmetric molecule has opposing bond dipoles. Rods indicate directions only.',
    'C',
    'O',
    [vec(-1.55, 0, 0), vec(1.55, 0, 0)],
  ),
  moleculeModel(
    'boron-trifluoride',
    'A trigonal planar molecule',
    'Can all three B–F directions lie in one plane?',
    'One fluorine defines one bond direction.|Two directions establish the plane.|The complete BF₃ model has three equal angles of 120 degrees.',
    'B',
    'F',
    TRIGONAL,
  ),
  moleculeModel(
    'methane',
    'The tetrahedral shape of methane',
    'Do any two C–H directions point straight through the carbon?',
    'Find the first C–H direction.|Three directions outline part of a tetrahedron.|All four point toward tetrahedron vertices; no pair is opposite.',
    'C',
    'H',
    TETRAHEDRAL,
  ),
  moleculeModel(
    'ammonia',
    'A trigonal pyramid',
    'Where is the nitrogen relative to the three hydrogen atoms?',
    'Follow the first N–H direction.|Look along the edge between two hydrogens.|Nitrogen sits above the triangle of hydrogen nuclei.',
    'N',
    'H',
    TRIGONAL.map(([e, , t]) => vec(e * 0.85, -0.65, t * 0.85)),
  ),
  moleculeModel(
    'bipyramid',
    'Five bond directions',
    'Which positions are axial and which are equatorial?',
    'Begin in the equatorial plane.|Add the three equatorial sites and one axial site.|The two axial sites lie on opposite sides of the triangular plane.',
    'P',
    'Cl',
    [...TRIGONAL, vec(0, 1.5, 0), vec(0, -1.5, 0)],
  ),
  moleculeModel(
    'octahedral',
    'Six bond directions',
    'How many opposite pairs surround the center of an octahedron?',
    'Locate the first direction.|The four equatorial directions form a square.|Two axial directions complete three opposite pairs.',
    'S',
    'F',
    [vec(1.4, 0, 0), vec(0, 0, 1.4), vec(-1.4, 0, 0), vec(0, 0, -1.4), vec(0, 1.4, 0), vec(0, -1.4, 0)],
  ),
  model(
    'ethane',
    'Turning about an ethane bond',
    'How does a rotation change the alignment of the hydrogen groups?',
    'Start in a staggered arrangement.|Turn the right group halfway toward eclipse.|Viewed down the C–C axis, pairs of hydrogens now line up.',
    (scene, step) => {
      for (const n of [-1, 1]) {
        const r = vec(n * 0.62, 0.7, 0)
        atom(scene, r, 'C')
        times(3, (a) => {
          const i = (a * TAU) / 3 + (n === 1 ? ((2 - step) * Math.PI) / 6 : 0)
          const s = vec(n * 1.16, 0.7 + Math.cos(i) * 0.9, Math.sin(i) * 0.9)
          scene.line(r, s)
          atom(scene, s, 'H')
        })
      }
      scene.line([-0.62, 0.7, 0], [0.62, 0.7, 0], SLATE, 4)
    },
  ),
  model(
    'carbon-ring',
    'A planar six-membered aromatic ring',
    'How are the carbon and hydrogen sites arranged around benzene?',
    'Inspect the six-carbon ring.|Hydrogens extend outward in the same plane.|The inner circle represents delocalization, rather than a path traveled by one electron.',
    (scene, step) => {
      const n = list(6, (r) => vec(Math.cos((r * TAU) / 6) * 1.15, 0.4, Math.sin((r * TAU) / 6) * 1.15))
      n.forEach((r, a) => {
        atom(scene, r, 'C')
        scene.line(r, n[(a + 1) % 6])
        if (step) {
          const i = vec(r[0] * 1.65, 0.4, r[2] * 1.65)
          scene.line(r, i)
          atom(scene, i, 'H')
        }
      })
      if (step === 2) {
        scene.path(
          list(33, (r) => vec(Math.cos((r * TAU) / 32) * 0.61, 0.4, Math.sin((r * TAU) / 32) * 0.61)),
          GOLD,
          3,
        )
      }
    },
  ),
  model(
    'chirality',
    'Mirror images around a tetrahedral center',
    'What happens when you reflect four different labeled groups?',
    'Inspect the arrangement on the left.|Construct its mirror image on the right.|Compare the positions of groups A–D while keeping their labels fixed.',
    (scene, step) => {
      for (const n of step ? [-1, 1] : [-1]) {
        const r = vec(n * 1.45, 0.6, 0)
        scene.ball(r, 0.2, SLATE)
        TETRAHEDRAL.forEach((a, i) => {
          const s = plus(r, vec(n * a[0] * 0.63, a[1] * 0.63, a[2] * 0.63))
          scene.line(r, s)
          scene.ball(s, 0.17, [CLAY, BLUE, GREEN, GOLD][i])
          if (step !== 1) {
            scene.label([s[0], s[1] + 0.27, s[2]], 'ABCD'[i])
          }
        })
      }
    },
  ),
  model(
    'ionic-lattice',
    'Alternating ions in a crystal',
    'Which ions are nearest neighbors of an interior ion?',
    'Inspect one alternating row.|A second dimension produces a checkerboard layer.|Stacking alternating layers gives six oppositely charged nearest neighbors at the center.',
    (scene, step) => {
      times(3, (n) =>
        times(step ? 3 : 1, (r) =>
          times(step === 2 ? 3 : 1, (a) =>
            scene.ball([(n - 1) * 0.84, r * 0.84, (a - 1) * 0.84], (n + r + a) % 2 ? 0.22 : 0.29, (n + r + a) % 2 ? VIOLET : GREEN),
          ),
        ),
      )
    },
  ),
  model(
    'simple-cubic',
    'A simple cubic unit cell',
    'How many whole atoms do the corner sites contribute?',
    'Start with one occupied corner.|Locate the four bottom corners.|Eight corner shares of one eighth sum to one atom per unit cell.',
    (scene, step) => {
      cubeFrame(scene)
      CUBE_CORNERS.filter((n) => step === 2 || n[1] < 0.7)
        .slice(0, step === 0 ? 1 : 8)
        .forEach((n) => scene.ball(n, 0.22, BLUE))
    },
  ),
  model(
    'body-centered',
    'A body-centered cubic unit cell',
    'Which site belongs fully to this cell?',
    'Find the eight shared corners.|Add the body-center atom.|The complete cell counts one atom from corners and one from the center.',
    (scene, step) => {
      cubeFrame(scene)
      CUBE_CORNERS.forEach((n) => scene.ball(n, 0.2, step === 2 ? GREEN : BLUE))
      if (step) {
        scene.ball(CENTRE, 0.33, GOLD)
      }
    },
  ),
  model(
    'face-centered',
    'A face-centered cubic unit cell',
    'How do face and corner sites contribute differently?',
    'The corners contribute one atom in total.|Locate one site centered on a face.|Six half-shared face sites plus the corners give four atoms per cell.',
    (scene, step) => {
      cubeFrame(scene)
      CUBE_CORNERS.forEach((r) => scene.ball(r, 0.19, BLUE))
      ;[vec(1, 0.7, 0), vec(-1, 0.7, 0), vec(0, 1.7, 0), vec(0, -0.3, 0), vec(0, 0.7, 1), vec(0, 0.7, -1)]
        .slice(0, [0, 1, 6][step])
        .forEach((r) => scene.ball(r, 0.25, GOLD))
    },
  ),
  model(
    'salt-solvation',
    'Water around a positive ion',
    'Which end of each water molecule points toward a cation?',
    'A positive ion sits at the center.|The oxygen end of one water faces inward.|Neighboring waters repeat the local orientation in this schematic.',
    (scene, step) => {
      scene.ball(CENTRE, 0.35, VIOLET)
      scene.label([0, 1.16, 0], '+')
      times([0, 1, 4][step], (n) => {
        const r = (n * TAU) / 4
        const a = vec(Math.cos(r), 0, Math.sin(r))
        const i = plus(CENTRE, a)
        scene.ball(i, 0.21, CLAY)
        for (const s of [-1, 1]) {
          const l = vec(i[0] + a[0] * 0.35 - s * a[2] * 0.37, 0.65, i[2] + a[2] * 0.35 + s * a[0] * 0.37)
          scene.line(i, l)
          scene.ball(l, 0.12, SAND)
        }
      })
    },
  ),
  model(
    'hydrogen-bond',
    'Between two water molecules',
    'Which contact joins different molecules?',
    'Identify the short bonds within the first water.|Bring a second water close to a hydrogen.|The dotted contact links that hydrogen to the other oxygen.',
    (scene, step) => {
      const n = vec(-1, 0.6, 0)
      const r = vec(-0.31, 0.6, 0)
      atom(scene, n, 'O')
      for (const a of [r, vec(-1.18, 1.25, 0)]) {
        scene.line(n, a)
        atom(scene, a, 'H')
      }
      if (step) {
        const a = vec(1.13, 0.6, 0)
        atom(scene, a, 'O')
        for (const i of [vec(1.6, 1.1, 0), vec(1.53, 0.03, 0)]) {
          scene.line(a, i)
          atom(scene, i, 'H')
        }
        if (step === 2) {
          times(5, (i) => scene.ball(plus(r, [0.32 + i * 0.19, 0, 0]), 0.045, BLUE))
        }
      }
    },
  ),
  model(
    'phase-order',
    'Order in three phases',
    'How does the arrangement of identical particles differ across phases?',
    'The solid model has repeating sites.|The liquid is close-packed but disordered.|The gas particles are farther apart.',
    (scene, step) => {
      times(18, (n) => {
        const r = (n % 3) - 1
        const a = Math.floor(n / 3) % 2
        const i = Math.floor(n / 6) - 1
        const s = step ? 0.13 : 0
        const l = step === 2 ? 1.8 : 0.79
        scene.ball([r * l + s * Math.sin(n * 3), a * l + s * Math.cos(n * 1.3), i * l + s * Math.sin(n * 1.7)], 0.22, BLUE)
      })
    },
  ),
  model(
    'gas-volume',
    'A fixed number of gas particles',
    'Does expanding the container change the number density?',
    'Count the particles in the small container.|Increase the available width.|The same particles now occupy a larger volume.',
    (scene, step) => {
      const n = 1 + step * 0.55
      for (const r of [0, 1.5]) {
        scene.path([vec(-n, r, -0.8), vec(n, r, -0.8), vec(n, r, 0.8), vec(-n, r, 0.8), vec(-n, r, -0.8)], SLATE)
      }
      for (const r of [-n, n]) {
        for (const a of [-0.8, 0.8]) {
          scene.line([r, 0, a], [r, 1.5, a])
        }
      }
      times(8, (r) => scene.ball([Math.sin(r * 3.8) * n * 0.82, 0.25 + (r % 3) * 0.48, Math.cos(r * 4.1) * 0.58], 0.13, BLUE))
    },
  ),
  model(
    'reaction-profile',
    'Reading an energy barrier',
    'Which vertical difference is the forward activation energy?',
    'Start at the reactant level.|Compare the peak with the reactants.|Compare products and reactants to read the overall energy change.',
    (scene, step) => {
      const n = [vec(-2, 0.7, 0), vec(-1.3, 0.7, 0), vec(-0.45, 1.7, 0), vec(0, 2.15, 0), vec(0.45, 1.6, 0), vec(1.3, 0.25, 0), vec(2, 0.25, 0)]
      scene.path(n, BLUE, 3)
      const r = n[[0, 3, 6][step]]
      scene.ball(r, 0.16, GOLD)
      scene.label([r[0], r[1] + 0.4, 0], ['Reactants', 'Peak', 'Products'][step])
    },
  ),
  model(
    'polymer-chain',
    'Repeating units in a chain',
    'What is repeated as a chain grows longer?',
    'Identify a short backbone segment.|Join another repeated pair.|The longer schematic preserves local connectivity as direction changes.',
    (scene, step) => {
      const n = list((step + 1) * 2, (r) => vec((r - 2.5) * 0.7, 0.6 + (r % 2) * 0.37, Math.sin(r) * 0.32))
      scene.path(n, SLATE, 3)
      n.forEach((r, a) => scene.ball(r, 0.21, a % 2 ? BLUE : GREEN))
    },
  ),
]
