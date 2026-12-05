'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'
import { INKS, MAX_POINTS, PAGE, type Ink, type InkMark, type InkPoint, type InkStroke } from '../../lib/notes'

// The paper a note is written on. Two layers: the strokes that are kept, and over them the stroke being made, so a
// stroke in progress costs one short line a point and never a redraw of the page. It takes a pen or a mouse; a
// finger scrolls the page, so a hand resting on the glass writes nothing. Every point is kept in the page's own
// units with the pen's pressure, and the line is as wide as the pen pressed.

type Tool = 'pen' | 'eraser'

/** A pointer's place on the page, in the page's units, and how hard it presses (a mouse presses half way). */
function pagePoint(e: { clientX: number; clientY: number; pressure: number }, box: DOMRect): InkPoint {
  return [
    Math.max(0, Math.min(PAGE.width, Math.round(((e.clientX - box.left) / box.width) * PAGE.width))),
    Math.max(0, Math.min(PAGE.height, Math.round(((e.clientY - box.top) / box.height) * PAGE.height))),
    Math.round((e.pressure || 0.5) * 100),
  ]
}

/** A layer's drawing context, set so that drawing is done in the page's units whatever the layer's size in pixels. */
function pageContext(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(canvas.width / PAGE.width, 0, 0, canvas.height / PAGE.height, 0, 0)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  return ctx
}

/** One piece of a stroke, from a point to the next: as wide as the two pressed. A stroke of one point is a dot. */
function drawSegment(ctx: CanvasRenderingContext2D, from: InkPoint, to: InkPoint, color: string) {
  const width = 1.15 + (from[2] + to[2]) * 0.012
  ctx.strokeStyle = color
  ctx.fillStyle = color
  if (from[0] === to[0] && from[1] === to[1]) {
    ctx.beginPath()
    ctx.arc(to[0], to[1], width / 2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(from[0], from[1])
    ctx.lineTo(to[0], to[1])
    ctx.stroke()
  }
}

/** Whether a point is on a piece of a stroke, to within what an eraser's tip covers. */
function touches(point: InkPoint, from: InkPoint, to: InkPoint) {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const along = Math.max(0, Math.min(1, ((point[0] - from[0]) * dx + (point[1] - from[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(point[0] - from[0] - along * dx, point[1] - from[1] - along * dy) <= 12
}

type Making = { id: number; points: InkPoint[]; ink: Ink; tool: Tool; removed: Set<string> }

export function Paper({
  strokes,
  write,
  ink,
  tool,
  commit,
  label,
}: {
  /** The strokes the page shows, in the order they were written. */
  strokes: InkStroke[]
  /** The page takes the pen. Off, it is read and scrolled. */
  write: boolean
  ink: Ink
  tool: Tool
  /** Keeps what was just done: a stroke, or the erasing of one. */
  commit: (mark: InkMark) => void
  label: string
}) {
  const kept = useRef<HTMLCanvasElement | null>(null)
  const live = useRef<HTMLCanvasElement | null>(null)
  const making = useRef<Making | null>(null)
  const drawn = useRef<InkStroke[]>([])
  // What a pointer event reads: the strokes and the way to keep one, as they are now.
  const now = useRef({ strokes, commit })
  useLayoutEffect(() => {
    now.current = { strokes, commit }
  }, [strokes, commit])

  useLayoutEffect(() => {
    const under = kept.current!
    const over = live.current!
    function draw() {
      const box = under.getBoundingClientRect()
      const ratio = Math.min(2.5, window.devicePixelRatio || 1)
      const width = Math.max(1, Math.round(box.width * ratio))
      const height = Math.max(1, Math.round(box.height * ratio))
      const resized = under.width !== width || under.height !== height
      if (resized) {
        under.width = over.width = width
        under.height = over.height = height
      }
      // Where the page only gained strokes since it was last drawn, the new ones are added: nothing is drawn twice.
      const before = drawn.current
      const added = !resized && before.length <= strokes.length && before.every((stroke, i) => stroke.id === strokes[i].id)
      const ctx = pageContext(under)
      if (!added) ctx.clearRect(0, 0, PAGE.width, PAGE.height)
      for (let i = added ? before.length : 0; i < strokes.length; i++) {
        const { mark } = strokes[i]
        mark.points.forEach((point, at) => drawSegment(ctx, mark.points[Math.max(0, at - 1)], point, INKS[mark.ink]))
      }
      drawn.current = strokes
      const top = pageContext(over)
      top.clearRect(0, 0, PAGE.width, PAGE.height)
      const stroke = making.current
      if (stroke?.tool === 'pen') stroke.points.forEach((point, at) => drawSegment(top, stroke.points[Math.max(0, at - 1)], point, INKS[stroke.ink]))
    }
    draw()
    const watch = new ResizeObserver(draw)
    watch.observe(under)
    return () => watch.disconnect()
  }, [strokes])

  /** The stroke being made is done: it is kept, whatever ended it. */
  function finish() {
    const stroke = making.current
    if (!stroke) return
    making.current = null
    if (stroke.tool === 'pen' && stroke.points.length) now.current.commit({ kind: 'ink', points: stroke.points, ink: stroke.ink })
  }
  // A stroke is never lost to the page being left in the middle of it.
  useEffect(() => {
    const end = () => finish()
    window.addEventListener('pagehide', end)
    window.addEventListener('blur', end)
    return () => {
      window.removeEventListener('pagehide', end)
      window.removeEventListener('blur', end)
      finish()
    }
  }, [])

  function take(e: PointerEvent, box: DOMRect, ctx: CanvasRenderingContext2D) {
    const stroke = making.current
    if (!stroke) return
    const point = pagePoint(e, box)
    if (stroke.tool === 'eraser') {
      // The eraser takes whole strokes: the last one written under its tip, once.
      const under = now.current.strokes.findLast((s) => !stroke.removed.has(s.id) && s.mark.points.some((p, at, all) => touches(point, all[Math.max(0, at - 1)], p)))
      if (under) {
        stroke.removed.add(under.id)
        now.current.commit({ kind: 'erase', target: under.id })
      }
      return
    }
    const last = stroke.points.at(-1)
    if (last && point[0] === last[0] && point[1] === last[1]) return
    // A stroke longer than an entry holds is kept as it stands and goes on from its last point.
    if (last && stroke.points.length >= MAX_POINTS) {
      now.current.commit({ kind: 'ink', points: stroke.points, ink: stroke.ink })
      stroke.points = [last]
    }
    stroke.points.push(point)
    drawSegment(ctx, last ?? point, point, INKS[stroke.ink])
  }

  function follow(e: React.PointerEvent<HTMLCanvasElement>) {
    if (making.current?.id !== e.pointerId) return
    const box = e.currentTarget.getBoundingClientRect()
    const ctx = pageContext(e.currentTarget)
    // A pen reports more points than the screen has frames: every one of them is part of the stroke.
    for (const between of e.nativeEvent.getCoalescedEvents?.() ?? []) take(between, box, ctx)
    take(e.nativeEvent, box, ctx)
  }

  return (
    <div className="nb-paper" data-writing={write}>
      <canvas ref={kept} role="img" aria-label={`${label} · ${strokes.length} ink strokes`} />
      <canvas
        ref={live}
        aria-label="Handwriting surface"
        onPointerDown={(e) => {
          if (!write || making.current || e.pointerType === 'touch' || e.button !== 0) return
          e.preventDefault()
          // The page follows the pen even when it leaves the paper. Where the pointer cannot be held, it still writes.
          try {
            e.currentTarget.setPointerCapture(e.pointerId)
          } catch {}
          making.current = { id: e.pointerId, points: [], ink, tool, removed: new Set() }
          follow(e)
        }}
        onPointerMove={follow}
        onPointerUp={(e) => {
          if (making.current?.id !== e.pointerId) return
          follow(e)
          finish()
        }}
        onPointerCancel={(e) => {
          if (making.current?.id === e.pointerId) finish()
        }}
        onLostPointerCapture={(e) => {
          if (making.current?.id === e.pointerId) finish()
        }}
      />
    </div>
  )
}
