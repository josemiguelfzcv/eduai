// Which labels the tree can show without one covering another, or covering a medallion, and on which side of their
// medallion. Decided on screen, after each move of the camera: closer in, there is room for more. A label left out
// is still there for whoever points at its medallion or reaches it with the keyboard, and in the medallion's own
// name for a screen reader.

import { overlaps, type Point, type Rect } from './geometry'

export type LabelCandidate = {
  id: string
  /** The medallion's centre on screen, and its radius there. */
  at: Point
  radius: number
  text: string
  /** Higher goes first: the selected node, then the branch being explored, then the rest. */
  priority: number
  /** A confirmed node's label carries a check. */
  check?: boolean
}

export const LABEL = { height: 28, gap: 7, font: 13, pad: 26, check: 15, maxWidth: 230 } as const

/** A label's width, estimated from its text (Inter at 13px averages about 0.56em a character). */
export function labelWidth(text: string, check = false) {
  return Math.min(LABEL.maxWidth, Math.ceil(text.length * LABEL.font * 0.56) + LABEL.pad + (check ? LABEL.check : 0))
}

/** Where a label goes: under its medallion first, then over it, then to its right, then to its left. */
export type LabelSide = 'below' | 'above' | 'right' | 'left'
export const LABEL_SIDES: LabelSide[] = ['below', 'above', 'right', 'left']

export function labelRect(c: LabelCandidate, side: LabelSide = 'below'): Rect {
  const w = labelWidth(c.text, c.check)
  const h = LABEL.height
  switch (side) {
    case 'below':
      return { x: c.at.x - w / 2, y: c.at.y + c.radius + LABEL.gap, width: w, height: h }
    case 'above':
      return { x: c.at.x - w / 2, y: c.at.y - c.radius - LABEL.gap - h, width: w, height: h }
    case 'right':
      return { x: c.at.x + c.radius + LABEL.gap, y: c.at.y - h / 2, width: w, height: h }
    case 'left':
      return { x: c.at.x - c.radius - LABEL.gap - w, y: c.at.y - h / 2, width: w, height: h }
  }
}

/**
 * The labels to show, and their sides: greedily, by priority, each one on the first side where it fits the screen
 * and touches neither a label already placed, nor another medallion, nor what covers the scene (`blocked`: the
 * page's heading).
 */
export function placeLabels(
  candidates: LabelCandidate[],
  screen: Rect,
  medallions: { id: string; at: Point; radius: number }[],
  blocked: Rect[] = [],
): Map<string, LabelSide> {
  const placed: Rect[] = [...blocked]
  const shown = new Map<string, LabelSide>()
  const discs = medallions.map((m) => ({ id: m.id, rect: { x: m.at.x - m.radius, y: m.at.y - m.radius, width: m.radius * 2, height: m.radius * 2 } }))
  const fits = (c: LabelCandidate, r: Rect) =>
    r.x >= screen.x &&
    r.y >= screen.y &&
    r.x + r.width <= screen.x + screen.width &&
    r.y + r.height <= screen.y + screen.height &&
    !placed.some((p) => overlaps(p, r)) &&
    !discs.some((d) => d.id !== c.id && overlaps(d.rect, r))
  for (const c of [...candidates].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))) {
    for (const side of LABEL_SIDES) {
      const r = labelRect(c, side)
      if (!fits(c, r)) continue
      placed.push(r)
      shown.set(c.id, side)
      break
    }
  }
  return shown
}
