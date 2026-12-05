import { BLUE, CLAY, curve, GOLD, GREEN, ground, mix, model, SAND, SLATE, times, vec, type AtlasModel, type Scene, type Vec3 } from './scene'

// Art: how a picture or a building is put together, as models to walk around. Each is a diagram of a way of
// looking, not a copy of a particular work.

/** An upright panel: a wall, or the ground of a painting. */
function wall(scene: Scene, color = SAND) {
  scene.box(0, 0, -0.25, 3.8, 2.45, 0.12, color)
}

/** A sitter: head, body and hands on a ledge. */
function sitter(scene: Scene, x = 0, z = 0) {
  scene.ball([x, 1.65, z], 0.38, SAND)
  scene.column(x, 0.35, z, 0.45, 0.93, CLAY)
  scene.box(x, 0.12, z + 0.34, 0.95, 0.22, 0.5, SLATE)
}

/** A floor ruled in squares. */
function floorGrid(scene: Scene) {
  times(6, (i) => {
    scene.line([-1.6 + i * 0.64, 0, -1.8], [-1.6 + i * 0.64, 0, 1.8], SAND)
    scene.line([-1.6, 0, -1.8 + i * 0.72], [1.6, 0, -1.8 + i * 0.72], SAND)
  })
}

export const ART: AtlasModel[] = [
  model(
    'perspective-room',
    'How a painted room recedes',
    'Trace parallel floor edges and their projections onto a picture plane.',
    'The two floor rails are parallel in the room.|Sightlines from one eye project their near and far endpoints onto the picture plane.|Extend those two projected lines: both meet at the eye-height vanishing point.',
    (scene, step) => {
      floorGrid(scene)
      const n = vec(0, 1.25, 3)
      scene.ball(n, 0.11, CLAY)
      const r = vec(0, 1.25, 1.25)
      for (const a of [-1.4, 1.4]) {
        const i = vec(a, 0, 0.6)
        const s = vec(a, 0, -1.6)
        scene.line(i, s, BLUE, 3)
        if (step) {
          const l = (c: Vec3) => mix(n, c, 1.75 / (3 - c[2]))
          for (const c of [i, s]) {
            scene.line(n, c, SAND)
            scene.ball(l(c), 0.07, GOLD)
          }
          scene.line(l(i), step === 2 ? r : l(s), CLAY, 3)
        }
      }
      if (step === 2) {
        scene.ball(r, 0.12, GOLD)
        scene.label([0, 1.5, 1.25], 'Vanishing point')
      }
    },
  ),
  model(
    'studio-light',
    'Reading light on a studio solid',
    'Which side of the object and floor are away from the lamp?',
    'The left lamp sends the cast shadow right.|The overhead lamp brings the shadow beneath the solid.|The right lamp reverses the cast shadow.',
    (scene, step) => {
      ground(scene)
      const n = (step - 1) * 2.1
      scene.ball([n, 2.7, 0.3], 0.19, GOLD)
      const r = -n * 0.65
      scene.face([vec(r - 0.37, 0.015, -0.58), vec(r + 0.37, 0.015, -0.58), vec(0.4, 0.015, 0.36), vec(-0.4, 0.015, 0.36)], SLATE)
      scene.box(0, 0, 0, 0.72, 1, 0.72, SAND)
      scene.line([n, 2.7, 0.3], [0, 1, 0], GOLD)
      if (step !== 1) {
        scene.face(
          [
            vec(Math.sign(n) * 0.366, 0, -0.36),
            vec(Math.sign(n) * 0.366, 1, -0.36),
            vec(Math.sign(n) * 0.366, 1, 0.36),
            vec(Math.sign(n) * 0.366, 0, 0.36),
          ],
          GOLD,
        )
      }
    },
  ),
  model(
    'portrait-attributes',
    'Evidence in a commissioned portrait',
    'Which visible choices could support an interpretation of the sitter?',
    'Begin with the sitter and pose.|A book adds an object to interpret.|The framing adds another choice. A claim about identity still needs historical evidence.',
    (scene, step) => {
      wall(scene)
      sitter(scene)
      if (step > 0) {
        scene.box(0.55, 0.6, 0.55, 0.63, 0.13, 0.45, SAND)
        scene.label([1, 0.88, 0.6], 'Book')
      }
      if (step === 2) {
        for (const n of [-1.75, 1.75]) {
          scene.column(n, 0, 0, 0.12, 2.4, GOLD)
        }
      }
    },
  ),
  model(
    'overlap',
    'Overlap and depth order',
    'What does partial concealment tell you about placement?',
    'Two shapes are separated.|Move the near shape across the farther one.|Turn the model to inspect the actual gap in depth.',
    (scene, step) => {
      scene.box(0, 0.25, -0.7, 1.4, 1.6, 0.16, BLUE)
      scene.ball([[-1.8, -0.55, 0][step], 1, 0.7], 0.59, CLAY)
    },
  ),
  model(
    'relief',
    'From drawing to relief',
    'How does relief height affect the edge silhouette?',
    'A shallow shape barely leaves the slab.|A deeper cut projects farther.|High relief makes the projection visible from the side.',
    (scene, step) => {
      wall(scene)
      times(5, (n) => scene.box((n - 2) * 0.42, 0.58 + (n % 2) * 0.18, -0.15, 0.43, 0.8, 0.12 + step * 0.4, SAND))
    },
  ),
  model(
    'arch',
    'An arch and its keystone',
    'Which piece closes the arch at the crown?',
    'Follow the curved set of wedge-shaped stones.|Compare the two sides near the crown.|The highlighted central wedge fills the last gap.',
    (scene, step) => {
      times(9, (n) => {
        if ((step === 0 && n > 3) || (step === 1 && n === 4)) {
          return
        }
        const r = (n * Math.PI) / 9
        const a = ((n + 1) * Math.PI) / 9
        const i = (s: number, l: number, c: number) => vec(s * Math.cos(l), 0.2 + s * Math.sin(l), c)
        for (const s of [-0.3, 0.3]) {
          scene.face([i(1, r, s), i(1.45, r, s), i(1.45, a, s), i(1, a, s)], n === 4 ? GOLD : SAND)
        }
        scene.face([i(1.45, r, -0.3), i(1.45, a, -0.3), i(1.45, a, 0.3), i(1.45, r, 0.3)], SAND)
      })
    },
  ),
  model(
    'colonnade',
    'Rhythm in a colonnade',
    'Which arrangement reads as a repeated visual unit?',
    'Observe evenly spaced columns.|Group the columns in pairs.|An interrupted rhythm creates a deliberate gap.',
    (scene, step) => {
      ground(scene)
      times(6, (n) => {
        if (step === 2 && n === 3) {
          return
        }
        const r = -2.2 + n * 0.82 + (step === 1 ? (n % 2 ? -0.18 : 0.18) : 0)
        scene.column(r, 0, 0, 0.14, 1.7, SAND)
        scene.box(r, 1.7, 0, 0.43, 0.15, 0.43, GOLD)
      })
    },
  ),
  model(
    'dome',
    'Meridians and rings of a dome',
    'How is the curved surface organized?',
    'Begin with one arching meridian.|Several meridians fan around the center.|Horizontal rings connect their positions.',
    (scene, step) => {
      times(step === 0 ? 1 : 12, (n) =>
        curve(
          scene,
          (r) => {
            const a = (r * Math.PI) / 2
            const i = Math.cos(a) * 1.65
            return vec(i * Math.cos((n * Math.PI) / 6), Math.sin(a) * 1.65, i * Math.sin((n * Math.PI) / 6))
          },
          SAND,
        ),
      )
      if (step === 2) {
        for (const n of [0.26, 0.55, 0.95]) {
          curve(
            scene,
            (r) => vec(Math.cos(n) * 1.65 * Math.cos(r * 2 * Math.PI), Math.sin(n) * 1.65, Math.cos(n) * 1.65 * Math.sin(r * 2 * Math.PI)),
            GOLD,
          )
        }
      }
    },
  ),
  model(
    'triptych',
    'Opening a triptych',
    'How do hinged wings change the reading order?',
    'The wings project toward the viewer.|Partly open panels frame the central image.|Fully open wings create one wide sequence.',
    (scene, step) => {
      scene.box(0, 0, 0, 1.4, 1.9, 0.12, GREEN)
      const n = [1.35, 0.65, 0][step]
      for (const r of [-1, 1]) {
        const a = r * (0.7 + Math.cos(n) * 0.88)
        const i = Math.sin(n) * 0.88
        scene.face([vec(r * 0.7, 0, 0), vec(a, 0, i), vec(a, 1.9, i), vec(r * 0.7, 1.9, 0)], r === 1 ? CLAY : GOLD)
      }
    },
  ),
  model(
    'armature',
    'Building a sculptural armature',
    'What does a volume add to its support structure?',
    'Inspect the load-bearing skeleton.|Add a torso mass.|The outer masses cover much of the underlying support.',
    (scene, step) => {
      ground(scene, 2.4, 1.5)
      for (const n of [-0.38, 0.38]) {
        scene.line([n, 0, 0], [0, 1, 0], SLATE, 4)
      }
      scene.line([0, 1, 0], [0, 2.1, 0], SLATE, 4)
      if (step) {
        scene.ball([0, 1.4, 0], 0.44, SAND)
      }
      if (step === 2) {
        scene.ball([0, 2.05, 0], 0.3, SAND)
        for (const n of [-0.48, 0.48]) {
          scene.ball([n, 1.42, 0], 0.2, SAND)
        }
      }
    },
  ),
  model(
    'negative-space',
    'Shaping the empty space',
    'What happens to the central opening when the forms move?',
    'Two volumes leave a wide gap.|Moving them closer narrows the opening.|The remaining slit becomes a strong contour.',
    (scene, step) => {
      const n = 1.25 - step * 0.3
      for (const r of [-n, n]) {
        scene.column(r, 0, 0, 0.58, 1.7, GREEN)
      }
      scene.line([-n + 0.58, 0.84, 0], [n - 0.58, 0.84, 0], GOLD, 3)
    },
  ),
  model(
    'foreshortening',
    'Foreshortening a staff',
    'What happens to the apparent length of an object turned into depth?',
    'The staff lies across the picture.|One end turns away.|Viewed from the front it becomes short although its true length is fixed.',
    (scene, step) => {
      const n = step * 0.64
      const r = vec(Math.cos(n) * 2.6 - 1.3, 1, Math.sin(n) * -2.6)
      scene.line([-1.3, 1, 0], r, CLAY, 7)
      scene.ball(r, 0.16, GOLD)
      scene.label([-1.3, 0.55, 0], 'Near end')
    },
  ),
  model(
    'fresco',
    'Layers beneath a fresco',
    'Which surface receives the pigment in this schematic?',
    'A masonry wall forms the support.|Plaster provides the working surface.|Color is applied at the outer face.',
    (scene, step) => {
      scene.box(0, 0, -0.5, 2.8, 1.9, 0.5, CLAY)
      if (step) {
        scene.box(0, 0, -0.12, 2.65, 1.8, 0.19, SAND)
      }
      if (step === 2) {
        scene.box(0, 0.32, 0.025, 1.7, 1.05, 0.09, BLUE)
      }
    },
  ),
  model(
    'mosaic',
    'Setting tesserae',
    'How can small units describe a larger boundary?',
    'Inspect the mortar bed.|Two tones describe a diagonal edge.|Closely spaced tiles make the edge legible across the surface.',
    (scene, step) => {
      ground(scene, 3.8, 2.8)
      if (step) {
        times(8, (n) =>
          times(step === 1 ? 3 : 6, (r) => scene.box((n - 3.5) * 0.43, 0.015, (r - 2.5) * 0.43, 0.4, 0.14, 0.4, n + r < 6 ? BLUE : GOLD)),
        )
      }
    },
  ),
  model(
    'registers',
    'Narrative registers',
    'How does a band organize a sequence of scenes?',
    'Begin with the lower register.|A horizontal division establishes another register.|A repeated figure can appear in both bands.',
    (scene, step) => {
      wall(scene)
      scene.box(0, 0.2, 0, 3, 0.7, 0.08, BLUE)
      if (step) {
        scene.box(0, 1.28, 0, 3, 0.7, 0.08, GREEN)
      }
      scene.ball([-0.85, 0.6, 0.1], 0.18, GOLD)
      if (step === 2) {
        scene.ball([0.78, 1.7, 0.1], 0.18, GOLD)
      }
    },
  ),
  model(
    'balance',
    'Visual balance across a composition',
    'Can placement compensate for unequal visual weight?',
    'Find a large shape close to the center.|Add a smaller shape nearby on the opposite side.|Move the small shape outward and compare the composition.',
    (scene, step) => {
      wall(scene)
      scene.ball([-0.62, 1.2, 0], 0.62, CLAY)
      if (step) {
        scene.ball([step === 1 ? 0.55 : 1.54, 1.2, 0], 0.3, BLUE)
      }
    },
  ),
  model(
    'atmosphere',
    'Atmospheric perspective',
    'How can distance be suggested without converging edges?',
    'The near ridge has the strongest contrast.|A lighter middle ridge sits behind it.|A pale far ridge extends the apparent depth.',
    (scene, step) => {
      for (let n = step; n >= 0; n--) {
        const r = 1 - n * 1.1
        const a = [vec(-2, 0, r), vec(-1, 0.68 + n * 0.27, r), vec(-0.1, 0.35, r), vec(0.93, 1.1 + n * 0.25, r), vec(2, 0.46, r), vec(2, 0, r)]
        const i = [GREEN, BLUE, '#c8cfc3'][n]
        scene.face(a, i)
        a.slice(1).forEach((s, l) => {
          const c = a[l]
          scene.face([c, s, vec(s[0], s[1], r - 0.22), vec(c[0], c[1], r - 0.22)], i)
        })
      }
    },
  ),
  model(
    'color-ground',
    'A color against three grounds',
    'Does a fixed pigment sample appear the same against different surrounds?',
    'Inspect the sample on a pale ground.|Compare the same sample on a dark ground.|A warm surround changes the comparison again.',
    (scene, step) => {
      wall(scene, [SAND, SLATE, CLAY][step])
      scene.box(0, 0.69, -0.13, 1, 1, 0.08, '#839779')
    },
  ),
  model(
    'ceramic-profile',
    'A vessel from its profile',
    'Which part of the profile determines the vessel’s shoulder?',
    'Follow one side of the profile.|Sweep the profile through half a turn.|A full rotation reveals the neck, shoulder and body.',
    (scene, step) => {
      const n = (r: number) => 0.45 + Math.sin(r * Math.PI) ** 2 * 0.55 - Math.exp(-((r - 0.86) ** 2) / 0.007) * 0.17
      scene.surface(
        (r, a) => {
          const i = r * [0.08, Math.PI, Math.PI * 2][step]
          return vec(n(a) * Math.cos(i), a * 2, n(a) * Math.sin(i))
        },
        CLAY,
        20,
        14,
      )
    },
  ),
  model(
    'gallery-view',
    'Installing a sculpture',
    'Why does the pedestal affect the relation between viewer and object?',
    'View the object from floor height.|A low pedestal raises the object.|A taller pedestal changes the viewer’s sightline.',
    (scene, step) => {
      ground(scene)
      scene.box(0, 0, 0, 1.3, 0.08 + step * 0.48, 1.3, SAND)
      scene.ball([0, 0.46 + step * 0.48, 0], 0.38, GREEN)
      scene.line([1.9, 1.35, 1], [0, 0.46 + step * 0.48, 0], GOLD)
      scene.label([1.9, 1.58, 1], 'Eye level')
    },
  ),
]
