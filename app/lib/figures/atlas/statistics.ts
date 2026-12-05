import { bars, BLUE, CLAY, curve, GOLD, GREEN, list, model, SAND, tiles, times, vec, type AtlasModel } from './scene'

// Statistics: counts, distributions and samples, as models to turn.

/** The height of a normal curve of standard deviation `sd` at a distance `x` from its mean (not normalized by √2π). */
const bell = (x: number, sd: number) => Math.exp(-0.5 * (x / sd) ** 2) / sd

export const STATISTICS: AtlasModel[] = [
  model(
    'conditional-pool',
    'Who is in the denominator?',
    'Switch the pool while keeping the same ten early cyclists.',
    'Each tile stands for ten commuters. Four groups cycle; two arrive early.|Among two early groups, one cycles: one half.|Among four cycling groups, one is early: one quarter.',
    (scene, step) => {
      tiles(
        scene,
        5,
        2,
        (n, r) => {
          const a = r * 5 + n
          if (a === 0) {
            return GOLD
          } else if (step === 0 || (step === 1 ? a === 4 : a < 4)) {
            return GREEN
          } else {
            return SAND
          }
        },
        (n, r) => {
          const a = r * 5 + n
          if (step === 0 || (step === 1 ? a === 0 || a === 4 : a < 4)) {
            return 0.42
          } else {
            return 0.1
          }
        },
      )
      scene.label([0, 1, 0], ['100 commuters', '20 early', '40 cyclists'][step])
    },
  ),
  model(
    'bayes-bins',
    'Inside the scanner’s flagged bin',
    'Which group actually determines the probability of a defect given a flag?',
    'Of 20 defective parts, 18 are flagged.|Of 980 intact parts, 49 are flagged.|The flagged bin contains 18 true and 49 false flags.',
    (scene, step) => {
      const n = step === 0 ? [18, 2] : step === 1 ? [49, 931] : [18, 49]
      const r = step === 2 ? ['Defective', 'Intact'] : ['Flagged', 'Clear']
      bars(
        scene,
        n.map((a) => (a / Math.max(...n)) * 2),
        -1,
        r,
      )
      n.forEach((a, i) => scene.label([i - 0.5, (a / Math.max(...n)) * 2 + 0.28, 0], String(a)))
    },
  ),
  model(
    'equal-mean',
    'Same expectation, different payouts',
    'Can the possible payouts change while the mean stays at two?',
    'A fixed payout always lands on two.|One zero and one four have a mean of two.|Two zeros and a six have the same mean and a different spread.',
    (scene, step) => {
      ;[
        [2, 2, 2],
        [0, 4],
        [0, 0, 6],
      ][step].forEach((r, a) => scene.ball([r * 0.63 - 1.9, 0.28, a * 0.49 - 0.5], 0.19, BLUE))
      scene.line([-2, 0.08, 0], [2, 0.08, 0])
      scene.label([-0.64, 0.95, 0], 'Mean = 2')
      scene.line([-0.64, 0.08, -0.8], [-0.64, 0.08, 0.8], GOLD, 3)
    },
  ),
  model(
    'dice-sums',
    'Two-dice sample space',
    'Why is seven more frequent than two?',
    'Each cell represents an ordered pair of fair dice.|The diagonal for sum seven has six cells.|Sum two occupies just one corner.',
    (scene, step) =>
      tiles(
        scene,
        6,
        6,
        (n, r) => ((step === 1 && n + r === 5) || (step === 2 && n + r === 0) ? GOLD : BLUE),
        (n, r) => ((step === 1 && n + r === 5) || (step === 2 && n + r === 0) ? 0.65 : 0.16),
      ),
  ),
  model(
    'binomial',
    'Counting heads',
    'How do counts of heads cluster as the number of tosses grows?',
    'Two tosses have counts 1, 2, 1.|Three tosses have counts 1, 3, 3, 1.|Four tosses give the highest count to two heads.',
    (scene, step) => {
      const n = [
        [1, 2, 1],
        [1, 3, 3, 1],
        [1, 4, 6, 4, 1],
      ][step]
      bars(
        scene,
        n.map((r) => (r * 2) / Math.max(...n)),
        -1,
        n.map((r, a) => String(a)),
      )
    },
  ),
  model(
    'normal-scale',
    'Spreading a normal density',
    'What changes when standard deviation increases at fixed mean?',
    'A narrow density has a tall center.|A wider density lowers the peak.|The broadest curve spreads mass farther from the center.',
    (scene, step) => {
      const n = [0.55, 0.85, 1.2][step]
      scene.surface((r, a) => vec(r * 5 - 2.5, bell(r * 5 - 2.5, n) * a, -0.25), BLUE, 24, 1)
      curve(scene, (r) => vec(r * 5 - 2.5, bell(r * 5 - 2.5, n), -0.25), GOLD)
    },
  ),
  model(
    'joint-pmf',
    'A joint probability table',
    'What does one bar encode about two discrete outcomes?',
    'The two axes identify the pair.|The gold row fixes the first outcome.|The highlighted column instead fixes the second.',
    (scene, step) =>
      tiles(
        scene,
        3,
        3,
        (n, r) => ((step === 1 && n === 1) || (step === 2 && r === 2) ? GOLD : BLUE),
        (n, r) =>
          [
            [0.18, 0.4, 0.7],
            [0.32, 0.64, 1.8],
            [0.42, 0.56, 0.82],
          ][n][r],
      ),
  ),
  model(
    'marginals',
    'Summing out a variable',
    'How does a two-way count collapse to one variable?',
    'Observe counts on the two-by-three table.|Combine the counts at each x position.|Each resulting height is a column total.',
    (scene, step) => {
      const n = [1, 2, 3]
      const r = [2, 1, 3]
      times(3, (a) => {
        scene.box(a - 1, 0, 0, 0.65, n[a] * 0.32, 0.55, BLUE)
        scene.box(a - 1, step ? n[a] * 0.32 : 0, step === 0 ? 1 : step === 1 ? 0.4 : 0, 0.65, r[a] * 0.32, 0.55, GOLD)
      })
    },
  ),
  model(
    'quantiles',
    'Finding a sample median',
    'How do the central observations determine the median?',
    'Order the five observations.|Identify the third position.|Two observations lie on either side of it.',
    (scene, step) => {
      ;[1, 2, 4, 6, 9].forEach((n, r) => {
        const a = (n - 5) * 0.48
        scene.ball([a, 0.3, 0], 0.2, step === 0 ? BLUE : r === 2 ? GOLD : step === 2 ? GREEN : SAND)
        scene.label([a, 0.73, 0], String(n))
      })
    },
  ),
  model(
    'outlier',
    'One observation moves the mean',
    'Which summary follows the extreme observation?',
    'Start with the sample 1, 2, 3, 4, 5.|Move the largest value to 7.|At 9 the mean is 3.8, while the median is still 3.',
    (scene, step) => {
      const n = [1, 2, 3, 4, 5 + step * 2]
      n.forEach((a) => scene.ball([(a - 5) * 0.48, 0.45, 0], 0.18, BLUE))
      const r = n.reduce((a, i) => a + i) / 5
      scene.column((r - 5) * 0.48, 0, -0.5, 0.13, 0.72, GOLD)
      scene.label([(r - 5) * 0.48, 0.98, -0.5], 'Mean ' + r.toFixed(1))
    },
  ),
  model(
    'residual',
    'From a point to a residual',
    'What distance is minimized in ordinary least squares?',
    'Find the input coordinate.|Read its fitted height.|The vertical gap is the residual.',
    (scene, step) => {
      scene.line([-2, 0.25, 0], [2, 1.55, 0], GREEN, 3)
      const n = 0.8
      const r = 1.16
      scene.ball([n, 2.05, 0], 0.18, BLUE)
      if (step > 0) {
        scene.ball([n, r, 0], 0.13, GOLD)
      }
      if (step === 2) {
        scene.line([n, r, 0], [n, 2.05, 0], CLAY, 4)
      }
    },
  ),
  model(
    'correlation',
    'Tilting a point cloud',
    'Can similar spreads have different associations?',
    'The heights trend downward.|Scrambled heights have a weak association.|Reversing the first arrangement gives an upward trend.',
    (scene, step) => {
      ;[
        [8, 7, 5, 6, 3, 4, 1],
        [3, 8, 1, 5, 7, 2, 4],
        [1, 4, 3, 6, 5, 7, 8],
      ][step].forEach((r, a) => scene.ball([(a - 3) * 0.65, r * 0.22, ((a % 2) - 0.5) * 0.3], 0.15, BLUE))
    },
  ),
  model(
    'regression-plane',
    'Two predictors, one fitted plane',
    'How can one predictor change while the other stays fixed?',
    'The plane assigns a fitted value to every pair.|Move along the first predictor.|Then change the second predictor from that point.',
    (scene, step) => {
      const n = (i: number, s: number) => 1 + i * 0.35 + s * 0.3
      scene.surface((i, s) => {
        const l = i * 4 - 2
        const c = s * 2 - 1
        return vec(l, n(l, c), c)
      }, GREEN)
      const r = step ? 1 : -1
      const a = step === 2 ? 0.8 : -0.8
      scene.ball([r, n(r, a) + 0.1, a], 0.15, GOLD)
    },
  ),
  model(
    'histogram',
    'Changing the histogram bins',
    'Can the shape of a histogram change for the same data?',
    'Start with one unit per bin.|Merge adjacent pairs.|The coarsest grouping hides local peaks.',
    (scene, step) => {
      const n = [1, 3, 2, 4, 1, 1, 2, 2]
      const r = 2 ** step
      const a = list(n.length / r, (i) => n.slice(i * r, (i + 1) * r).reduce((s, l) => s + l))
      bars(
        scene,
        a.map((i) => i * 0.22),
        -1,
      )
    },
  ),
  model(
    'empirical-cdf',
    'An empirical staircase',
    'What happens when two observations tie?',
    'At the first value the cumulative share rises by one fifth.|Two observations at the second value create a double jump.|The staircase reaches one at the largest observation.',
    (scene, step) => {
      const n = [-2, -1, 0.5, 1.7]
      const r = [0.4, 1.2, 1.6, 2]
      let a = 0
      n.forEach((i, s) => {
        if (!(s > [0, 1, 3][step])) {
          scene.line([i, a, 0], [i, r[s], 0], CLAY)
          a = r[s]
          scene.line([i, a, 0], [n[s + 1] ?? 2.35, a, 0], BLUE, 3)
        }
      })
    },
  ),
  model(
    'bootstrap',
    'Resampling with replacement',
    'Can one observation appear twice in a bootstrap sample?',
    'Start with four labeled observations.|One resample contains two Bs.|A different resample omits B entirely.',
    (scene, step) => {
      ;[
        ['A', 'B', 'C', 'D'],
        ['B', 'B', 'D', 'A'],
        ['C', 'A', 'D', 'C'],
      ][step].forEach((r, a) => {
        scene.column(a - 1.5, 0, 0, 0.32, 0.55, [GREEN, BLUE, CLAY, GOLD][r.charCodeAt(0) - 65])
        scene.label([a - 1.5, 0.88, 0], r)
      })
    },
  ),
  model(
    'sampling-means',
    'Averaging fair coin outcomes',
    'How does the distribution of a sample mean change with sample size?',
    'One toss gives only zero or one.|Two tosses put half the mass at one half.|Four tosses concentrate more mass near one half than at either extreme.',
    (scene, step) => {
      const n = [
        [1, 1],
        [1, 2, 1],
        [1, 4, 6, 4, 1],
      ][step]
      n.forEach((r, a) => scene.box(-2 + (a * 4) / (n.length - 1), 0, 0, 0.46, (r * 3) / n.reduce((i, s) => i + s), 0.6, BLUE))
    },
  ),
  model(
    'random-walk',
    'Partial sums of steps',
    'Which path ends at the starting height?',
    'Track two upward steps.|A down step cancels part of the rise.|The last down step returns the sum to zero.',
    (scene, step) => {
      const n = [0, 1, 2, 1, 0]
      const r = [2, 3, 4][step]
      scene.path(
        list(r + 1, (a) => vec(a - 2, 0.2 + n[a] * 0.7, 0)),
        GREEN,
        3,
      )
      scene.ball([r - 2, 0.2 + n[r] * 0.7, 0], 0.16, GOLD)
    },
  ),
  model(
    'independence',
    'Factoring a joint table',
    'Can changing the association preserve both margins?',
    'Four equal cells encode independence.|Move mass onto the diagonal while preserving totals.|Reduce the off-diagonal cells further.',
    (scene, step) =>
      tiles(
        scene,
        2,
        2,
        (n, r) => (n === r ? BLUE : GOLD),
        (n, r) => 1 + (n === r ? 1 : -1) * step * 0.38,
      ),
  ),
  model(
    'mixture',
    'Combining two populations',
    'When do two component peaks become visible in a mixture?',
    'Coincident components make one peak.|Separate the component centers.|With enough separation the combined density has two peaks.',
    (scene, step) => {
      for (const n of [-1, 1]) {
        curve(scene, (r) => vec((r - 0.5) * 5, bell((r - 0.5) * 5 - n * step * 0.62, 0.61) * 0.47, n * 0.5), n === 1 ? GREEN : BLUE)
      }
      curve(
        scene,
        (n) => {
          const r = (n - 0.5) * 5
          return vec(r, (bell(r - step * 0.62, 0.61) + bell(r + step * 0.62, 0.61)) * 0.47, 0)
        },
        CLAY,
      )
    },
  ),
]
