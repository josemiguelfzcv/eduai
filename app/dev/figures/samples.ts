// Lesson text written by hand for the development gallery, in the lesson's own format: prose, formulas and a figure
// block each. They show the figures where they will live (inside a section, between the text that sets them up and
// the text that draws the conclusion) without asking a model for anything. The tests read these too: every figure
// here must be valid, and every number its text states must be the one the figure computes.

export type Sample = {
  id: string
  title: string
  text: string
}

export const NORMAL: Sample = {
  id: 'normal',
  title: 'What the mean and the standard deviation do',
  text: String.raw`A normal distribution is fixed by two numbers. Its mean $\mu$ says where the curve is centred, and its standard deviation $\sigma$ says how far the values spread around that centre:

$$f(x) = \frac{1}{\sigma\sqrt{2\pi}}\, e^{-\frac{(x-\mu)^2}{2\sigma^2}}$$

The height $f(x)$ is a **density**, not a probability. Probabilities are areas: the probability that $X$ lands between $a$ and $b$ is the area under the curve above that interval.

$$P(a \le X \le b) = \int_a^b f(x)\,dx$$

Before you touch the figure, make a prediction. If $\sigma$ doubles, what happens to the height of the peak? And what happens to the area between $-1$ and $1$?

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

Two things to take from it. Moving $\mu$ slides the whole curve without changing its shape. Raising $\sigma$ spreads the same total area, 1, over a wider stretch, so the peak has to come down: at $\sigma = 2$ it is half as high as at $\sigma = 1$, and the area between $-1$ and $1$ falls from about $0.6827$ to about $0.3829$.

One thing does not change. However you set $\mu$ and $\sigma$, the area within one standard deviation of the mean is the same, about $0.6827$. Press $\mu \pm \sigma$ in the figure and move the sliders to check it.`,
}

export const BST: Sample = {
  id: 'bst',
  title: 'Searching a binary search tree',
  text: String.raw`A binary search tree keeps one rule at every node: every key in its left subtree is smaller than its own key, and every key in its right subtree is larger. That rule is what makes searching fast. At each node a single comparison tells you which side the value must be on, and the whole other side can be ignored.

:::definition Search in a binary search tree
Start at the root. If the value equals the node's key, it is found. If it is smaller, continue in the left subtree; if it is larger, continue in the right subtree. If there is no subtree on that side, the value is not in the tree.
:::

Take the tree built by inserting $50, 30, 70, 20, 40, 60, 80$ in that order, and search it for $60$. Before stepping through, predict the path: which nodes will be compared with $60$, and how many comparisons will it take?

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

The search compared $60$ with $50$, then with $70$, then found it: $3$ comparisons, one per level, in a tree of $7$ keys. Each comparison threw away half of what was left. That is where the cost comes from: a search never makes more comparisons than the tree has levels.

The shape of the tree decides how many levels that is. The same $7$ keys inserted in increasing order build a tree with $7$ levels, a chain in which every node has only a right child, and finding $60$ takes $5$ comparisons instead of $3$. A balanced tree of $n$ keys has about $\log_2 n$ levels; a chain has $n$. Try searching for $65$, which is in neither tree, to see where a search gives up.`,
}

export const GRADIENT: Sample = {
  id: 'gradient',
  title: 'The gradient points uphill',
  text: String.raw`For a function of two variables, the two partial derivatives say how fast $f$ changes when you move in the $x$ direction and in the $y$ direction. Put together as a vector, they are the **gradient**:

$$\nabla f(x, y) = \left(\frac{\partial f}{\partial x},\ \frac{\partial f}{\partial y}\right)$$

Take $f(x, y) = x^2 + y^2$, a bowl with its lowest point at the origin. Its partial derivatives are $2x$ and $2y$, so $\nabla f(x, y) = (2x, 2y)$, and at the point $(1.5, 1)$ that is $(3, 2)$.

The figure looks at the bowl from above. Each curve joins the points where $f$ has the same value, like the contour lines of a map. Before you move the point, predict two things: which way the arrow turns as the point slides around the circle it sits on, and what happens to its length as the point comes toward the centre.

:::figure
{
  "type": "gradient_field",
  "v": 1,
  "title": "The gradient of $f(x, y) = x^2 + y^2$",
  "goal": "See that the gradient points the way $f$ rises fastest, across the level curve, and that its length is the steepness.",
  "look": "Predict first: as the point moves toward the centre, does the arrow get longer or shorter? Where does it vanish?",
  "function": { "kind": "quadratic", "a": 1, "b": 1 },
  "view": { "x": [-3, 3], "y": [-3, 3] },
  "point": { "x": 1.5, "y": 1 },
  "show": { "curves": true, "field": false },
  "controls": ["point", "curves", "field"]
}
:::

Three things are worth checking in the figure. The arrow always crosses the level curve at a right angle: along the curve $f$ does not change at all, so the direction of fastest increase has to be perpendicular to it. Its length is the steepness: at $(1.5, 1)$ it is $\sqrt{3^2 + 2^2} \approx 3.606$; twice as far out, at $(3, 2)$, it is $7.211$, twice as long; and at the origin the gradient is $(0, 0)$ and the arrow disappears, because the bottom of the bowl is flat. And switching on the gradient at other points shows the whole pattern at once: on this bowl every arrow points straight away from the centre.`,
}

/** The figures, each inside the lesson text that sets it up. */
export const SAMPLES: Sample[] = [NORMAL, BST, GRADIENT]

/**
 * The same three figures given other specifications: what each field does, and the edges of each layout (a
 * one-sided probability with a unit on its axis, a full tree of fifteen keys, a saddle, a hill, the same hill opened as a surface, and waves).
 */
export const VARIANTS: Sample[] = [
  {
    id: 'normal-heights',
    title: 'A probability to one side, with the lesson’s own variable and units',
    text: String.raw`The lesson calls the variable $H$ and measures it in centimetres, so the figure does too. Its numbers come from the lecture's page 4, and it says so beside its title; the drawing itself is Lyceo's.

:::figure
{
  "type": "normal_distribution",
  "v": 1,
  "title": "Heights of adults: $P(H \\le 180)$",
  "goal": "A probability to one side of a value is the whole area on that side of it.",
  "mean": { "value": 170, "min": 160, "max": 180, "step": 1 },
  "sd": { "value": 8, "min": 4, "max": 12, "step": 1 },
  "interval": { "from": null, "to": 180 },
  "controls": ["mean", "sd", "interval"],
  "variable": "H",
  "axis": "Height (cm)",
  "pages": [4]
}
:::`,
  },
  {
    id: 'bst-full',
    title: 'A full tree of fifteen keys',
    text: String.raw`Fifteen keys in four levels: no search needs more than $4$ comparisons. This one only steps; the value and the order of insertion are fixed by the specification.

:::figure
{
  "type": "bst_search",
  "v": 1,
  "title": "Fifteen keys, four levels",
  "goal": "See how few comparisons a balanced tree needs: one per level.",
  "keys": [50, 25, 75, 12, 37, 62, 87, 6, 18, 31, 43, 56, 68, 81, 93],
  "target": 43,
  "controls": []
}
:::`,
  },
  {
    id: 'gradient-saddle',
    title: 'A saddle',
    text: String.raw`With $f(x, y) = x^2 - y^2$ the surface rises along $x$ and falls along $y$. The level curves are hyperbolas, and the gradient field shows the two directions pulling against each other. At the origin the gradient is zero although it is neither a top nor a bottom.

:::figure
{
  "type": "gradient_field",
  "v": 1,
  "title": "A saddle: $f(x, y) = x^2 - y^2$",
  "goal": "A critical point need not be a highest or a lowest point.",
  "look": "Move the point along the $x$ axis, then along the $y$ axis. Which way does the arrow point each time?",
  "function": { "kind": "quadratic", "a": 1, "b": -1 },
  "view": { "x": [-3, 3], "y": [-3, 3] },
  "point": { "x": 1, "y": 1 },
  "show": { "curves": true, "field": true },
  "controls": ["point", "curves", "field"]
}
:::`,
  },
  {
    id: 'gradient-hill',
    title: 'A hill',
    text: String.raw`On a single hill every gradient points toward the top, and it is longest on the slopes, not at the summit and not far away on the plain.

:::figure
{
  "type": "gradient_field",
  "v": 1,
  "title": "A hill: the gradient points to the top",
  "goal": "The gradient is the uphill direction; where the ground levels off it shrinks to nothing.",
  "function": { "kind": "hill", "height": 2, "width": 1.2 },
  "view": { "x": [-3, 3], "y": [-3, 3] },
  "point": { "x": 1.5, "y": -1 },
  "show": { "curves": true, "field": false },
  "controls": ["point", "field"]
}
:::`,
  },
  {
    id: 'gradient-surface',
    title: 'The same hill, opened as a surface',
    text: String.raw`The view from above and the surface are one figure seen two ways. This one opens as a surface, with the level plane through the point. The plane cuts the hill along the level curve the point lies on, and below it, on the $(x, y)$ plane, is that same curve, which the gradient crosses at a right angle. The gradient stays on the plane: it is a direction to move in, not a slope drawn on the hill.

:::figure
{
  "type": "gradient_field",
  "v": 1,
  "title": "A hill, seen as a surface",
  "goal": "Connect the three pictures of one function: its surface, its level curves and its gradient.",
  "look": "Turn the surface until you look straight down on it. What does it become?",
  "function": { "kind": "hill", "height": 2, "width": 1.2 },
  "view": { "x": [-3, 3], "y": [-3, 3] },
  "point": { "x": 1.5, "y": -1 },
  "show": { "curves": true, "surface": true, "plane": true },
  "controls": ["point", "curves", "field"]
}
:::`,
  },
  {
    id: 'gradient-waves',
    title: 'Hills and hollows side by side',
    text: String.raw`With $f(x, y) = \sin x \cos y$ there are tops, bottoms and saddles between them. The view is wider than it is tall: the two axes still share one scale.

:::figure
{
  "type": "gradient_field",
  "v": 1,
  "title": "$f(x, y) = \\sin x \\cos y$",
  "goal": "Find the points where the arrow vanishes, and say for each whether it is a top, a bottom or a saddle.",
  "function": { "kind": "waves" },
  "view": { "x": [-4, 4], "y": [-2.5, 2.5] },
  "point": { "x": 0.5, "y": 0.5 },
  "show": { "curves": true, "field": true },
  "controls": ["point", "curves", "field"]
}
:::`,
  },
]

/** A lesson section with no figure at all: it must read exactly as it did before figures existed. */
export const PLAIN: Sample = {
  id: 'plain',
  title: 'A section without a figure',
  text: String.raw`Most of a lesson is still text, and a section without a figure is drawn exactly as before.

:::definition Standardizing
For a normal variable $X$ with mean $\mu$ and standard deviation $\sigma$, the standardized variable is

$$Z = \frac{X - \mu}{\sigma}$$

and it follows the standard normal distribution, with mean $0$ and standard deviation $1$.
:::

1. Subtract the mean.
2. Divide by the standard deviation.

| $x$ | $z$ when $\mu = 10$, $\sigma = 2$ |
|---|---|
| 8 | $-1$ |
| 13 | $1.5$ |`,
}

/**
 * Figure blocks that test the edges. `why`: a word of the reason the checks must give for refusing it; null when the
 * block must be accepted and drawn.
 */
export const BROKEN: { name: string; why: string | null; text: string }[] = [
  {
    name: 'A standard deviation of zero',
    why: 'sd',
    text: String.raw`The paragraph before the figure stays.

:::figure
{"type":"normal_distribution","v":1,"title":"A curve with no width","goal":"This one is wrong on purpose.","mean":{"value":0,"min":-3,"max":3,"step":0.5},"sd":{"value":0,"min":0,"max":2,"step":0.25},"controls":["sd"]}
:::

And so does the paragraph after it.`,
  },
  {
    name: 'A kind of figure that does not exist',
    why: 'type',
    text: String.raw`:::figure
{"type":"rocket_launch","v":1,"title":"Not a figure","goal":"There is no such type."}
:::

The explanation goes on.`,
  },
  {
    name: 'Something that tries to be more than data',
    why: 'Unrecognized key',
    text: String.raw`:::figure
{"type":"normal_distribution","v":1,"title":"One field too many","goal":"A field the format doesn't have is refused.","mean":{"value":0,"min":-3,"max":3,"step":0.5},"sd":{"value":1,"min":0.5,"max":2.5,"step":0.25},"controls":[],"script":"alert(1)"}
:::

Nothing in a specification is ever run.`,
  },
  {
    name: 'A block that was never closed',
    why: null,
    text: String.raw`:::figure
{"type":"normal_distribution","v":1,"title":"The closing fence is missing","goal":"The text after the figure must still be text.","mean":{"value":0,"min":-3,"max":3,"step":0.5},"sd":{"value":1,"min":0.5,"max":2.5,"step":0.25},"controls":[]}

This paragraph comes right after a figure whose closing fence was forgotten. It is still a paragraph, and the figure above is still drawn.`,
  },
  {
    name: 'Markup written into a title',
    why: null,
    text: String.raw`:::figure
{"type":"normal_distribution","v":1,"title":"Tags are text: <b>not bold</b> <img src=x onerror=alert(1)>","goal":"Whatever a specification says is shown as the text it is, never as markup.","mean":{"value":0,"min":-3,"max":3,"step":0.5},"sd":{"value":1,"min":0.5,"max":2.5,"step":0.25},"controls":[]}
:::`,
  },
]
