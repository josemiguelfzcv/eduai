'use client'

import './atlas.css'
import { useEffect, useId, useMemo, useRef } from 'react'
import { atlasModel, Scene, type AtlasModel, type Mark, type Vec3 } from '../../lib/figures/atlas'
import type { AtlasSpec, AtlasState } from '../../lib/figures/atlas3d'
import type { FigureViewProps } from './view'

// A model of the 3D catalog, drawn. The model's marks (faces, lines, balls, labels in space) are turned by the
// camera, sorted from the far side to the near one and painted on a canvas: no 3D library, and nothing but the
// student's own drag redraws it. The step's sentence is under the drawing and is also what a screen reader is given.

/** The marks of each of a model's three steps. */
function stepsOf(model: AtlasModel): Mark[][] {
  return [0, 1, 2].map((step) => {
    const scene = new Scene()
    model.draw(scene, step)
    return scene.marks
  })
}

const pointsOf = (mark: Mark): Vec3[] => ('points' in mark ? mark.points : [mark.at])

/** A colour (#rrggbb) made lighter or darker by a factor. */
function shade(color: string, by: number) {
  const n = parseInt(color.slice(1), 16)
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((part) => Math.round(Math.min(255, part * by))).join(',')})`
}

/** Paints the step the state names. The frame is fitted around all three steps, so stepping never moves the model. */
function paint(canvas: HTMLCanvasElement, steps: Mark[][], state: AtlasState) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)

  // The camera: turned around the upright axis (yaw), then lifted (pitch). Depth grows toward the viewer.
  const yaw = (state.yaw * Math.PI) / 180
  const pitch = (state.pitch * Math.PI) / 180
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  const turn = ([x, y, z]: Vec3) => {
    const back = z * cy - x * sy
    return { x: x * cy + z * sy, y: -y * cp + back * sp, depth: back * cp + y * sp }
  }

  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const marks of steps)
    for (const mark of marks)
      for (const point of pointsOf(mark)) {
        const at = turn(point)
        const reach = mark.kind === 'ball' ? mark.radius : 0
        left = Math.min(left, at.x - reach)
        right = Math.max(right, at.x + reach)
        top = Math.min(top, at.y - reach)
        bottom = Math.max(bottom, at.y + reach)
      }
  const scale = (Math.min((width - 85) / Math.max(2.6, right - left), (height - 64) / Math.max(1.6, bottom - top)) * state.zoom) / 100
  const dx = width / 2 - ((left + right) * scale) / 2
  const dy = height / 2 - ((top + bottom) * scale) / 2
  const place = (point: Vec3) => {
    const at = turn(point)
    return { x: dx + at.x * scale, y: dy + at.y * scale, depth: at.depth }
  }

  const drawn = steps[state.step]
    .map((mark) => {
      const corners = pointsOf(mark).map(place)
      return { mark, corners, depth: corners.reduce((sum, c) => sum + c.depth, 0) / corners.length }
    })
    .sort((a, b) => a.depth - b.depth)

  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const { mark, corners } of drawn) {
    const first = corners[0]
    if (mark.kind === 'face' || mark.kind === 'line') {
      ctx.beginPath()
      ctx.moveTo(first.x, first.y)
      for (const corner of corners.slice(1)) ctx.lineTo(corner.x, corner.y)
      if (mark.kind === 'line') {
        ctx.lineWidth = mark.width
        ctx.strokeStyle = mark.color
        ctx.stroke()
        continue
      }
      // A face is lit from above and a little from the front: the more it faces up, the lighter it is.
      const [a, b, c] = mark.points
      const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
      const light = 0.74 + ((Math.abs(nx) * 0.18 + Math.abs(ny) * 0.98 + Math.abs(nz) * 0.52) * 0.37) / (Math.hypot(nx, ny, nz) || 1)
      ctx.closePath()
      ctx.fillStyle = shade(mark.color, light)
      ctx.fill()
      ctx.lineWidth = 0.65
      ctx.strokeStyle = shade(mark.color, light * 0.88)
      ctx.stroke()
    } else if (mark.kind === 'ball') {
      const radius = Math.max(1, mark.radius * scale)
      const glow = ctx.createRadialGradient(first.x - radius * 0.32, first.y - radius * 0.36, radius * 0.04, first.x, first.y, radius)
      glow.addColorStop(0, shade(mark.color, 1.42))
      glow.addColorStop(0.44, shade(mark.color, 1.04))
      glow.addColorStop(1, shade(mark.color, 0.6))
      ctx.beginPath()
      ctx.arc(first.x, first.y, radius, 0, Math.PI * 2)
      ctx.fillStyle = glow
      ctx.fill()
    }
  }

  // Labels last, over everything, each kept inside the frame and on a light edge so it reads over any colour.
  ctx.font = `600 ${width < 440 ? 11 : 13}px system-ui`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const { mark, corners } of drawn) {
    if (mark.kind !== 'label') continue
    const half = ctx.measureText(mark.text).width / 2 + 4
    const x = Math.max(half, Math.min(width - half, corners[0].x))
    const y = Math.max(9, Math.min(height - 9, corners[0].y))
    ctx.strokeStyle = 'rgba(249,247,235,.93)'
    ctx.lineWidth = 3.6
    ctx.strokeText(mark.text, x, y)
    ctx.fillStyle = mark.color
    ctx.fillText(mark.text, x, y)
  }
}

const TURN_KEYS: Record<string, [yaw: number, pitch: number]> = {
  ArrowLeft: [-15, 0],
  ArrowRight: [15, 0],
  ArrowUp: [0, 10],
  ArrowDown: [0, -10],
}

export default function Atlas3d({ spec, state, onChange, expanded }: FigureViewProps<AtlasSpec, AtlasState>) {
  // The registry lets no specification through whose model is not in the catalog.
  const model = atlasModel(spec.model)!
  const steps = useMemo(() => stepsOf(model), [model])
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const drag = useRef<{ id: number; x: number; y: number; yaw: number; pitch: number } | null>(null)
  const frame = useRef(0)
  const caption = useId()

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const draw = () => paint(el, steps, state)
    draw()
    const watch = new ResizeObserver(draw)
    watch.observe(el)
    return () => watch.disconnect()
  }, [steps, state, expanded])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const turn = (yaw: number, pitch: number) => onChange({ ...state, yaw: state.yaw + yaw, pitch: state.pitch + pitch })

  return (
    <div className="atlas-model" data-model={model.id}>
      <div className="atlas-viewport">
        <canvas
          ref={canvas}
          role="img"
          tabIndex={0}
          aria-label={`${model.title} in 3D. Drag or use arrow keys to rotate.`}
          aria-describedby={caption}
          style={{ height: expanded ? 'min(48vh, 420px)' : undefined }}
          onKeyDown={(e) => {
            const by = TURN_KEYS[e.key]
            if (!by) return
            e.preventDefault()
            turn(...by)
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return
            cancelAnimationFrame(frame.current)
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const from = drag.current
            if (!from || e.pointerId !== from.id) return
            const yaw = from.yaw + (e.clientX - from.x) * 0.52
            const pitch = from.pitch + (e.clientY - from.y) * 0.42
            // One redraw a frame, however many moves arrive in it.
            cancelAnimationFrame(frame.current)
            frame.current = requestAnimationFrame(() => onChange({ ...state, yaw, pitch }))
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
          onPointerCancel={() => {
            cancelAnimationFrame(frame.current)
            drag.current = null
          }}
        >
          {model.notes[state.step]}
        </canvas>
        <div className="atlas-camera" aria-label="Camera controls">
          <button type="button" aria-label="Rotate left" onClick={() => turn(-20, 0)}>
            ↶
          </button>
          <button type="button" aria-label="Rotate right" onClick={() => turn(20, 0)}>
            ↷
          </button>
          <button type="button" aria-label="Tilt up" onClick={() => turn(0, 15)}>
            ↑
          </button>
          <button type="button" aria-label="Tilt down" onClick={() => turn(0, -15)}>
            ↓
          </button>
          <button type="button" aria-label="Zoom out" disabled={state.zoom <= 70} onClick={() => onChange({ ...state, zoom: state.zoom - 10 })}>
            −
          </button>
          <button type="button" aria-label="Zoom in" disabled={state.zoom >= 150} onClick={() => onChange({ ...state, zoom: state.zoom + 10 })}>
            +
          </button>
        </div>
      </div>
      <div className="atlas-steps" aria-label="Model stages">
        {model.notes.map((_, step) => (
          <button type="button" key={step} aria-pressed={step === state.step} onClick={() => onChange({ ...state, step })}>
            Step {step + 1}
          </button>
        ))}
      </div>
      <p className="atlas-caption" id={caption} aria-live="polite">
        {model.notes[state.step]}
      </p>
    </div>
  )
}
