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

/** The figures, each inside the lesson text that sets it up. */
export const SAMPLES: Sample[] = [NORMAL]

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
