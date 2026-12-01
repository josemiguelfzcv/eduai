import type { GalleryLesson } from './lessons'

// Lessons as they were written before today, for looking at how the Learning Workspace draws what is already
// stored. A stored lesson is its sections' text, in the dialect of the day it was written (lib/written-lesson.ts),
// and that dialect grew: the first lessons had paragraphs, lists, subheadings, formulas between $$ and boxes; later
// ones gained tables, code, \[ \] and \( \), numbered steps that go on after a formula, proofs, and examples of
// Lyceo's own. The third lesson is not a format but a collection: what a model sometimes writes instead of what it
// was asked for, all of which is kept exactly as it was stored.
//
// Written by hand, like the lessons beside them: no model wrote any of it, none of it is anyone's course material,
// and the pages they cite don't exist. They are not held to the checks a section passes today (the third fails
// several on purpose); what is checked is that each is drawn whole and nothing of its markup reaches the page as
// text (tests/ui/stored-lessons.test.tsx).

const FENCE = '```'

/** As the first lessons were written (23 November): what the dialect had on its first day, and nothing since. */
const FIRST: GalleryLesson = {
  id: 'earlier-first',
  subject: 'First lessons',
  course: 'STAT 201 · Probability',
  number: 4,
  total: 24,
  title: 'Expected value',
  sections: [
    {
      id: 's1',
      title: 'What a long run of plays is worth',
      text: String.raw`A game pays **6** when a die shows a six and nothing otherwise. One play tells you little: you win 6 or you win 0. A thousand plays tell you a lot, because the *average* winnings per play settle near one number. This lecture is about that number.

### The idea before the formula

In a long run, about one play in six pays 6 and the rest pay 0. So the average per play is close to

$$
6 \cdot \tfrac{1}{6} + 0 \cdot \tfrac{5}{6} = 1.
$$

Each value is weighted by how often it happens. That weighted average is the **expected value**.

:::definition Expected value of a discrete random variable
If $X$ takes the values $x_1, x_2, \dots$ with probabilities $p(x_1), p(x_2), \dots$, its expected value is
$$E[X] = \sum_i x_i \, p(x_i),$$
provided the sum converges absolutely.
:::

Two things to notice:

- $E[X]$ does not have to be a value $X$ can take. A die's expected value is $3.5$.
- It is a property of the distribution, not of any one outcome.`,
    },
    {
      id: 's2',
      title: 'Linearity, and why it saves work',
      text: String.raw`Computing $E[X]$ from the definition needs the whole distribution of $X$. Often that is the hard part, and often it is not needed.

:::theorem Linearity of expectation
For any random variables $X$ and $Y$ and constants $a$, $b$,
$$E[aX + bY] = a\,E[X] + b\,E[Y].$$
The variables do **not** have to be independent.
:::

:::example Two dice
Roll two dice and let $S$ be their sum. What is $E[S]$?

1. Write $S = D_1 + D_2$, one variable per die.
2. Each die has $E[D_i] = 3.5$.
3. By linearity, $E[S] = 3.5 + 3.5 = 7$.

Nobody had to work out the distribution of $S$.

:::takeaways
- Split a quantity into simple pieces.
- Add the pieces' expected values.
- Independence is not required.
:::
:::

:::note
Linearity is about *sums*. In general $E[XY] \ne E[X]\,E[Y]$: that equality needs independence.
:::`,
    },
    {
      id: 's3',
      title: 'Try it',
      text: String.raw`A raffle sells 200 tickets at 2 each. One ticket wins 150, and nothing else is paid.

:::practice
Let $X$ be your net gain from buying one ticket. Write the two values $X$ can take, with their probabilities, and compute $E[X]$. Is the raffle fair?
:::

When you have an answer, compare it with this: the organisers keep 400 and pay out 150, so on average a ticket loses $(400 - 150)/200 = 1.25$. Your $E[X]$ should be $-1.25$.`,
    },
  ],
  asked: [
    { id: 1, role: 'student', content: 'Why is the expected value of a die 3.5 if a die can never show 3.5?', context: { sectionId: 's1' }, createdAt: '2026-11-23T15:04:00.000Z' },
    {
      id: 2,
      role: 'lyceo',
      content: String.raw`Because it is an average over many rolls, not a prediction for one.

- Over 600 rolls you expect about 100 of each face.
- Their total is about $100 \cdot (1 + 2 + \dots + 6) = 2100$.
- $2100 / 600 = 3.5$ per roll.

$$E[X] = \sum_{k=1}^{6} k \cdot \tfrac{1}{6} = 3.5$$`,
      context: null,
      createdAt: '2026-11-23T15:04:00.000Z',
    },
  ],
}

/** As lessons were written from 27 November: tables, code, both ways of writing math, proofs, Lyceo's own examples. */
const CHECKED: GalleryLesson = {
  id: 'earlier-checked',
  subject: 'Later lessons',
  course: 'CSCI 136 · Data Structures',
  number: 9,
  total: 26,
  title: 'Hash tables',
  sections: [
    {
      id: 's1',
      title: 'Looking something up without looking through everything',
      text: String.raw`A dictionary of a million words should not take a million comparisons to search. Your lecture asks what it would take to find a key in a number of steps that does not grow with the size of the collection (p. 2).

The idea is to compute *where* a key belongs from the key itself. A **hash function** \(h\) turns a key into an index of an array of \(m\) slots:

\[
h(k) = k \bmod m
\]

for integer keys. Two keys that land in the same slot **collide**, and the whole design is about what to do then.

| Structure | Search | Insert | Needs |
|:---|:---:|:---:|:---|
| Sorted array | $O(\log n)$ | $O(n)$ | an order on the keys |
| Linked list | $O(n)$ | $O(1)$ | nothing |
| Hash table | $O(1)$ on average | $O(1)$ on average | a good $h$ |

The last row is this lecture, and the words "on average" are its fine print.`,
    },
    {
      id: 's2',
      title: 'Chaining, and what the load factor measures',
      text: String.raw`With **chaining**, each slot holds a list of the keys that hashed there.

${FENCE}python
def search(table, key):
    for k in table[hash(key) % len(table)]:
        if k == key:
            return True
    return False
${FENCE}

The loop runs once per key in one slot, so the cost is the length of that slot's list.

:::definition Load factor
For a table with $n$ keys in $m$ slots, the load factor is $\alpha = n/m$: the average length of a list.
:::

:::theorem Expected cost of an unsuccessful search
If each key is equally likely to hash to any slot, an unsuccessful search examines $\alpha$ keys on average, for a cost of $\Theta(1 + \alpha)$ (p. 7).
:::

:::proof
The search walks one whole list. There are $n$ keys, each in that list with probability $1/m$, so by linearity its expected length is $n \cdot \tfrac{1}{m} = \alpha$. Computing the hash adds the constant.
:::

Keeping the cost constant therefore means keeping $\alpha$ bounded:

1. Choose a limit, say $\alpha \le 0.75$.
$$n \le 0.75\,m$$
2. When an insertion would pass it, allocate a table twice as large.
3. Insert every key again, with the new $m$.

:::example Lyceo example: seven keys in five slots
Insert $12, 7, 22, 5, 17, 30, 9$ with $h(k) = k \bmod 5$.

| Slot | Keys |
|---:|:---|
| 0 | 5, 30 |
| 2 | 12, 7, 22, 17 |
| 4 | 9 |

Slot 2 holds four keys because all of them end in 2 or 7. The load factor is $\alpha = 7/5 = 1.4$, yet a search for a key in slot 2 costs 4: an average hides what one bad slot costs.
:::`,
    },
  ],
  asked: [
    { id: 1, role: 'student', content: 'Is O(1) on average the same as O(1)?', context: { sectionId: 's1', quote: 'the words "on average" are its fine print' }, createdAt: '2026-11-28T09:12:00.000Z' },
    {
      id: 2,
      role: 'lyceo',
      content: String.raw`No. \(O(1)\) on average is a statement about the *expected* cost over the hash function's behaviour, and a single search can still be slow.

| Case | Cost of one search |
|:---|:---|
| Keys spread evenly | \(\Theta(1 + \alpha)\) |
| Every key in one slot | \(\Theta(n)\) |

Your lecture bounds the first case and warns about the second (p. 7).`,
      context: null,
      createdAt: '2026-11-28T09:12:00.000Z',
    },
  ],
}

/** What a model sometimes writes instead of what it was asked for. Every piece of it is stored text the page must still draw. */
const ROUGH: GalleryLesson = {
  id: 'earlier-rough',
  subject: 'Rough text',
  course: 'MATH 251 · Multivariable Calculus',
  number: 3,
  total: 20,
  title: 'Limits in two variables',
  sections: [
    {
      id: 's1',
      title: 'Headings and boxes by other names',
      text: String.raw`## A heading written one level too high

A limit in one variable has two ways in: from the left and from the right. In two variables there are infinitely many. The running example is $f(x, y) = \dfrac{x^2 - y^2}{x^2 + y^2}$, which is not defined at the origin.

#### A heading written one level too low

**Step 1. Pick a path.** A bold line used where a subheading was meant stays a paragraph, in bold.

:::Definition Limit along a path
A kind written with a capital letter is still a definition. The limit of $f$ along a curve $\gamma$ through $(a, b)$ is the limit of $f(\gamma(t))$ as $\gamma(t) \to (a, b)$.
:::

:::warning Different paths can disagree
A box of a kind the page doesn't have is drawn as a note, under the name it was given.
:::

:::tip
A box with an unknown kind and no title of its own is called by its kind.
:::

:::figure Figure 2: two paths into the origin
An older lesson sometimes called a box "figure" and described a picture in words. It is a box with that title, never a drawing.
:::

:::

A closing fence with nothing to close, just above this paragraph, is ignored.`,
    },
    {
      id: 's2',
      title: 'Text the dialect has no word for',
      text: String.raw`> A quoted line keeps its words and loses its mark.

Some things are shown as they were written, because the dialect has no word for them: code in a line like ${'`'}limit(f, (0, 0))${'`'}, a link like [the course notes](https://example.edu/math251/notes/limits-in-several-variables-a-very-long-address-that-does-not-break-anywhere-by-itself), and tags like <b>this</b>.

| x | y | f(x, y) |
| 0.1 | 0 | 1 |
| 0 | 0.1 | -1 |

Rows of pipes without the rule under their header are not a table: they stay text, in one paragraph.

- A list
  - with a nested item, drawn at the same level
  - and another
- goes on.

---

A rule between paragraphs is dropped. A formula too long for any line scrolls in its own place:

$$S_4(x, y) = \frac{x^2 - y^2}{x^2 + y^2} + \frac{x^4 - 6x^2y^2 + y^4}{(x^2 + y^2)^2} + \frac{x^6 - 15x^4y^2 + 15x^2y^4 - y^6}{(x^2 + y^2)^3} + \frac{x^8 - 28x^6y^2 + 70x^4y^4 - 28x^2y^6 + y^8}{(x^2 + y^2)^4}$$

| Path | $x$ | $y$ | $f$ along it | Limit | Agrees with the first? | What it shows |
|:---|:---:|:---:|:---:|:---:|:---:|:---|
| the $x$ axis | $t$ | $0$ | $1$ | $1$ | yes | nothing yet |
| the $y$ axis | $0$ | $t$ | $-1$ | $-1$ | no | the limit does not exist |
| the line $y = x$ | $t$ | $t$ | $0$ | $0$ | no | a third value |

A table wider than the text grows to both sides of it, and scrolls once it is wider than the page.`,
    },
    {
      id: 's3',
      title: 'A section that stops in the middle',
      text: String.raw`Along the $x$ axis $f(t, 0) = 1$ and along the $y$ axis $f(0, t) = -1$, so the limit at the origin does not exist.

:::example The same function along a parabola
Take $y = x^2$. Then

$$f(t, t^2) = \frac{t^2 - t^4}{t^2 + t^4} = \frac{1 - t^2}{1 + t^2} \to 1.$$

:::takeaways
- One path is never enough to prove a limit exists.
- Two paths that disagree are enough to prove it does not`,
    },
  ],
  asked: [],
}

export const EARLIER: GalleryLesson[] = [FIRST, CHECKED, ROUGH]
