'use client'

import { useEffect, useId, useMemo, useRef } from 'react'
import { num } from '../../lib/figures/common'
import {
  arrowScale,
  arrowScaleWords,
  FLAT,
  gradientAt,
  levelCurve,
  levelValues,
  pointDecimals,
  pointRange,
  pointStep,
  surfaceOf,
  surfaceStats,
  type GradientSpec,
  VIEW_START,
  type GradientState,
  type Segment,
} from '../../lib/figures/gradient'
import { decimalsOf, label as write, linear, niceStep, ticks, type Scale } from '../../lib/figures/scale'
import { Pill, Slider, Sliders } from './controls'
import { GradientSurface } from './GradientSurface'
import { AXIS, BLUE, GREEN, INK, ORANGE, PAPER, SOFT } from './palette'
import { PlotLabel, Rich } from './text'
import { useWidth } from './useWidth'
import type { FigureViewProps } from './view'

// The gradient of f(x, y), drawn from above: the height of f as shading (darker is higher), its level curves, a
// point the student moves, and the gradient at that point as an arrow, at right angles to the level curve it sits
// on. The two axes share one scale, so a right angle on the page is a right angle in the plane. Everything drawn
// and every number written comes from the function's own value and gradient (lib/figures/gradient).
//
// The same function can be seen as a surface in three dimensions instead (GradientSurface): the same point, the same
// level curves and the same arrow, which stays on the (x, y) plane. Switching views changes nothing else.

const MARGIN = { top: 16, right: 18, bottom: 36, left: 48 }
/** The shading runs from the lesson's paper (lowest) to this green (highest). */
const HIGH = [126, 174, 151] as const
const LOW = [255, 250, 243] as const

/** A number for the page: a true minus sign instead of a hyphen. */
const minus = (text: string) => text.replace('-', '−')

const path = (segments: Segment[], x: Scale, y: Scale) =>
  segments.map(([x1, y1, x2, y2]) => `M${x(x1).toFixed(1)} ${y(y1).toFixed(1)}L${x(x2).toFixed(1)} ${y(y2).toFixed(1)}`).join('')

/** An arrow from (x1, y1) to (x2, y2): its shaft, and its head as a closed triangle sized to the arrow. */
function arrow(x1: number, y1: number, x2: number, y2: number, head: number): { shaft: string; head: string } {
  const length = Math.hypot(x2 - x1, y2 - y1)
  if (length < 0.5) return { shaft: '', head: '' }
  const ux = (x2 - x1) / length
  const uy = (y2 - y1) / length
  const h = Math.min(head, length * 0.6)
  const bx = x2 - ux * h
  const by = y2 - uy * h
  const f = (n: number) => n.toFixed(1)
  return {
    shaft: `M${f(x1)} ${f(y1)}L${f(bx)} ${f(by)}`,
    head: `M${f(x2)} ${f(y2)}L${f(bx - uy * h * 0.42)} ${f(by + ux * h * 0.42)}L${f(bx + uy * h * 0.42)} ${f(by - ux * h * 0.42)}Z`,
  }
}

export default function GradientField({ spec, state, onChange, expanded }: FigureViewProps<GradientSpec, GradientState>) {
  const [ref, width, measured] = useWidth<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const plot = useRef<HTMLDivElement | null>(null)
  const clip = `plot-${useId().replace(/[^a-zA-Z0-9]/g, '')}`

  const surface = useMemo(() => surfaceOf(spec.function), [spec])
  const stats = useMemo(() => surfaceStats(surface, spec.view), [surface, spec])
  const levels = useMemo(() => levelValues(stats.low, stats.high), [stats])
  const may = (control: GradientSpec['controls'][number]) => spec.controls.includes(control)

  // One scale for both axes: the plot is as wide as it can be and as tall as the view's shape makes it.
  const wide = width >= 700
  const spanX = spec.view.x[1] - spec.view.x[0]
  const spanY = spec.view.y[1] - spec.view.y[0]
  const room = (wide ? Math.min(width * 0.54, expanded ? 600 : 460) : Math.min(width, 460)) - MARGIN.left - MARGIN.right
  const unit = Math.min(room / spanX, ((expanded ? 560 : 440) - MARGIN.top - MARGIN.bottom) / spanY)
  const plotW = Math.round(spanX * unit)
  const plotH = Math.round(spanY * unit)
  const svgW = plotW + MARGIN.left + MARGIN.right
  const svgH = plotH + MARGIN.top + MARGIN.bottom
  // The surface has the column to itself whatever the shape of the view: it turns, so it needs a page near a square.
  const stageW = wide ? Math.min(Math.round(width * 0.54), expanded ? 600 : 460) : Math.min(Math.round(width), 460)
  const stageH = Math.min(Math.round(stageW * 0.96), expanded ? 560 : 440)
  const x = useMemo(() => linear(spec.view.x, [MARGIN.left, MARGIN.left + plotW]), [spec, plotW])
  const y = useMemo(() => linear(spec.view.y, [MARGIN.top + plotH, MARGIN.top]), [spec, plotH])

  // The height of f as shading, painted once for a function and a size (not on every move of the point).
  useEffect(() => {
    const el = canvas.current
    if (!el || !measured) return
    const w = Math.max(2, Math.ceil(plotW / 2))
    const h = Math.max(2, Math.ceil(plotH / 2))
    el.width = w
    el.height = h
    const context = el.getContext('2d')
    if (!context) return
    const image = context.createImageData(w, h)
    const range = stats.high - stats.low || 1
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const fx = spec.view.x[0] + ((i + 0.5) / w) * spanX
        const fy = spec.view.y[1] - ((j + 0.5) / h) * spanY
        const s = Math.min(1, Math.max(0, (surface.value(fx, fy) - stats.low) / range))
        const at = (j * w + i) * 4
        for (let c = 0; c < 3; c++) image.data[at + c] = Math.round(LOW[c] + (HIGH[c] - LOW[c]) * s)
        image.data[at + 3] = 255
      }
    context.putImageData(image, 0, 0)
  }, [surface, stats, spec, plotW, plotH, spanX, spanY, measured, state.surface])

  const curves = useMemo(
    () => (state.curves ? levels.map((level) => path(levelCurve(surface, spec.view, level, 96), x, y)).join('') : ''),
    [state.curves, levels, surface, spec, x, y],
  )

  const here = gradientAt(surface, state.x, state.y)
  const flat = here.length < Math.max(FLAT, stats.steepest * 1e-7)
  const value = surface.value(state.x, state.y)
  const through = flat ? '' : path(levelCurve(surface, spec.view, value, 96), x, y)
  // The arrow is the gradient itself, drawn in the plane's own units at a round scale.
  const scale = arrowScale(stats.steepest, spec.view)
  const px = x(state.x)
  const py = y(state.y)
  const tipX = x(state.x + scale * here.gx)
  const tipY = y(state.y + scale * here.gy)
  const main = arrow(px, py, tipX, tipY, 12)
  const ux = flat ? 0 : here.gx / here.length
  const uy = flat ? 0 : here.gy / here.length

  // The field: the same gradient at a grid of other points, drawn small.
  const field = useMemo(() => {
    if (!state.field) return { shafts: '', heads: '', dots: [] as [number, number][] }
    const across = Math.max(5, Math.min(13, Math.round(plotW / 46)))
    const cell = plotW / across
    const down = Math.max(3, Math.round(plotH / cell))
    let shafts = ''
    let heads = ''
    const dots: [number, number][] = []
    for (let i = 0; i < across; i++)
      for (let j = 0; j < down; j++) {
        const cx = MARGIN.left + (i + 0.5) * cell
        const cy = MARGIN.top + (j + 0.5) * (plotH / down)
        const g = gradientAt(surface, x.invert(cx), y.invert(cy))
        const length = (g.length / stats.steepest) * cell * 0.82
        if (length < 2.5) {
          dots.push([cx, cy])
          continue
        }
        const hx = ((g.gx / g.length) * length) / 2
        const hy = ((g.gy / g.length) * length) / 2
        const one = arrow(cx - hx, cy + hy, cx + hx, cy - hy, 5.5)
        shafts += one.shaft
        heads += one.head
      }
    return { shafts, heads, dots }
  }, [state.field, surface, stats, plotW, plotH, x, y])

  const digits = pointDecimals(spec)
  const step = pointStep(spec)
  const rangeX = pointRange(spec, 'x')
  const rangeY = pointRange(spec, 'y')
  /** Puts the point at a place of the plane, on the nearest position it can take. */
  const place = (px: number, py: number) => {
    const snap = (v: number, [low, high]: [number, number]) => Number(Math.min(high, Math.max(low, Math.round(v / step) * step)).toFixed(digits)) + 0
    onChange({ ...state, x: snap(px, rangeX), y: snap(py, rangeY) })
  }
  const moveTo = (clientX: number, clientY: number) => {
    const box = plot.current?.getBoundingClientRect()
    if (box) place(x.invert(clientX - box.left), y.invert(clientY - box.top))
  }
  const turned = state.az !== VIEW_START.az || state.el !== VIEW_START.el

  const xTicks = ticks(spec.view.x[0], spec.view.x[1], plotW < 300 ? 4 : 6)
  const yTicks = ticks(spec.view.y[0], spec.view.y[1], plotH < 300 ? 4 : 6)
  const xDecimals = decimalsOf(niceStep(spanX, plotW < 300 ? 4 : 6))
  const yDecimals = decimalsOf(niceStep(spanY, plotH < 300 ? 4 : 6))
  const levelStep = levels.length > 1 ? levels[1] - levels[0] : null
  const at = `(${num(state.x, digits)},\\, ${num(state.y, digits)})`

  return (
    <div ref={ref} className="font-sans text-[0.82rem] text-[#24231f]" style={{ visibility: measured ? undefined : 'hidden' }}>
      <div className={wide ? 'flex items-start gap-7' : ''}>
        <div className={`shrink-0 ${wide ? '' : 'mx-auto'}`} style={{ width: state.surface ? stageW : svgW }}>
          <div role="group" aria-label="How the function is seen" className="mb-2 flex flex-wrap items-center gap-1.5">
            <Pill pressed={!state.surface} onClick={() => onChange({ ...state, surface: false })} label="Seen from above, in two dimensions">
              2D map
            </Pill>
            <Pill pressed={state.surface} onClick={() => onChange({ ...state, surface: true })} label="As a surface, in three dimensions">
              3D surface
            </Pill>
            {state.surface && (
              <>
                <span className="flex-1" />
                <Pill onClick={() => onChange({ ...state, ...VIEW_START })} disabled={!turned}>
                  Reset view
                </Pill>
              </>
            )}
          </div>
          {state.surface ? (
            <GradientSurface
              spec={spec}
              state={state}
              onChange={onChange}
              onMove={place}
              surface={surface}
              stats={stats}
              levels={levels}
              scale={scale}
              flat={flat}
              width={stageW}
              height={stageH}
            />
          ) : (
            <div
              ref={plot}
              className="relative select-none"
              style={{ width: svgW, height: svgH, touchAction: may('point') ? 'none' : undefined, cursor: may('point') ? 'crosshair' : undefined }}
              onPointerDown={(e) => {
                if (!may('point') || e.button !== 0) return
                e.currentTarget.setPointerCapture(e.pointerId)
                moveTo(e.clientX, e.clientY)
              }}
              onPointerMove={(e) => {
                if (may('point') && e.currentTarget.hasPointerCapture(e.pointerId)) moveTo(e.clientX, e.clientY)
              }}
              onPointerUp={(e) => e.currentTarget.releasePointerCapture(e.pointerId)}
            >
              <canvas
                ref={canvas}
                aria-hidden="true"
                className="absolute rounded-[2px]"
                style={{ left: MARGIN.left, top: MARGIN.top, width: plotW, height: plotH }}
              />
              <svg
                width={svgW}
                height={svgH}
                className="absolute left-0 top-0 block"
                role="img"
                aria-label="The function seen from above, with the gradient at the point. Its description follows the figure."
              >
                <rect x={MARGIN.left} y={MARGIN.top} width={plotW} height={plotH} fill="none" stroke={AXIS} strokeWidth={1} />
                {xTicks.map((v) => (
                  <g key={`x${v}`}>
                    <line x1={x(v)} x2={x(v)} y1={MARGIN.top + plotH} y2={MARGIN.top + plotH + 5} stroke={AXIS} strokeWidth={1} />
                    <text x={x(v)} y={MARGIN.top + plotH + 18} textAnchor="middle" fontSize={11.5} fill={SOFT} style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {write(v, xDecimals)}
                    </text>
                  </g>
                ))}
                {yTicks.map((v) => (
                  <g key={`y${v}`}>
                    <line x1={MARGIN.left - 5} x2={MARGIN.left} y1={y(v)} y2={y(v)} stroke={AXIS} strokeWidth={1} />
                    <text x={MARGIN.left - 8} y={y(v) + 4} textAnchor="end" fontSize={11.5} fill={SOFT} style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {write(v, yDecimals)}
                    </text>
                  </g>
                ))}

                <clipPath id={clip}>
                  <rect x={MARGIN.left} y={MARGIN.top} width={plotW} height={plotH} />
                </clipPath>
                <g clipPath={`url(#${clip})`}>
                  {curves && <path d={curves} fill="none" stroke={GREEN} strokeWidth={1} opacity={0.62} />}
                  {state.field && (
                    <g>
                      <path d={field.shafts} fill="none" stroke={INK} strokeWidth={1.15} opacity={0.5} strokeLinecap="round" />
                      <path d={field.heads} fill={INK} opacity={0.5} />
                      {field.dots.map(([cx, cy]) => (
                        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={1.4} fill={INK} opacity={0.5} />
                      ))}
                    </g>
                  )}
                  {through && <path d={through} fill="none" stroke={GREEN} strokeWidth={2.25} strokeLinecap="round" />}
                  {!flat && (
                    <g>
                      {/* The tangent to the level curve at the point, and the right angle the gradient makes with it. */}
                      <line x1={px + uy * 30} y1={py + ux * 30} x2={px - uy * 30} y2={py - ux * 30} stroke={INK} strokeWidth={1.25} strokeDasharray="4 3" />
                      <path
                        d={`M${(px + ux * 9).toFixed(1)} ${(py - uy * 9).toFixed(1)}l${(-uy * 9).toFixed(1)} ${(-ux * 9).toFixed(1)}l${(-ux * 9).toFixed(1)} ${(uy * 9).toFixed(1)}`}
                        fill="none"
                        stroke={INK}
                        strokeWidth={1}
                      />
                    </g>
                  )}
                </g>
                {!flat && (
                  <g strokeLinecap="round" strokeLinejoin="round">
                    {/* A rim of paper keeps the arrow apart from what it crosses. */}
                    <path d={main.shaft} fill="none" stroke={PAPER} strokeWidth={6.5} />
                    <path d={main.head} fill={PAPER} stroke={PAPER} strokeWidth={4} />
                    <path d={main.shaft} fill="none" stroke={ORANGE} strokeWidth={2.75} />
                    <path d={main.head} fill={ORANGE} stroke={ORANGE} strokeWidth={1} />
                  </g>
                )}
                <circle cx={px} cy={py} r={7} fill={ORANGE} stroke={PAPER} strokeWidth={2.25} />
              </svg>
              <PlotLabel x={MARGIN.left + plotW / 2} y={svgH - 11} text="$x$" color={SOFT} size={12.5} bare />
              <PlotLabel x={9} y={MARGIN.top + plotH / 2} text="$y$" color={SOFT} size={12.5} bare />
              {!flat && Math.hypot(tipX - px, tipY - py) > 26 && (
                <PlotLabel
                  x={Math.min(svgW - 24, Math.max(24, tipX + ux * 16))}
                  y={Math.min(svgH - MARGIN.bottom - 8, Math.max(15, tipY - uy * 16))}
                  text="$\nabla f$"
                  size={13.5}
                />
              )}
            </div>
          )}

          <ul className="mt-1.5 space-y-1 text-[0.76rem] leading-snug text-[#6d6b62]" aria-label="What the marks mean">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="h-3 w-14 shrink-0 rounded-[2px] border border-[#cdbf9f]" style={{ background: `linear-gradient(90deg, rgb(${LOW.join(',')}), rgb(${HIGH.join(',')}))` }} />
              <span>
                Height of <Rich text="$f$" />: {minus(num(stats.low, 2))} (light) to {minus(num(stats.high, 2))} (dark)
                {state.surface ? '; fainter where the surface is seen from below' : ''}
              </span>
            </li>
            {state.curves && levelStep !== null && (
              <li className="flex items-center gap-2">
                <svg width="56" height="10" aria-hidden="true" className="shrink-0">
                  <line x1="0" x2="56" y1="5" y2="5" stroke={GREEN} strokeWidth="1" opacity="0.62" />
                </svg>
                <span>
                  Level curves (<Rich text="$f$" /> constant), every {num(levelStep, 6)}
                  {state.surface ? ', on the plane and at their heights on the surface' : ''}
                </span>
              </li>
            )}
            {!flat && (
              <li className="flex items-center gap-2">
                <svg width="56" height="10" aria-hidden="true" className="shrink-0">
                  <line x1="0" x2="56" y1="5" y2="5" stroke={GREEN} strokeWidth="2.25" />
                </svg>
                <span>{state.surface ? 'The level curve through the point, on the plane and on the surface' : 'The level curve through the point; dashed, its tangent'}</span>
              </li>
            )}
            {!flat && (
              <li className="flex items-center gap-2">
                <svg width="56" height="12" aria-hidden="true" className="shrink-0">
                  <path d={arrow(8, 6, 48, 6, 10).shaft} fill="none" stroke={ORANGE} strokeWidth="2.75" strokeLinecap="round" />
                  <path d={arrow(8, 6, 48, 6, 10).head} fill={ORANGE} />
                </svg>
                <span>
                  <Rich text="$\nabla f$" /> at the point, drawn {arrowScaleWords(scale)}
                  {state.surface && (
                    <>
                      , on the <Rich text="$(x, y)$" /> plane
                    </>
                  )}
                </span>
              </li>
            )}
            {state.surface && !flat && (
              <li className="flex items-center gap-2">
                <svg width="56" height="10" aria-hidden="true" className="shrink-0">
                  <line x1="2" x2="54" y1="5" y2="5" stroke={ORANGE} strokeWidth="1.75" strokeLinecap="round" />
                </svg>
                <span>The surface straight above the arrow</span>
              </li>
            )}
            {state.surface && state.plane && (
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-3 w-14 shrink-0 rounded-[2px] border" style={{ background: `${BLUE}33`, borderColor: `${BLUE}99` }} />
                <span>
                  The level plane at the point’s height, <Rich text={`$f = ${num(value, 3)}$`} />
                </span>
              </li>
            )}
            {state.field && (
              <li className="flex items-center gap-2">
                <svg width="56" height="12" aria-hidden="true" className="shrink-0">
                  <path d={arrow(16, 6, 40, 6, 5.5).shaft} fill="none" stroke={INK} strokeWidth="1.15" opacity="0.5" />
                  <path d={arrow(16, 6, 40, 6, 5.5).head} fill={INK} opacity="0.5" />
                </svg>
                <span>
                  <Rich text="$\nabla f$" /> at other points, on a smaller scale
                </span>
              </li>
            )}
          </ul>
        </div>

        <div className={`min-w-0 flex-1 ${wide ? '' : 'mt-3'}`}>
          <div className="space-y-1 text-[0.98rem]">
            <p>
              <Rich text={`$f(x, y) = ${surface.tex}$`} />
            </p>
            <p>
              <Rich text={`$\\nabla f(x, y) = \\left(${surface.gradientTex[0]},\\; ${surface.gradientTex[1]}\\right)$`} />
            </p>
          </div>

          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 border-t border-[#eee3d2] pt-3">
            <dt className="text-[#6d6b62]">At the point</dt>
            <dd data-readout="point">
              <Rich text={`$${at}$`} />
            </dd>
            <dt className="text-[#6d6b62]">Height</dt>
            <dd data-readout="value">
              <Rich text={`$f = ${num(value, 3)}$`} />
            </dd>
            <dt className="text-[#6d6b62]">Gradient</dt>
            <dd data-readout="gradient">
              <Rich text={`$\\nabla f = (${num(here.gx, 3)},\\, ${num(here.gy, 3)})$`} />
            </dd>
            <dt className="text-[#6d6b62]">Its length</dt>
            <dd data-readout="length">
              <Rich text={`$|\\nabla f| = ${num(here.length, 3)}$`} />
            </dd>
          </dl>

          <p className="mt-3 font-display text-[0.93rem] leading-snug" aria-live="polite" data-readout="meaning">
            {flat ? (
              <>
                Here the gradient is <Rich text="$(0, 0)$" />: a critical point. The surface is flat at it, no direction is uphill, and there is no arrow to draw.
              </>
            ) : (
              <>The arrow points the way <Rich text="$f$" /> increases fastest from the point, at right angles to the level curve through it. Its length is how steep the surface is there.</>
            )}
          </p>
          {state.surface && !flat && (
            <p className="mt-2 font-display text-[0.93rem] leading-snug" data-readout="where">
              The gradient is an arrow of the <Rich text="$(x, y)$" /> plane, drawn below the surface: it says which way to move in that plane, and has no height of its own. The thin line on the surface is what the surface does above it.
            </p>
          )}

          {may('point') && (
            <div className="mt-3">
              <p className="mb-1 text-[0.78rem] text-[#6d6b62]">
                {state.surface ? 'Move the point with these, or drag the point itself. Drag anywhere else to turn the surface.' : 'Move the point with these, or press anywhere on the picture and drag.'}
              </p>
              <Sliders>
                <Slider name="" symbol="$x$" label="x of the point" value={state.x} min={rangeX[0]} max={rangeX[1]} step={step} onChange={(v) => onChange({ ...state, x: v })} />
                <Slider name="" symbol="$y$" label="y of the point" value={state.y} min={rangeY[0]} max={rangeY[1]} step={step} onChange={(v) => onChange({ ...state, y: v })} />
              </Sliders>
            </div>
          )}

          {!may('point') && state.surface && <p className="mt-3 text-[0.78rem] text-[#6d6b62]">Drag the picture to turn the surface.</p>}

          {(may('curves') || may('field') || state.surface) && (
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
              {may('curves') && (
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={state.curves} onChange={(e) => onChange({ ...state, curves: e.currentTarget.checked })} className="size-4 accent-[#14704c]" />
                  Level curves
                </label>
              )}
              {may('field') && (
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={state.field} onChange={(e) => onChange({ ...state, field: e.currentTarget.checked })} className="size-4 accent-[#14704c]" />
                  Gradient at other points
                </label>
              )}
              {state.surface && (
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={state.plane} onChange={(e) => onChange({ ...state, plane: e.currentTarget.checked })} className="size-4 accent-[#14704c]" />
                  Level plane through the point
                </label>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
