import type { LessonMessage } from '../../lib/views'

// Three lessons written by hand for the Learning Workspace's preview, in the dialect Lyceo's lessons are written in
// today (lib/written-lesson.ts): sections, boxes for definitions, results, examples and warnings, displayed equations,
// lists, tables, code, page citations and one figure each. Their last section also uses two boxes the page can draw
// but today's prompts don't ask for (takeaways on their own, and a question to try), so every kind of box is seen.
// No model wrote any of it, and none is from anyone's course material: the pages they cite don't exist.
//
// They run to several screens on purpose: how a lesson reads only shows over a stretch of real explanation. They
// are still shorter than a lecture's lesson, whose sections run 600 to 1,600 words each. Every section passes the
// checks a written section must pass before it is kept, and the numbers in each text are the ones its figure
// computes (tests/reading-gallery.test.ts).

export type GalleryLesson = {
  /** 'probability', 'computing' or 'calculus' here; the lessons in earlier formats (earlier.ts) have ids of their own. */
  id: string
  /** The tab's name. */
  subject: string
  course: string
  /** "Lecture 7 of 24". */
  number: number
  total: number
  title: string
  sections: { id: string; title: string; text: string }[]
  /** A conversation with Ask Lyceo about this lecture, as the panel would show it. */
  asked: LessonMessage[]
}

const FENCE = '```'

const at = (minute: number) => `2026-11-30T15:${String(minute).padStart(2, '0')}:00.000Z`
const talk = (turns: { student: string; about?: { sectionId?: string; quote?: string }; lyceo: string }[]): LessonMessage[] =>
  turns.flatMap((turn, k) => [
    { id: 2 * k + 1, role: 'student' as const, content: turn.student, context: turn.about ?? null, createdAt: at(4 + 3 * k) },
    { id: 2 * k + 2, role: 'lyceo' as const, content: turn.lyceo, context: null, createdAt: at(4 + 3 * k) },
  ])

const PROBABILITY: GalleryLesson = {
  id: 'probability',
  subject: 'Probability',
  course: 'STAT 201 · Probability',
  number: 7,
  total: 24,
  title: 'The normal distribution',
  sections: [
    {
      id: 'p1',
      title: 'Why one curve keeps appearing',
      text: String.raw`Measure almost anything that is the sum of many small, independent influences (a person's height, the error of a careful measurement, the total of a hundred dice) and the histogram takes the same shape: one peak in the middle, two symmetric sides, and tails that thin out fast. Your lecture opens with three such histograms and one question: can a single formula describe all of them (p. 2)?

It can, and it needs only two numbers. This lecture builds that formula, shows what each of its two numbers does, and then turns every question about any normal distribution into a question about one standard curve.

### What you need from before

- A **density** $f$ gives probabilities as areas: $P(a \le X \le b) = \int_a^b f(x)\,dx$, and the whole area under it is $1$.
- The **mean** $E[X]$ is the balance point of the density, and the **variance** $\operatorname{Var}(X) = E[(X - \mu)^2]$ measures the spread around it.`,
    },
    {
      id: 'p2',
      title: 'The density and its two parameters',
      text: String.raw`:::definition The normal distribution
A random variable $X$ is **normal** with mean $\mu$ and standard deviation $\sigma > 0$, written $X \sim N(\mu, \sigma^2)$, when its density is

$$
f(x) = \frac{1}{\sigma\sqrt{2\pi}}\, e^{-\frac{(x - \mu)^2}{2\sigma^2}}
$$

for every real $x$ (p. 4).
:::

Read the formula from the inside out. The exponent measures how far $x$ is from $\mu$ *in units of* $\sigma$: it depends on $x$ only through $(x - \mu)/\sigma$. Squaring makes the curve symmetric about $\mu$, the minus sign makes it fall as $x$ moves away, and the factor in front is the constant that makes the total area equal to $1$.

So the two parameters do different jobs:

- $\mu$ **slides** the curve. Changing it moves the peak and nothing else.
- $\sigma$ **stretches** the curve. Doubling it makes the curve twice as wide and, because the area must stay $1$, half as tall: the height of the peak is $f(\mu) = \dfrac{1}{\sigma\sqrt{2\pi}}$.

:::figure
{
  "type": "normal_distribution",
  "v": 1,
  "title": "How $\\mu$ and $\\sigma$ shape the normal curve",
  "goal": "See that $\\mu$ slides the curve, $\\sigma$ spreads it, and a probability is an area under it.",
  "look": "Predict first: if $\\sigma$ goes from 1 to 2, does the peak rise or fall, and does the shaded area grow or shrink?",
  "mean": { "value": 0, "min": -3, "max": 3, "step": 0.5 },
  "sd": { "value": 1, "min": 0.75, "max": 2.5, "step": 0.25 },
  "interval": { "from": -1, "to": 1 },
  "controls": ["mean", "sd", "interval"]
}
:::

With $\mu = 0$ and $\sigma = 1$ the shaded area from $-1$ to $1$ is $0.6827$: about two thirds of the probability lies within one standard deviation of the mean. Slide $\mu$ and move the interval with it, and the area does not change. That is the first hint of the result this lesson proves two sections on.

:::note The height of the curve is not a probability
$f(0) \approx 0.399$ for the standard normal does not mean that $X = 0$ has probability $0.399$. For a continuous variable every single value has probability $0$; only areas are probabilities. With a small enough $\sigma$ the density is even larger than $1$.
:::`,
    },
    {
      id: 'p3',
      title: 'What the standard deviation measures',
      text: String.raw`The standard deviation is easy to compute and harder to picture. Three readings of it help, and each of them can be seen in the figure above.

### A length along the axis

$\sigma$ has the units of $X$. If heights are measured in centimetres, so is $\sigma$, and saying that someone is one standard deviation above the mean is saying how many centimetres above. On the curve, $\sigma$ is the distance from the peak to the place where the curve stops bending downward and starts bending upward: its two inflection points are exactly at $\mu - \sigma$ and $\mu + \sigma$ (p. 5). Look at the bar marked $\sigma$ in the figure. It ends where the dome turns into a slope that flattens out, and it keeps ending there however you set the two sliders.

### A unit for comparing

The exponent of the density depends on $x$ only through $(x - \mu)/\sigma$. So the natural question about a value is not how large it is, but how many standard deviations it lies from the mean. That number is its **z-score**:

$$
z = \frac{x - \mu}{\sigma}.
$$

A score of $84$ on an exam with mean $72$ and standard deviation $8$ has $z = 1.5$. A score of $650$ on a test with mean $500$ and standard deviation $100$ also has $z = 1.5$. The two scores live on different scales and say the same thing: each is one and a half standard deviations above its own mean, and if both sets of scores are normal, the same fraction of students (about $93\%$) scored below each of them. A z-score takes the units away, which is what makes two measurements comparable.

### A scale for how rare a value is

In terms of $z$ the density falls like $e^{-z^2/2}$, and that is a very fast fall. Going from $z = 1$ to $z = 2$ does not halve the height of the curve: it divides it by $e^{1.5} \approx 4.5$. Going from $z = 2$ to $z = 3$ divides it again, this time by $e^{2.5} \approx 12$. Each further step out costs more than the one before.

This is why values far from the mean are not just less common but nearly absent. About one value in three falls more than one standard deviation from the mean, about one in $22$ falls more than two away, and only about one in $370$ falls more than three away.

That speed is also a warning. A model with normal tails says that a value six standard deviations out should essentially never be seen. When such values do turn up in data, as they regularly do in financial returns, the conclusion is not that something impossible happened. It is that the normal curve is the wrong description of those tails. Your lecture returns to this when it asks which quantities are sums of many small independent effects, and which are not (p. 6).`,
    },
    {
      id: 'p4',
      title: 'Standardizing: one curve for every normal',
      text: String.raw`Every normal curve is the same curve, moved and stretched. The next result says so precisely, and it is what makes one table (or one function on a calculator) enough for all of them.

:::theorem Standardization
If $X \sim N(\mu, \sigma^2)$, then

$$
Z = \frac{X - \mu}{\sigma} \sim N(0, 1).
$$

$Z$ is called the **standard normal**, and its cumulative distribution function is written $\Phi(z) = P(Z \le z)$ (p. 7).
:::

### Why it holds

Start from the probability that $Z$ is at most $z$, and translate it into a statement about $X$:

$$
P(Z \le z) = P\!\left(\frac{X - \mu}{\sigma} \le z\right) = P(X \le \mu + \sigma z) = \int_{-\infty}^{\mu + \sigma z} \frac{1}{\sigma\sqrt{2\pi}}\, e^{-\frac{(x - \mu)^2}{2\sigma^2}}\,dx.
$$

Now substitute $u = (x - \mu)/\sigma$, so that $dx = \sigma\,du$ and the upper limit becomes $z$:

$$
P(Z \le z) = \int_{-\infty}^{z} \frac{1}{\sqrt{2\pi}}\, e^{-u^2/2}\,du.
$$

The $\sigma$ in front cancelled with the $\sigma$ from $dx$, and what is left under the integral is the density of $N(0, 1)$. That is the claim.

The practical consequence is a recipe with three steps:

1. Write the event in terms of $X$.
2. Subtract $\mu$ and divide by $\sigma$ on both sides, to get an event about $Z$.
3. Read the probability from $\Phi$.

:::example Exam scores
Scores on an exam are normal with mean $72$ and standard deviation $8$. What fraction of students score between $60$ and $90$ (p. 9)?

Standardize both ends:

$$
P(60 \le X \le 90) = P\!\left(\frac{60 - 72}{8} \le Z \le \frac{90 - 72}{8}\right) = P(-1.5 \le Z \le 2.25).
$$

Then use $\Phi$:

$$
P(-1.5 \le Z \le 2.25) = \Phi(2.25) - \Phi(-1.5) = 0.9878 - 0.0668 = 0.9210.
$$

About $92\%$ of the students score between $60$ and $90$.

:::takeaways
- Standardize the ends of the interval, not the probability.
- $\Phi(-z) = 1 - \Phi(z)$, by symmetry.
- An answer above $1$ or below $0$ means a sign was lost.
:::
:::

The same computation, done once for round values of $z$, gives a rule worth remembering:

| Within | Interval | Probability |
|---|---|---:|
| one standard deviation | $\mu \pm \sigma$ | $0.6827$ |
| two standard deviations | $\mu \pm 2\sigma$ | $0.9545$ |
| three standard deviations | $\mu \pm 3\sigma$ | $0.9973$ |`,
    },
    {
      id: 'p5',
      title: 'What to keep, and a question to try',
      text: String.raw`:::takeaways
- A normal distribution is fixed by two numbers: $\mu$ places it, $\sigma$ spreads it.
- Probabilities are areas under the density; the density's height is not a probability.
- $Z = (X - \mu)/\sigma$ turns any normal into the standard one, so $\Phi$ answers every question.
:::

:::practice
Heights in a population are normal with mean $170$ cm and standard deviation $8$ cm. Without a table, estimate the fraction of people taller than $186$ cm. Which row of the table above do you need, and why only half of what it leaves out?
:::

Next, your lecture uses this to approximate sums of many independent variables: the central limit theorem (p. 12).`,
    },
  ],
  asked: talk([
    {
      student: 'If the height is not a probability, what does f(0) = 0.399 actually tell me?',
      about: { sectionId: 'p2', quote: 'The height of the curve is not a probability' },
      lyceo: String.raw`It tells you how *concentrated* the probability is near $0$, not how much of it sits exactly there.

Think of it the way you think of population density: people per square kilometre is not a number of people until you multiply by an area. In the same way,

$$
P(-0.05 \le Z \le 0.05) \approx f(0) \times 0.1 = 0.0399.
$$

So a height of $0.399$ means that a short interval around $0$ gets about $0.399$ times its width in probability. Two consequences:

- Halve $\sigma$ and the peak doubles, because the same total area is packed into half the width.
- Nothing stops a density from being larger than $1$; only areas must stay between $0$ and $1$.

Your lecture makes the same point where it introduces continuous variables (p. 5).`,
    },
    {
      student: 'Can you lay out the exam example as steps?',
      about: { sectionId: 'p4' },
      lyceo: String.raw`Here is the same computation, one step per row.

| Step | What you write | Value |
|---|---|---:|
| Lower end | $(60 - 72)/8$ | $-1.5$ |
| Upper end | $(90 - 72)/8$ | $2.25$ |
| Area | $\Phi(2.25) - \Phi(-1.5)$ | $0.9210$ |

The step where mistakes happen is the last one: **subtract the two values of** $\Phi$, never the two values of $z$.`,
    },
  ]),
}

const COMPUTING: GalleryLesson = {
  id: 'computing',
  subject: 'Computer Science',
  course: 'CSCI 136 · Data Structures',
  number: 11,
  total: 26,
  title: 'Binary search trees',
  sections: [
    {
      id: 'c1',
      title: 'Keeping a collection searchable',
      text: String.raw`A phone's contact list, a compiler's table of names, the index of a database: each must answer "is this key here?" quickly, while keys keep being added. Your lecture compares the two structures you already know and finds that each is good at only half of the job (p. 3).

| Structure | Search | Insert |
|---|---|---|
| Sorted array | $O(\log n)$, by binary search | $O(n)$: everything after the new key shifts |
| Linked list | $O(n)$, one node at a time | $O(1)$, once the place is known |
| Binary search tree | $O(h)$ | $O(h)$ |

The last row is this lecture. The cost $h$ is the number of **levels** of the tree (a tree with only a root has one level), and the whole story is how small $h$ can be made and how large it can get.`,
    },
    {
      id: 'c2',
      title: 'The ordering rule, and the search it allows',
      text: String.raw`:::definition Binary search tree
A **binary search tree** is a binary tree in which every node holds a key and, for every node:

- every key in its left subtree is smaller than the node's key, and
- every key in its right subtree is larger.

The rule holds at every node, not only at the root (p. 5).
:::

That rule is what a search exploits. Standing at a node and comparing its key with the target, exactly one of three things is true: the target is here, or it can only be in the left subtree, or it can only be in the right one. Either way, a whole subtree is ruled out with a single comparison.

${FENCE}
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
${FENCE}

Follow the loop on the tree below before you step through it.

:::figure
{
  "type": "bst_search",
  "v": 1,
  "title": "Searching a tree for 60",
  "goal": "See that each comparison rules out a whole subtree, so the work is bounded by the number of levels.",
  "look": "Predict the path first. Then insert the same keys in increasing order and search for 60 again: how many comparisons now?",
  "keys": [50, 30, 70, 20, 40, 60, 80],
  "target": 60,
  "compare": [20, 30, 40, 50, 60, 70, 80],
  "controls": ["target", "order"]
}
:::

The search compared $60$ with $50$ and went right, compared it with $70$ and went left, and found it: $3$ comparisons in a tree of $7$ keys, one per level. A search for $65$ follows the same path, goes right at $60$, and finds no node there: after $3$ comparisons the answer is that $65$ is not in the tree.

:::note Equal keys
The definition has no place for a key equal to one already in the tree. Your lecture's trees hold distinct keys (p. 5). A tree that must hold duplicates needs a rule of its own, such as "equal keys go right", and every operation has to follow it.
:::`,
    },
    {
      id: 'c3',
      title: 'Why the shape of the tree decides the cost',
      text: String.raw`Each pass through the loop moves one level down, so a search never makes more comparisons than the tree has levels. The question is how many levels $n$ keys need.

:::theorem Levels of a binary search tree
A binary search tree with $n$ keys and $h$ levels satisfies

$$
\lceil \log_2(n + 1) \rceil \le h \le n.
$$

Both ends are reached: a tree with every level full has the fewest levels, and a tree in which every node has one child has the most (p. 8).
:::

### Where the two bounds come from

Level $1$ holds at most $1$ node, level $2$ at most $2$, level $3$ at most $4$: level $k$ holds at most $2^{k-1}$. A tree with $h$ levels therefore holds at most

$$
n \le 1 + 2 + 4 + \dots + 2^{h-1} = 2^h - 1
$$

keys, which rearranges to $h \ge \log_2(n + 1)$. For the other end, every level holds at least one node, so $h \le n$.

:::example Lyceo example: the same seven keys, two shapes
Insert $50, 30, 70, 20, 40, 60, 80$ in that order. Each new key goes down from the root by the search rule and is attached where the search falls off the tree. The result has $3$ levels, all of them full: $\lceil \log_2 8 \rceil = 3$, the fewest possible.

Now insert the same keys in increasing order: $20, 30, 40, 50, 60, 70, 80$. Every key is larger than all the keys before it, so each becomes the right child of the one before. The tree has $7$ levels, and searching for $60$ takes $5$ comparisons instead of $3$.

:::takeaways
- The keys do not decide the shape; the order of insertion does.
- Sorted input is the worst case, not the best.
- Balance is what makes the $O(\log n)$ promise true.
:::
:::

| Keys $n$ | Fewest levels | Most levels |
|---:|---:|---:|
| $7$ | $3$ | $7$ |
| $1{,}000$ | $10$ | $1{,}000$ |
| $1{,}000{,}000$ | $20$ | $1{,}000{,}000$ |`,
    },
    {
      id: 'c4',
      title: 'What to keep, and a question to try',
      text: String.raw`:::takeaways
- The ordering rule lets one comparison discard a whole subtree.
- Search and insertion cost one comparison per level: $O(h)$.
- $h$ runs from about $\log_2 n$ to $n$, and only the tree's shape decides where.
:::

:::practice
Insert $40, 20, 60, 10, 30, 50, 70$ into an empty tree and draw the result. How many comparisons does a search for $55$ make before it reports that the key is missing? Then find an order of the same seven keys that makes that search as slow as it can be.
:::

Next, your lecture shows how to keep a tree balanced while it grows, so that the lower bound is the one that counts (p. 11).`,
    },
  ],
  asked: talk([
    {
      student: 'Why is the cost O(h) and not O(log n)?',
      about: { sectionId: 'c3' },
      lyceo: String.raw`Because the loop cannot see how many keys the tree holds. It only moves **one level down per comparison**, so the number of levels is what bounds it:

$$
\text{comparisons} \le h.
$$

Whether $h$ is close to $\log_2 n$ depends on the shape of the tree:

1. If every level is full, $h = \lceil \log_2(n + 1) \rceil$, and the search is logarithmic.
2. If the keys arrived in sorted order, $h = n$, and the search is a walk down a list.

So $O(\log n)$ is a promise about *balanced* trees, and $O(h)$ is the statement that is always true (p. 8).`,
    },
    {
      student: 'What would insert look like in code?',
      lyceo: String.raw`Insertion is a search that remembers where it fell off the tree, and attaches the new node there.

${FENCE}
def insert(root, key):
    if root is None:
        return Node(key)
    if key < root.key:
        root.left = insert(root.left, key)
    elif key > root.key:
        root.right = insert(root.right, key)
    return root
${FENCE}

Two things to notice:

- A key that is already present changes nothing, which keeps the keys distinct.
- The cost is the same as a search: one comparison per level.`,
    },
  ]),
}

const CALCULUS: GalleryLesson = {
  id: 'calculus',
  subject: 'Multivariable Calculus',
  course: 'MATH 150 · Multivariable Calculus',
  number: 14,
  total: 30,
  title: 'The gradient',
  sections: [
    {
      id: 'm1',
      title: 'Two questions about a surface',
      text: String.raw`Stand on a hillside. Two questions come at once: which way is straight uphill, and how steep is it that way? For a function of one variable the derivative answers both, because there is only one direction to move in. On a surface $z = f(x, y)$ there are infinitely many, and your lecture's goal is a single object that answers the two questions for all of them (p. 2).

That object is the gradient. This lecture defines it, shows where it lives (in the plane of the inputs, not on the surface), and proves the fact that makes it useful: it crosses the level curves at a right angle.`,
    },
    {
      id: 'm2',
      title: 'Partial derivatives and the gradient',
      text: String.raw`A **partial derivative** measures the slope in one coordinate direction while the other variable is held fixed:

$$
\frac{\partial f}{\partial x}(x, y) = \lim_{h \to 0} \frac{f(x + h, y) - f(x, y)}{h}, \qquad \frac{\partial f}{\partial y}(x, y) = \lim_{h \to 0} \frac{f(x, y + h) - f(x, y)}{h}.
$$

:::definition The gradient
The **gradient** of $f$ at the point $(x, y)$ is the vector of its two partial derivatives:

$$
\nabla f(x, y) = \left(\frac{\partial f}{\partial x}(x, y),\ \frac{\partial f}{\partial y}(x, y)\right).
$$

It has two components because $f$ has two inputs (p. 4).
:::

Take your lecture's first example, $f(x, y) = x^2 + y^2$. Holding $y$ fixed gives $\partial f/\partial x = 2x$, and holding $x$ fixed gives $\partial f/\partial y = 2y$, so

$$
\nabla f(x, y) = (2x,\ 2y), \qquad \nabla f(1.5,\ 1) = (3,\ 2).
$$

The figure shows this function as a surface. The point $(1.5, 1)$ is marked twice: once on the $(x, y)$ plane, and once on the surface above it, at height $f(1.5, 1) = 3.25$.

:::figure
{
  "type": "gradient_field",
  "v": 1,
  "title": "The gradient of $f(x, y) = x^2 + y^2$",
  "goal": "See where the gradient lives: on the plane of the inputs, under the surface it describes.",
  "look": "Turn the surface until you look straight down on it. What does the picture become?",
  "function": { "kind": "quadratic", "a": 1, "b": 1 },
  "view": { "x": [-3, 3], "y": [-3, 3] },
  "point": { "x": 1.5, "y": 1 },
  "show": { "curves": true, "field": false, "surface": true, "plane": true },
  "controls": ["point", "curves", "field"]
}
:::

:::note The gradient is not drawn on the surface
The arrow lies in the $(x, y)$ plane. It is a direction to move the *inputs* in, so it has two components and no height. What the surface does above the arrow (it climbs, as steeply as it can) is a consequence of the gradient, not the gradient itself.
:::`,
    },
    {
      id: 'm3',
      title: 'Why the gradient crosses level curves at a right angle',
      text: String.raw`A **level curve** is the set of points where $f$ takes one value, $f(x, y) = c$: a contour line on a map. Switch the figure to its 2D map and the level curves of $x^2 + y^2$ are the circles $x^2 + y^2 = c$. Back in the 3D view, the level plane shows where one of them comes from: a horizontal plane at height $c$ cuts the surface along it.

:::theorem The gradient and the level curves
Wherever $\nabla f \ne (0, 0)$:

1. $\nabla f$ is perpendicular to the level curve through the point.
2. $\nabla f$ points in the direction in which $f$ increases fastest, and its length $|\nabla f|$ is the rate of increase in that direction (p. 7).
:::

### Why it is perpendicular

Walk along a level curve, at position $(x(t), y(t))$ at time $t$. The value of $f$ does not change along the walk, so its derivative with respect to $t$ is zero. The chain rule writes that derivative out:

$$
0 = \frac{d}{dt}\, f(x(t), y(t)) = \frac{\partial f}{\partial x}\,x'(t) + \frac{\partial f}{\partial y}\,y'(t) = \nabla f \cdot (x'(t),\ y'(t)).
$$

The vector $(x'(t), y'(t))$ is the direction of the walk, tangent to the level curve. Its dot product with $\nabla f$ is zero, so the two are perpendicular.

### Why it points uphill, and how steep

The rate of change of $f$ in the direction of a unit vector $\mathbf{u}$ is the **directional derivative** $D_{\mathbf{u}} f = \nabla f \cdot \mathbf{u} = |\nabla f| \cos\theta$, where $\theta$ is the angle between $\mathbf{u}$ and the gradient. It is largest when $\cos\theta = 1$, that is, when $\mathbf{u}$ points along $\nabla f$, and its largest value is $|\nabla f|$.

:::example Lyceo example: checking both claims at one point
At the point of the figure, $\nabla f(1.5, 1) = (3, 2)$, and the level curve through it is the circle $x^2 + y^2 = 3.25$.

**Perpendicular.** The circle's tangent at $(1.5, 1)$ is perpendicular to the radius, so it points along $(-1, 1.5)$. And indeed

$$
(3,\ 2) \cdot (-1,\ 1.5) = -3 + 3 = 0.
$$

**Steepest.** The length of the gradient is $|\nabla f| = \sqrt{3^2 + 2^2} = \sqrt{13} \approx 3.606$. Moving along the $x$ axis instead, with $\mathbf{u} = (1, 0)$, the rate is only $\nabla f \cdot \mathbf{u} = 3$.

:::takeaways
- Along the level curve: rate $0$.
- Along the gradient: rate $|\nabla f|$, the largest.
- Any other direction: $|\nabla f| \cos\theta$, in between.
:::
:::`,
    },
    {
      id: 'm4',
      title: 'What to keep, and a question to try',
      text: String.raw`:::takeaways
- $\nabla f = (\partial f/\partial x,\ \partial f/\partial y)$ is a vector in the plane of the inputs.
- It is perpendicular to the level curve through the point.
- It points the way $f$ increases fastest, and its length is that fastest rate.
- Where $\nabla f = (0, 0)$ no direction is uphill: a critical point.
:::

:::practice
For $f(x, y) = x^2 - y^2$, compute $\nabla f(1, 1)$. In which direction is $f$ not changing at all at that point? Check your answer against the level curve through $(1, 1)$: what is it?
:::

Next, your lecture uses critical points, where the gradient vanishes, to find the highest and lowest values of a function (p. 10).`,
    },
  ],
  asked: talk([
    {
      student: 'Then what is the arrow I sometimes see drawn on the surface itself?',
      about: { sectionId: 'm2', quote: 'The gradient is not drawn on the surface' },
      lyceo: String.raw`That is a different vector: a **tangent vector to the surface**, with three components. Leave the point in the direction of the gradient and the surface rises with slope $|\nabla f|$, so the tangent direction is

$$
\left(\frac{\partial f}{\partial x},\ \frac{\partial f}{\partial y},\ |\nabla f|^2\right).
$$

At $(1.5, 1)$, for $f = x^2 + y^2$, that is $(3, 2, 13)$, while the gradient is $(3, 2)$.

| | Gradient | Tangent to the surface |
|---|---|---|
| Lives in | the $(x, y)$ plane | space |
| Components | $2$ | $3$ |
| At $(1.5, 1)$ | $(3, 2)$ | $(3, 2, 13)$ |

The figure keeps the two apart: the arrow is on the plane, and the thin line on the surface shows the climb above it.`,
    },
    {
      student: 'What happens at the bottom of the bowl?',
      lyceo: String.raw`At $(0, 0)$ both partial derivatives are zero, so $\nabla f = (0, 0)$: no direction is uphill, and the figure draws no arrow. Such a point is a **critical point**.

A critical point does not have to be a lowest point. Three surfaces show the three things that can happen at the origin:

- $x^2 + y^2$: a lowest point, the bottom of the bowl.
- $-(x^2 + y^2)$: a highest point, the top of a hill.
- $x^2 - y^2$: neither. The surface rises along $x$ and falls along $y$, a *saddle* (p. 9).

The gradient alone cannot tell these apart, since it is zero in all three. Your lecture uses second derivatives for that (p. 10).`,
    },
  ]),
}

export const LESSONS: GalleryLesson[] = [PROBABILITY, COMPUTING, CALCULUS]
