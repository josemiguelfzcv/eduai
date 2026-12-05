import { bars, BLUE, GOLD, GREEN, list, model, network, SAND, SLATE, tiles, times, vec, type AtlasModel, type Scene } from './scene'

// Computer science: data structures and algorithms, as models to turn.

/** A row of labelled cells at the height `y`, the marked ones in gold. */
function cells(scene: Scene, labels: string[], marked: number[], y = 0) {
  labels.forEach((label, i) => {
    const x = (i - (labels.length - 1) / 2) * 0.78
    scene.box(x, y, 0, 0.7, 0.45, 0.6, marked.includes(i) ? GOLD : GREEN)
    scene.label([x, y + 0.73, 0], label)
  })
}

// A small graph (a diamond: two ways from the first vertex to the last) and a binary tree of seven nodes.
const GRAPH_NODES = [vec(-2, 1, 0), vec(-0.45, 0.8, -1.1), vec(-0.45, 0.8, 1.1), vec(1.5, 1, 0)]
const GRAPH_EDGES = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 3],
]
const TREE_NODES = [
  vec(0, 2.3, 0),
  vec(-1.35, 1.25, 0),
  vec(1.35, 1.25, 0),
  vec(-2.05, 0.3, 0.32),
  vec(-0.7, 0.3, -0.35),
  vec(0.7, 0.3, -0.35),
  vec(2.05, 0.3, 0.32),
]
const TREE_EDGES = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [2, 5],
  [2, 6],
]

export const COMPUTER_SCIENCE: AtlasModel[] = [
  model(
    'queue',
    'Who leaves the queue first?',
    'Trace three arrivals and one removal in a FIFO queue.',
    'X arrives before Y.|Z joins at the back behind Y.|Removing the front returns X. Y is now first.',
    (scene, step) => {
      const n = [
        ['X', 'Y'],
        ['X', 'Y', 'Z'],
        ['Y', 'Z'],
      ][step]
      cells(scene, n, [0])
      scene.label([-(n.length - 1) * 0.39, -0.3, 0], 'Front')
      if (step === 2) {
        scene.label([1.65, 1, 0], 'Returned X')
      }
    },
  ),
  model(
    'bfs',
    'Breadth-first layers',
    'Why is D discovered only once when B and C both lead there?',
    'Start with A at distance zero.|Processing A discovers B and C at distance one.|B first discovers D at distance two. C finds it already marked.',
    (scene, step) => {
      network(scene, GRAPH_NODES, GRAPH_EDGES, [[0], [1, 2], [3]][step], ['A', 'B', 'C', 'D'])
      if (step === 2) {
        scene.line(GRAPH_NODES[1], GRAPH_NODES[3], GOLD, 4)
      }
    },
  ),
  model(
    'binary-interval',
    'Binary search on five folders',
    'Which folders remain possible after comparing the middle key with 16?',
    'The middle key is 9.|Only keys 16 and 22 remain candidates.|The lower midpoint of the remaining interval is 16.',
    (scene, step) => {
      cells(scene, ['3', '7', '9', '16', '22'], [[2], [3, 4], [3]][step])
      scene.label([0, 1.34, 0], ['Inspect index 2', 'Keep indices 3–4', 'Found at index 3'][step])
    },
  ),
  model(
    'stack',
    'Last in, first out',
    'Which call returns first?',
    'Push call A.|Call A starts B, placing B on top.|B returns and A becomes the top frame.',
    (scene, step) => {
      scene.box(0, 0, 0, 1.8, 0.45, 1.1, step === 1 ? GREEN : GOLD)
      scene.label([0, 0.24, 0.64], 'A')
      if (step === 1) {
        scene.box(0, 0.47, 0, 1.8, 0.45, 1.1, GOLD)
        scene.label([0, 0.72, 0.64], 'B')
      }
      if (step === 2) {
        scene.label([1.45, 0.98, 0], 'B returned')
      }
    },
  ),
  model(
    'linked-list',
    'Inserting a linked-list node',
    'Which two links have to change for an insertion after A?',
    'A points to C.|The new node B points to C.|Redirect A to B to complete the chain.',
    (scene, step) => {
      const n = vec(-1.7, 0.4, 0)
      const r = vec(0, 1.35, 0)
      const a = vec(1.7, 0.4, 0)
      network(scene, step ? [n, r, a] : [n, a], [], [], step ? ['A', 'B', 'C'] : ['A', 'C'])
      if (step < 2) {
        scene.arrow(n, a, BLUE)
      }
      if (step) {
        scene.arrow(r, a, GREEN)
      }
      if (step === 2) {
        scene.arrow(n, r, GOLD)
      }
    },
  ),
  model(
    'heap',
    'Restoring a min-heap',
    'How does a small new leaf reach its correct position?',
    'Insert 1 below its parent 4.|Swap 1 with 4.|Swap 1 with 2 to restore the minimum at the root.',
    (scene, step) => {
      const n = [
        ['2', '4', '7', '1'],
        ['2', '1', '7', '4'],
        ['1', '2', '7', '4'],
      ][step]
      network(scene, TREE_NODES.slice(0, 4), TREE_EDGES.slice(0, 3), [[3], [1], [0]][step], n)
    },
  ),
  model(
    'bst-path',
    'Choosing a branch in a search tree',
    'Which comparisons locate key 10?',
    'At 8 go right.|At 12 go left.|The key at the next node is 10.',
    (scene, step) => network(scene, TREE_NODES, TREE_EDGES, [[0], [2], [5]][step], ['8', '4', '12', '2', '6', '10', '14']),
  ),
  model(
    'dfs',
    'Depth-first exploration',
    'How does choosing one neighbor before its sibling change the visit order?',
    'Visit A first.|Choose B before C.|Follow B to D before returning to investigate C.',
    (scene, step) => {
      network(scene, GRAPH_NODES, GRAPH_EDGES, [[0], [0, 1], [0, 1, 3]][step], ['A', 'B', 'C', 'D'])
      if (step) {
        scene.line(GRAPH_NODES[0], GRAPH_NODES[1], GOLD, 4)
      }
      if (step === 2) {
        scene.line(GRAPH_NODES[1], GRAPH_NODES[3], GOLD, 4)
      }
    },
  ),
  model(
    'hash-buckets',
    'Collisions by remainder',
    'Where do keys 2, 7 and 8 land modulo five?',
    'Key 2 goes into bucket 2.|Key 7 collides with 2 and is chained.|Key 8 goes into bucket 3.',
    (scene, step) => {
      cells(scene, ['0', '1', '2', '3', '4'], step === 2 ? [3] : [2])
      for (const [n, r] of [2, 7, 8].slice(0, step + 1).entries()) {
        const a = ((r % 5) - 2) * 0.78
        const i = (n === 1 ? 2 : 1) * 0.7
        scene.ball([a, 0.25, i], 0.14, BLUE)
        scene.label([a, 0.56, i], String(r))
        scene.line([a, 0.2, i - 0.6], [a, 0.2, i], SLATE)
      }
    },
  ),
  model(
    'insertion-sort',
    'Insertion sort: shifting a prefix',
    'Which values move to make room for 3?',
    'The prefix [2, 5, 7] is sorted; hold 3.|Shift 5 and 7 right.|Insert 3 between 2 and 5.',
    (scene, step) => {
      const n = [
        ['2', '5', '7', '3'],
        ['2', '·', '5', '7'],
        ['2', '3', '5', '7'],
      ][step]
      cells(scene, n, step === 0 ? [3] : [1])
      if (step === 1) {
        scene.label([0, 1.35, 0], 'Holding 3')
      }
    },
  ),
  model(
    'merge',
    'Merging sorted runs',
    'How does a merge choose the next output?',
    'Compare heads 1 and 2.|Write 1; compare 4 and 2.|Write 2; the next candidates are 4 and 3.',
    (scene, step) => {
      const n = [['1', '4'], ['4'], ['4']][step]
      const r = step === 2 ? ['3'] : ['2', '3']
      n.forEach((a, i) => scene.label([-1.6 + i * 0.6, 1.35, -0.5], a))
      r.forEach((a, i) => scene.label([0.7 + i * 0.6, 1.35, -0.5], a))
      cells(scene, ['1', '2'].slice(0, step), [], 0)
      scene.label([0, -0.3, 0], 'Output')
    },
  ),
  model(
    'ring-buffer',
    'Wrapping a circular buffer',
    'Where does the write index go after the last slot?',
    'The next write is at slot 3.|After writing, the index wraps to slot 0.|A second write advances it to slot 1.',
    (scene, step) => {
      times(4, (n) => {
        const r = (n * Math.PI) / 2
        const a = vec(Math.cos(r) * 1.32, 0.38, Math.sin(r) * 1.32)
        scene.ball(a, 0.27, n === [3, 0, 1][step] ? GOLD : GREEN)
        scene.label([a[0], 0.85, a[2]], String(n))
      })
    },
  ),
  model(
    'topological',
    'Dependencies before dependents',
    'Which tasks become eligible after their prerequisites finish?',
    'Only A has no prerequisites.|Completing A releases B and C.|After B and C finish, D is eligible.',
    (scene, step) => {
      network(scene, GRAPH_NODES, [], [[0], [1, 2], [3]][step], ['A', 'B', 'C', 'D'])
      GRAPH_EDGES.forEach(([n, r]) => scene.arrow(GRAPH_NODES[n], GRAPH_NODES[r], BLUE))
    },
  ),
  model(
    'disjoint-sets',
    'Joining disjoint sets',
    'What changes when a union joins two components?',
    'Four elements begin as singletons.|Unite A and B.|Unite C with their component; D remains separate.',
    (scene, step) => {
      const n = [vec(-1.7, 0.3, 0), vec(-0.6, 1, 0), vec(0.55, 0.3, 0.3), vec(1.8, 0.35, -0.4)]
      network(
        scene,
        n,
        [
          [0, 1],
          [1, 2],
        ].slice(0, step),
        list(step + 1, (r) => r),
        ['A', 'B', 'C', 'D'],
      )
    },
  ),
  model(
    'trie',
    'Sharing a word prefix',
    'Which nodes do the keys CAT and CAR share?',
    'Follow C from the root.|Both keys continue through A.|Their final letters branch to T and R.',
    (scene, step) => {
      const n = [vec(-2, 0.4, 0), vec(-1, 0.9, 0), vec(0, 1, 0), vec(1.4, 1.5, -0.65), vec(1.4, 0.5, 0.65)]
      const r = [2, 3, 5][step]
      network(
        scene,
        n.slice(0, r),
        [
          [0, 1],
          [1, 2],
          [2, 3],
          [2, 4],
        ].slice(0, r - 1),
        [r - 1],
        ['Root', 'C', 'A', 'T', 'R'],
      )
    },
  ),
  model(
    'adjacency',
    'From edges to an adjacency matrix',
    'Why does an undirected edge mark two cells?',
    'Start with diagonal entries empty.|An A–B edge marks AB and BA.|A second B–C edge marks BC and CB.',
    (scene, step) => {
      tiles(scene, 3, 3, (n, r) => ((step > 0 && n + r === 1) || (step === 2 && n + r === 3) ? GOLD : SAND))
      times(3, (n) => {
        scene.label([(n - 1) * 0.85, 0.35, -1.4], 'ABC'[n])
        scene.label([-1.4, 0.35, (n - 1) * 0.85], 'ABC'[n])
      })
    },
  ),
  model(
    'cache',
    'Cache locality in an array',
    'Which successive reads reuse a four-element cache line?',
    'Read index 0 and load its line.|Index 2 uses the same line.|Index 4 starts a different line.',
    (scene, step) => {
      times(8, (n) => {
        const r = (n - 3.5) * 0.61
        scene.box(r, 0, 0, 0.55, 0.35, 0.55, n === [0, 2, 4][step] ? GOLD : Math.floor(n / 4) === (step === 2 ? 1 : 0) ? GREEN : SAND)
        scene.label([r, 0.65, 0], String(n))
      })
    },
  ),
  model(
    'binary-counter',
    'Carries in a binary counter',
    'How many bits flip when three becomes four?',
    'Two is written 010.|Three is 011.|Adding one to 011 carries twice and produces 100.',
    (scene, step) =>
      cells(
        scene,
        ['010', '011', '100'][step].split(''),
        list(3, (n) => n).filter((n) => ['010', '011', '100'][step][n] === '1'),
      ),
  ),
  model(
    'recursion',
    'A divide-and-conquer call tree',
    'Why can total work grow even as individual calls shrink?',
    'Begin with one problem of size eight.|Split it into two problems of size four.|Each splits again into two problems of size two.',
    (scene, step) => {
      const n = [1, 3, 7][step]
      network(scene, TREE_NODES.slice(0, n), TREE_EDGES.slice(0, n - 1), [], ['8', '4', '4', '2', '2', '2', '2'])
    },
  ),
  model(
    'growth',
    'Comparing operation counts',
    'What happens to work when input size doubles?',
    'For n = 2, compare n and n squared.|At n = 4, quadratic work is four times linear work.|At n = 8, quadratic work is eight times linear work.',
    (scene, step) => {
      const n = 2 ** (step + 1)
      bars(scene, [2 / n, 2], -1, ['Linear', 'Quadratic'])
      scene.label([-0.5, 2 / n + 0.28, 0], String(n))
      scene.label([0.5, 2.25, 0], String(n * n))
    },
  ),
]
