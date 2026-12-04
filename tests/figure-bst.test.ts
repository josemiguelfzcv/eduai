import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { BST } from '../app/dev/figures/samples'
import {
  BST_CODE,
  BST_START_LINES,
  bstKeys,
  bstLevels,
  bstRoles,
  bstRun,
  bstSearch,
  buildBst,
  MAX_LEVELS,
  searchBst,
  stepWords,
  subtree,
  type Bst,
  type BstSpec,
} from '../app/lib/figures/bst'
import { readFigure } from '../app/lib/figures/registry'
import { parseSection } from '../app/lib/written-lesson'

// The binary search tree's contract: the tree is the one inserting the keys builds and it keeps the ordering rule,
// the search is the real search of that tree, and the code, the list of comparisons, the highlighted nodes and the
// words all describe that one run. Each is checked against the definition worked out another way.

const SPEC: BstSpec = {
  type: 'bst_search',
  v: 1,
  title: 'Searching a tree',
  goal: 'See each comparison rule out a subtree.',
  keys: [50, 30, 70, 20, 40, 60, 80],
  target: 60,
  compare: [20, 30, 40, 50, 60, 70, 80],
  controls: ['target', 'order'],
}
const { initial, clamp, describe: words, check, facts } = bstSearch

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** Some different whole numbers, in a random order. */
function randomKeys(random: () => number, most = 15): number[] {
  const keys = new Set<number>()
  const count = 1 + Math.floor(random() * most)
  while (keys.size < count) keys.add(Math.floor(random() * 199) - 99)
  return [...keys]
}
/** The keys under a node, by walking its two sides: the definition, not the code under test. */
function keysUnder(tree: Bst, root: number | null): number[] {
  if (root === null) return []
  const node = tree.nodes[root]
  return [...keysUnder(tree, node.left), node.key, ...keysUnder(tree, node.right)]
}
/** The number of levels, by recursion. */
const levelsUnder = (tree: Bst, root: number | null): number => (root === null ? 0 : 1 + Math.max(levelsUnder(tree, tree.nodes[root].left), levelsUnder(tree, tree.nodes[root].right)))

describe('the tree the keys build', () => {
  test('is the one from the lesson: 50 at the root, 30 and 70 under it', () => {
    const tree = buildBst(SPEC.keys)
    const at = (key: number) => tree.nodes.find((n) => n.key === key)!
    const child = (index: number | null) => (index === null ? null : tree.nodes[index].key)
    assert.equal(tree.nodes[0].key, 50)
    assert.deepEqual([child(at(50).left), child(at(50).right)], [30, 70])
    assert.deepEqual([child(at(30).left), child(at(30).right)], [20, 40])
    assert.deepEqual([child(at(70).left), child(at(70).right)], [60, 80])
    assert.equal(tree.levels, 3)
    // The same keys in increasing order: a chain, every node with only a right child.
    const chain = buildBst(SPEC.compare!)
    assert.equal(chain.levels, 7)
    assert.ok(chain.nodes.every((n) => n.left === null))
  })

  test('keeps the ordering rule at every node, for any keys in any order', () => {
    const random = seeded(1)
    for (let n = 0; n < 1500; n++) {
      const keys = randomKeys(random)
      const tree = buildBst(keys)
      assert.equal(tree.nodes.length, keys.length)
      tree.nodes.forEach((node, index) => {
        // Everything to the left is smaller, everything to the right is larger.
        assert.ok(keysUnder(tree, node.left).every((k) => k < node.key), `left of ${node.key} in ${keys}`)
        assert.ok(keysUnder(tree, node.right).every((k) => k > node.key), `right of ${node.key} in ${keys}`)
        if (node.parent !== null) {
          const parent = tree.nodes[node.parent]
          assert.ok(parent.left === index || parent.right === index)
          assert.equal(node.depth, parent.depth + 1)
        }
      })
      // Read from left to right it is the keys in order, and a node's place in that order is its rank.
      const sorted = [...keys].sort((a, b) => a - b)
      assert.deepEqual(keysUnder(tree, 0), sorted)
      assert.deepEqual([...tree.nodes].sort((a, b) => a.rank - b.rank).map((x) => x.key), sorted)
      assert.equal(tree.levels, levelsUnder(tree, 0))
      assert.deepEqual(subtree(tree, 0).sort((a, b) => a - b), tree.nodes.map((_, i) => i))
    }
  })

  test('is decided by the order of insertion, and a repeated key is not inserted twice', () => {
    assert.notDeepEqual(buildBst([1, 2, 3]).nodes.map((n) => n.depth), buildBst([2, 1, 3]).nodes.map((n) => n.depth))
    assert.equal(buildBst([5, 3, 5, 3, 8]).nodes.length, 3)
    assert.equal(buildBst([]).levels, 0)
  })
})

describe('the search', () => {
  test('for 60 goes 50, 70, 60: three comparisons', () => {
    const tree = buildBst(SPEC.keys)
    const trace = searchBst(tree, 60)
    assert.deepEqual(trace.path.map((i) => tree.nodes[i].key), [50, 70, 60])
    assert.deepEqual(trace.steps.map((s) => s.relation), ['greater', 'less', 'equal'])
    assert.equal(trace.found, true)
    assert.deepEqual(trace.steps.map((s) => stepWords(tree, 60, s)), [
      '60 is larger than 50, so it goes right, to 70',
      '60 is smaller than 70, so it goes left, to 60',
      '60 is equal to 60: found',
    ])
    // In the chain the same search walks five nodes.
    assert.equal(searchBst(buildBst(SPEC.compare!), 60).path.length, 5)
  })

  test('for a value that is not there ends on an empty place, exactly where the value would be inserted', () => {
    const tree = buildBst(SPEC.keys)
    const trace = searchBst(tree, 65)
    assert.equal(trace.found, false)
    assert.deepEqual(trace.path.map((i) => tree.nodes[i].key), [50, 70, 60])
    assert.deepEqual(trace.steps.map((s) => s.relation), ['greater', 'less', 'greater', 'empty'])
    assert.deepEqual(trace.wouldGo && { under: tree.nodes[trace.wouldGo.parent].key, side: trace.wouldGo.side }, { under: 60, side: 'right' })
    assert.equal(stepWords(tree, 65, trace.steps[3]), 'there is nothing on that side of 60, so 65 is not in the tree')
  })

  test('finds a key exactly when it is in the tree, never compares more nodes than the tree has levels, and follows the rule at each one', () => {
    const random = seeded(2)
    for (let n = 0; n < 1500; n++) {
      const keys = randomKeys(random)
      const tree = buildBst(keys)
      for (const target of [...keys, Math.floor(random() * 240) - 120, 1000, -1000]) {
        const trace = searchBst(tree, target)
        assert.equal(trace.found, keys.includes(target))
        assert.ok(trace.path.length <= tree.levels)
        assert.equal(trace.path[0], 0, 'it starts at the root')
        trace.path.forEach((index, i) => {
          const node = tree.nodes[index]
          const step = trace.steps[i]
          assert.equal(step.node, index)
          assert.equal(step.relation, target === node.key ? 'equal' : target < node.key ? 'less' : 'greater')
          // Where it goes next is the child on the side the comparison says, and the next node on the path.
          const child = step.relation === 'less' ? node.left : step.relation === 'greater' ? node.right : null
          assert.equal(step.next, child)
          if (i + 1 < trace.path.length) assert.equal(trace.path[i + 1], child)
        })
        if (trace.found) {
          assert.equal(trace.steps.length, trace.path.length)
          assert.equal(tree.nodes[trace.path.at(-1)!].key, target)
          assert.equal(trace.path.length, tree.nodes[trace.path.at(-1)!].depth + 1, 'one comparison per level down to it')
        } else {
          assert.equal(trace.steps.length, trace.path.length + 1)
          assert.equal(trace.steps.at(-1)!.relation, 'empty')
          // Inserting it puts it exactly where the search gave up.
          const grown = buildBst([...keys, target])
          const added = grown.nodes[grown.nodes.length - 1]
          assert.equal(grown.nodes[added.parent!].key, tree.nodes[trace.wouldGo!.parent].key)
          assert.equal(grown.nodes[added.parent!][trace.wouldGo!.side], grown.nodes.length - 1)
        }
      }
    }
  })
})

describe('what the page shows of a search', () => {
  test('the code is the search: each step names the lines that decide it', () => {
    assert.equal(BST_CODE.length, 9)
    assert.equal(BST_CODE[BST_START_LINES[0] - 1], 'node = root')
    const tree = buildBst(SPEC.keys)
    const lines = (step: { lines: readonly [number, number] }) => BST_CODE.slice(step.lines[0] - 1, step.lines[1]).join('\n')
    for (const target of [60, 20, 65, 50, -5]) {
      for (const step of searchBst(tree, target).steps) {
        const text = lines(step)
        if (step.relation === 'equal') assert.match(text, /target == node\.key[\s\S]*return node/)
        if (step.relation === 'less') assert.match(text, /target < node\.key[\s\S]*node = node\.left/)
        if (step.relation === 'greater') assert.match(text, /else:[\s\S]*node = node\.right/)
        if (step.relation === 'empty') assert.equal(text, 'return not found')
      }
    }
  })

  test('the nodes are marked as the search stands: one being compared, one next, the rest visited, ruled out or untouched', () => {
    const tree = buildBst(SPEC.keys)
    const trace = searchBst(tree, 60)
    const named = (step: number) => Object.fromEntries(bstRoles(tree, trace, step).roles.map((r, i) => [tree.nodes[i].key, r]))
    assert.deepEqual(named(0), { 50: 'next', 30: 'open', 70: 'open', 20: 'open', 40: 'open', 60: 'open', 80: 'open' })
    assert.deepEqual(named(1), { 50: 'current', 30: 'out', 70: 'next', 20: 'out', 40: 'out', 60: 'open', 80: 'open' })
    assert.deepEqual(named(2), { 50: 'visited', 30: 'out', 70: 'current', 20: 'out', 40: 'out', 60: 'next', 80: 'out' })
    assert.deepEqual(named(3), { 50: 'visited', 30: 'out', 70: 'visited', 20: 'out', 40: 'out', 60: 'found', 80: 'out' })
    // The path taken so far is the root and every node the search has decided to go to.
    assert.deepEqual(bstRoles(tree, trace, 2).walked.map((w, i) => (w ? tree.nodes[i].key : null)).filter((k) => k !== null), [50, 70, 60])
  })

  test('for any tree and any step, the marks agree with the run', () => {
    const random = seeded(3)
    for (let n = 0; n < 600; n++) {
      const keys = randomKeys(random)
      const tree = buildBst(keys)
      const target = random() < 0.6 ? keys[Math.floor(random() * keys.length)] : Math.floor(random() * 240) - 120
      const trace = searchBst(tree, target)
      let ruledOutBefore = 0
      for (let step = 0; step <= trace.steps.length; step++) {
        const { roles, walked } = bstRoles(tree, trace, step)
        const count = (role: string) => roles.filter((r) => r === role).length
        assert.ok(count('current') + count('found') <= 1)
        assert.ok(count('next') <= 1)
        const last = step > 0 ? trace.steps[step - 1] : null
        // The node just compared is the one marked, as found when the keys are equal.
        if (last && last.node !== null) assert.equal(roles[last.node], last.relation === 'equal' ? 'found' : 'current')
        // The node marked next is where the search goes; when the search is over there is none.
        const coming = roles.indexOf('next')
        if (step === trace.steps.length) assert.equal(coming, -1)
        else assert.equal(coming, step === 0 ? 0 : (last!.next ?? -1))
        // A node is ruled out exactly when it can no longer be reached by the rest of the search.
        const visited = new Set(trace.path.slice(0, step))
        const reachable = new Set(step === 0 ? subtree(tree, 0) : last!.relation === 'equal' ? [] : subtree(tree, last!.next))
        roles.forEach((role, i) => {
          if (visited.has(i)) assert.ok(role !== 'out' && role !== 'open')
          else assert.equal(role === 'out', !reachable.has(i), `node ${tree.nodes[i].key} at step ${step} of searching ${keys} for ${target}`)
        })
        // Nothing ruled out ever comes back.
        assert.ok(count('out') >= ruledOutBefore)
        ruledOutBefore = count('out')
        assert.deepEqual(walked.map((w, i) => (w ? i : -1)).filter((i) => i >= 0).sort((a, b) => a - b), trace.path.slice(0, step + 1).sort((a, b) => a - b))
      }
    }
  })
})

describe('the figure’s specification and state', () => {
  test('a tree that could not be drawn, or a comparison that compares nothing, is refused with its reason', () => {
    assert.equal(check(SPEC), null)
    assert.match(check({ ...SPEC, keys: [5, 3, 5] , compare: undefined, controls: [] })!, /the same key twice/)
    assert.match(check({ ...SPEC, compare: [20, 30, 40] })!, /exactly the keys/)
    assert.match(check({ ...SPEC, compare: [20, 30, 40, 50, 60, 70, 81] })!, /exactly the keys/)
    assert.match(check({ ...SPEC, compare: [...SPEC.keys] })!, /same order/)
    assert.match(check({ ...SPEC, compare: undefined })!, /"order" needs a second insertion order/)
    assert.match(check({ ...SPEC, controls: ['target', 'target'] })!, /same control twice/)
    const chain = Array.from({ length: MAX_LEVELS + 1 }, (_, i) => i)
    assert.match(check({ ...SPEC, keys: chain, compare: undefined, controls: [] })!, new RegExp(`would have ${MAX_LEVELS + 1} levels`))
    assert.equal(check({ ...SPEC, keys: chain.slice(1), compare: undefined, controls: [] }), null)
    assert.equal(bstLevels(SPEC), 7)
    const read = (change: Record<string, unknown>) => readFigure(JSON.stringify({ ...SPEC, ...change }))
    assert.ok(read({}).ok)
    for (const bad of [{ keys: [] }, { keys: [1.5] }, { keys: [1000] }, { keys: Array.from({ length: 16 }, (_, i) => i) }, { target: 'x' }, { target: 2.5 }, { controls: ['step'] }, { root: 50 }])
      assert.ok(!read(bad).ok, JSON.stringify(bad))
  })

  test('a state from outside is brought inside the search it names', () => {
    assert.deepEqual(initial(SPEC), { order: 0, target: 60, step: 0 })
    assert.deepEqual(clamp(SPEC, { order: 1, target: 40, step: 2 }), { order: 1, target: 40, step: 2 })
    // The search for 60 has three steps: a step beyond is brought to the end, one before the start to the start.
    assert.deepEqual(clamp(SPEC, { order: 0, target: 60, step: 99 }), { order: 0, target: 60, step: 3 })
    assert.deepEqual(clamp(SPEC, { order: 0, target: 60, step: -4 }), { order: 0, target: 60, step: 0 })
    assert.deepEqual(clamp(SPEC, { order: 0, target: 60, step: 1.9 }), { order: 0, target: 60, step: 1 })
    assert.deepEqual(clamp(SPEC, { order: 7, target: 5000, step: 'two' }), { order: 0, target: 60, step: 0 })
    assert.deepEqual(clamp(SPEC, { order: 1, target: 2.5, step: NaN }), { order: 1, target: 60, step: 0 })
    for (const junk of [null, undefined, 'state', 4, [], [1, 2, 3]]) assert.deepEqual(clamp(SPEC, junk), initial(SPEC))
    // What the specification doesn't let the student change can't be changed from outside.
    const fixed = { ...SPEC, controls: [] as BstSpec['controls'] }
    assert.deepEqual(clamp(fixed, { order: 1, target: 20, step: 2 }), { order: 0, target: 60, step: 2 })
    assert.deepEqual(bstKeys(SPEC, 1), SPEC.compare)
    assert.deepEqual(bstKeys(fixed, 0), SPEC.keys)
  })

  test('its description is the run in words, with every number counted from the tree', () => {
    assert.equal(
      words(SPEC, initial(SPEC)),
      'A binary search tree holding 20, 30, 40, 50, 60, 70 and 80, built by inserting 50, 30, 70, 20, 40, 60 and 80 in that order. Its root is 50 and it has 3 levels. The figure also offers a second insertion order of the same keys. The search for 60 has not started: it will begin at the root.',
    )
    assert.match(words(SPEC, { order: 0, target: 60, step: 2 }), /Searching for 60, step 2 of 3: 60 is larger than 50, so it goes right, to 70; 60 is smaller than 70, so it goes left, to 60\. Next it compares 60 with 60\.$/)
    assert.match(words(SPEC, { order: 0, target: 60, step: 3 }), /The search is over after 3 comparisons: 60 was found\.$/)
    assert.match(words(SPEC, { order: 1, target: 60, step: 5 }), /Its root is 20 and it has 7 levels\. This is the second of the two insertion orders the figure offers\..*The search is over after 5 comparisons: 60 was found\.$/)
    assert.match(words(SPEC, { order: 0, target: 65, step: 4 }), /there is nothing on that side of 60, so 65 is not in the tree\. The search is over after 3 comparisons: 65 was not found\.$/)
    assert.match(words(SPEC, { order: 0, target: 65, step: 3 }), /Next it finds nothing there\.$/)
    assert.deepEqual(Object.fromEntries(facts(SPEC).map((f) => [f.name, f.value])), {
      root: 50,
      'number of keys': 7,
      levels: 3,
      'value searched for': 60,
      'comparisons to finish the search': 3,
      'levels with the second insertion order': 7,
    })
  })

  test('the gallery’s lesson text says what its figure computes', () => {
    const figure = parseSection('bst', BST.text).find((b) => b.type === 'figure')
    assert.ok(figure?.type === 'figure')
    const read = readFigure(figure.raw)
    assert.ok(read.ok && read.spec.type === 'bst_search')
    const spec = read.spec
    const first = bstRun(spec, initial(spec))
    // "compared 60 with 50, then with 70, then found it: 3 comparisons ... in a tree of 7 keys"
    assert.deepEqual(first.trace.path.map((i) => first.tree.nodes[i].key), [50, 70, 60])
    assert.ok(BST.text.includes('$3$ comparisons') && BST.text.includes('$7$ keys'))
    // "inserted in increasing order build a tree with 7 levels ... finding 60 takes 5 comparisons instead of 3"
    const second = bstRun(spec, { order: 1, target: 60, step: 0 })
    assert.equal(second.tree.levels, 7)
    assert.equal(second.trace.path.length, 5)
    assert.ok(BST.text.includes('$7$ levels') && BST.text.includes('$5$ comparisons instead of $3$'))
    // "Try searching for 65, which is in neither tree"
    assert.equal(bstRun(spec, { order: 0, target: 65, step: 0 }).trace.found, false)
    assert.equal(bstRun(spec, { order: 1, target: 65, step: 0 }).trace.found, false)
    assert.deepEqual(clamp(spec, { order: 1, target: 65, step: 0 }), { order: 1, target: 65, step: 0 })
  })
})
