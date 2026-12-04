'use client'

import { renderInline } from '../../lib/lesson-render'
import { INK, PAPER } from './palette'

// Words and math in a figure. Everything goes through the lesson's own renderer, which escapes all text and lets
// KaTeX draw only what sits between dollar signs, so nothing a specification says can become markup.

/** A line of text that may hold inline math. */
export function Rich({ text, className }: { text: string; className?: string }) {
  return <span className={className} dangerouslySetInnerHTML={{ __html: renderInline(text) }} />
}

/**
 * A label set over a plot, at a point given in the plot's own pixels. It is real text drawn by KaTeX above the SVG
 * (an SVG can't hold KaTeX's HTML): it stays sharp and selectable, and never becomes part of a picture. It sits on a
 * small patch of the paper's colour, so a line that passes behind it stops at its edge instead of crossing it.
 * Labels are hidden from screen readers, which get the whole figure in words instead (FigureFrame).
 */
export function PlotLabel({
  x,
  y,
  text,
  anchor = 'middle',
  color = INK,
  size = 13,
  bare = false,
}: {
  x: number
  y: number
  text: string
  /** Which part of the label sits at x. */
  anchor?: 'start' | 'middle' | 'end'
  color?: string
  size?: number
  /** Without the patch of paper behind it, for a label that sits where nothing is drawn. */
  bare?: boolean
}) {
  const shift = anchor === 'middle' ? '-50%' : anchor === 'end' ? '-100%' : '0'
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute whitespace-nowrap rounded-[3px] leading-none"
      style={{
        left: x,
        top: y,
        transform: `translate(${shift}, -50%)`,
        color,
        fontSize: size,
        ...(bare ? {} : { background: PAPER, padding: '2px 3px', margin: '0 -3px' }),
      }}
      dangerouslySetInnerHTML={{ __html: renderInline(text) }}
    />
  )
}
