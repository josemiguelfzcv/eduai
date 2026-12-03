'use client'

// The camera over the tree, driven by the student's hands: a trackpad's two fingers move the picture and pinching
// zooms (as in a design tool); a mouse drags it; the keyboard moves and zooms it too. It writes the world's transform
// straight onto the page, frame by frame, without re-rendering React; React hears of it once the camera settles, to
// decide which labels have room.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  between,
  clampCamera,
  ease,
  limitsFor,
  panBy,
  visibleCentre,
  worldTransform,
  zoomAt,
  type Camera,
  type Limits,
  type View,
} from '../../lib/knowledge-tree/camera'
import type { Point, Rect } from '../../lib/knowledge-tree/geometry'
import { nodeZoom } from '../../lib/knowledge-tree/placement'

/**
 * The camera, and the three elements it moves: the scene (where hands act), the world (the tree) and the courtyard
 * behind it. The hook owns their refs; the scene attaches them.
 */
export function useTreeCamera(o: { view: View | null; bounds: Rect | null; overview: Camera | null; reducedMotion: boolean }) {
  const sceneRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<HTMLDivElement | null>(null)
  const envRef = useRef<HTMLDivElement | null>(null)
  const cam = useRef<Camera | null>(null)
  const frame = useRef<number | null>(null)
  const timer = useRef<number | null>(null)
  const view = useRef(o.view)
  const bounds = useRef(o.bounds)
  const overview = useRef(o.overview)
  const reduced = useRef(o.reducedMotion)
  const [settled, setSettled] = useState<Camera | null>(null)

  const apply = useCallback(
    (c: Camera) => {
      const v = view.current
      const world = worldRef.current
      if (!v || !world) return
      cam.current = c
      world.style.transform = worldTransform(c, v)
      world.style.setProperty('--tok-ns', (nodeZoom(c.k) / c.k).toFixed(5))
      world.style.setProperty('--tok-ls', (1 / c.k).toFixed(5))
      // The courtyard is far behind the tree: it moves a little, and grows a little, as the camera comes closer.
      const env = envRef.current
      const ov = overview.current
      if (env && ov) {
        const dx = (ov.x - c.x) * c.k * 0.06
        const dy = (ov.y - c.y) * c.k * 0.06
        const grow = 1 + Math.max(0, Math.log(c.k / ov.k)) * 0.05
        env.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${grow.toFixed(4)})`
      }
    },
    [],
  )

  const moving = useCallback(
    (on: boolean) => {
      worldRef.current?.classList.toggle('is-moving', on)
    },
    [],
  )

  const settleSoon = useCallback(
    (ms = 140) => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        timer.current = null
        moving(false)
        if (cam.current) setSettled({ ...cam.current })
      }, ms)
    },
    [moving],
  )

  const stop = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
  }, [])

  /** Glides to `target` over `ms` (or jumps, when motion is reduced or there's nowhere to glide from). */
  const animateTo = useCallback(
    (target: Camera, ms: number) => {
      stop()
      const from = cam.current
      if (!from || ms <= 0 || reduced.current) {
        apply(target)
        settleSoon(0)
        return
      }
      moving(true)
      const t0 = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms)
        apply(between(from, target, ease(t)))
        if (t < 1) frame.current = requestAnimationFrame(step)
        else {
          frame.current = null
          settleSoon(0)
        }
      }
      frame.current = requestAnimationFrame(step)
    },
    [apply, moving, settleSoon, stop],
  )

  const limits = useCallback((): Limits => (overview.current ? limitsFor(overview.current) : { minK: 0.2, maxK: 3 }), [])

  const nudge = useCallback(
    (next: (c: Camera, v: View, l: Limits) => Camera) => {
      stop()
      const c = cam.current
      const v = view.current
      const b = bounds.current
      if (!c || !v || !b) return
      moving(true)
      apply(clampCamera(next(c, v, limits()), b, v, limits()))
      settleSoon()
    },
    [apply, limits, moving, settleSoon, stop],
  )

  const zoomBy = useCallback(
    (factor: number, at?: Point) => nudge((c, v, l) => zoomAt(c, factor, at ?? visibleCentre(v), v, l)),
    [nudge],
  )
  const pan = useCallback((dx: number, dy: number) => nudge((c) => panBy(c, dx, dy)), [nudge])
  const current = useCallback(() => cam.current, [])

  // What the page knows changes (size, bounds, the whole tree's frame): the camera keeps its place under the new one.
  useEffect(() => {
    view.current = o.view
    bounds.current = o.bounds
    overview.current = o.overview
    reduced.current = o.reducedMotion
    if (cam.current) apply(cam.current)
  }, [o.view, o.bounds, o.overview, o.reducedMotion, apply])

  // Hands on the scene: wheel and trackpad, dragging, Safari's pinch, double-click.
  useEffect(() => {
    const el = sceneRef.current
    if (!el) return
    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.closest('[data-tok-scroll]')) return
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
      if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * unit * 0.01), local(e))
      else pan(-e.deltaX * unit, -e.deltaY * unit)
    }
    let drag: { id: number; x: number; y: number; moved: boolean } | null = null
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement | null)?.closest('button, a, [data-tok-panel]')) return
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
      el.setPointerCapture(e.pointerId)
      el.classList.add('is-dragging')
    }
    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) < 3) return
      drag.moved = true
      drag.x = e.clientX
      drag.y = e.clientY
      pan(dx, dy)
    }
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      drag = null
      el.classList.remove('is-dragging')
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    }
    let gesture = 1
    const onGestureStart = (e: Event) => {
      e.preventDefault()
      gesture = 1
    }
    const onGestureChange = (e: Event) => {
      e.preventDefault()
      const g = e as Event & { scale: number; clientX: number; clientY: number }
      zoomBy(g.scale / gesture, local(g))
      gesture = g.scale
    }
    const onDouble = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest('button, a, [data-tok-panel]')) return
      zoomBy(1.6, local(e))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    el.addEventListener('gesturestart', onGestureStart)
    el.addEventListener('gesturechange', onGestureChange)
    el.addEventListener('dblclick', onDouble)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('gesturestart', onGestureStart)
      el.removeEventListener('gesturechange', onGestureChange)
      el.removeEventListener('dblclick', onDouble)
    }
  }, [pan, zoomBy])

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  return { sceneRef, worldRef, envRef, settled, animateTo, zoomBy, pan, current }
}
