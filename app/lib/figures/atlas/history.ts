import { BLUE, CLAY, GOLD, GREEN, ground, list, model, network, SAND, SLATE, TAU, tiles, times, vec, type AtlasModel, type Scene } from './scene'

// History: records, sites and works, as models to walk around. Each is an illustration of a way of reading evidence,
// not a reconstruction of a particular place.

/** A written record lying flat: a sheet with three lines of writing. */
function sheet(scene: Scene, x: number, y: number, z: number, color = SAND) {
  scene.box(x, y, z, 1.25, 0.08, 0.94, color)
  times(3, (i) => scene.line([x - 0.43, y + 0.09, z - 0.25 + i * 0.19], [x + 0.38, y + 0.09, z - 0.25 + i * 0.19], SLATE, 1))
}

/** A house: walls and a pitched roof. */
function house(scene: Scene, x: number, z: number, size = 1, height = 0.8) {
  scene.box(x, 0, z, size, height, size * 0.72, SAND)
  for (const side of [-1, 1])
    scene.face(
      [
        vec(x - size * 0.59, height, z + side * size * 0.45),
        vec(x + size * 0.59, height, z + side * size * 0.45),
        vec(x + size * 0.59, height + 0.4, z),
        vec(x - size * 0.59, height + 0.4, z),
      ],
      CLAY,
    )
}

/** A public building: a base, four columns and a roof. */
function portico(scene: Scene, x: number, z: number) {
  scene.box(x, 0, z, 1.8, 0.18, 1.1, SAND)
  times(4, (i) => scene.column(x - 0.63 + i * 0.42, 0.18, z + 0.28, 0.1, 1, SAND))
  scene.box(x, 1.18, z, 1.8, 0.2, 1.1, CLAY)
}

export const HISTORY: AtlasModel[] = [
  model(
    'petition',
    'From petition to evidence',
    'Which part of the argument does each record support?',
    'The petition records a demand.|The ledger records one transaction.|Read both together before making a claim about the whole port.',
    (scene, step) => {
      ground(scene)
      sheet(scene, -1.5, 0.03, 0, step !== 1 ? GOLD : SAND)
      sheet(scene, 1.5, 0.03, 0, step !== 0 ? BLUE : SAND)
      scene.label([-1.5, 0.5, 0], 'Petition')
      scene.label([1.5, 0.5, 0], 'Ledger')
      if (step === 2) {
        scene.line([-1, 0.16, 0], [1, 0.16, 0], CLAY, 3)
      }
    },
  ),
  model(
    'public-voices',
    'Who could hear a proclamation?',
    'Trace the difference between a speaker, an audience and an absent voice.',
    'A speaker stands on the platform.|Listeners occupy the square.|Others remain outside the square. The proclamation cannot establish their consent.',
    (scene, step) => {
      ground(scene)
      scene.box(-1.7, 0, 0, 1.25, 0.6, 1.4)
      scene.ball([-1.7, 1.05, 0], 0.3, step === 0 ? GOLD : GREEN)
      times(6, (n) => scene.ball([-0.6 + (n % 3) * 0.5, 0.35, Math.floor(n / 3) * 0.8 - 0.45], 0.2, step === 1 ? GOLD : BLUE))
      scene.box(1.45, 0, 0, 0.12, 0.85, 2, SAND)
      scene.ball([2.1, 0.32, 0], 0.22, step === 2 ? GOLD : SLATE)
    },
  ),
  model(
    'abolition-records',
    'Law and lived change',
    'Can a law, an implementation order and a testimony answer the same question?',
    'A law establishes the formal change.|The order documents a step in implementation.|Later testimony gives evidence about lived experience.',
    (scene, step) => {
      times(3, (n) => {
        const r = (n - 1) * 1.8
        scene.box(r, 0, 0, 1.4, 0.2 + n * 0.35, 1, SLATE)
        sheet(scene, r, 0.22 + n * 0.35, 0, n === step ? GOLD : SAND)
        scene.label([r, 0.65 + n * 0.35, 0], ['Law', 'Order', 'Testimony'][n])
      })
    },
  ),
  model(
    'strata',
    'Reading excavation layers',
    'Which layer was deposited first in an undisturbed section?',
    'Start at the earliest deposit.|A second layer covers the first.|The top layer is youngest in this simplified sequence.',
    (scene, step) => {
      times(step + 1, (n) => {
        scene.box(0, n * 0.48, 0, 4, 0.47, 2.4, [SLATE, CLAY, SAND][n])
        scene.ball([0.3 - n * 0.6, n * 0.48 + 0.2, 1.19], 0.15, GOLD)
      })
    },
  ),
  model(
    'archive',
    'How an archive is formed',
    'Follow one document through selection and preservation.',
    'Several documents are created.|A subset is collected.|Only some survive to be consulted.',
    (scene, step) => {
      const n = [7, 4, 2]
      times(3, (r) => {
        const a = (r - 1) * 1.8
        times(n[r], (i) => sheet(scene, a, i * 0.1, 0, r === step ? GOLD : SAND))
        scene.label([a, 1.1, 0], ['Created', 'Collected', 'Survived'][r])
      })
    },
  ),
  model(
    'port',
    'A port as a transfer point',
    'Where does the mode of transport change?',
    'Cargo arrives on water.|Cargo crosses the quay.|Goods enter a storehouse.',
    (scene, step) => {
      ground(scene)
      scene.box(-1.6, 0.01, 0, 2.4, 0.12, 3.3, BLUE)
      scene.box(-1.7, 0.17, 0, 1.2, 0.26, 0.48, SLATE)
      scene.box(-0.2, 0.15, 0, 0.7, 0.25, 2.8, SAND)
      house(scene, 1.7, 0, 1.35)
      scene.box([-1.6, -0.2, 1.7][step], 0.55, 0.1, 0.42, 0.38, 0.42, GOLD)
    },
  ),
  model(
    'caravan',
    'A route and its stopping places',
    'What makes an indirect route useful?',
    'Locate the starting settlement.|Trace the intermediate water stop.|Reach the distant market by the linked stops.',
    (scene, step) => {
      ground(scene)
      const n = [vec(-2.2, 0.25, -0.8), vec(0, 0.25, 0.85), vec(2.2, 0.25, -0.5)]
      network(
        scene,
        n,
        [
          [0, 1],
          [1, 2],
        ],
        [step],
        ['Town', 'Well', 'Market'],
      )
      scene.column(0, 0, 0.85, 0.37, 0.13, BLUE)
    },
  ),
  model(
    'canal',
    'Canal and field access',
    'Which fields are reached as branches are connected?',
    'The trunk carries water past the fields.|A branch reaches the near plots.|A second branch reaches the farther plots.',
    (scene, step) => {
      tiles(scene, 5, 3, () => SAND)
      scene.box(-2, 0.2, 0, 0.22, 0.07, 3, BLUE)
      times(step, (n) => scene.box(-0.6, 0.22, -0.65 + n * 1.3, 2.8, 0.07, 0.18, BLUE))
    },
  ),
  model(
    'terraces',
    'A terraced hillside',
    'How does stepping a slope create usable surfaces?',
    'Find the lowest retaining edge.|Compare the middle platform.|The upper platform repeats the same strategy.',
    (scene, step) => {
      times(3, (n) => scene.box(-1.6 + n * 1.6, 0, 0, 1.55, 0.4 + n * 0.55, 2.8, step === n ? GOLD : GREEN))
    },
  ),
  model(
    'courtyard',
    'A courtyard household',
    'Which spaces join the street to a private room?',
    'Approach through the street.|Enter the shared courtyard.|A room opens onto the interior court.',
    (scene, step) => {
      ground(scene)
      for (const n of [-1, 1]) {
        house(scene, 0, n, 1.4, 0.6)
      }
      house(scene, 1.5, 0, 1, 0.6)
      scene.ball([[-2, 0, 1.5][step], 0.32, 0], 0.22, GOLD)
    },
  ),
  model(
    'forum',
    'Movement around a civic square',
    'How can access to public space shape who is seen?',
    'Follow the entrance path.|Stand in the open assembly space.|Look back from the raised civic building.',
    (scene, step) => {
      ground(scene)
      portico(scene, 1.55, 0)
      times(4, (n) => scene.column(-2 + n, 0.02, -1.3, 0.12, 0.8))
      scene.ball([[-2, 0, 1.55][step], step === 2 ? 0.55 : 0.22, 0.5], 0.2, GOLD)
    },
  ),
  model(
    'aqueduct',
    'An aqueduct channel',
    'Which way does a gravity-fed channel descend?',
    'Identify the high inlet.|Follow the gently falling channel.|The outlet sits below the inlet.',
    (scene, step) => {
      times(7, (a) => scene.column(-2.4 + a * 0.8, 0, 0, 0.17, 1.6 - a * 0.12, SAND))
      const n = vec(-2.5, 1.65, 0)
      const r = vec(2.5, 0.9, 0)
      scene.line(n, r, BLUE, 6)
      scene.ball([-2.5 + step * 2.5, 1.65 - step * 0.375, 0], 0.14, GOLD)
    },
  ),
  model(
    'printing',
    'Inside a hand press',
    'Which elements meet to transfer the impression?',
    'The type rests on the bed.|A sheet is placed above the type.|The platen descends and presses the sheet.',
    (scene, step) => {
      ground(scene, 3, 2)
      for (const n of [-1, 1]) {
        scene.box(n, 0, 0, 0.18, 2.3, 0.35, SLATE)
      }
      scene.box(0, 2.2, 0, 2.2, 0.2, 0.4, SLATE)
      scene.box(0, 0.35, 0, 1.55, 0.2, 1.15)
      if (step > 0) {
        sheet(scene, 0, 0.56, 0)
      }
      scene.box(0, step === 2 ? 0.67 : 1.45, 0, 1.65, 0.2, 1.15, GOLD)
    },
  ),
  model(
    'manuscripts',
    'A manuscript family',
    'What does a shared copying change suggest?',
    'A common exemplar begins the model.|Two copies descend from the exemplar.|A later copy inherits one branch’s wording.',
    (scene, step) => {
      const n = [vec(0, 2.2, 0), vec(-1.5, 1, 0), vec(1.5, 1, 0), vec(-1.8, 0.12, 0.7)]
      network(
        scene,
        n,
        [
          [0, 1],
          [0, 2],
          [1, 3],
        ],
        [[0], [1, 2], [3]][step],
        ['Exemplar', 'Copy A', 'Copy B', 'Copy C'],
      )
    },
  ),
  model(
    'weaving',
    'Crossing threads in a loom',
    'Which threads run continuously through this sample?',
    'The warp is stretched lengthwise.|A weft crosses over and under.|A return pass reverses the crossings.',
    (scene, step) => {
      times(7, (n) => scene.line([-1.5 + n * 0.5, 1, -1.4], [-1.5 + n * 0.5, 1, 1.4], SAND, 4))
      times(step, (n) =>
        scene.path(
          list(7, (r) => vec(-1.5 + r * 0.5, 1 + ((r + n) % 2 ? 0.12 : -0.12), -0.5 + n * 0.72)),
          CLAY,
          4,
        ),
      )
    },
  ),
  model(
    'granary',
    'Storing a harvest',
    'What does a storage structure alone establish?',
    'Inspect the raised base.|Locate the storage bins.|Compare the bins with the route to the entrance.',
    (scene, step) => {
      times(4, (n) => scene.column(((n % 2) - 0.5) * 2, 0, (Math.floor(n / 2) - 0.5) * 1.4, 0.2, 0.65, SLATE))
      scene.box(0, 0.65, 0, 3, 0.2, 2, SAND)
      if (step > 0) {
        times(3, (n) => scene.column(n - 1, 0.86, 0, 0.34, 0.65, GOLD))
      }
      if (step === 2) {
        scene.arrow([2.3, 0, 0.7], [1.45, 0.8, 0.7], CLAY)
      }
    },
  ),
  model(
    'roads',
    'A road in cross-section',
    'What can a cut through a road reveal?',
    'A coarse base supports the road.|Finer material fills the middle layer.|A shaped surface carries traffic.',
    (scene, step) => {
      times(step + 1, (n) => scene.box(0, n * 0.28, 0, 4.6 - n * 0.28, 0.28, 2.4, [CLAY, SAND, SLATE][n]))
    },
  ),
  model(
    'waterwheel',
    'Water and workshop power',
    'Trace the link from stream to shaft.',
    'Locate the stream beside the workshop.|The paddles meet the moving water.|The shaft carries rotation into the workshop.',
    (scene, step) => {
      ground(scene)
      scene.box(0, 0, 0, 5, 0.14, 1.55, BLUE)
      times(10, (n) => {
        const r = (n * TAU) / 10
        const a = vec(Math.cos(r), 1.08 + Math.sin(r), 0)
        scene.line([0, 1.08, 0], a, step === 1 ? GOLD : CLAY, 3)
        scene.box(a[0], a[1], 0, 0.22, 0.16, 0.64, SAND)
      })
      scene.line([0, 1.08, 0], [0, 1.08, -1.7], step === 2 ? GOLD : SLATE, 5)
      if (step === 0) {
        scene.arrow([-2, 0.2, 0.6], [-1, 0.2, 0.6], GOLD)
      }
    },
  ),
  model(
    'market',
    'A market at a crossroads',
    'Why is this site accessible from several directions?',
    'Trace the east–west route.|Add the crossing route.|Locate stalls beside the intersection.',
    (scene, step) => {
      ground(scene)
      scene.box(0, 0.01, 0, 5, 0.08, 0.55, SAND)
      if (step > 0) {
        scene.box(0, 0.03, 0, 0.56, 0.08, 3, SLATE)
      }
      if (step === 2) {
        for (const n of [-1, 1]) {
          for (const r of [-0.8, 0.8]) {
            house(scene, n, r, 0.7, 0.38)
          }
        }
      }
    },
  ),
  model(
    'survey',
    'Excavation by grid square',
    'Why record a find before lifting it?',
    'Identify the excavation square.|Record the object in place.|Keep its grid reference with the recovered find.',
    (scene, step) => {
      tiles(scene, 4, 3, (n, r) => (n === 2 && r === 1 ? GOLD : SAND))
      scene.ball([0.42, 0.34 + (step === 2 ? 0.8 : 0), 0], 0.16, CLAY)
      if (step > 0) {
        scene.label([0.42, 1.5, 0], 'Square C2')
      }
    },
  ),
]
