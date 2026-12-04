import { CANNED_PLANS, withoutFigures } from '../figures/canned'
import type { Memories } from '../../app/lib/server/adaptive'
import type { PlanAdaptive } from '../../app/lib/server/prompts-v2'

// Stand-ins written by hand for the Adaptive Teaching Engine's free evaluation: what a planner could send back for
// the lecture when it is told about the course and a student, and one section a writer could send. No model wrote
// any of it. They are here so that the whole path (the memories, the request, the plan as it is kept, the sections'
// requests, the checks) can be run for free and held to known answers: a dry run measures the engine, never a model.

type Json = Record<string, unknown>
type Concept = Json & { name: string }

/** The earlier lectures' skills each concept of the lecture builds on, as a planner who knows the course would say. */
export const BUILDS_ON: Record<string, number[]> = {
  'The dictionary problem': [101],
  'Binary search tree': [101, 103],
  'Height and the cost of a search': [102, 103],
  'In-order traversal': [104],
  'Deleting a key': [],
}

/** The lecture's own skills each concept teaches (as the plan's sections say). */
export const TEACHES: Record<string, number[]> = {
  'The dictionary problem': [],
  'Binary search tree': [1, 2],
  'Height and the cost of a search': [3],
  'In-order traversal': [4],
  'Deleting a key': [4],
}

/** A figure none of Lyceo's kinds can draw, which a planner would have wanted for deleting a key. */
export const WANTED_FIGURE = 'A tree where the student deletes a key and watches which of the three cases rearranges it.'

/** The title the real lesson gave the section that sets two insertion orders side by side: the regression case. */
export const TWO_COSTS_TITLE = 'One Set of Keys, Two Search Costs'
const SHAPE_TITLE = 'Why the shape of the tree decides the cost'

const base = (figures: boolean): Json => {
  const plan = figures ? CANNED_PLANS['binary-search-trees'] : withoutFigures(CANNED_PLANS['binary-search-trees'])
  return {
    ...plan,
    sections: (plan.sections as Json[]).map((s) => (s.title === SHAPE_TITLE ? { ...s, title: TWO_COSTS_TITLE } : s)),
  }
}

/**
 * What a sensible planner would answer for this student: the hand-written plan of the lecture, and for each concept
 * what it builds on, the attention it gets and the mistakes it takes on, decided from what the planner was shown and
 * nothing else. As in the real lesson, the search gets the figure and the section on the two insertion orders none.
 */
export function plannerAnswer(memories: Memories, adaptive: PlanAdaptive, o: { figures: boolean }): Json {
  const plan = base(o.figures)
  const shown = new Set(adaptive.priorSkills.map((s) => s.id))
  const byId = new Map(memories.student.skills.map((s) => [s.skillId, s]))
  const concepts = (plan.concepts as Concept[]).map((c) => {
    const buildsOn = (BUILDS_ON[c.name] ?? []).filter((id) => shown.has(id))
    const own = TEACHES[c.name] ?? []
    const related = [...own, ...buildsOn]
    const confront = adaptive.errors.filter((e) => related.includes(e.skillId)).map((e) => e.tag)
    const hard = related.some((id) => byId.get(id)?.difficulty === 'established')
    const known = own.length > 0 && own.every((id) => byId.get(id)?.known === 'established')
    const attention = hard ? 'extra' : known ? 'brief' : 'standard'
    const why = hard ? 'an established difficulty in what it teaches or builds on' : known ? 'their answers confirm it' : ''
    return {
      ...c,
      buildsOn,
      attention,
      attentionWhy: why,
      confront,
      ...(o.figures ? { figure: { ...(c.figure as Json), wanted: c.name === 'Deleting a key' ? WANTED_FIGURE : '' } } : {}),
    }
  })
  return { ...plan, concepts, ...(o.figures ? { figureKinds: ['bst_search'] } : {}) }
}

/**
 * What a planner that overreaches would answer: everything taught briefly "because they read it", mistakes nobody
 * was shown (one supposed, one made only once), and skills the plan was never given (a later lecture's, one that
 * doesn't exist). Whatever the plan as it is kept does with this is the engine's own doing.
 */
export function overreachingAnswer(adaptive: PlanAdaptive, o: { figures: boolean; isolated: string }): Json {
  const plan = base(o.figures)
  const concepts = (plan.concepts as Concept[]).map((c) => ({
    ...c,
    buildsOn: [101, 201, 999],
    attention: 'brief',
    attentionWhy: 'they read the lecture',
    confront: ['a mistake the planner supposed', o.isolated, ...adaptive.errors.map((e) => `"${e.tag.toUpperCase()}."`)],
    ...(o.figures ? { figure: { ...(c.figure as Json), wanted: '' } } : {}),
  }))
  return { ...plan, concepts, ...(o.figures ? { figureKinds: ['bst_search', 'pie_chart'] } : {}) }
}

/**
 * The section on the two insertion orders, as a writer could send it with a figure the plan didn't give it: the
 * same seven keys in two orders, set side by side in one of the figures Lyceo can draw. Every number in the text is
 * the one the figure computes.
 */
export const TWO_COSTS = `Two trees can hold exactly the same keys and still cost very different amounts to search. What decides that cost? Not which keys the tree holds, as this section shows, but how the tree came to be shaped the way it is.

The answer starts with the **height and the cost of a search**. A search begins at the root and moves down one level with every comparison, so it can never make more comparisons than the tree has levels (p. 8):

$$\\text{comparisons} \\le h$$

Here $h$ is the number of levels of the tree. The fewer levels a tree has, the cheaper its worst search is.

What decides the number of levels is the order in which the keys were inserted (p. 7). A new key is attached where its own search runs off the tree, so the place each key ends up in depends on the keys that arrived before it.

:::example Lyceo example: Seven keys, two orders
Take the keys $20, 30, 40, 50, 60, 70, 80$ and build a tree from them twice.

Inserted as $50, 30, 70, 20, 40, 60, 80$, the first key splits the others in half, and so does each key after it: the tree fills one level after another.

Inserted in increasing order, $20, 30, 40, 50, 60, 70, 80$, every key is larger than all the keys before it, so each one is attached to the right of the last: the tree is a chain.
:::

Before you try it, predict: how many comparisons will a search for $80$ take in each of the two trees?

:::figure
{
  "type": "bst_search",
  "v": 1,
  "title": "One set of keys, two search costs",
  "goal": "See that the cost of a search depends on the order the keys were inserted in, not on the keys themselves.",
  "look": "Step through the search for 80. Then switch to the other insertion order and search for 80 again.",
  "keys": [50, 30, 70, 20, 40, 60, 80],
  "target": 80,
  "compare": [20, 30, 40, 50, 60, 70, 80],
  "controls": ["target", "order"]
}
:::

In the first tree the search for $80$ compares it with $50$, then with $70$, then with $80$ itself: $3$ comparisons. In the chain there is nothing to rule out at any step, so the search has to walk past every key before it reaches the last one: $7$ comparisons for the same answer. Nothing about the keys changed between the two trees: only the order they arrived in.

:::note A binary search tree is not automatically fast
It is tempting to say that every binary search tree is searched in logarithmic time. That holds only when the tree is balanced: with $n$ keys the number of levels is at least about $\\log_2(n + 1)$ and at most $n$ (p. 8). Keys that arrive already sorted, the most natural input there is, give the worst case.
:::`
