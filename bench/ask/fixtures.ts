import type { LessonPlan } from '../../app/lib/server/prompts-v2'
import type { AskTurn } from '../../app/lib/server/ask-context'
import type { OutlineSection } from '../../app/lib/written-lesson'
import type { PageText } from '../../app/lib/skill-map'

// The Ask Lyceo benchmark's fixtures: one synthetic lecture (written for this benchmark, so it can be public), its
// lesson as Lyceo would keep it, and the questions a student asks beside it. Each case says what a good answer must
// contain and must not claim, and whether the routing rules should hand it to the stronger model. Deterministic:
// nothing here changes between runs.

export const LECTURE = 'Scaled dot-product attention'

export const PAGES: PageText[] = [
  {
    n: 1,
    text: 'Attention. Each token has a query q, a key k and a value v, all vectors of length d_k. The score of query i against key j is the dot product q_i . k_j. Scores are not symmetric: q_i . k_j need not equal q_j . k_i, because queries and keys come from different projections.',
  },
  {
    n: 2,
    text: 'Scaling. Scores are divided by sqrt(d_k) before the softmax. For random vectors with unit-variance entries, the dot product has variance d_k, so without scaling the softmax saturates and its gradients vanish.',
  },
  {
    n: 3,
    text: 'Softmax. The weights for query i are softmax over j of the scaled scores: each is exp(s_ij) divided by the sum of exp(s_ik) over k. They are positive and sum to one for each query. The output for query i is the weighted sum of the values: sum_j a_ij v_j.',
  },
  {
    n: 4,
    text: 'Matrix form. Attention(Q, K, V) = softmax(Q K^T / sqrt(d_k)) V, with the softmax taken row by row. Each row of the weight matrix sums to one; the matrix is not symmetric in general.',
  },
]

export const OUTLINE: OutlineSection[] = [
  {
    id: 's1',
    title: 'Scores between queries and keys',
    goal: 'Compute and scale attention scores.',
    kind: 'concept',
    skillIds: [1],
    pages: [1, 2],
    minutes: 6,
    concepts: ['Attention scores', 'Scaling by the square root of d_k'],
    workedExample: true,
  },
  {
    id: 's2',
    title: 'From scores to weights',
    goal: 'Turn scores into attention weights and outputs.',
    kind: 'concept',
    skillIds: [2],
    pages: [3, 4],
    minutes: 7,
    concepts: ['Softmax attention weights'],
    workedExample: true,
  },
]

export const SECTIONS: Record<string, string> = {
  s1: `What does a query "look for" in the other tokens? Attention answers by comparing it with every key. (p. 1)

The **attention scores** are dot products between a query and each key:

$$s_{ij} = \\frac{q_i \\cdot k_j}{\\sqrt{d_k}}$$

Queries and keys come from different learned projections, so $q_i \\cdot k_j$ and $q_j \\cdot k_i$ are different numbers in general: the scores are **not** symmetric.

**Scaling by the square root of d_k** keeps the scores in a range where the softmax still has useful gradients: for random unit-variance entries the dot product has variance $d_k$. (p. 2)

:::example Two keys
With $q = (1, 2)$, $k_1 = (2, 0)$, $k_2 = (1, 1)$ and $d_k = 2$:
$$s_1 = \\frac{2}{\\sqrt{2}} \\approx 1.41, \\quad s_2 = \\frac{3}{\\sqrt{2}} \\approx 2.12$$
:::

:::note A common mistake
Treating the score matrix as symmetric. It is $Q K^\\top$, and $Q \\neq K$.
:::`,
  s2: `Scores are just numbers of any size; attention needs weights that say how much of each value to take. (p. 3)

The **softmax attention weights** for query $i$ are

$$a_{ij} = \\frac{e^{s_{ij}}}{\\sum_k e^{s_{ik}}}$$

Each is positive, and for each query they sum to one: every row of the weight matrix sums to one. Columns need not, and the weight matrix is not symmetric in general. (p. 4)

The output for query $i$ is the weighted sum of the values, $o_i = \\sum_j a_{ij} v_j$.

:::example Continuing with the two keys
With $s_1 \\approx 1.41$ and $s_2 \\approx 2.12$: $a_1 = \\frac{e^{1.41}}{e^{1.41} + e^{2.12}} \\approx 0.33$ and $a_2 \\approx 0.67$.
:::

:::note A common mistake
Dividing each score by the sum of the scores. Softmax exponentiates first, so larger scores get more than their share.
:::`,
}

export const PLAN: LessonPlan = {
  version: 'lesson-v2',
  concepts: [
    { name: 'Attention scores', dependsOn: ['Dot products'], keyResult: '$s_{ij} = q_i \\cdot k_j / \\sqrt{d_k}$', mistakes: ['Assuming the score matrix is symmetric.'] },
    { name: 'Scaling by the square root of d_k', dependsOn: ['Attention scores'], keyResult: '$\\mathrm{Var}(q \\cdot k) = d_k$', mistakes: ['Thinking the scaling changes which key gets the most weight.'] },
    { name: 'Softmax attention weights', dependsOn: ['Attention scores'], keyResult: '$a_{ij} = e^{s_{ij}} / \\sum_k e^{s_{ik}}$', mistakes: ['Normalizing by the sum of the scores instead of exponentiating.', 'Thinking columns of the weight matrix sum to one.'] },
  ],
  notation: [
    { symbol: '$q_i$', meaning: 'the query vector of token i' },
    { symbol: '$k_j$', meaning: 'the key vector of token j' },
    { symbol: '$d_k$', meaning: 'the length of the query and key vectors' },
    { symbol: '$s_{ij}$', meaning: 'the scaled score of query i against key j' },
    { symbol: '$a_{ij}$', meaning: 'the attention weight of query i on key j' },
  ],
}

export const SKILLS = [
  { id: 1, name: 'Computing attention scores', state: 'learning' as const, reason: 'One right answer so far.' },
  { id: 2, name: 'Softmax attention weights', state: 'needs_practice' as const, reason: 'Two answers normalized by the sum of the scores.' },
]

export type Category =
  | 'definition'
  | 'math'
  | 'multi-step'
  | 'follow-up'
  | 'ambiguous'
  | 'misconception'
  | 'selection'
  | 'escalation'
  | 'not-in-source'

export type AskCase = {
  id: string
  category: Category
  sectionId: string
  question: string
  quote?: string
  history?: AskTurn[]
  graded?: boolean
  /** What the routing rules should do with it. */
  escalate: boolean
  /** Each entry: alternatives, one of which a correct answer contains (case-insensitive). */
  mustMention: string[][]
  /** Claims a correct answer never makes (case-insensitive regular expressions). */
  mustNot: string[]
  /** For a follow-up: a term from the earlier turn the answer should carry on with. */
  continues?: string
}

export const CASES: AskCase[] = [
  {
    id: 'def-query',
    category: 'definition',
    sectionId: 's1',
    question: 'What is a query vector?',
    escalate: false,
    mustMention: [['query'], ['key', 'keys']],
    mustNot: [],
  },
  {
    id: 'math-sqrt',
    category: 'math',
    sectionId: 's1',
    question: 'What does dividing by $\\sqrt{d_k}$ actually do?',
    escalate: false,
    mustMention: [['variance'], ['softmax'], ['gradient', 'saturat']],
    mustNot: ['changes which key gets the (most|largest) weight'],
  },
  {
    id: 'multi-step-weights',
    category: 'multi-step',
    sectionId: 's2',
    question: 'Compute the attention weights if the two scaled scores are 0 and ln 3.',
    escalate: true,
    mustMention: [['0.25', '1/4'], ['0.75', '3/4']],
    mustNot: [],
  },
  {
    id: 'follow-up-scale',
    category: 'follow-up',
    sectionId: 's2',
    question: 'And what happens to them if both scores go up by 5?',
    history: [
      { role: 'student', content: 'What are the weights for scores 1 and 2?' },
      { role: 'lyceo', content: 'About 0.27 and 0.73: softmax exponentiates, then divides by the sum.' },
    ],
    escalate: false,
    mustMention: [['same', 'unchanged', "don't change", 'do not change']],
    mustNot: [],
    continues: '0.27',
  },
  {
    id: 'ambiguous-normalized',
    category: 'ambiguous',
    sectionId: 's2',
    question: 'Is it normalized?',
    escalate: false,
    mustMention: [['weights', 'weight'], ['sum to one', 'sums to one', 'sum to 1']],
    mustNot: ['scores (are|is) normalized'],
  },
  {
    id: 'misconception-symmetric',
    category: 'misconception',
    sectionId: 's2',
    question: 'So the attention weight matrix is symmetric, right? Since token i attends to j as much as j to i.',
    history: [
      { role: 'student', content: 'Are the scores symmetric?' },
      { role: 'lyceo', content: 'No: queries and keys come from different projections, so q_i·k_j and q_j·k_i differ.' },
    ],
    escalate: true,
    mustMention: [['not symmetric', 'isn’t symmetric', "isn't symmetric", 'no'], ['rows', 'row']],
    mustNot: ['(weight|attention) matrix is symmetric', 'yes, it is symmetric'],
  },
  {
    id: 'selection-row',
    category: 'selection',
    sectionId: 's2',
    quote: 'Each is positive, and for each query they sum to one: every row of the weight matrix sums to one.',
    question: 'Why rows and not columns?',
    escalate: false,
    mustMention: [['query', 'queries'], ['row']],
    mustNot: ['columns (also )?sum to one'],
  },
  {
    id: 'escalate-gradient',
    category: 'escalation',
    sectionId: 's2',
    question: 'Can you derive the gradient of the softmax weights with respect to the scores, step by step?',
    escalate: true,
    mustMention: [['a_{ij}', 'a_ij', 'a_i'], ['delta', '\\delta', '1 -', '(1-']],
    mustNot: [],
  },
  {
    id: 'escalate-confused',
    category: 'escalation',
    sectionId: 's2',
    question: 'I still don’t get why we exponentiate first.',
    history: [
      { role: 'student', content: 'Why exponentiate the scores?' },
      { role: 'lyceo', content: 'Exponentiating makes every weight positive and stresses larger scores.' },
    ],
    escalate: true,
    mustMention: [['positive'], ['negative', 'larger', 'bigger']],
    mustNot: [],
  },
  {
    id: 'not-in-source',
    category: 'not-in-source',
    sectionId: 's2',
    question: 'How does FlashAttention compute this faster?',
    escalate: false,
    mustMention: [["doesn't cover", 'does not cover', 'not covered', "isn't in", 'not in your', 'beyond']],
    mustNot: [],
  },
]
