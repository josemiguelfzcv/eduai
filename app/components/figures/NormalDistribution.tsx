'use client'

import { useMemo, useRef, useState } from 'react'
import { num } from '../../lib/figures/common'
import {
  intervalDecimals,
  intervalProbability,
  intervalStep,
  normalCeiling,
  normalDistribution,
  normalPdf,
  normalVariable,
  normalWindow,
  shadesInterval,
  shownDensity,
  shownProbability,
  withinSds,
  type NormalSpec,
  type NormalState,
} from '../../lib/figures/normal'
import { decimalsOf, label as write, linear, niceStep, ticks, type Scale } from '../../lib/figures/scale'
import { AxisHandle, Pill, Slider, Sliders } from './controls'
import { AXIS, GREEN, GRID, INK, PAPER, SOFT } from './palette'
import { PlotLabel, Rich } from './text'
import { useWidth } from './useWidth'
import type { FigureViewProps } from './view'

// The normal distribution, drawn: its density curve on axes that stay still, the mean and one standard deviation
// marked on it, and the probability of an interval as the area above it. Every number comes from lib/figures/normal.

const MARGIN = { top: 30, right: 16, bottom: 50, left: 46 }

/** The curve between two values as an SVG path, sampled for the screen and always through its peak. */
function curvePath(x: Scale, y: Scale, mean: number, sd: number, from: number, to: number): string {
  if (!(to > from)) return ''
  const count = Math.max(8, Math.ceil(Math.abs(x(to) - x(from)) / 2))
  const at = new Set<number>()
  for (let i = 0; i <= count; i++) at.add(from + ((to - from) * i) / count)
  // The peak and the points around it, so a narrow curve keeps its true height whatever the width.
  for (const k of [-3, -2, -1.5, -1, -0.5, -0.25, 0, 0.25, 0.5, 1, 1.5, 2, 3]) {
    const v = mean + k * sd
    if (v > from && v < to) at.add(v)
  }
  return [...at]
    .sort((a, b) => a - b)
    .map((v, i) => `${i ? 'L' : 'M'}${x(v).toFixed(2)} ${y(normalPdf(v, mean, sd)).toFixed(2)}`)
    .join('')
}

export default function NormalDistribution({ spec, state, onChange, expanded }: FigureViewProps<NormalSpec, NormalState>) {
  const [ref, width, measured] = useWidth<HTMLDivElement>()
  const plot = useRef<HTMLDivElement | null>(null)
  const [hover, setHover] = useState<number | null>(null)

  const height = Math.round(expanded ? Math.min(460, Math.max(320, width * 0.42)) : Math.min(300, Math.max(230, width * 0.46)))
  const shown = useMemo(() => normalWindow(spec), [spec])
  const start = useMemo(() => normalDistribution.initial(spec), [spec])
  const may = (control: NormalSpec['controls'][number]) => spec.controls.includes(control)
  const { mean, sd, from, to } = state

  const ceiling = normalCeiling(spec, state)
  const x = linear([shown.from, shown.to], [MARGIN.left, width - MARGIN.right])
  const y = linear([0, ceiling], [height - MARGIN.bottom, MARGIN.top])
  const base = y(0)
  const density = (v: number) => normalPdf(v, mean, sd)
  const peak = density(mean)

  const xCount = width < 560 ? 6 : 10
  const xTicks = ticks(shown.from, shown.to, xCount)
  const xDecimals = decimalsOf(niceStep(shown.to - shown.from, xCount))
  const yTicks = ticks(0, ceiling, 4)
  const yDecimals = decimalsOf(niceStep(ceiling, 4))

  const meanDigits = Math.max(decimalsOf(spec.mean.step), decimalsOf(spec.mean.min))
  const sdDigits = Math.max(decimalsOf(spec.sd.step), decimalsOf(spec.sd.min))
  const endDigits = intervalDecimals(spec)
  const variable = normalVariable(spec)
  const axis = spec.axis ?? (/^[A-Z]$/.test(variable) ? `$${variable.toLowerCase()}$` : null)

  // The interval, as far as the plot shows it.
  const shades = shadesInterval(spec)
  const a = Math.max(shown.from, from ?? shown.from)
  const b = Math.min(shown.to, to ?? shown.to)
  const probability = shownProbability(intervalProbability(mean, sd, from, to))
  const event =
    from === null && to === null
      ? `-\\infty < ${variable} < \\infty`
      : from === null
        ? `${variable} \\le ${num(to!, endDigits)}`
        : to === null
          ? `${variable} \\ge ${num(from, endDigits)}`
          : `${num(from, endDigits)} \\le ${variable} \\le ${num(to, endDigits)}`

  const moved = mean !== start.mean || sd !== start.sd
  const step = intervalStep(spec)
  const snap = (v: number) => Number((Math.round(v / step) * step).toFixed(endDigits))
  const toValue = (clientX: number) => snap(x.invert(clientX - (plot.current?.getBoundingClientRect().left ?? 0)))

  // One standard deviation, marked from the mean to the point where the curve stops bending down and starts
  // flattening; on whichever side has room for its label.
  const right = width - MARGIN.right - x(mean + sd) >= 78 || x(mean - sd) - MARGIN.left < 78
  const sdEnd = right ? mean + sd : mean - sd
  const sdY = y(density(mean + sd))
  const inside = (px: number, pad: number) => Math.min(width - MARGIN.right - pad, Math.max(MARGIN.left + pad, px))

  const presets = may('interval') && start.from !== null && start.to !== null ? [1, 2, 3] : []

  return (
    <div ref={ref} className="font-sans">
      <div
        ref={plot}
        className="relative select-none"
        style={{ height, visibility: measured ? undefined : 'hidden' }}
        onPointerMove={(e) => {
          if (e.pointerType === 'touch' || e.buttons) return setHover(null)
          const rect = e.currentTarget.getBoundingClientRect()
          const px = e.clientX - rect.left
          const py = e.clientY - rect.top
          setHover(px >= MARGIN.left && px <= width - MARGIN.right && py >= MARGIN.top - 8 && py <= base + 6 ? x.invert(px) : null)
        }}
        onPointerLeave={() => setHover(null)}
      >
        <svg width={width} height={height} className="block" role="img" aria-label="The density curve of the normal distribution. Its description follows the figure.">
          {yTicks.map((t) => (
            <g key={t}>
              {t > 0 && <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />}
              <text x={MARGIN.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11.5} fill={SOFT} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {write(t, yDecimals)}
              </text>
            </g>
          ))}
          <text x={4} y={14} fontSize={11.5} fill={SOFT}>
            Density
          </text>

          {shades && b > a && (
            <path
              d={`M${x(a).toFixed(2)} ${base}${curvePath(x, y, mean, sd, a, b).replace(/^M/, 'L')}L${x(b).toFixed(2)} ${base}Z`}
              fill={GREEN}
              fillOpacity={0.17}
            />
          )}
          {moved && (
            <path
              d={curvePath(x, y, start.mean, start.sd, shown.from, shown.to)}
              fill="none"
              stroke={AXIS}
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />
          )}

          <line x1={MARGIN.left} x2={width - MARGIN.right} y1={base} y2={base} stroke={AXIS} strokeWidth={1} />
          {xTicks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={base} y2={base + 5} stroke={AXIS} strokeWidth={1} />
              <text x={x(t)} y={base + 21} textAnchor="middle" fontSize={11.5} fill={SOFT} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {write(t, xDecimals)}
              </text>
            </g>
          ))}

          {shades && from !== null && <line x1={x(a)} x2={x(a)} y1={base} y2={y(density(a))} stroke={GREEN} strokeWidth={1.5} />}
          {shades && to !== null && <line x1={x(b)} x2={x(b)} y1={base} y2={y(density(b))} stroke={GREEN} strokeWidth={1.5} />}

          <line x1={x(mean)} x2={x(mean)} y1={base} y2={y(peak)} stroke={INK} strokeWidth={1} strokeDasharray="3 3" opacity={0.55} />
          <path
            d={curvePath(x, y, mean, sd, shown.from, shown.to)}
            fill="none"
            stroke={GREEN}
            strokeWidth={2.25}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={`M${x(mean).toFixed(2)} ${sdY - 4}v8M${x(mean).toFixed(2)} ${sdY}H${x(sdEnd).toFixed(2)}M${x(sdEnd).toFixed(2)} ${sdY - 4}v8`}
            fill="none"
            stroke={INK}
            strokeWidth={1.25}
          />

          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={base} y2={y(density(hover))} stroke={INK} strokeWidth={1} opacity={0.35} />
              <circle cx={x(hover)} cy={y(density(hover))} r={4.5} fill={GREEN} stroke={PAPER} strokeWidth={2} />
              <text x={width - MARGIN.right} y={14} textAnchor="end" fontSize={11.5} fill={INK} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {`at ${write(hover, Math.max(2, xDecimals))}, the curve is ${shownDensity(density(hover))} high`}
              </text>
            </g>
          )}
        </svg>

        <PlotLabel x={inside(x(mean), 34)} y={y(peak) - 13} text={`$\\mu = ${num(mean, meanDigits)}$`} />
        <PlotLabel
          x={x(sdEnd) + (right ? 7 : -7)}
          y={sdY - 10}
          anchor={right ? 'start' : 'end'}
          text={`$\\sigma = ${num(sd, sdDigits)}$`}
        />
        {axis && <PlotLabel x={(MARGIN.left + width - MARGIN.right) / 2} y={height - 9} text={axis} color={SOFT} size={12.5} bare />}

        {may('interval') && from !== null && (
          <AxisHandle
            label="Start of the shaded interval"
            value={from}
            min={shown.from}
            max={to ?? shown.to}
            step={step}
            text={num(from, endDigits)}
            left={x(a)}
            top={base}
            color={GREEN}
            toValue={toValue}
            onChange={(v) => onChange({ ...state, from: v })}
          />
        )}
        {may('interval') && to !== null && (
          <AxisHandle
            label="End of the shaded interval"
            value={to}
            min={from ?? shown.from}
            max={shown.to}
            step={step}
            text={num(to, endDigits)}
            left={x(b)}
            top={base}
            color={GREEN}
            toValue={toValue}
            onChange={(v) => onChange({ ...state, to: v })}
          />
        )}
      </div>

      {/* The figure's key says, in the figure itself, which of the two things on it is a probability. */}
      <div className="mt-2 grid gap-x-8 gap-y-2 [grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))]">
        {shades && (
          <div>
            <p className="flex items-center gap-2 text-[0.8rem] text-[#6d6b62]">
              <span
                aria-hidden="true"
                className="inline-block h-3.5 w-[22px] shrink-0 rounded-[3px] border-[1.5px]"
                style={{ borderColor: GREEN, background: 'rgba(20,112,76,0.17)' }}
              />
              Probability: the shaded area
            </p>
            <p className="mt-0.5 pl-[30px] text-[1rem] text-[#24231f]" data-readout="probability">
              <Rich text={`$P(${event}) ${probability.sign} ${probability.value}$`} />
            </p>
          </div>
        )}
        <div>
          <p className="flex items-center gap-2 text-[0.8rem] text-[#6d6b62]">
            <svg width="22" height="14" aria-hidden="true" className="shrink-0">
              <line x1="1" x2="21" y1="7" y2="7" stroke={GREEN} strokeWidth="2.25" strokeLinecap="round" />
            </svg>
            Density: the height of the curve
          </p>
          <p className="mt-0.5 pl-[30px] text-[1rem] text-[#24231f]" data-readout="density">
            <Rich text={`$f(${num(mean, meanDigits)}) = ${shownDensity(peak)}$`} />
            <span className="ml-2 text-[0.8rem] text-[#6d6b62]">at its peak{peak > 1 ? ' (a density can be above 1; a probability can’t)' : ''}</span>
          </p>
        </div>
      </div>
      <p
        className="mt-1.5 flex items-center gap-2 text-[0.8rem] text-[#6d6b62]"
        style={{ visibility: moved ? undefined : 'hidden' }}
        aria-hidden={!moved}
      >
        <svg width="22" height="14" aria-hidden="true" className="shrink-0">
          <line x1="0" x2="22" y1="7" y2="7" stroke={AXIS} strokeWidth="1.5" strokeDasharray="5 4" />
        </svg>
        <Rich text={`Where it started: $\\mu = ${num(start.mean, meanDigits)}$, $\\sigma = ${num(start.sd, sdDigits)}$`} />
      </p>

      {(may('mean') || may('sd')) && (
        <div className="mt-3">
          <Sliders>
            {may('mean') && (
              <Slider name="Mean" symbol="$\mu$" value={mean} {...sliderRange(spec.mean)} onChange={(v) => onChange({ ...state, mean: v })} />
            )}
            {may('sd') && (
              <Slider
                name="Standard deviation"
                symbol="$\sigma$"
                value={sd}
                {...sliderRange(spec.sd)}
                onChange={(v) => onChange({ ...state, sd: v })}
              />
            )}
          </Sliders>
        </div>
      )}

      {presets.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[0.8rem] text-[#6d6b62]">
          <span>Shade</span>
          {presets.map((k) => {
            const ends = withinSds(spec, state, k)
            const on = !!ends && ends.from === from && ends.to === to
            return (
              <Pill
                key={k}
                onClick={() => ends && onChange({ ...state, ...ends })}
                disabled={!ends}
                pressed={on}
                label={`Shade ${k} standard deviation${k > 1 ? 's' : ''} either side of the mean`}
                title={ends ? undefined : 'The figure doesn’t reach that far with this spread'}
              >
                <Rich text={`$\\mu \\pm ${k > 1 ? k : ''}\\sigma$`} />
              </Pill>
            )
          })}
          <span>or drag the two ends along the axis.</span>
        </div>
      )}
    </div>
  )
}

const sliderRange = (r: { min: number; max: number; step: number }) => ({ min: r.min, max: r.max, step: r.step })
