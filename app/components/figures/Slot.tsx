'use client'

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { figureKind } from '../../lib/figures/block'
import { heldHeight, isMeasured, readMeasured, withMeasured, type Measured } from '../../lib/figures/heights'
import { FigurePlaceholder } from './Placeholder'
import { figureKey } from './store'

// The place a figure takes in a lesson, held at about the figure's own height until the figure is there. A figure's
// code is downloaded after the lesson's text (and its text may still be arriving), and a figure is three to six
// times taller than a fixed placeholder would be: without this, everything under a figure jumps down when it
// appears. Kept apart from the figures themselves: this is all a lesson downloads before it shows one.
//
// The height comes from lib/figures/heights: what this figure measured the last time it was drawn on this device (so
// coming back to a lecture holds every figure exactly), or what its kind usually measures. Once the figure says it
// is drawn the hold is let go, and the figure has whatever height it really has.

const STORE = 'lyceo.figures.heights'
let kept: Map<string, Measured> | null = null

function measured() {
  if (kept) return kept
  let stored: string | null = null
  try {
    stored = window.localStorage.getItem(STORE)
  } catch {
    // Storage is blocked: sizes are remembered while the page is open.
  }
  kept = readMeasured(stored)
  return kept
}

function keep(key: string, size: Measured) {
  if (!isMeasured(size)) return
  kept = withMeasured(measured(), key, size)
  try {
    window.localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    // Kept in memory only.
  }
}

// A layout effect measures before the browser paints; on the server there is nothing to measure.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

export const FigureSettled = createContext<(drawn: boolean) => void>(() => {})

/**
 * What a figure calls once it is on the page: with true when it is drawn, with false when it turned out it can't be
 * and a line stands for it. The place it is in lets go of the height it was holding. Outside a held place (a figure
 * drawn on its own) it does nothing.
 */
export const useFigureSettled = () => useContext(FigureSettled)

type Props = {
  sectionId: string
  blockId: string
  /** The block's text, as far as it has arrived. */
  raw: string
  /** The block isn't complete (its section is still being written): nothing can be drawn from it yet. */
  pending: boolean
  /** The figure, shown once its block is complete. It says when it is on the page (useFigureSettled). */
  children: React.ReactNode
}

export function FigureSlot({ sectionId, blockId, raw, pending, children }: Props) {
  const place = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState<number | null>(null)
  // The figure is on the page (or the line that stands for it): its place is its own from here on.
  const [settled, setSettled] = useState(false)
  const kind = figureKind(raw)
  const key = pending ? null : figureKey(sectionId, blockId, raw)

  useBeforePaint(() => {
    const el = place.current
    if (!el) return
    const measure = () => {
      const w = Math.round(el.clientWidth)
      if (w > 0) setWidth(w)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    // A new width is applied before the frame that has it is painted (the browser reports sizes just before it
    // paints): the hold depends on the width, and a frame held at the old one would move the page twice.
    const observer = new ResizeObserver(() => flushSync(measure))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const recorded = useRef(false)
  const frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const settle = useCallback(
    (drawn: boolean) => {
      setSettled(true)
      if (!drawn || recorded.current || !key) return
      recorded.current = true
      // Measured a frame after the hold is let go, when the figure has the height that is really its own. It is
      // measured as it first appears: what a student does to it afterwards isn't what the next visit will open.
      cancelAnimationFrame(frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = requestAnimationFrame(() => {
          const el = place.current
          if (!el) return
          // To the hundredth of a pixel: a height rounded up would hold the place a pixel too tall next time.
          const size: Measured = [el.clientWidth, Math.round(el.getBoundingClientRect().height * 100) / 100]
          keep(key, size)
        })
      })
    },
    [key],
  )

  // Before the width is known (the very first render, which a server may do too) a usual page column stands in for
  // it and nothing kept is looked at; the hold is set again, before anything is painted, once the place is measured.
  const hold = settled
    ? undefined
    : width === null
      ? heldHeight(kind, 784, raw)
      : heldHeight(kind, width, raw, key ? measured().get(key) : undefined)

  return (
    <div
      ref={place}
      className="lw-figure-slot"
      // How much is held, for whoever inspects the page. The kind is not put on the page: nothing of a specification is.
      data-figure-held={hold ?? undefined}
      style={hold ? { minHeight: hold } : undefined}
    >
      <FigureSettled.Provider value={settle}>{pending ? <FigurePlaceholder /> : children}</FigureSettled.Provider>
    </div>
  )
}
