import type { FigureType } from '../../app/lib/figures/registry'
import type { OutlineSkill } from '../../app/lib/server/prompts'
import type { PageText } from '../../app/lib/skill-map'

// The lectures the figures evaluation teaches. All six were written for this benchmark (no course's material, no
// student's), so they can be public, and they are fixed: every run teaches the same pages.
//
// Three are taught in full, one per subject Lyceo has a figure for: each has ideas one of the figures fits (a curve
// whose parameters move, a search that advances step by step, a direction on a surface) and ideas none of them fits
// (a rule for sums, a traversal, a plane tangent to a surface), so a run shows where a figure is planned and where it
// is left out. Three are controls, planned and not taught: lectures of the same three courses in which no figure
// Lyceo can draw has a place. A figure planned for one of them is a figure for its own sake.

export type FigureMaterial = {
  id: string
  /** The subject, for the report. */
  subject: 'Probability' | 'Computer Science' | 'Multivariable Calculus'
  course: string
  title: string
  /** taught: planned and every section written. control: planned only, and expected to get no figure. */
  role: 'taught' | 'control'
  pages: PageText[]
  skills: OutlineSkill[]
  /** The kinds of figure that have a place in this lecture. Empty for a control. */
  fits: FigureType[]
}

const pages = (texts: string[]): PageText[] => texts.map((text, i) => ({ n: i + 1, text }))

const NORMAL: FigureMaterial = {
  id: 'normal-distribution',
  subject: 'Probability',
  course: 'STAT 201 · Probability',
  title: 'The normal distribution',
  role: 'taught',
  fits: ['normal_distribution'],
  pages: pages([
    'STAT 201 Probability. Lecture 7: The normal distribution. Today: why one bell-shaped curve keeps appearing; its density and its two parameters; the 68-95-99.7 rule; standardizing; computing probabilities; sums of independent normal variables.',
    'Why the normal distribution. Many quantities are the sum of many small independent effects: heights, measurement errors, exam scores. Their histograms share one bell shape. Recap: for a continuous random variable X with density f, the probability P(a <= X <= b) is the area under f between a and b. A density is never negative and its total area is 1.',
    'Recap: mean and variance. For a continuous variable, E[X] = integral of x f(x) dx. Var(X) = E[(X - mu)^2]. The standard deviation sigma is the square root of the variance, in the same units as X.',
    'Definition. X is normal with mean mu and standard deviation sigma > 0, written X ~ N(mu, sigma^2), if its density is f(x) = 1 / (sigma sqrt(2 pi)) * exp(-(x - mu)^2 / (2 sigma^2)) for every real x. The curve is symmetric about mu. Its maximum is at x = mu, where its height is 1 / (sigma sqrt(2 pi)).',
    'The two parameters. mu is the centre: changing mu shifts the curve without changing its shape. sigma is the spread: a larger sigma gives a wider, lower curve, and a smaller sigma a narrower, taller one. The area under the curve is always 1. The curve changes from bending down to bending up at mu - sigma and mu + sigma.',
    'The 68-95-99.7 rule. For every normal distribution: P(mu - sigma <= X <= mu + sigma) is about 0.6827, P(mu - 2 sigma <= X <= mu + 2 sigma) is about 0.9545, and P(mu - 3 sigma <= X <= mu + 3 sigma) is about 0.9973.',
    'Standardizing. If X ~ N(mu, sigma^2) then Z = (X - mu) / sigma ~ N(0, 1), the standard normal. Its distribution function is Phi(z) = P(Z <= z), read from a table. So P(a <= X <= b) = Phi((b - mu) / sigma) - Phi((a - mu) / sigma).',
    'Example: exam scores. X ~ N(70, 10^2). P(60 <= X <= 80) = Phi(1) - Phi(-1), about 0.6827. P(X > 85) = 1 - Phi(1.5), about 0.0668. The score at the 90th percentile is 70 + 1.2816 * 10, about 82.8.',
    'Sums. If X ~ N(mu1, sigma1^2) and Y ~ N(mu2, sigma2^2) are independent, then X + Y ~ N(mu1 + mu2, sigma1^2 + sigma2^2). Variances add; standard deviations do not. Example: two independent measurement errors, each N(0, 3^2): their sum is N(0, 18), with standard deviation about 4.24, not 6.',
  ]),
  skills: [
    { id: 1, name: 'Read the normal density and its two parameters', objective: 'Say what the mean and the standard deviation do to the curve', pages: [4, 5] },
    { id: 2, name: 'Use the 68-95-99.7 rule', objective: null, pages: [6] },
    { id: 3, name: 'Standardize and compute normal probabilities', objective: 'Turn a probability about X into one about Z', pages: [7, 8] },
    { id: 4, name: 'Add independent normal variables', objective: null, pages: [9] },
  ],
}

const BST: FigureMaterial = {
  id: 'binary-search-trees',
  subject: 'Computer Science',
  course: 'CSCI 136 · Data Structures',
  title: 'Binary search trees',
  role: 'taught',
  fits: ['bst_search'],
  pages: pages([
    'CSCI 136 Data Structures. Lecture 11: Binary search trees. Today: the dictionary problem; the ordering property; search; insertion and the shape of the tree; cost; in-order traversal; deletion.',
    'The dictionary problem. Store a collection of keys and support search, insert and delete. A sorted array searches in O(log n) by binary search, but inserting shifts up to n elements: O(n). A linked list inserts in O(1) at the front, but searching walks the list: O(n). Can one structure do both well?',
    'Recap: binary trees. A node holds a key and has a left child and a right child, either of which may be empty. The root has no parent. The depth of a node is the number of edges from the root to it. The number of levels of a tree is one more than the depth of its deepest node.',
    'Idea. Keep the order a sorted array has, in the shape of a tree: smaller keys to the left, larger keys to the right, at every node. Then one comparison at a node tells which half to look in, as in binary search.',
    'Definition. A binary search tree is a binary tree in which, for every node, every key in its left subtree is smaller than the key of the node and every key in its right subtree is larger. Keys are distinct. Example: inserting 50, 30, 70, 20, 40, 60, 80 in that order gives a tree with root 50, children 30 and 70, and leaves 20, 40, 60, 80.',
    'Search. Start at the root. If the target equals the key of the node, it is found. If it is smaller, go left; if larger, go right. If there is no node there, the target is not in the tree. The number of comparisons is at most the number of levels. Example: searching the tree above for 60 compares with 50, 70 and 60: three comparisons.',
    'Insertion. Search for the new key; attach it where the search runs off the tree. The shape of the tree depends on the order of insertion. Inserting 20, 30, 40, 50, 60, 70, 80 in increasing order gives a chain to the right with 7 levels: searching it for 80 takes 7 comparisons.',
    'Cost. Search and insertion take O(h) comparisons, where h is the number of levels. With n keys, h is at least about log2(n + 1) (a balanced tree) and at most n (a chain). In-order traversal: visit the left subtree, then the node, then the right subtree. It visits the keys in increasing order, in O(n) time.',
    'Deletion. Three cases. A leaf is removed. A node with one child is replaced by that child. A node with two children takes the key of its in-order successor (the smallest key in its right subtree), and that successor is deleted instead.',
  ]),
  skills: [
    { id: 1, name: 'State and check the ordering property of a binary search tree', objective: null, pages: [5] },
    { id: 2, name: 'Trace a search and count its comparisons', objective: 'Follow a search node by node', pages: [6] },
    { id: 3, name: 'Explain how the order of insertion decides the height and the cost', objective: null, pages: [7, 8] },
    { id: 4, name: 'Traverse a tree in order and delete a key', objective: null, pages: [8, 9] },
  ],
}

const GRADIENT: FigureMaterial = {
  id: 'the-gradient',
  subject: 'Multivariable Calculus',
  course: 'MATH 150 · Multivariable Calculus',
  title: 'The gradient',
  role: 'taught',
  fits: ['gradient_field'],
  pages: pages([
    'MATH 150 Multivariable Calculus. Lecture 14: The gradient. Today: surfaces and level curves; partial derivatives; the gradient; directional derivatives; the direction of fastest increase; the gradient and level curves; the tangent plane.',
    'Functions of two variables. z = f(x, y) is a surface over the (x, y) plane. A level curve is the set of points where f(x, y) = c for a constant c: a contour line on a map. Example: f(x, y) = x^2 + y^2 has circles centred at the origin as level curves; the level curve f = 4 is the circle of radius 2.',
    'Partial derivatives. The partial derivative of f with respect to x at (x, y) is the limit of (f(x + h, y) - f(x, y)) / h as h goes to 0: the slope in the x direction with y held fixed. Likewise for y. Example: for f(x, y) = x^2 + y^2, df/dx = 2x and df/dy = 2y. For f(x, y) = x^2 y + 3y, df/dx = 2xy and df/dy = x^2 + 3.',
    'The gradient. The gradient of f at (x, y) is the vector of its partial derivatives: grad f(x, y) = (df/dx, df/dy). Example: for f(x, y) = x^2 + y^2, grad f(x, y) = (2x, 2y), so grad f(1.5, 1) = (3, 2).',
    'Directional derivatives. For a unit vector u, the directional derivative D_u f(x, y) is the rate of change of f at (x, y) in the direction u. If f is differentiable, D_u f = grad f . u, the dot product of the gradient with u.',
    'The direction of fastest increase. D_u f = |grad f| cos(theta), where theta is the angle between u and the gradient. So f increases fastest in the direction of the gradient, at the rate |grad f|, and decreases fastest in the opposite direction. Perpendicular to the gradient the rate of change is 0.',
    'The gradient and level curves. Along a level curve f does not change, so the directional derivative along it is 0: the gradient is perpendicular to the level curve through the point. Where grad f = (0, 0) there is no uphill direction: a critical point. Example: f(x, y) = x^2 - y^2 has a critical point at the origin that is neither a maximum nor a minimum (a saddle).',
    'The tangent plane. Near (a, b), f(x, y) is approximately f(a, b) + df/dx(a, b) (x - a) + df/dy(a, b) (y - b). Its graph is the plane tangent to the surface at that point. Example: for f = x^2 + y^2 at (1, 1): f is approximately 2 + 2(x - 1) + 2(y - 1).',
  ]),
  skills: [
    { id: 1, name: 'Compute partial derivatives and the gradient', objective: null, pages: [3, 4] },
    { id: 2, name: 'Interpret the direction and the length of the gradient', objective: 'Say which way a function increases fastest, and how fast', pages: [5, 6] },
    { id: 3, name: 'Relate the gradient to level curves and critical points', objective: null, pages: [7] },
    { id: 4, name: 'Write the tangent plane at a point', objective: null, pages: [8] },
  ],
}

const BAYES: FigureMaterial = {
  id: 'bayes-theorem',
  subject: 'Probability',
  course: 'STAT 201 · Probability',
  title: "Bayes' theorem",
  role: 'control',
  fits: [],
  pages: pages([
    "STAT 201 Probability. Lecture 4: Bayes' theorem. Today: conditional probability; the law of total probability; Bayes' theorem; base rates.",
    'Conditional probability. P(A | B) = P(A and B) / P(B), when P(B) > 0: the probability of A among the outcomes where B happened. In general P(A | B) is not P(B | A).',
    'The law of total probability. If B1, ..., Bn are disjoint events that cover every outcome, then P(A) = P(A | B1) P(B1) + ... + P(A | Bn) P(Bn).',
    "Bayes' theorem. P(B | A) = P(A | B) P(B) / P(A). With the law of total probability in the denominator: P(B | A) = P(A | B) P(B) / (P(A | B) P(B) + P(A | not B) P(not B)).",
    'Example: a diagnostic test. A condition affects 1% of people. The test is positive for 95% of those who have it and for 5% of those who do not. P(condition | positive) = 0.95 * 0.01 / (0.95 * 0.01 + 0.05 * 0.99), about 0.161. Ignoring the 1% base rate is the base-rate fallacy.',
  ]),
  skills: [
    { id: 1, name: 'Compute a conditional probability', objective: null, pages: [2] },
    { id: 2, name: "Apply Bayes' theorem with the law of total probability", objective: null, pages: [3, 4, 5] },
  ],
}

const HASHING: FigureMaterial = {
  id: 'hash-tables',
  subject: 'Computer Science',
  course: 'CSCI 136 · Data Structures',
  title: 'Hash tables',
  role: 'control',
  fits: [],
  pages: pages([
    'CSCI 136 Data Structures. Lecture 13: Hash tables. Today: hashing; collisions; chaining; open addressing; the load factor.',
    'Hashing. A hash function h maps each key to an index from 0 to m - 1 of an array with m slots. Example: h(k) = k mod m. With m = 7, the key 23 goes to slot 2. A good hash function spreads keys evenly over the slots.',
    'Collisions. Two keys collide when they hash to the same slot: with m = 7, 23 and 30 both go to slot 2. With more keys than slots, collisions are certain; with fewer they are still likely.',
    'Chaining. Each slot holds a linked list of the keys that hash to it. Search hashes the key and walks one list. With n keys and m slots the load factor is alpha = n / m, the average length of a list; a search takes O(1 + alpha) on average.',
    'Open addressing. Every key is stored in the array itself. Linear probing tries slots h(k), h(k) + 1, h(k) + 2, ... (mod m) until it finds an empty one. Deleting needs a marker, or later searches stop too early. Performance falls quickly as alpha approaches 1, so the table is rebuilt at twice the size when alpha passes a threshold such as 0.5.',
  ]),
  skills: [
    { id: 1, name: 'Hash keys and resolve collisions by chaining', objective: null, pages: [2, 3, 4] },
    { id: 2, name: 'Insert and search with linear probing', objective: null, pages: [5] },
  ],
}

const DOUBLE_INTEGRALS: FigureMaterial = {
  id: 'double-integrals',
  subject: 'Multivariable Calculus',
  course: 'MATH 150 · Multivariable Calculus',
  title: 'Double integrals over rectangles',
  role: 'control',
  fits: [],
  pages: pages([
    'MATH 150 Multivariable Calculus. Lecture 19: Double integrals over rectangles. Today: volume under a surface; Riemann sums; iterated integrals; Fubini; an example.',
    'Volume under a surface. For f(x, y) >= 0 over the rectangle R = [a, b] x [c, d], the double integral of f over R is the volume between R and the surface z = f(x, y).',
    'Riemann sums. Cut R into small rectangles of area dA, take a point in each, and add f at that point times dA. The double integral is the limit of these sums as the rectangles shrink.',
    "Iterated integrals and Fubini's theorem. If f is continuous on R, the double integral equals the integral from a to b of (the integral from c to d of f(x, y) dy) dx, and also the same with the order of integration reversed.",
    'Example. Integrate f(x, y) = x y^2 over [0, 2] x [0, 3]. Inner integral in y: x * 27 / 3 = 9x. Outer integral in x: 9 * 4 / 2 = 18. Reversing the order gives the same value, 18.',
  ]),
  skills: [
    { id: 1, name: 'Set up a double integral as a volume', objective: null, pages: [2, 3] },
    { id: 2, name: 'Evaluate a double integral as an iterated integral', objective: null, pages: [4, 5] },
  ],
}

export const MATERIALS: FigureMaterial[] = [NORMAL, BST, GRADIENT, BAYES, HASHING, DOUBLE_INTEGRALS]
export const TAUGHT = MATERIALS.filter((m) => m.role === 'taught')
export const CONTROLS = MATERIALS.filter((m) => m.role === 'control')

export function materialById(id: string): FigureMaterial {
  const m = MATERIALS.find((x) => x.id === id)
  if (!m) throw new Error(`No material "${id}". Known: ${MATERIALS.map((x) => x.id).join(', ')}.`)
  return m
}

/** What a plan request is given about a lecture. */
export function planInputOf(m: FigureMaterial) {
  return { courseName: m.course, lectureTitle: m.title, skills: m.skills, pages: m.pages, graded: false }
}
