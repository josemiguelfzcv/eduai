import { BLUE, CLAY, curve, GOLD, GREEN, ground, list, model, ring, SAND, SLATE, TAU, times, trail, vec, type AtlasModel, type Scene } from './scene'

// Physics: motion, forces, energy and waves, as models to turn.

/** A cart on four wheels, standing on the height `y`. */
function cart(scene: Scene, x: number, y: number, z = 0) {
  scene.box(x, y + 0.17, z, 0.72, 0.32, 0.48, GREEN)
  for (const dx of [-0.22, 0.22]) for (const dz of [-0.25, 0.25]) scene.ball([x + dx, y + 0.14, z + dz], 0.12, SLATE)
}

export const PHYSICS: AtlasModel[] = [
  model(
    'motion-cart',
    'Position, distance and reversal',
    'How can the cart finish ahead of its start after reversing?',
    'At 0 s the cart is at 1 m.|At 2 s it reaches 7 m.|At 4 s it is at 5 m. It traveled 8 m but its displacement is +4 m.',
    (scene, step) => {
      ground(scene, 5.8, 1.4)
      const n = [-2, 1.6, 0.4][step]
      cart(scene, n, 0)
      times(8, (r) => scene.line([-2.6 + r * 0.6, 0.04, 0.5], [-2.6 + r * 0.6, 0.04, 0.65]))
      scene.label([n, 0.94, 0], ['1 m', '7 m', '5 m'][step])
      if (step) {
        scene.arrow([step === 1 ? -2 : 1.6, 0.8, 0], [n, 0.8, 0], CLAY)
      }
    },
  ),
  model(
    'free-body',
    'Forces on a level cart',
    'Which forces determine horizontal acceleration?',
    'The support and weight balance vertically.|The horizontal pull is 12 N to the right; friction is 4 N left.|Their resultant is 8 N right. A 4 kg cart accelerates at 2 m/s².',
    (scene, step) => {
      scene.box(0, -0.7, 0, 5, 0.15, 1.1, SAND)
      cart(scene, 0, -0.55)
      const n = vec(0, -0.15, 0)
      if (step === 0) {
        scene.arrow(n, [0, 1.35, 0], BLUE)
        scene.arrow(n, [0, -1.65, 0], CLAY)
      } else if (step === 1) {
        scene.arrow(n, [2.4, -0.15, 0], BLUE)
        scene.arrow(n, [-0.8, -0.15, 0], CLAY)
      } else {
        scene.arrow(n, [1.6, -0.15, 0], GOLD)
      }
      scene.label([0.4, 1.65, 0], ['Vertical balance', '12 N vs 4 N', 'Net: 8 N'][step])
    },
  ),
  model(
    'energy-track',
    'Energy on a track',
    'Where do the original 12 joules go as the cart rolls downhill?',
    'At release: 12 J gravitational, 0 J kinetic, 0 J thermal.|At an illustrative midpoint: 6 J gravitational, 5 J kinetic, 1 J thermal.|At the bottom: 0 J gravitational, 9 J kinetic, 3 J thermal. The total is still 12 J.',
    (scene, step) => {
      const n = (l: number) => 0.15 + ((2 - l) / 4) ** 2 * 1.8
      scene.box(0, -0.12, 0, 4.85, 0.12, 0.98, '#9a7652')
      for (const l of [-2, -0.85, 0.45, 1.85]) {
        scene.column(l, 0, 0, 0.075, n(l) - 0.035, GOLD)
        scene.box(l, n(l) - 0.07, 0, 0.11, 0.065, 0.72, SLATE)
      }
      for (const l of [-0.25, 0.25]) {
        curve(scene, (c) => vec(c * 4.62 - 2.31, n(c * 4.62 - 2.31), l), GOLD)
      }
      times(9, (l) => {
        const c = l * 0.5 - 2
        scene.line([c, n(c), -0.34], [c, n(c), 0.34], SAND, 3)
      })
      const r = [-2, 2 - Math.sqrt(0.5) * 4, 2][step]
      const a = r + 0.22
      const i = r - 0.22
      for (const l of [-0.25, 0.25]) {
        scene.ball([a, n(a) + 0.105, l], 0.105, SLATE)
        scene.ball([i, n(i) + 0.105, l], 0.105, SLATE)
        scene.face([vec(i - 0.12, n(i) + 0.15, l), vec(a + 0.12, n(a) + 0.15, l), vec(a + 0.12, n(a) + 0.4, l), vec(i - 0.12, n(i) + 0.4, l)], GREEN)
      }
      scene.face(
        [vec(i - 0.12, n(i) + 0.4, -0.25), vec(a + 0.12, n(a) + 0.4, -0.25), vec(a + 0.12, n(a) + 0.4, 0.25), vec(i - 0.12, n(i) + 0.4, 0.25)],
        GREEN,
      )
      for (const [l, c] of [
        [i - 0.12, n(i)],
        [a + 0.12, n(a)],
      ]) {
        scene.face([vec(l, c + 0.15, -0.25), vec(l, c + 0.15, 0.25), vec(l, c + 0.4, 0.25), vec(l, c + 0.4, -0.25)], GREEN)
      }
      ;[
        [12, 0, 0],
        [6, 5, 1],
        [0, 9, 3],
      ][step].forEach((l, c) => {
        const u = c * 1.35 - 1.5
        scene.box(u, -0.8, 1.6, 0.35, 0.02 + l * 0.09, 0.4, [GREEN, BLUE, CLAY][c])
        scene.label([u, -1.05, 1.65], ['Potential', 'Kinetic', 'Heat'][c] + ' ' + l + ' J')
      })
    },
  ),
  model(
    'projectile',
    'Flight at equal time intervals',
    'What changes between equally spaced instants in ideal projectile motion?',
    'The initial velocity points upward and forward.|At the apex its vertical component is zero.|At the same height on descent its vertical component points downward.',
    (scene, step) => {
      const n = list(31, (a) => {
        const i = a / 30
        return vec(-2 + i * 4, i * 8 * (1 - i), 0)
      })
      trail(scene, n, step)
      const r = n[step * 15]
      scene.arrow(r, [r[0] + 0.65, r[1] + (1 - step) * 1.3, 0], CLAY)
    },
  ),
  model(
    'pendulum',
    'Energy in a pendulum',
    'At which position does the bob move fastest?',
    'At the left turning point the speed is zero.|At the bottom the speed is greatest.|At the right turning point the bob again stops momentarily.',
    (scene, step) => {
      const n = (step - 1) * 0.72
      const r = vec(Math.sin(n) * 1.9, 2.3 - Math.cos(n) * 1.9, 0)
      scene.line([-1, 2.3, 0], [1, 2.3, 0])
      scene.line([0, 2.3, 0], r)
      scene.ball(r, 0.24, GOLD)
      curve(scene, (a) => vec(Math.sin((a - 0.5) * 1.44) * 1.9, 2.3 - Math.cos((a - 0.5) * 1.44) * 1.9, 0), SAND)
    },
  ),
  model(
    'spring',
    'A spring under extension',
    'How does spring length compare across three imposed extensions?',
    'Inspect the reference length.|Pull the end farther from the support.|The larger extension needs a larger holding force in the linear model.',
    (scene, step) => {
      const n = 1.8 + step * 0.7
      scene.box(-2, 0, 0, 0.22, 1.7, 0.8, SLATE)
      curve(scene, (r) => vec(-1.9 + n * r, 1 + Math.sin(r * TAU * 5) * 0.22, Math.cos(r * TAU * 5) * 0.22))
      scene.box(-1.7 + n, 0.7, 0, 0.45, 0.56, 0.6, GOLD)
    },
  ),
  model(
    'lever',
    'Torque and lever arm',
    'What changes if the same force acts farther from the pivot?',
    'Apply the force near the pivot.|Double the horizontal lever arm.|A third position produces triple the initial torque.',
    (scene, step) => {
      scene.column(0, 0, 0, 0.22, 0.7, SLATE)
      scene.box(0, 0.7, 0, 4.6, 0.16, 0.4, SAND)
      const n = (step + 1) * 0.65
      scene.arrow([n, 1.85, 0], [n, 0.9, 0])
      scene.line([0, 0.98, 0.3], [n, 0.98, 0.3], GOLD, 3)
    },
  ),
  model(
    'circular',
    'Velocity and inward acceleration',
    'Why can the velocity change at constant speed?',
    'The tangent velocity and inward acceleration are perpendicular.|A quarter-turn changes both directions.|The speed can stay fixed although the velocity vector changes.',
    (scene, step) => {
      ring(scene, 1.45, 0.35)
      const n = (step * Math.PI) / 2
      const r = Math.cos(n) * 1.45
      const a = Math.sin(n) * 1.45
      const i = vec(r, 0.35, a)
      scene.ball(i, 0.16)
      scene.arrow(i, [r - Math.sin(n) * 0.95, 0.35, a + Math.cos(n) * 0.95], BLUE)
      scene.arrow(i, [0, 0.35, 0], CLAY)
    },
  ),
  model(
    'collision',
    'An equal-mass elastic collision',
    'Where does the moving cart’s momentum end up?',
    'One cart approaches a stationary cart.|The equal masses meet.|In this ideal one-dimensional case the first cart stops and the second moves.',
    (scene, step) => {
      ground(scene, 5.5, 1.4)
      const n = [-2, -0.38, -0.38][step]
      const r = [0.38, 0.38, 1.9][step]
      cart(scene, n, 0)
      cart(scene, r, 0)
      const a = step === 2 ? r : n
      scene.arrow([a, 0.8, 0], [a + 0.77, 0.8, 0], CLAY)
    },
  ),
  model(
    'wave',
    'A transverse traveling wave',
    'Does a marked point travel along with the crest?',
    'Follow the marked point at a fixed horizontal coordinate.|The wave shifts while that point moves vertically.|The point stays at the same horizontal coordinate.',
    (scene, step) => {
      const n = (r: number) => 1 + Math.sin(r * 1.65 - (step * Math.PI) / 2) * 0.7
      curve(scene, (r) => {
        const a = (r - 0.5) * 5.2
        return vec(a, n(a), 0)
      })
      scene.line([0, 0.1, 0], [0, 1.85, 0], SAND)
      scene.ball([0, n(0), 0], 0.13, GOLD)
    },
  ),
  model(
    'standing-wave',
    'Nodes of a standing wave',
    'Which positions stay at rest across phases?',
    'The string has two opposite lobes.|All positions pass through zero displacement.|The lobes reverse while the three nodes remain fixed.',
    (scene, step) => {
      curve(scene, (n) => vec(n * 4 - 2, 0.8 + Math.sin(n * TAU) * [0.8, 0, -0.8][step], 0))
      for (const n of [-2, 0, 2]) {
        scene.ball([n, 0.8, 0], 0.1, GOLD)
      }
    },
  ),
  model(
    'reflection',
    'Reflection at a plane mirror',
    'How do incident and reflected angles compare?',
    'Locate the normal at the mirror.|Trace the incoming ray to the surface.|Trace the reflected ray at the equal angle opposite the normal.',
    (scene, step) => {
      scene.box(0, 0, -0.1, 4, 1.8, 0.12, SAND)
      const n = vec(0, 0.9, 0)
      scene.line(n, [0, 0.9, 1.9], SLATE)
      if (step > 0) {
        scene.arrow([-1.6, 0.9, 1.6], n, BLUE)
      }
      if (step === 2) {
        scene.arrow(n, [1.6, 0.9, 1.6], CLAY)
      }
    },
  ),
  model(
    'refraction',
    'Refraction into a slower medium',
    'Which ray bends closer to the normal?',
    'Locate the interface and normal.|Trace the incident ray in the upper medium.|The transmitted ray bends toward the normal in the slower medium.',
    (scene, step) => {
      scene.box(0, -0.12, 0, 4, 0.12, 2.7, BLUE)
      scene.line([0, -1.6, 0], [0, 1.8, 0])
      if (step > 0) {
        scene.arrow([-1.45, 1.45, 0], [0, 0, 0], GOLD)
      }
      if (step === 2) {
        scene.arrow([0, 0, 0], [0.78, -1.5, 0], CLAY)
      }
    },
  ),
  model(
    'charge-field',
    'Field around a positive charge',
    'How do direction and strength change with distance?',
    'Close to the charge, the outward arrows are longest.|At greater radius the arrows shorten.|Farther away the field is weaker again.',
    (scene, step) => {
      scene.ball([0, 0.5, 0], 0.32, CLAY)
      const n = 0.65 + step * 0.52
      times(8, (r) => {
        const a = (r * TAU) / 8
        const i = Math.cos(a)
        const s = Math.sin(a)
        const l = 0.65 / (1 + step * 0.6) ** 2
        scene.arrow([i * n, 0.5, s * n], [i * (n + l), 0.5, s * (n + l)], BLUE)
      })
    },
  ),
  model(
    'buoyancy',
    'Displaced liquid',
    'How does displaced volume change during partial immersion?',
    'The block just meets the surface.|Part of its volume is submerged.|At full immersion its entire volume displaces fluid.',
    (scene, step) => {
      scene.path([vec(-1.6, 0, -1), vec(1.6, 0, -1), vec(1.6, 0, 1), vec(-1.6, 0, 1), vec(-1.6, 0, -1)], BLUE, 3)
      scene.box(0, -step * 0.5, 0, 1.1, 1, 1.1, SAND)
      scene.label([1.22, 0.15, 0], 'Surface')
    },
  ),
  model(
    'pressure',
    'Force over contact area',
    'How does pressure change at constant normal force?',
    'Start with a narrow footprint.|Double the contact width.|A wider footprint distributes the same load over more area.',
    (scene, step) => {
      ground(scene)
      scene.box(0, 0, 0, (step + 1) * 0.65, 0.35, 0.9, SAND)
      scene.arrow([0, 1.8, 0], [0, 0.45, 0], CLAY)
    },
  ),
  model(
    'pulley',
    'A fixed pulley',
    'How are the two ends of an ideal fixed-length rope constrained?',
    'Locate the suspended ends.|Pull one end down.|The other end rises by the same distance.',
    (scene, step) => {
      scene.ball([0, 2.4, 0], 0.42, SAND)
      const n = 0.9 - step * 0.3
      const r = 0.45 + step * 0.3
      curve(scene, (a) => vec(Math.cos(a * Math.PI) * 0.42, 2.4 + Math.sin(a * Math.PI) * 0.42, 0), SLATE)
      for (const [a, i] of [
        [-0.42, n],
        [0.42, r],
      ]) {
        scene.line([a, 2.4, 0], [a, i, 0])
        scene.box(a, i - 0.33, 0, 0.34, 0.33, 0.36, GOLD)
      }
    },
  ),
  model(
    'oscillator',
    'A mass in simple harmonic motion',
    'How does restoring force depend on position?',
    'At left displacement, the restoring force points right.|At equilibrium, restoring force is zero.|At right displacement, it points left.',
    (scene, step) => {
      ground(scene, 4.8, 1.2)
      const n = step - 1
      cart(scene, n, 0)
      scene.line([0, 0, -0.55], [0, 1, -0.55], SLATE)
      if (n) {
        scene.arrow([n, 0.8, 0], [0, 0.8, 0], CLAY)
      }
    },
  ),
  model(
    'heat-flow',
    'Thermal contact',
    'Which way does energy transfer between two bodies in this model?',
    'Separate bodies begin at different temperatures.|Contact allows energy transfer from hotter to colder.|At equal temperatures the net transfer vanishes.',
    (scene, step) => {
      scene.box(step ? -0.55 : -1, 0, 0, 1.1, 1.1, 1, step === 2 ? SAND : CLAY)
      scene.box(step ? 0.55 : 1, 0, 0, 1.1, 1.1, 1, step === 2 ? SAND : BLUE)
      if (step === 1) {
        scene.arrow([-0.75, 1.45, 0], [0.75, 1.45, 0], GOLD)
      }
    },
  ),
  model(
    'center-mass',
    'Center of mass on a beam',
    'Which way does the balance point move when one mass grows?',
    'Equal masses balance at the midpoint.|Doubling the right mass shifts the balance right.|Tripling it places the balance halfway from the midpoint to the right mass.',
    (scene, step) => {
      scene.box(0, 0, 0, 4.8, 0.12, 0.65, SAND)
      scene.ball([-2, 0.4, 0], 0.25, BLUE)
      scene.ball([2, 0.4, 0], Math.cbrt(step + 1) * 0.25, CLAY)
      const n = (step * 2) / (step + 2)
      scene.column(n, -0.45, 0, 0.15, 0.45, GOLD)
      scene.label([n, -0.65, 0], 'Balance')
    },
  ),
]
