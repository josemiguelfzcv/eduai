// Scales and axis marks for figures. Small on purpose: a linear scale and round tick values are all the first
// figures need, and they are easy to test exactly.

export type Scale = {
  (value: number): number
  /** The value at a pixel. */
  invert(px: number): number
  domain: readonly [number, number]
  range: readonly [number, number]
}

/** A straight-line map from values to pixels. The range may run backwards (a y axis grows upwards). */
export function linear(domain: readonly [number, number], range: readonly [number, number]): Scale {
  const span = domain[1] - domain[0] || 1
  const size = range[1] - range[0]
  const scale = ((value: number) => range[0] + ((value - domain[0]) / span) * size) as Scale
  scale.invert = (px: number) => domain[0] + ((px - range[0]) / (size || 1)) * span
  scale.domain = domain
  scale.range = range
  return scale
}

const tidy = (n: number) => Number(n.toPrecision(12))

/** A round step (1, 2 or 5 times a power of ten) that divides `span` into about `count` parts. */
export function niceStep(span: number, count: number): number {
  if (!(span > 0) || !(count > 0)) return 1
  const raw = span / count
  const power = 10 ** Math.floor(Math.log10(raw))
  // A hair is added so that a ratio that is exactly 1.5, 3.5 or 7.5 lands on the same side whatever the rounding.
  const unit = raw / power + 1e-9
  return tidy((unit >= 7.5 ? 10 : unit >= 3.5 ? 5 : unit >= 1.5 ? 2 : 1) * power)
}

/** Round values from `from` to `to` (both inside), about `count` of them, as an axis would mark them. */
export function ticks(from: number, to: number, count = 6): number[] {
  if (!(to > from)) return [from]
  const step = niceStep(to - from, count)
  const first = Math.ceil(from / step - 1e-9)
  const last = Math.floor(to / step + 1e-9)
  const out: number[] = []
  for (let i = first; i <= last && out.length < 200; i++) out.push(tidy(i * step))
  return out
}

/** The smallest round value at or above `value` that an axis with about `count` marks from zero would end on. */
export function niceCeiling(value: number, count = 4): number {
  if (!(value > 0)) return 1
  const step = niceStep(value, count)
  return tidy(Math.ceil(value / step - 1e-9) * step)
}

/** How many decimals a step needs to be written exactly (0.25 needs 2), up to 6. */
export function decimalsOf(step: number): number {
  for (let d = 0; d <= 6; d++) if (Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-9) return d
  return 6
}

/** A number for the page: fixed decimals and a true minus sign. */
export function label(value: number, decimals: number): string {
  const text = value.toFixed(decimals)
  return (Number(text) === 0 ? text.replace('-', '') : text).replace('-', '−')
}
