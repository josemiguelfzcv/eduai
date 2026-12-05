'use client'

import { useId, useRef, useState, type ReactNode, type SVGProps } from 'react'

// What the labs are drawn with: a small stage to turn with the pointer or the keyboard, and the lines, labels,
// arrows, spheres, sliders and readings the labs share. Everything is SVG: a lab stays sharp at any size and its
// words can be selected and read aloud.

export const GREEN = '#196c50'
export const ORANGE = '#c65a23'
export const BLUE = '#487797'
const INK = '#304a40'

/** A point on the drawing: across, down, and how near it is to the viewer (used to draw the far things first). */
export type Spot = number[]

export const radians = (degrees: number) => (degrees * Math.PI) / 180
export const list = <T,>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i))
/** Points as an SVG "points" attribute. */
export const pointsAttr = (points: Spot[]) => points.map((p) => p.slice(0, 2).join(',')).join(' ')

/**
 * Where a point in space falls on the drawing, seen from a view turned `yaw` degrees and lifted `pitch` degrees.
 * z is up; the third number returned is the point's depth.
 */
export function projector(yaw: number, pitch: number, scale: number, centre = [260, 162]) {
  const turn = radians(yaw)
  const tilt = radians(pitch)
  return ([x, y, z]: number[]): Spot => {
    const across = x * Math.cos(turn) - y * Math.sin(turn)
    const away = x * Math.sin(turn) + y * Math.cos(turn)
    return [centre[0] + scale * across, centre[1] - scale * (z * Math.cos(tilt) + away * Math.sin(tilt)), away * Math.cos(tilt) - z * Math.sin(tilt)]
  }
}

export function Line({ a, b, ...rest }: { a: Spot; b: Spot } & SVGProps<SVGLineElement>) {
  return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} {...rest} />
}

export function Label({ at, children, anchor = 'middle', ...rest }: { at: Spot; children: ReactNode; anchor?: 'start' | 'middle' | 'end' } & SVGProps<SVGTextElement>) {
  return (
    <text x={at[0]} y={at[1]} textAnchor={anchor} fill={INK} fontSize="13" {...rest}>
      {children}
    </text>
  )
}

/** An arrow from `a` to `b`. Too short to see, it is not drawn. */
export function Arrow({ a, b, color = ORANGE, dash = false, width = 2.4 }: { a: Spot; b: Spot; color?: string; dash?: boolean; width?: number }) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length = Math.hypot(dx, dy)
  if (length < 0.5) return null
  const ux = dx / length
  const uy = dy / length
  const head = Math.min(10, length * 0.4)
  return (
    <g>
      <Line a={a} b={b} stroke={color} strokeWidth={width} strokeDasharray={dash ? '4 3' : undefined} />
      <polygon
        fill={color}
        points={pointsAttr([
          b,
          [b[0] - head * ux - head * 0.43 * uy, b[1] - head * uy + head * 0.43 * ux],
          [b[0] - head * ux + head * 0.43 * uy, b[1] - head * uy - head * 0.43 * ux],
        ])}
      />
    </g>
  )
}

/** A lit ball: its three colours from the highlight to the edge, and a letter on it if it has one. */
export function Sphere({ at, r, colors, label }: { at: Spot; r: number; colors: string[]; label?: string }) {
  const id = useId()
  return (
    <g>
      <defs>
        <radialGradient id={id} cx=".32" cy=".27" r=".8">
          <stop stopColor={colors[0]} />
          <stop offset=".62" stopColor={colors[1]} />
          <stop offset="1" stopColor={colors[2]} />
        </radialGradient>
      </defs>
      <circle cx={at[0]} cy={at[1]} r={r} fill={`url(#${id})`} stroke={colors[2]} strokeWidth=".9" />
      {label && (
        <Label at={[at[0], at[1] + 5]} fill="white" style={{ paintOrder: 'stroke', stroke: colors[2], strokeWidth: 1.5 }} fontWeight="650" fontSize="16">
          {label}
        </Label>
      )}
    </g>
  )
}

const TURN_KEYS: Record<string, [yaw: number, pitch: number]> = {
  ArrowLeft: [-12, 0],
  ArrowRight: [12, 0],
  ArrowDown: [0, -8],
  ArrowUp: [0, 8],
}

/**
 * A scene the student turns: by dragging, with the arrow keys, or with the buttons under it. What is drawn is
 * whatever `children` returns for the view (degrees around, degrees up).
 */
export function Stage({ title, initial = [-15, 25], children }: { title: string; initial?: [yaw: number, pitch: number]; children: (yaw: number, pitch: number) => ReactNode }) {
  const [view, setView] = useState(initial)
  const drag = useRef<[pointer: number, x: number, y: number, yaw: number, pitch: number] | null>(null)
  const look = (yaw: number, pitch: number) => setView([yaw % 360, Math.max(7, Math.min(85, pitch))])
  return (
    <div>
      <svg
        viewBox="0 0 520 310"
        role="img"
        aria-label={`${title}. Drag to rotate or use the camera controls.`}
        tabIndex={0}
        className="ml-scene"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return
          drag.current = [e.pointerId, e.clientX, e.clientY, ...view]
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const from = drag.current
          if (from && from[0] === e.pointerId) look(from[3] + (e.clientX - from[1]) * 0.5, from[4] - (e.clientY - from[2]) * 0.38)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
        onKeyDown={(e) => {
          const by = TURN_KEYS[e.key]
          if (!by) return
          e.preventDefault()
          look(view[0] + by[0], view[1] + by[1])
        }}
      >
        {children(...view)}
      </svg>
      <div className="ml-camera">
        <span>Rotate view</span>
        <button type="button" aria-label="Rotate left" onClick={() => look(view[0] - 20, view[1])}>
          ↶
        </button>
        <button type="button" aria-label="Rotate right" onClick={() => look(view[0] + 20, view[1])}>
          ↷
        </button>
        <button type="button" aria-label="Tilt up" onClick={() => look(view[0], view[1] + 12)}>
          ↑
        </button>
        <button type="button" aria-label="Tilt down" onClick={() => look(view[0], view[1] - 12)}>
          ↓
        </button>
      </div>
    </div>
  )
}

/** A slider with its name and its value in words. */
export function Slider({ label, value, change, min, max, step = 1, display }: { label: string; value: number; change: (next: number) => void; min: number; max: number; step?: number; display: string }) {
  const id = useId()
  return (
    <div className="ml-range">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{display}</output>
      <input id={id} type="range" value={value} min={min} max={max} step={step} onChange={(e) => change(Number(e.target.value))} />
    </div>
  )
}

/** Readings: each a name and its value. They are also what the lab tells Ask Lyceo it shows. */
export function Values({ rows }: { rows: [name: string, value: ReactNode][] }) {
  return (
    <dl className="ml-values">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A choice between the lab's views. */
export function Tabs({ items, current, set }: { items: string[]; current: number; set: (index: number) => void }) {
  return (
    <div className="ml-tabs">
      {items.map((item, i) => (
        <button type="button" aria-pressed={current === i} onClick={() => set(i)} key={item}>
          {item}
        </button>
      ))}
    </div>
  )
}
