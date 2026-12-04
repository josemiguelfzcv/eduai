'use client'

import { useState } from 'react'
import { duration, percent, type RhythmBar, type TrendPoint } from '../../lib/learning-identity/metrics'

// The two charts of Learning Identity, drawn as SVG in the manner of Lyceo's other charts: a quiet grid, forest green
// marks, the figures in a table for anyone who can't see the picture.

const GREEN = '#1f5a34'
const GRID = '#e9dfcd'
const INK = '#5b5a52'

/**
 * A chart's figures as a table, for anyone who can't see the picture. The box around it is what hides it: a table
 * takes the size of its rows whatever it is told, and hidden on its own it would still lengthen the page under it.
 */
function Figures({ caption, rows }: { caption: string; rows: { key: string; title: string; value: string }[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.title}</th>
              <td>{r.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Study time across a period: a bar a day, or a bar a week. A day without study is a short dash, not a gap. */
export function RhythmChart({ bars }: { bars: RhythmBar[] }) {
  const [active, setActive] = useState<number | null>(null)
  const W = 640
  const H = 204
  const left = 44
  const right = 12
  const top = 16
  const bottom = 34
  const most = Math.max(60, ...bars.map((b) => b.minutes))
  // Whole hours up the side: 1h steps to 4h, then wider ones.
  const step = most <= 240 ? 60 : most <= 480 ? 120 : most <= 900 ? 180 : 300
  const scale = Math.ceil(most / step) * step
  const ticks = Array.from({ length: scale / step + 1 }, (_, i) => i * step)
  const slot = (W - left - right) / Math.max(bars.length, 1)
  const width = Math.min(52, slot * 0.62)
  const y = (minutes: number) => top + (1 - minutes / scale) * (H - top - bottom)
  // Thirty bars can't each carry a date: every fifth does, and the last.
  const labelled = (i: number) => bars.length <= 10 || i % 5 === 0 || i === bars.length - 1
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`Active study time: ${bars.map((b) => `${b.title}, ${duration(b.minutes)}`).join('; ')}`}>
        <defs>
          <linearGradient id="li-bar" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#2c6b40" />
            <stop offset="1" stopColor="#1b4f2e" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth="1" />
            <text x={left - 10} y={y(t) + 4} textAnchor="end" fontSize="12.5" fill={INK}>
              {t / 60}h
            </text>
          </g>
        ))}
        {bars.map((b, i) => {
          const cx = left + slot * (i + 0.5)
          return (
            <g key={b.key}>
              {b.minutes > 0 ? (
                <rect x={cx - width / 2} y={y(b.minutes)} width={width} height={y(0) - y(b.minutes)} rx={Math.min(5, width / 3)} fill="url(#li-bar)" opacity={active === null || active === i ? 1 : 0.6} />
              ) : (
                <line x1={cx - width / 4} x2={cx + width / 4} y1={y(0) - 4} y2={y(0) - 4} stroke="#cbbfa9" strokeWidth="2.5" strokeLinecap="round" />
              )}
              {labelled(i) && (
                <text x={cx} y={H - 11} textAnchor="middle" fontSize="12.5" fill={INK}>
                  {b.label}
                </text>
              )}
              {active === i && (
                <g transform={`translate(${Math.min(Math.max(cx, left + 62), W - right - 62)} ${Math.max(y(b.minutes) - 12, 18)})`}>
                  <rect x={-62} y={-21} width={124} height={24} rx={8} fill="#f6e8c6" />
                  <text textAnchor="middle" y={-4.5} fontSize="12.5" fontWeight="600" fill="#5b3f0a">
                    {b.label}: {duration(b.minutes)}
                  </text>
                </g>
              )}
              <rect
                x={left + slot * i}
                y={0}
                width={slot}
                height={H}
                fill="transparent"
                tabIndex={0}
                role="img"
                aria-label={`${b.title}: ${duration(b.minutes)}`}
                className="outline-none"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            </g>
          )
        })}
      </svg>
      <Figures caption="Active study time" rows={bars.map((b) => ({ key: b.key, title: b.title, value: duration(b.minutes) }))} />
    </figure>
  )
}

/** First-answer accuracy week by week. A week without practice has no point: the line passes it by. */
export function AccuracyTrend({ points }: { points: TrendPoint[] }) {
  const [active, setActive] = useState<number | null>(null)
  const W = 560
  const H = 250
  const left = 46
  const right = 20
  const top = 22
  const bottom = 34
  const x = (i: number) => left + (points.length > 1 ? (i / (points.length - 1)) * (W - left - right) : (W - left - right) / 2)
  const y = (share: number) => top + (1 - share) * (H - top - bottom)
  const known = points.map((p, i) => ({ p, i })).filter((e) => e.p.accuracy !== null)
  const line = known.map((e, n) => `${n ? 'L' : 'M'} ${x(e.i)} ${y(e.p.accuracy!)}`).join(' ')
  const last = known.length ? known[known.length - 1].i : null
  const shown = active ?? last
  const band = points.length > 1 ? (W - left - right) / (points.length - 1) : W
  const say = (p: TrendPoint) => (p.accuracy === null ? 'no practice' : `${percent(p.accuracy)}, ${p.right} of ${p.questions}`)
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`First-answer accuracy, week by week: ${points.map((p) => `${p.title}, ${say(p)}`).join('; ')}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth="1" />
            <text x={left - 10} y={y(t) + 4} textAnchor="end" fontSize="12.5" fill={INK}>
              {t * 100}%
            </text>
          </g>
        ))}
        {points.map((p, i) => (
          <text key={p.key} x={x(i)} y={H - 11} textAnchor="middle" fontSize="12.5" fill={INK}>
            {p.label}
          </text>
        ))}
        {known.length > 1 && <path d={line} fill="none" stroke={GREEN} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
        {known.map(({ p, i }) => (
          <circle key={p.key} cx={x(i)} cy={y(p.accuracy!)} r={i === shown ? 5.5 : 4.5} fill={i === shown ? GREEN : '#fdf8f0'} stroke={i === shown ? '#fdf8f0' : GREEN} strokeWidth="2" />
        ))}
        {shown !== null && points[shown] && (
          <g transform={`translate(${Math.min(Math.max(x(shown), left + 70), W - right - 70)} ${Math.max(y(points[shown].accuracy ?? 0.5) - 16, 16)})`}>
            <rect x={-70} y={-22} width={140} height={24} rx={8} fill="#f6e8c6" />
            <text textAnchor="middle" y={-5.5} fontSize="12.5" fontWeight="600" fill="#5b3f0a">
              {points[shown].accuracy === null ? `${points[shown].label}: no practice` : `${percent(points[shown].accuracy!)} · ${points[shown].right} of ${points[shown].questions}`}
            </text>
          </g>
        )}
        {points.map((p, i) => (
          <rect
            key={p.key}
            x={x(i) - band / 2}
            y={0}
            width={band}
            height={H}
            fill="transparent"
            tabIndex={0}
            role="img"
            aria-label={`${p.title}: ${say(p)}`}
            className="outline-none"
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
          />
        ))}
      </svg>
      <Figures caption="First-answer accuracy, week by week" rows={points.map((p) => ({ key: p.key, title: p.title, value: say(p) }))} />
    </figure>
  )
}
