import { TAUGHT, type FigureMaterial } from './materials'

// Answers written by hand for the figures evaluation's dry run and for the tests: what a planner and a section
// writer could send back for each lecture. No model wrote any of it. They are here so that the whole path (plan,
// sections, checks, accounting, report) can be run for free and checked against known answers: a dry run measures
// the harness, never a model.
//
// For each taught lecture: a plan in which a figure is planned only where one fits, and the sections that carry a
// figure, written so that every number in the text is the one its figure computes. The other sections are put
// together by `plainSection` from what the plan asks of them: enough to pass the checks, and nothing worth reading.

type Json = Record<string, unknown>

const NONE = { type: 'none', purpose: '' }
const noExample = { example: '', pages: [] as number[], courseReliesOnIt: false }

/** A planner's answer for each taught lecture, as the plan's schema asks for it when figures are on. */
export const CANNED_PLANS: Record<string, Json> = {
  'normal-distribution': {
    orientation: {
      problem: 'How do we describe quantities that pile up around an average in a bell shape, and compute probabilities for them?',
      whyItMatters: 'Heights, measurement errors and test scores behave this way, so one curve answers questions about all of them.',
      prerequisites: ['Densities of continuous random variables: a probability is an area', 'Mean, variance and standard deviation'],
      roadmap:
        'The normal distribution is one density with two parameters; the 68-95-99.7 rule says how much of it lies near the mean; standardizing a normal variable turns every normal probability into one about a single curve; and sums of independent normal variables are normal again.',
      outcomes: [
        'Explain what the mean and the standard deviation do to the normal curve',
        'Estimate probabilities with the 68-95-99.7 rule',
        'Compute a normal probability by standardizing',
      ],
      hook: 'Exam scores with mean 70 and standard deviation 10: what share of students score between 60 and 80?',
      hookIsOwn: false,
      pages: [1, 2],
    },
    concepts: [
      {
        name: 'The normal distribution',
        dependsOn: ['Densities of continuous random variables'],
        keyResult: '$f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}} e^{-\\frac{(x - \\mu)^2}{2\\sigma^2}}$',
        mistakes: ['Reading the height of the density as a probability.'],
        approach: 'Read the formula from the inside out, then move each parameter and watch what it changes.',
        lectureExample: noExample,
        figure: {
          type: 'normal_distribution',
          purpose: 'Slide the mean and stretch the standard deviation, and see the curve move and flatten while the shaded area stays a probability.',
        },
      },
      {
        name: 'The 68-95-99.7 rule',
        dependsOn: ['The normal distribution'],
        keyResult: '$P(\\mu - \\sigma \\le X \\le \\mu + \\sigma) \\approx 0.6827$',
        mistakes: ['Applying the rule to a distribution that is not normal.'],
        approach: 'Exam scores with mean 70 and standard deviation 10, widening an interval one standard deviation at a time.',
        lectureExample: noExample,
        figure: {
          type: 'normal_distribution',
          purpose: 'Widen the shaded interval to one, two and three standard deviations and read how little each further one adds.',
        },
      },
      {
        name: 'Standardizing a normal variable',
        dependsOn: ['The normal distribution'],
        keyResult: '$Z = \\frac{X - \\mu}{\\sigma} \\sim N(0, 1)$',
        mistakes: ['Dividing by the variance instead of the standard deviation.'],
        approach: 'Measure every score in standard deviations from the mean, so one table serves every normal distribution.',
        lectureExample: { example: 'Exam scores X ~ N(70, 10^2): P(60 <= X <= 80) and P(X > 85) by standardizing.', pages: [8], courseReliesOnIt: true },
        figure: NONE,
      },
      {
        name: 'Sums of independent normal variables',
        dependsOn: ['The normal distribution'],
        keyResult: '$X + Y \\sim N(\\mu_1 + \\mu_2, \\sigma_1^2 + \\sigma_2^2)$',
        mistakes: ['Adding standard deviations instead of variances.'],
        approach: 'Two measurement errors of the same size, whose sum is less spread than twice one of them.',
        lectureExample: noExample,
        figure: NONE,
      },
    ],
    notation: [
      { symbol: '$\\mu$', meaning: 'the mean of the distribution' },
      { symbol: '$\\sigma$', meaning: 'its standard deviation' },
      { symbol: '$N(\\mu, \\sigma^2)$', meaning: 'the normal distribution with that mean and variance' },
      { symbol: '$\\Phi(z)$', meaning: 'the distribution function of the standard normal' },
    ],
    sections: [
      { title: 'Why one curve keeps appearing', goal: 'See what the normal distribution is for and where the lecture is going.', kind: 'introduction', skillIds: [], pages: [1, 2], minutes: 4, concepts: [], workedExample: false },
      { title: 'The density and its two parameters', goal: 'Read the normal density and say what each parameter does to the curve.', kind: 'concept', skillIds: [1], pages: [4, 5], minutes: 7, concepts: ['The normal distribution'], workedExample: false },
      { title: 'How much lies near the mean', goal: 'Use the 68-95-99.7 rule to estimate probabilities.', kind: 'concept', skillIds: [2], pages: [6], minutes: 5, concepts: ['The 68-95-99.7 rule'], workedExample: false },
      { title: 'Standardizing: one curve for every normal', goal: 'Compute a normal probability by standardizing.', kind: 'derivation', skillIds: [3], pages: [7, 8], minutes: 9, concepts: ['Standardizing a normal variable'], workedExample: true },
      { title: 'Adding independent normal variables', goal: 'Find the distribution of a sum of independent normal variables.', kind: 'concept', skillIds: [4], pages: [9], minutes: 5, concepts: ['Sums of independent normal variables'], workedExample: true },
      { title: 'What to keep', goal: 'Tie the ideas of the lecture together.', kind: 'summary', skillIds: [], pages: [4, 6, 7], minutes: 3, concepts: [], workedExample: false },
    ],
  },
  'binary-search-trees': {
    orientation: {
      problem: 'How can a collection of keys be kept so that finding one and adding one are both fast?',
      whyItMatters: 'Dictionaries, indexes and sets are searched and updated constantly, and a sorted array or a list makes one of the two slow.',
      prerequisites: ['Binary trees: nodes, children, depth and levels', 'Binary search on a sorted array'],
      roadmap:
        'The dictionary problem asks for fast search and fast insertion together; a binary search tree keeps the order of a sorted array in the shape of a tree; height and the cost of a search go together, and the order of insertion decides the height; in-order traversal reads the keys back in order; and deleting a key has three cases.',
      outcomes: ['State the ordering property and check it on a tree', 'Trace a search and count its comparisons', 'Explain why the order of insertion decides the cost'],
      hook: 'Looking up a word in a dictionary by opening it in the middle and discarding half each time.',
      hookIsOwn: true,
      pages: [1, 2],
    },
    concepts: [
      {
        name: 'The dictionary problem',
        dependsOn: ['Arrays and linked lists'],
        keyResult: 'Search, insert and delete on a collection of keys, all of them fast.',
        mistakes: ['Assuming a sorted array is fast for everything because it is fast to search.'],
        approach: 'A sorted shelf of books against a pile: one is easy to search, the other easy to add to.',
        lectureExample: noExample,
        figure: NONE,
      },
      {
        name: 'Binary search tree',
        dependsOn: ['The dictionary problem', 'Binary trees'],
        keyResult: 'Every key in the left subtree of a node is smaller than its key, and every key in its right subtree is larger.',
        mistakes: ['Checking the rule only against a node’s children instead of its whole subtrees.'],
        approach: 'Run a search by hand on a small tree, one comparison at a time.',
        lectureExample: { example: 'The tree built by inserting 50, 30, 70, 20, 40, 60, 80, searched for 60.', pages: [5, 6], courseReliesOnIt: false },
        figure: {
          type: 'bst_search',
          purpose: 'Step through a search one comparison at a time and see each comparison rule out a whole subtree.',
        },
      },
      {
        name: 'Height and the cost of a search',
        dependsOn: ['Binary search tree'],
        keyResult: 'A search makes at most as many comparisons as the tree has levels.',
        mistakes: ['Believing every binary search tree searches in logarithmic time.'],
        approach: 'The same seven keys inserted in two orders, counted side by side.',
        lectureExample: noExample,
        figure: NONE,
      },
      {
        name: 'In-order traversal',
        dependsOn: ['Binary search tree'],
        keyResult: 'Left subtree, then the node, then the right subtree visits the keys in increasing order.',
        mistakes: ['Visiting the node before its left subtree.'],
        approach: 'Read a small tree from left to right as if it were flattened onto a line.',
        lectureExample: noExample,
        figure: NONE,
      },
      {
        name: 'Deleting a key',
        dependsOn: ['Binary search tree', 'In-order traversal'],
        keyResult: 'A node with two children takes the key of its in-order successor.',
        mistakes: ['Removing a node with two children and leaving its subtrees unattached.'],
        approach: 'Three small trees, one for each case.',
        lectureExample: noExample,
        figure: NONE,
      },
    ],
    notation: [
      { symbol: '$n$', meaning: 'the number of keys' },
      { symbol: '$h$', meaning: 'the number of levels of the tree' },
    ],
    sections: [
      { title: 'A collection that is searched and changed', goal: 'See the problem a binary search tree solves.', kind: 'introduction', skillIds: [], pages: [1, 2], minutes: 4, concepts: [], workedExample: false },
      { title: 'Keeping a collection searchable', goal: 'Say why neither a sorted array nor a list is enough.', kind: 'foundations', skillIds: [], pages: [2, 3], minutes: 4, concepts: ['The dictionary problem'], workedExample: false },
      { title: 'The ordering rule, and the search it allows', goal: 'State the ordering property and trace a search.', kind: 'concept', skillIds: [1, 2], pages: [5, 6], minutes: 8, concepts: ['Binary search tree'], workedExample: false },
      { title: 'Why the shape of the tree decides the cost', goal: 'Explain how the order of insertion decides the height and the cost.', kind: 'concept', skillIds: [3], pages: [7, 8], minutes: 7, concepts: ['Height and the cost of a search'], workedExample: true },
      { title: 'Reading the keys in order, and removing one', goal: 'Traverse a tree in order and delete a key.', kind: 'concept', skillIds: [4], pages: [8, 9], minutes: 7, concepts: ['In-order traversal', 'Deleting a key'], workedExample: false },
      { title: 'What to keep', goal: 'Tie the ideas of the lecture together.', kind: 'summary', skillIds: [], pages: [5, 8], minutes: 3, concepts: [], workedExample: false },
    ],
  },
  'the-gradient': {
    orientation: {
      problem: 'Standing on a surface, which way is uphill, and how steep is it?',
      whyItMatters: 'Every method that improves something step by step, from hiking to training a model, moves along or against that direction.',
      prerequisites: ['Derivatives of functions of one variable', 'Vectors in the plane and the dot product'],
      roadmap:
        'Level curves draw a surface on the plane; partial derivatives measure its slope along each axis; the gradient collects them into one vector; directional derivatives give the slope in any direction; the gradient and level curves meet at a right angle; and the tangent plane is the flat surface that fits best at a point.',
      outcomes: ['Compute partial derivatives and the gradient', 'Say which way a function increases fastest, and how fast', 'Relate the gradient to level curves'],
      hook: 'A hiker on a hillside with a contour map, deciding which way to walk to climb fastest.',
      hookIsOwn: true,
      pages: [1, 2],
    },
    concepts: [
      {
        name: 'Level curves',
        dependsOn: ['Functions of two variables'],
        keyResult: '$f(x, y) = c$',
        mistakes: ['Reading level curves that are close together as a flat region.'],
        approach: 'The contour lines of a hiking map.',
        lectureExample: { example: 'The circles that are the level curves of f(x, y) = x^2 + y^2.', pages: [2], courseReliesOnIt: false },
        figure: NONE,
      },
      {
        name: 'Partial derivatives',
        dependsOn: ['Derivatives of functions of one variable'],
        keyResult: '$\\frac{\\partial f}{\\partial x}$',
        mistakes: ['Differentiating the variable that is being held fixed.'],
        approach: 'Walk due east on the surface and measure the slope; then due north.',
        lectureExample: noExample,
        figure: NONE,
      },
      {
        name: 'The gradient',
        dependsOn: ['Partial derivatives'],
        keyResult: '$\\nabla f(x, y) = \\left(\\frac{\\partial f}{\\partial x}, \\frac{\\partial f}{\\partial y}\\right)$',
        mistakes: ['Drawing the gradient on the surface instead of on the plane of the inputs.'],
        approach: 'Compute it at one point of the bowl x^2 + y^2 and see it there.',
        lectureExample: { example: 'grad f(1.5, 1) = (3, 2) for f(x, y) = x^2 + y^2.', pages: [4], courseReliesOnIt: false },
        figure: {
          type: 'gradient_field',
          purpose: 'Move the point over the surface and watch the arrow turn and grow: it always points the way the function climbs fastest.',
        },
      },
      {
        name: 'Directional derivatives',
        dependsOn: ['The gradient'],
        keyResult: '$D_{\\mathbf{u}} f = \\nabla f \\cdot \\mathbf{u}$',
        mistakes: ['Using a direction vector that is not a unit vector.'],
        approach: 'The slope a hiker feels walking in a chosen compass direction.',
        lectureExample: noExample,
        figure: NONE,
      },
      {
        name: 'The gradient and level curves',
        dependsOn: ['The gradient', 'Level curves'],
        keyResult: 'The gradient is perpendicular to the level curve through the point.',
        mistakes: ['Expecting the gradient to point along the level curve.'],
        approach: 'Walking along a contour line neither climbs nor descends, so uphill must be at right angles to it.',
        lectureExample: noExample,
        figure: NONE,
      },
      {
        name: 'The tangent plane',
        dependsOn: ['The gradient'],
        keyResult: '$f(x, y) \\approx f(a, b) + \\frac{\\partial f}{\\partial x}(a, b)(x - a) + \\frac{\\partial f}{\\partial y}(a, b)(y - b)$',
        mistakes: ['Evaluating the partial derivatives at (x, y) instead of at the point of tangency.'],
        approach: 'Zoom in on a curved surface until it looks flat.',
        lectureExample: noExample,
        figure: NONE,
      },
    ],
    notation: [
      { symbol: '$\\nabla f$', meaning: 'the gradient of f' },
      { symbol: '$\\frac{\\partial f}{\\partial x}$', meaning: 'the partial derivative of f with respect to x' },
      { symbol: '$D_{\\mathbf{u}} f$', meaning: 'the directional derivative of f in the direction of the unit vector u' },
    ],
    sections: [
      { title: 'Which way is uphill?', goal: 'See the two questions the lecture answers about a surface.', kind: 'introduction', skillIds: [], pages: [1, 2], minutes: 4, concepts: [], workedExample: false },
      { title: 'Two questions about a surface', goal: 'Read a surface from its level curves.', kind: 'foundations', skillIds: [], pages: [2], minutes: 4, concepts: ['Level curves'], workedExample: false },
      { title: 'Partial derivatives and the gradient', goal: 'Compute partial derivatives and the gradient at a point.', kind: 'concept', skillIds: [1], pages: [3, 4], minutes: 8, concepts: ['Partial derivatives', 'The gradient'], workedExample: true },
      { title: 'The slope in any direction', goal: 'Say which way a function increases fastest, and how fast.', kind: 'derivation', skillIds: [2], pages: [5, 6], minutes: 8, concepts: ['Directional derivatives'], workedExample: false },
      { title: 'Why the gradient crosses level curves at a right angle', goal: 'Relate the gradient to level curves and critical points.', kind: 'concept', skillIds: [3], pages: [7], minutes: 6, concepts: ['The gradient and level curves'], workedExample: false },
      { title: 'The plane that fits the surface', goal: 'Write the tangent plane at a point.', kind: 'concept', skillIds: [4], pages: [8], minutes: 5, concepts: ['The tangent plane'], workedExample: true },
      { title: 'What to keep', goal: 'Tie the ideas of the lecture together.', kind: 'summary', skillIds: [], pages: [4, 6, 7], minutes: 3, concepts: [], workedExample: false },
    ],
  },
}

/** A planner's answer for a lecture no figure fits: one concept for each skill, and no figure for any of them. */
export function controlPlan(m: FigureMaterial): Json {
  const concepts = m.skills.map((s) => ({
    name: s.name,
    dependsOn: [] as string[],
    keyResult: `What "${s.name}" asks for, in the lecture's own words.`,
    mistakes: ['Skipping the step the lecture warns about.'],
    approach: 'A small case with easy numbers, worked by hand.',
    lectureExample: noExample,
    figure: NONE,
  }))
  return {
    orientation: {
      problem: `What ${m.title} is for, and the question it answers.`,
      whyItMatters: 'It is used throughout the rest of the course, and its mistakes are easy to make.',
      prerequisites: ['The earlier lectures of this course'],
      roadmap: `The lecture goes through ${concepts.map((c) => c.name).join(', then ')}.`,
      outcomes: m.skills.map((s) => s.name),
      hook: '',
      hookIsOwn: false,
      pages: [1],
    },
    concepts,
    notation: [],
    sections: [
      { title: `What ${m.title} is about`, goal: 'See where the lecture is going.', kind: 'introduction', skillIds: [], pages: [1], minutes: 3, concepts: [], workedExample: false },
      ...m.skills.map((s) => ({ title: s.name, goal: `Be able to: ${s.name.toLowerCase()}.`, kind: 'concept', skillIds: [s.id], pages: s.pages, minutes: 6, concepts: [s.name], workedExample: false })),
      { title: 'What to keep', goal: 'Tie the ideas of the lecture together.', kind: 'summary', skillIds: [], pages: [1], minutes: 3, concepts: [], workedExample: false },
    ],
  }
}

/** A plan's answer with its figures taken out: what the planner is asked for when figures are off. */
export function withoutFigures(plan: Json): Json {
  return { ...plan, concepts: (plan.concepts as Json[]).map((c) => Object.fromEntries(Object.entries(c).filter(([key]) => key !== 'figure'))) }
}

// ---------- the sections that carry a figure ----------

const NORMAL_PARAMETERS = `:::definition The normal distribution
A random variable $X$ is **normal** with mean $\\mu$ and standard deviation $\\sigma > 0$, written $X \\sim N(\\mu, \\sigma^2)$, when its density is

$$
f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}}\\, e^{-\\frac{(x - \\mu)^2}{2\\sigma^2}}
$$

for every real $x$ (p. 4).
:::

Read the formula from the inside out. The exponent measures how far $x$ is from $\\mu$ *in units of* $\\sigma$: it depends on $x$ only through $(x - \\mu)/\\sigma$. Squaring makes the curve symmetric about $\\mu$, the minus sign makes it fall as $x$ moves away, and the factor in front is the constant that makes the total area equal to $1$.

So the two parameters of the normal distribution do different jobs (p. 5):

- $\\mu$ **slides** the curve. Changing it moves the peak and nothing else.
- $\\sigma$ **stretches** the curve. Doubling it makes the curve twice as wide and, because the area must stay $1$, half as tall: the height of the peak is $f(\\mu) = \\dfrac{1}{\\sigma\\sqrt{2\\pi}}$.

Before you touch the figure, predict: if $\\sigma$ goes from $1$ to $2$, does the peak rise or fall, and does the shaded area grow or shrink?

:::figure
{
  "type": "normal_distribution",
  "v": 1,
  "title": "How $\\\\mu$ and $\\\\sigma$ shape the normal curve",
  "goal": "See that $\\\\mu$ slides the curve, $\\\\sigma$ spreads it, and a probability is an area under it.",
  "look": "Move $\\\\sigma$ from 1 to 2 and watch the peak and the shaded area. Then slide $\\\\mu$ and move the interval with it.",
  "mean": { "value": 0, "min": -3, "max": 3, "step": 0.5 },
  "sd": { "value": 1, "min": 0.75, "max": 2.5, "step": 0.25 },
  "interval": { "from": -1, "to": 1 },
  "controls": ["mean", "sd", "interval"]
}
:::

With $\\mu = 0$ and $\\sigma = 1$ the shaded area from $-1$ to $1$ is $0.6827$: about two thirds of the probability lies within one standard deviation of the mean. Widen the curve and the peak falls while that fixed interval holds less of the area; slide $\\mu$ and move the interval with it, and the area does not change. That is the first hint of the rule the next section states.

:::note The height of the curve is not a probability
$f(0) \\approx 0.399$ for the standard normal does not mean that $X = 0$ has probability $0.399$. For a continuous variable every single value has probability $0$; only areas are probabilities. With a small enough $\\sigma$ the density is even larger than $1$.
:::`

const NORMAL_RULE = `How much of a normal distribution lies near its mean? The **68-95-99.7 rule** answers with three numbers that are the same for every normal distribution, whatever its mean and its standard deviation (p. 6):

$$
P(\\mu - \\sigma \\le X \\le \\mu + \\sigma) \\approx 0.6827
$$

and the same interval made two and three standard deviations wide holds about $0.9545$ and $0.9973$ of the probability.

Take exam scores with mean $70$ and standard deviation $10$, so $X \\sim N(70, 10^2)$. One standard deviation either side of the mean is the interval from $60$ to $80$. Before you touch the figure, predict: when the interval is widened to reach from $50$ to $90$, does it gain as much probability again as the first standard deviation gave it?

:::figure
{
  "type": "normal_distribution",
  "v": 1,
  "title": "Exam scores within one, two and three standard deviations",
  "goal": "See that each further standard deviation adds less probability than the one before.",
  "look": "Drag the ends of the interval out to 50 and 90, then to 40 and 100, and read the probability each time.",
  "mean": { "value": 70, "min": 60, "max": 80, "step": 5 },
  "sd": { "value": 10, "min": 5, "max": 15, "step": 5 },
  "interval": { "from": 60, "to": 80 },
  "controls": ["interval"],
  "axis": "Exam score"
}
:::

The shaded area from $60$ to $80$ is $0.6827$. Reaching out to $50$ and $90$ makes it $0.9545$, and to $40$ and $100$ makes it $0.9973$: the second standard deviation adds about $0.27$, the third only about $0.04$. Nearly all of the probability lies within three standard deviations of the mean, which is why a score above $100$ or below $40$ would be remarkable in this class.

Notice what did not matter: the mean of $70$ and the standard deviation of $10$ only decided where the ends of each interval fell. Counted in standard deviations from the mean, the picture is the same for every normal distribution, which is why three numbers are enough to remember.

:::note The rule belongs to the normal distribution
The three numbers come from the normal density and from nothing else. For a distribution with another shape (one with a long tail, say) the share within one standard deviation can be quite different, so check that a normal model is reasonable before you use the 68-95-99.7 rule.
:::`

const BST_SEARCH = `:::definition Binary search tree
A **binary search tree** is a binary tree in which every node holds a key and, for every node:

- every key in its left subtree is smaller than the node's key, and
- every key in its right subtree is larger.

The rule holds at every node, not only at the root (p. 5).
:::

That rule is what a search exploits. Standing at a node and comparing its key with the target, exactly one of three things is true: the target is here, or it can only be in the left subtree, or it can only be in the right one. Either way, a whole subtree is ruled out with a single comparison (p. 6).

\`\`\`
def search(root, target):
    node = root
    while node is not None:
        if target == node.key:
            return node
        if target < node.key:
            node = node.left
        else:
            node = node.right
    return None
\`\`\`

Your lecture's tree is the one built by inserting $50, 30, 70, 20, 40, 60, 80$ in that order. Before you step through the figure, predict the path a search for $60$ takes through it.

:::figure
{
  "type": "bst_search",
  "v": 1,
  "title": "Searching a tree for 60",
  "goal": "See that each comparison rules out a whole subtree, so the work is bounded by the number of levels.",
  "look": "Step through the search. Then insert the same keys in increasing order and search for 60 again: how many comparisons now?",
  "keys": [50, 30, 70, 20, 40, 60, 80],
  "target": 60,
  "compare": [20, 30, 40, 50, 60, 70, 80],
  "controls": ["target", "order"]
}
:::

The search for $60$ compared it with $50$ and went right, compared it with $70$ and went left, and found it: $3$ comparisons in a binary search tree of $7$ keys, one for each level. A search for $65$ follows the same path, goes right at $60$, and finds no node there: after $3$ comparisons the answer is that $65$ is not in the tree.

:::note Equal keys
The definition has no place for a key equal to one already in the tree. Your lecture's trees hold distinct keys (p. 5). A tree that must hold duplicates needs a rule of its own, such as "equal keys go right", and every operation has to follow it.
:::`

const GRADIENT = `A **partial derivative** measures the slope in one coordinate direction while the other variable is held fixed (p. 3):

$$
\\frac{\\partial f}{\\partial x}(x, y) = \\lim_{h \\to 0} \\frac{f(x + h, y) - f(x, y)}{h}, \\qquad \\frac{\\partial f}{\\partial y}(x, y) = \\lim_{h \\to 0} \\frac{f(x, y + h) - f(x, y)}{h}.
$$

Two partial derivatives are two separate slopes: one felt walking due east on the surface, the other walking due north. The gradient puts them side by side.

:::definition The gradient
The **gradient** of $f$ at the point $(x, y)$ is the vector of its two partial derivatives:

$$
\\nabla f(x, y) = \\left(\\frac{\\partial f}{\\partial x}(x, y),\\ \\frac{\\partial f}{\\partial y}(x, y)\\right).
$$

It has two components because $f$ has two inputs (p. 4).
:::

Take your lecture's first example, $f(x, y) = x^2 + y^2$. Holding $y$ fixed gives $\\partial f/\\partial x = 2x$, and holding $x$ fixed gives $\\partial f/\\partial y = 2y$, so

$$
\\nabla f(x, y) = (2x,\\ 2y), \\qquad \\nabla f(1.5,\\ 1) = (3,\\ 2).
$$

The figure shows this function as a surface. The point $(1.5, 1)$ is marked twice: once on the $(x, y)$ plane, and once on the surface above it, at height $f(1.5, 1) = 3.25$. Before you move it, predict: as the point moves away from the origin, does the arrow get longer or shorter?

:::figure
{
  "type": "gradient_field",
  "v": 1,
  "title": "The gradient of $f(x, y) = x^2 + y^2$",
  "goal": "See where the gradient lives: on the plane of the inputs, under the surface it describes.",
  "look": "Move the point away from the origin and watch the arrow. Then turn the surface until you look straight down on it.",
  "function": { "kind": "quadratic", "a": 1, "b": 1 },
  "view": { "x": [-3, 3], "y": [-3, 3] },
  "point": { "x": 1.5, "y": 1 },
  "show": { "curves": true, "field": false, "surface": true, "plane": true },
  "controls": ["point", "curves", "field"]
}
:::

The arrow grows as the point leaves the origin, because both components, $2x$ and $2y$, grow with the distance: the bowl gets steeper the further out you stand. At the origin itself the gradient is $(0, 0)$ and there is no arrow at all.

Seen from straight above, the surface flattens into the map of level curves from the previous section, and the arrow is a direction on that map: it tells you which way to move the inputs to climb fastest, not how high you are standing.

:::note The gradient is not drawn on the surface
The arrow lies in the $(x, y)$ plane. It is a direction to move the *inputs* in, so it has two components and no height. What the surface does above the arrow (it climbs, as steeply as it can) is a consequence of the gradient, not the gradient itself.
:::`

/** The sections written with a figure, by lecture and by the title the canned plan gives the section. */
export const FIGURE_SECTIONS: Record<string, Record<string, string>> = {
  'normal-distribution': {
    'The density and its two parameters': NORMAL_PARAMETERS,
    'How much lies near the mean': NORMAL_RULE,
  },
  'binary-search-trees': { 'The ordering rule, and the search it allows': BST_SEARCH },
  'the-gradient': { 'Partial derivatives and the gradient': GRADIENT },
}

// ---------- every other section ----------

const sentences = (n: number, about: string) =>
  Array.from({ length: n }, (_, i) => `Step ${i + 1} of the reasoning about ${about} adds one more plain idea for the student to hold before the next.`).join(' ')

/**
 * A section with no figure that passes the checks a written section must pass: its concepts named in bold with
 * their core results displayed, a worked example when the plan asks for one, real pages cited, and enough words.
 * Filler, labelled as such by every sentence of it.
 */
export function plainSection(o: {
  title: string
  kind: string
  pages: number[]
  concepts: { name: string; keyResult?: string | null }[]
  workedExample: boolean
  /** For the introduction: the lesson's concepts, which it names. */
  roadmap?: string[]
}): string {
  const page = o.pages[0] ?? 1
  if (o.kind === 'introduction')
    return [
      `Imagine meeting this lecture's question for the first time, with nothing but what you already know from the course: where would you start, and what would you need to find out first? (p. ${page})`,
      `This lecture answers it in steps, and each step has a name: ${(o.roadmap ?? []).join(', then ')}. Each one builds on the one before, so the order matters.`,
      sentences(8, 'where the lecture is going'),
      'By the end you will be able to explain each of these ideas in your own words and use it on a problem you have not seen.',
    ].join('\n\n')
  const parts: string[] = [`What does this part of the lecture let you do that you could not do before? (p. ${page})`]
  for (const c of o.concepts) {
    parts.push(`The idea here is **${c.name}**. It is stated once, precisely, and then used. ${c.name} is easier to hold once you have seen it at work on a small case.`)
    const tex = /^\$(.+)\$$/.exec((c.keyResult ?? '').trim())?.[1]
    if (tex) parts.push(`$$\n${tex}\n$$`)
  }
  parts.push(sentences(o.kind === 'summary' ? 6 : 16, o.title.toLowerCase()))
  if (o.workedExample)
    parts.push(
      [':::example Lyceo example: A small case', 'Take the smallest numbers that show the idea:', '$$2 + 3 = 5$$', 'and then', '$$5 \\times 2 = 10$$', 'Check: both steps can be done in your head, which is the point of a first example.', ':::'].join(
        '\n',
      ),
    )
  parts.push(sentences(3, 'what to take away'))
  return parts.join('\n\n')
}

export const TAUGHT_IDS = TAUGHT.map((m) => m.id)
