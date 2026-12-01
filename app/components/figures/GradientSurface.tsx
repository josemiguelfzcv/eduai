'use client'

import { useEffect, useMemo, useRef } from 'react'
import { gradientAt, type GradientSpec, type GradientState, type Surface } from '../../lib/figures/gradient'
import { decimalsOf, label as write, niceStep } from '../../lib/figures/scale'
import {
  arrange,
  arrowOnPlane,
  axesOf,
  boxOf,
  boxX,
  boxY,
  boxZ,
  curvesOnPlane,
  cutSurface,
  GAP,
  meshOf,
  planeAt,
  planeX,
  planeY,
  projection,
  screenX,
  screenY,
  seenFromAbove,
  skinOf,
  TALL,
  type Piece,
  type Projection,
} from '../../lib/figures/surface3d'
import { AXIS, BLUE, GREEN, INK, ORANGE, PAPER, SOFT } from './palette'
import { PlotLabel } from './text'

// The function of the gradient figure as a surface the student turns, drawn on a canvas. Where everything lies and
// the order it is painted in come from lib/figures/surface3d, which reads the same value and gradient as the view
// from above; this file only paints, and listens to the pointer and the keyboard.
//
// What is drawn where says what each thing is. The (x, y) plane lies below the surface, with the level curves and
// the gradient on it: the gradient is an arrow of that plane. The surface stands above, with the same level curves
// at their heights. A dashed line joins the point of the plane to the point of the surface above it, and a thin line
// on the surface shows what the surface does above the arrow.

/** Cells along the plane's longer side. */
const CELLS = 48
/** The shading runs from the lesson's paper (lowest) to this green (highest), as in the view from above. */
const LOW = [255, 250, 243] as const
const HIGH = [126, 174, 151] as const
const SHADES = Array.from({ length: 65 }, (_, k) => `rgb(${LOW.map((c, i) => Math.round(c + ((HIGH[i] - c) * k) / 64)).join(',')})`)

/** One angle for each quarter turn: the order pieces are painted in only changes from one quarter to the next. */
const quarter = (az: number) => (Math.sin(az) >= 0 ? 1 : -1) * (Math.cos(az) >= 0 ? Math.PI / 4 : (3 * Math.PI) / 4)

type Props = {
  spec: GradientSpec
  state: GradientState
  onChange: (next: GradientState) => void
  /** Moves the point to a place of the plane (snapped to the point's own grid by the caller). */
  onMove: (x: number, y: number) => void
  surface: Surface
  stats: { low: number; high: number; steepest: number }
  levels: number[]
  /** How long the gradient's arrow is drawn for each unit of its length: the same as from above. */
  scale: number
  /** No gradient to draw at the point. */
  flat: boolean
  width: number
  height: number
}

export function GradientSurface({ spec, state, onChange, onMove, surface, stats, levels, scale, flat, width, height }: Props) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const floor = useRef<{ of: Surface; image: HTMLCanvasElement } | null>(null)
  const drag = useRef<{ kind: 'turn'; x: number; y: number; az: number; el: number } | { kind: 'point'; dx: number; dy: number } | null>(null)
  const mayMove = spec.controls.includes('point')

  const box = useMemo(() => boxOf(spec.view, stats.low, stats.high), [spec, stats])
  const mesh = useMemo(() => meshOf(surface, spec.view, CELLS), [surface, spec])
  const skin = useMemo(() => skinOf(mesh, box, stats.low, stats.high, state.curves ? levels : []), [mesh, box, stats, levels, state.curves])
  const value = surface.value(state.x, state.y)
  const cut = useMemo(() => cutSurface(skin, value), [skin, value])
  const turn = quarter(state.az)
  const below = useMemo(() => arrange(cut.below, mesh.nx, mesh.ny, turn), [cut, mesh, turn])
  const above = useMemo(() => arrange(cut.above, mesh.nx, mesh.ny, turn), [cut, mesh, turn])
  const curves = useMemo(() => (state.curves ? curvesOnPlane(surface, box, levels) : null), [state.curves, surface, box, levels])
  const through = useMemo(() => (flat ? null : curvesOnPlane(surface, box, [value], 96)), [flat, surface, box, value])
  const arrow = useMemo(() => (flat ? null : arrowOnPlane(surface, box, state.x, state.y, scale)), [flat, surface, box, state.x, state.y, scale])

  const p = useMemo(() => projection(box, state.az, state.el, width, height), [box, state.az, state.el, width, height])
  const axes = useMemo(() => axesOf(box, state.az), [box, state.az])
  const X = boxX(box, state.x)
  const Y = boxY(box, state.y)
  const Z = boxZ(box, value)
  const onPlane: [number, number] = [screenX(p, X, Y), screenY(p, X, Y, -GAP)]
  const onSurface: [number, number] = [screenX(p, X, Y), screenY(p, X, Y, Z)]

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.round(width * dpr)
    const h = Math.round(height * dpr)
    if (el.width !== w || el.height !== h) {
      el.width = w
      el.height = h
    }
    // The height of f as shading, for the plane: made once for a function.
    if (floor.current?.of !== surface) {
      const image = document.createElement('canvas')
      image.width = Math.max(2, Math.round(160 * box.hx))
      image.height = Math.max(2, Math.round(160 * box.hy))
      const pixels = image.getContext('2d')
      if (pixels) {
        const data = pixels.createImageData(image.width, image.height)
        const range = stats.high - stats.low || 1
        for (let j = 0; j < image.height; j++)
          for (let i = 0; i < image.width; i++) {
            const fx = spec.view.x[0] + ((i + 0.5) / image.width) * (spec.view.x[1] - spec.view.x[0])
            const fy = spec.view.y[1] - ((j + 0.5) / image.height) * (spec.view.y[1] - spec.view.y[0])
            const s = Math.min(1, Math.max(0, (surface.value(fx, fy) - stats.low) / range))
            const at = (j * image.width + i) * 4
            for (let c = 0; c < 3; c++) data.data[at + c] = Math.round(LOW[c] + (HIGH[c] - LOW[c]) * s)
            data.data[at + 3] = 255
          }
        pixels.putImageData(data, 0, 0)
      }
      floor.current = { of: surface, image }
    }
    paint(ctx, dpr, {
      p,
      box,
      width,
      height,
      floor: floor.current.image,
      below,
      above,
      edge: flat ? null : cut.edge,
      curves,
      through,
      arrow,
      field: state.field ? { surface, steepest: stats.steepest } : null,
      plane: state.plane,
      axes,
      point: [X, Y, Z],
    })
  }, [p, box, width, height, surface, stats, spec, below, above, cut, curves, through, arrow, state.field, state.plane, flat, axes, X, Y, Z])

  // Marks on the three scales, in the page's own pixels. A mark at the very end of an edge is left out: the two edges meet there.
  const inside = (values: number[], [from, to]: readonly [number, number]) => values.filter((v) => v > from + 0.03 * (to - from) && v < to - 0.03 * (to - from))
  const out = (dX: number, dY: number): [number, number] => {
    const ux = screenX(p, dX, dY) - p.cx
    const uy = screenY(p, dX, dY, 0) - screenY(p, 0, 0, 0)
    const length = Math.hypot(ux, uy) || 1
    return [ux / length, uy / length]
  }
  const xOut = out(0, axes.x.out)
  const yOut = out(axes.y.out, 0)
  const xDecimals = decimalsOf(niceStep(spec.view.x[1] - spec.view.x[0], 4))
  const yDecimals = decimalsOf(niceStep(spec.view.y[1] - spec.view.y[0], 4))
  const zDecimals = decimalsOf(niceStep(box.zHigh - box.zLow, 4))
  const marks = [
    ...inside(axes.x.ticks, spec.view.x).map((v) => ({ key: `x${v}`, x: screenX(p, boxX(box, v), axes.x.Y) + xOut[0] * 15, y: screenY(p, boxX(box, v), axes.x.Y, -GAP) + xOut[1] * 15, text: write(v, xDecimals), anchor: 'middle' as const })),
    ...inside(axes.y.ticks, spec.view.y).map((v) => ({ key: `y${v}`, x: screenX(p, axes.y.X, boxY(box, v)) + yOut[0] * 15, y: screenY(p, axes.y.X, boxY(box, v), -GAP) + yOut[1] * 15, text: write(v, yDecimals), anchor: 'middle' as const })),
    ...axes.z.ticks.map((v) => ({ key: `z${v}`, x: screenX(p, axes.z.X, axes.z.Y) - 9, y: screenY(p, axes.z.X, axes.z.Y, boxZ(box, v)), text: write(v, zDecimals), anchor: 'end' as const })),
  ]
  const tip = arrow ? [screenX(p, arrow.to[0], arrow.to[1]), screenY(p, arrow.to[0], arrow.to[1], -GAP)] : null
  const along = arrow ? [tip![0] - onPlane[0], tip![1] - onPlane[1]] : null
  const long = along ? Math.hypot(along[0], along[1]) : 0

  const turnBy = (dAz: number, dEl: number) => onChange({ ...state, az: state.az + dAz, el: state.el + dEl })

  return (
    <div
      role="group"
      aria-label="The function as a surface over the (x, y) plane. Drag it, or use the arrow keys, to turn it. Its description follows the figure."
      tabIndex={0}
      className="relative select-none rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-[#24231f] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fffaf3]"
      style={{ width, height, touchAction: 'none', cursor: 'grab' }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        const rect = e.currentTarget.getBoundingClientRect()
        const handle = mayMove && (e.target as Element).closest?.('[data-handle]')
        drag.current = handle
          ? { kind: 'point', dx: e.clientX - rect.left - onPlane[0], dy: e.clientY - rect.top - onPlane[1] }
          : { kind: 'turn', x: e.clientX, y: e.clientY, az: state.az, el: state.el }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        if (d.kind === 'turn') return onChange({ ...state, az: d.az + (e.clientX - d.x) * 0.01, el: d.el + (e.clientY - d.y) * 0.008 })
        const rect = e.currentTarget.getBoundingClientRect()
        const [bx, by] = planeAt(p, e.clientX - rect.left - d.dx, e.clientY - rect.top - d.dy)
        onMove(planeX(box, bx), planeY(box, by))
      }}
      onPointerUp={(e) => {
        drag.current = null
        e.currentTarget.releasePointerCapture(e.pointerId)
      }}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        const step: Record<string, [number, number]> = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }
        if (!step[e.key]) return
        e.preventDefault()
        turnBy(...step[e.key])
      }}
    >
      <canvas ref={canvas} aria-hidden="true" data-surface="" className="absolute left-0 top-0 block" style={{ width, height }} />
      <svg width={width} height={height} className="absolute left-0 top-0 block" aria-hidden="true">
        {marks.map((m) => (
          <text key={m.key} x={m.x} y={m.y + 4} textAnchor={m.anchor} fontSize={11.5} fill={SOFT} style={{ fontVariantNumeric: 'tabular-nums' }}>
            {m.text}
          </text>
        ))}
        {mayMove && (
          <>
            <circle data-handle="surface" cx={onSurface[0]} cy={onSurface[1]} r={15} fill="transparent" style={{ cursor: 'move' }} />
            <circle data-handle="plane" cx={onPlane[0]} cy={onPlane[1]} r={13} fill="transparent" style={{ cursor: 'move' }} />
          </>
        )}
      </svg>
      <PlotLabel x={screenX(p, 0, axes.x.Y) + xOut[0] * 33} y={screenY(p, 0, axes.x.Y, -GAP) + xOut[1] * 33} text="$x$" color={SOFT} size={12.5} bare />
      <PlotLabel x={screenX(p, axes.y.X, 0) + yOut[0] * 33} y={screenY(p, axes.y.X, 0, -GAP) + yOut[1] * 33} text="$y$" color={SOFT} size={12.5} bare />
      <PlotLabel x={screenX(p, axes.z.X, axes.z.Y)} y={screenY(p, axes.z.X, axes.z.Y, TALL) - 13} text="$f$" color={SOFT} size={12.5} bare />
      {tip && along && long > 24 && (
        <PlotLabel x={Math.min(width - 22, Math.max(22, tip[0] + (along[0] / long) * 15))} y={Math.min(height - 12, Math.max(12, tip[1] + (along[1] / long) * 15))} text="$\nabla f$" size={13.5} />
      )}
    </div>
  )
}

type Scene = {
  p: Projection
  box: ReturnType<typeof boxOf>
  width: number
  height: number
  floor: HTMLCanvasElement
  below: Piece[]
  above: Piece[]
  edge: Float32Array | null
  curves: Float32Array | null
  through: Float32Array | null
  arrow: ReturnType<typeof arrowOnPlane> | null
  field: { surface: Surface; steepest: number } | null
  /** The level plane through the point is shown. */
  plane: boolean
  axes: ReturnType<typeof axesOf>
  /** The point in the box: where it is on the plane, and how high the surface is above it. */
  point: [X: number, Y: number, Z: number]
}

function paint(ctx: CanvasRenderingContext2D, dpr: number, s: Scene) {
  const { p, box } = s
  const sx = (X: number, Y: number) => screenX(p, X, Y)
  const sy = (X: number, Y: number, Z: number) => screenY(p, X, Y, Z)
  const [pX, pY, pZ] = s.point
  const onPlane: [number, number] = [sx(pX, pY), sy(pX, pY, -GAP)]
  const onSurface: [number, number] = [sx(pX, pY), sy(pX, pY, pZ)]
  const corners: [number, number][] = [[-box.hx, -box.hy], [box.hx, -box.hy], [box.hx, box.hy], [-box.hx, box.hy]]
  const rectangle = (Z: number) => {
    ctx.beginPath()
    corners.forEach(([X, Y], k) => (k ? ctx.lineTo(sx(X, Y), sy(X, Y, Z)) : ctx.moveTo(sx(X, Y), sy(X, Y, Z))))
    ctx.closePath()
  }
  /** Straight pieces lying at one height: X1, Y1, X2, Y2 each. */
  const flatLines = (lines: Float32Array, Z: number) => {
    ctx.beginPath()
    for (let k = 0; k < lines.length; k += 4) {
      ctx.moveTo(sx(lines[k], lines[k + 1]), sy(lines[k], lines[k + 1], Z))
      ctx.lineTo(sx(lines[k + 2], lines[k + 3]), sy(lines[k + 2], lines[k + 3], Z))
    }
  }
  const planeArrow = (from: [number, number], to: [number, number], head: [number, number][]) => {
    ctx.beginPath()
    ctx.moveTo(sx(from[0], from[1]), sy(from[0], from[1], -GAP))
    const bx = (head[1][0] + head[2][0]) / 2
    const by = (head[1][1] + head[2][1]) / 2
    ctx.lineTo(sx(bx, by), sy(bx, by, -GAP))
    ctx.stroke()
    ctx.beginPath()
    head.forEach(([X, Y], k) => (k ? ctx.lineTo(sx(X, Y), sy(X, Y, -GAP)) : ctx.moveTo(sx(X, Y), sy(X, Y, -GAP))))
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  const gradientArrow = (alpha: number) => {
    if (!s.arrow) return
    ctx.globalAlpha = alpha
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = ctx.fillStyle = PAPER
    ctx.lineWidth = 6
    planeArrow(s.arrow.from, s.arrow.to, s.arrow.head)
    ctx.strokeStyle = ctx.fillStyle = ORANGE
    ctx.lineWidth = 2.75
    planeArrow(s.arrow.from, s.arrow.to, s.arrow.head)
    ctx.globalAlpha = 1
    ctx.lineCap = 'butt'
  }
  const dot = ([x, y]: [number, number], r: number) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fillStyle = ORANGE
    ctx.fill()
    ctx.lineWidth = 2.25
    ctx.strokeStyle = PAPER
    ctx.stroke()
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, s.width, s.height)
  ctx.lineJoin = 'round'

  // The (x, y) plane: the height of f as shading, as the view from above shows it, and what is drawn on the plane.
  ctx.save()
  rectangle(-GAP)
  ctx.clip()
  ctx.globalAlpha = 0.6
  const a = (2 * box.hx) / s.floor.width
  const b = (2 * box.hy) / s.floor.height
  ctx.setTransform(dpr * a * p.ca * p.s, -dpr * a * p.sa * p.se * p.s, dpr * b * p.sa * p.s, dpr * b * p.ca * p.se * p.s, dpr * sx(-box.hx, box.hy), dpr * sy(-box.hx, box.hy, -GAP))
  ctx.drawImage(s.floor, 0, 0)
  ctx.restore()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.lineWidth = 1
  ctx.strokeStyle = AXIS
  rectangle(-GAP)
  ctx.stroke()
  if (s.curves) {
    ctx.globalAlpha = 0.62
    ctx.strokeStyle = GREEN
    flatLines(s.curves, -GAP)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (s.field) {
    // The same gradient at a grid of other points of the plane, drawn small.
    const across = 9
    const cell = (2 * box.hx) / across
    const down = Math.max(3, Math.round((2 * box.hy) / cell))
    ctx.globalAlpha = 0.5
    ctx.strokeStyle = ctx.fillStyle = INK
    ctx.lineWidth = 1.1
    for (let i = 0; i < across; i++)
      for (let j = 0; j < down; j++) {
        const X = -box.hx + (i + 0.5) * cell
        const Y = -box.hy + (j + 0.5) * ((2 * box.hy) / down)
        const g = gradientAt(s.field.surface, planeX(box, X), planeY(box, Y))
        const length = (g.length / s.field.steepest) * cell * 0.82
        if (length < cell * 0.06) {
          ctx.beginPath()
          ctx.arc(sx(X, Y), sy(X, Y, -GAP), 1.3, 0, 2 * Math.PI)
          ctx.fill()
          continue
        }
        const ux = g.gx / g.length
        const uy = g.gy / g.length
        const from: [number, number] = [X - (ux * length) / 2, Y - (uy * length) / 2]
        const to: [number, number] = [X + (ux * length) / 2, Y + (uy * length) / 2]
        const h = Math.min(cell * 0.24, length * 0.6)
        planeArrow(from, to, [to, [to[0] - ux * h - uy * h * 0.42, to[1] - uy * h + ux * h * 0.42], [to[0] - ux * h + uy * h * 0.42, to[1] - uy * h - ux * h * 0.42]])
      }
    ctx.globalAlpha = 1
  }
  if (s.through) {
    ctx.strokeStyle = GREEN
    ctx.lineWidth = 2.25
    ctx.lineCap = 'round'
    flatLines(s.through, -GAP)
    ctx.stroke()
    ctx.lineCap = 'butt'
  }
  gradientArrow(1)
  dot(onPlane, 4.5)

  // The scale of heights, on the corner farthest to the left, and the marks along the plane's two near edges.
  const { x: ax, y: ay, z: az } = s.axes
  ctx.strokeStyle = AXIS
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(sx(az.X, az.Y), sy(az.X, az.Y, 0))
  ctx.lineTo(sx(az.X, az.Y), sy(az.X, az.Y, TALL))
  for (const v of az.ticks) {
    const y = sy(az.X, az.Y, boxZ(box, v))
    ctx.moveTo(sx(az.X, az.Y) - 5, y)
    ctx.lineTo(sx(az.X, az.Y), y)
  }
  const mark = (X: number, Y: number, dX: number, dY: number) => {
    const ux = sx(dX, dY) - sx(0, 0)
    const uy = sy(dX, dY, 0) - sy(0, 0, 0)
    const length = Math.hypot(ux, uy) || 1
    ctx.moveTo(sx(X, Y), sy(X, Y, -GAP))
    ctx.lineTo(sx(X, Y) + (ux / length) * 5, sy(X, Y, -GAP) + (uy / length) * 5)
  }
  for (const v of ax.ticks) mark(boxX(box, v), ax.Y, 0, ax.out)
  for (const v of ay.ticks) mark(ay.X, boxY(box, v), ay.out, 0)
  ctx.stroke()
  ctx.setLineDash([2, 3])
  ctx.beginPath()
  ctx.moveTo(sx(az.X, az.Y), sy(az.X, az.Y, -GAP))
  ctx.lineTo(sx(az.X, az.Y), sy(az.X, az.Y, 0))
  ctx.stroke()
  ctx.setLineDash([])

  // The surface: what lies below the point's height, the level plane, then what lies above. Far pieces first.
  const pieces = (list: Piece[]) => {
    for (const piece of list) {
      const { xyz, lines } = piece
      ctx.beginPath()
      ctx.moveTo(sx(xyz[0], xyz[1]), sy(xyz[0], xyz[1], xyz[2]))
      for (let k = 3; k < xyz.length; k += 3) ctx.lineTo(sx(xyz[k], xyz[k + 1]), sy(xyz[k], xyz[k + 1], xyz[k + 2]))
      ctx.closePath()
      // A part of the surface seen from below (the near wall of a bowl) is drawn faint, so it doesn't hide what is behind it.
      const top = seenFromAbove(p, piece.up)
      ctx.globalAlpha = top ? 0.93 : 0.32
      ctx.fillStyle = SHADES[Math.round(piece.shade * 64)]
      ctx.fill()
      ctx.globalAlpha = top ? 0.2 : 0.1
      ctx.lineWidth = 0.6
      ctx.stroke()
      if (lines) {
        ctx.globalAlpha = top ? 0.7 : 0.3
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let k = 0; k < lines.length; k += 5) {
          ctx.moveTo(sx(lines[k], lines[k + 1]), sy(lines[k], lines[k + 1], lines[k + 4]))
          ctx.lineTo(sx(lines[k + 2], lines[k + 3]), sy(lines[k + 2], lines[k + 3], lines[k + 4]))
        }
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
  }
  ctx.strokeStyle = GREEN
  pieces(s.below)
  if (s.plane) {
    rectangle(pZ)
    ctx.globalAlpha = 0.2
    ctx.fillStyle = BLUE
    ctx.fill()
    ctx.globalAlpha = 0.6
    ctx.strokeStyle = BLUE
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (s.edge) {
    // The level curve through the point, at its height on the surface.
    ctx.strokeStyle = GREEN
    ctx.lineWidth = 2.25
    ctx.lineCap = 'round'
    flatLines(s.edge, pZ)
    ctx.stroke()
    ctx.lineCap = 'butt'
  }
  ctx.strokeStyle = GREEN
  pieces(s.above)

  // Over the surface, so that they are never lost behind it: the line from the point of the plane up to the point
  // of the surface, the arrow again (fainter where the surface covers it), and what the surface does above the arrow.
  ctx.setLineDash([4, 3])
  ctx.strokeStyle = INK
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(...onPlane)
  ctx.lineTo(...onSurface)
  ctx.stroke()
  ctx.setLineDash([])
  gradientArrow(0.4)
  ctx.globalAlpha = 0.4
  dot(onPlane, 4.5)
  ctx.globalAlpha = 1
  if (s.arrow) {
    const path = s.arrow.above
    const line = () => {
      ctx.beginPath()
      ctx.moveTo(sx(path[0], path[1]), sy(path[0], path[1], path[2]))
      for (let k = 3; k < path.length; k += 3) ctx.lineTo(sx(path[k], path[k + 1]), sy(path[k], path[k + 1], path[k + 2]))
      ctx.stroke()
    }
    ctx.lineCap = 'round'
    ctx.strokeStyle = PAPER
    ctx.lineWidth = 4.5
    line()
    ctx.strokeStyle = ORANGE
    ctx.lineWidth = 1.75
    line()
    ctx.lineCap = 'butt'
  }
  dot(onSurface, 6.5)
}
