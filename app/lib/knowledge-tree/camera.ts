// The camera over the tree: which point of the world is at the middle of what the student can see, and how large.
// Pure math, so the page, the gallery and the tests frame the tree the same way.

import { clamp, type Point, type Rect } from './geometry'

export type Camera = { x: number; y: number; k: number }

/**
 * The scene on screen, and what of it is covered (the heading, the inspector, the controls). `lead`: how far its left
 * edge is from the window's, where a menu stands beside it; a scene that frames itself against the window (the tree
 * on its approved picture) then keeps its framing while that menu opens and closes.
 */
export type View = { width: number; height: number; insets: { top: number; right: number; bottom: number; left: number }; lead?: number }

export type Limits = { minK: number; maxK: number }

/** The middle of the part of the scene nothing covers, in screen pixels. */
export function visibleCentre(view: View): Point {
  const w = view.width - view.insets.left - view.insets.right
  const h = view.height - view.insets.top - view.insets.bottom
  return { x: view.insets.left + w / 2, y: view.insets.top + h / 2 }
}

export function toScreen(cam: Camera, view: View, p: Point): Point {
  const c = visibleCentre(view)
  return { x: (p.x - cam.x) * cam.k + c.x, y: (p.y - cam.y) * cam.k + c.y }
}

export function toWorld(cam: Camera, view: View, s: Point): Point {
  const c = visibleCentre(view)
  return { x: (s.x - c.x) / cam.k + cam.x, y: (s.y - c.y) / cam.k + cam.y }
}

/** The camera that shows `rect` whole in the uncovered part of the scene, with `pad` pixels to spare. */
export function fitRect(rect: Rect, view: View, opts: { pad?: number; minK?: number; maxK?: number } = {}): Camera {
  const pad = opts.pad ?? 24
  const w = Math.max(1, view.width - view.insets.left - view.insets.right - 2 * pad)
  const h = Math.max(1, view.height - view.insets.top - view.insets.bottom - 2 * pad)
  const k = clamp(Math.min(w / Math.max(1, rect.width), h / Math.max(1, rect.height)), opts.minK ?? 0.05, opts.maxK ?? 4)
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, k }
}

/** The zoom limits for a tree: from a little smaller than all of it to close enough to read a twig. */
export function limitsFor(overview: Camera): Limits {
  return { minK: overview.k * 0.72, maxK: Math.max(2.2, overview.k * 3) }
}

/** Zooms by `factor` keeping the world point under `at` (screen pixels) where it is. */
export function zoomAt(cam: Camera, factor: number, at: Point, view: View, limits: Limits): Camera {
  const k = clamp(cam.k * factor, limits.minK, limits.maxK)
  const w = toWorld(cam, view, at)
  const c = visibleCentre(view)
  return { k, x: w.x - (at.x - c.x) / k, y: w.y - (at.y - c.y) / k }
}

/** Moves the picture by (dx, dy) screen pixels. */
export const panBy = (cam: Camera, dx: number, dy: number): Camera => ({ ...cam, x: cam.x - dx / cam.k, y: cam.y - dy / cam.k })

/** Keeps the tree in sight: the camera's centre may not leave the tree's bounds, widened by half a screen. */
export function clampCamera(cam: Camera, bounds: Rect, view: View, limits: Limits): Camera {
  const k = clamp(cam.k, limits.minK, limits.maxK)
  const mx = view.width / 2 / k
  const my = view.height / 2 / k
  return {
    k,
    x: clamp(cam.x, bounds.x - mx * 0.6, bounds.x + bounds.width + mx * 0.6),
    y: clamp(cam.y, bounds.y - my * 0.6, bounds.y + bounds.height + my * 0.6),
  }
}

/** Between two cameras: position in straight lines, zoom on a logarithmic scale (so it feels even). */
export function between(a: Camera, b: Camera, t: number): Camera {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    k: Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * t),
  }
}

/** Slow in, slow out. */
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** The CSS transform that puts the world under the camera (with its origin at the top left). */
export function worldTransform(cam: Camera, view: View): string {
  const c = visibleCentre(view)
  const tx = c.x - cam.x * cam.k
  const ty = c.y - cam.y * cam.k
  return `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${cam.k.toFixed(5)})`
}

export const sameCamera = (a: Camera | null, b: Camera | null, eps = 0.5) =>
  !!a && !!b && Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(Math.log(a.k / b.k)) < 0.01
