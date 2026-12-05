// How tall a figure will be, before it is there. A figure's code arrives after the lesson's text, and a figure is
// several times taller than any fixed placeholder: unless its place is held at about its own height, everything
// under it moves when it appears. Nothing here knows how a figure is drawn, so the lesson can use it without loading
// the figures: it knows what each kind usually measures, and what this very figure measured the last time.

/** Held for a block whose kind isn't known (yet, or at all): room for a line that says a figure couldn't be drawn. */
export const HELD_UNKNOWN = 240

/**
 * What each kind of figure usually measures in a lesson, frame included, measured in the page column at widths from
 * 450 to 960 px: [the widths below which it applies, its height]. Narrow, a figure stacks its drawing over its
 * readings; from a certain width it sets them side by side and is much shorter. The real heights vary around these
 * with what the figure holds (a longer goal, a taller tree, a surface open): close enough to hold a place, and a
 * figure seen once is held at what it measured.
 */
const USUAL: Record<string, [below: number, height: number][]> = {
  normal_distribution: [[Infinity, 740]],
  atlas_3d: [
    [600, 640],
    [Infinity, 550],
  ],
  bst_search: [
    [766, 930],
    [Infinity, 690],
  ],
  gradient_field: [
    [740, 1240],
    [Infinity, 800],
  ],
}

/**
 * What makes a figure of a kind taller than usual, read off its specification's text, and by how much in each of the
 * kind's layouts. A function opened as a surface in three dimensions has a taller drawing and a longer legend.
 */
const TALLER: Record<string, { when: RegExp; by: number[] }> = {
  gradient_field: { when: /"surface"\s*:\s*true/, by: [190, 120] },
}

/** Which of a kind's layouts a width gets: 0 for the narrowest. -1 for a kind nobody knows. */
function layout(kind: string | null, width: number) {
  const steps = kind ? USUAL[kind] : undefined
  return steps ? steps.findIndex(([below]) => width < below) : -1
}

/** The usual height of a kind of figure at a width. `raw`, the specification's text, tells a taller one apart. */
export function usualHeight(kind: string | null, width: number, raw = ''): number {
  const at = layout(kind, width)
  if (at < 0) return HELD_UNKNOWN
  const taller = TALLER[kind!]
  return USUAL[kind!][at][1] + (taller?.when.test(raw) ? taller.by[at] : 0)
}

/** A figure's measured size: the width it was drawn at and how tall it came out. */
export type Measured = [width: number, height: number]

/**
 * The height to hold for a figure that isn't drawn yet. What this figure measured before at this width is exact, and
 * what it measured at another width with the same layout is close; otherwise the usual for its kind and for what
 * its specification (`raw`) says it shows. What another figure of the kind measured is not used: two figures of a
 * kind differ by more than the usual is off.
 */
export function heldHeight(kind: string | null, width: number, raw = '', own?: Measured): number {
  if (own && Math.abs(own[0] - width) <= 2) return own[1]
  if (own && kind && layout(kind, own[0]) === layout(kind, width)) return own[1]
  return usualHeight(kind, width, raw)
}

/** A stored size that can be believed: two finite numbers, a width and a height a figure could have. */
export function isMeasured(value: unknown): value is Measured {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    value[0] >= 200 &&
    value[0] <= 4000 &&
    value[1] >= 40 &&
    value[1] <= 6000
  )
}

/** How many figures' sizes are remembered on a device. */
export const REMEMBERED = 80

/**
 * The sizes kept on this device, read from what storage holds: anything that isn't a size is dropped, and only the
 * latest are kept. A map from a figure's key to its size, oldest first.
 */
export function readMeasured(stored: string | null): Map<string, Measured> {
  const out = new Map<string, Measured>()
  if (!stored) return out
  let parsed: unknown
  try {
    parsed = JSON.parse(stored)
  } catch {
    return out
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out
  for (const [key, value] of Object.entries(parsed).slice(-REMEMBERED))
    if (key.length <= 200 && isMeasured(value)) out.set(key, value)
  return out
}

/** A size added to the kept ones (as the latest), and the oldest dropped past the limit. */
export function withMeasured(all: Map<string, Measured>, key: string, size: Measured): Map<string, Measured> {
  const next = new Map(all)
  next.delete(key)
  next.set(key, [Math.round(size[0]), Math.round(size[1] * 100) / 100])
  while (next.size > REMEMBERED) next.delete(next.keys().next().value!)
  return next
}
