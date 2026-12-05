'use client'

import { useLayoutEffect, useRef } from 'react'
import type { ArchetypeId, FamilyId } from '../../lib/learning-identity/catalog'
import { BUILDER_PLATE_ART } from './art'

// What only The Builders have, as the founder approved it in the demonstration: an elevation drawn in fine gold line
// behind the family's stage and its card, glints that rise slowly at the statue's end of the stage, a plate over each
// of the family's three archetypes, and a page that fits a desktop screen without scrolling. The other families
// keep the catalogue's common look until they have artwork of their own.

/** The Builder archetypes that have a plate. */
export const hasBuilderPlate = (id: ArchetypeId): id is 'architect' | 'climber' | 'engineer' => id === 'architect' || id === 'climber' || id === 'engineer'

/** An arcade in elevation, with its construction lines: the drawing behind the Builders' stage and card. */
export function BuilderElevation() {
  return (
    <svg className="li-builder-elevation" viewBox="0 0 520 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth=".8">
        <path opacity=".45" d="M0 18H520M0 24H520M0 52H520M0 59H520M0 180H520M0 201H520M0 207H520M49 0V220M139 0V220M229 0V220M319 0V220M409 0V220M499 0V220M0 190 372 0M0 196 386 0" />
        {[0, 90, 180, 270, 360, 450].map((x) => (
          <g transform={`translate(${x} 0)`} key={x}>
            <path d="M0 200V102a45 45 0 0 1 90 0v98M5 200v-98a40 40 0 0 1 80 0v98M10 198v-96a35 35 0 0 1 70 0v96M-11 105h22v5h-22zM-8 111H8L7 193H-7zM-11 194h22v5h-22zM-14 200h28v4h-28zM-3 114v76M3 114v76" />
          </g>
        ))}
      </g>
    </svg>
  )
}

/** Where each glint starts in its part of the stage (per cent across, per cent down) and how far into its rise it begins (seconds). */
const GLINTS: [left: number, top: number, delay: number][] = [
  [5, 81, -1.4],
  [13, 57, -3.7],
  [20, 92, -4.8],
  [28, 66, -0.5],
  [42, 74, -2.2],
  [57, 95, -5.3],
  [68, 54, -1.1],
  [77, 83, -3.9],
  [85, 70, -5.7],
  [93, 90, -2.8],
]

/**
 * Soft glints at the statue's end of the Builders' stage, and nowhere else. They are decoration: hidden from a
 * screen reader, and not drawn at all for someone who asked for less motion (identity.css).
 */
export function StatueGlints() {
  return (
    <div className="li-statue-glints" aria-hidden="true">
      {GLINTS.map(([left, top, delay]) => (
        <span style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${delay}s` }} key={left} />
      ))}
    </div>
  )
}

/** A drafting grid and its circles: what the instruments of a plate are laid on. */
function PlateGround() {
  return (
    <g fill="none" stroke="#e1d5a7" strokeWidth=".6">
      <g opacity=".22">
        {[12, 44, 76, 108, 140, 172, 204, 236, 268].map((x) => (
          <path d={`M${x} 0v175`} key={x} />
        ))}
        {[10, 42, 74, 106, 138, 170].map((y) => (
          <path d={`M0 ${y}h273`} key={y} />
        ))}
      </g>
      <g opacity=".53">
        <circle cx="96" cy="89" r="60" />
        <circle cx="96" cy="89" r="35" />
        <circle cx="174" cy="91" r="84" />
        <path d="M96 0v175M0 89h273M11 167 178 5M0 154h273M7 14l132 161M103 12l145 163" />
        <ellipse cx="96" cy="163" rx="125" ry="18" />
      </g>
    </g>
  )
}

/** One of the plates' pictures, laid over the whole plate. */
function PlateArt({ asset, className }: { asset: 'climber' | 'laurels' | 'compass' | 'wheel' | 'pinion'; className?: string }) {
  return <image className={className} href={`${BUILDER_PLATE_ART}/${asset}.webp`} width="273" height="175" preserveAspectRatio="none" />
}

/**
 * The plate over a Builder archetype's tile: the Architect's compass on a laurel, the Engineer's wheel and pinion
 * on a laurel, the Climber on the rock. It stands still: nothing on a tile moves.
 */
export function BuilderPlate({ id }: { id: 'architect' | 'climber' | 'engineer' }) {
  return (
    <span className="li-builder-plate" data-plate={id} aria-hidden="true">
      <svg viewBox="0 0 273 175" preserveAspectRatio="xMidYMid slice" focusable="false">
        {id === 'climber' ? (
          <PlateArt asset="climber" />
        ) : (
          <>
            <PlateGround />
            <PlateArt asset="laurels" />
            {id === 'architect' ? (
              <>
                <path className="li-builder-arc" d="M217.4 139.4A121 121 0 0 1 215.6 164.7" />
                <PlateArt asset="compass" className="li-builder-instrument" />
              </>
            ) : (
              <>
                <PlateArt asset="wheel" className="li-builder-instrument" />
                <PlateArt asset="pinion" className="li-builder-instrument" />
              </>
            )}
          </>
        )}
      </svg>
    </span>
  )
}

/** The smallest the Builders' page is ever drawn to fit a screen: under this its small print stops being readable. */
export const SMALLEST_FIT = 0.8

/**
 * Fits the Builders' page to a desktop screen. Where the page would scroll, everything under the stage is drawn
 * a little smaller (never the stage, whose size and statue are as approved), by the largest scale at which the
 * page no longer scrolls. It is never drawn smaller than SMALLEST_FIT: on a screen too short for that, on a narrow
 * screen, and for the other families, nothing is scaled and the page scrolls as any page does.
 */
export function useBuildersFit(family: FamilyId) {
  const ref = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const page = ref.current
    const scroller = page?.closest<HTMLElement>('#lesson-scroll')
    const stage = page?.querySelector('[data-stage="family"]')
    if (family !== 'builders' || !page || !scroller || !stage || typeof ResizeObserver === 'undefined') return
    let frame = 0
    let watching = true
    const scale = (value: number) => page.style.setProperty('--li-details-scale', String(value))
    function fit() {
      page!.style.removeProperty('--li-details-scale')
      if (!window.matchMedia('(min-width: 1024px)').matches || scroller!.scrollHeight <= scroller!.clientHeight) return
      // A screen too short to hold the page at its smallest readable size: it is left at full size, and scrolls.
      scale(SMALLEST_FIT)
      if (scroller!.scrollHeight > scroller!.clientHeight) return page!.style.removeProperty('--li-details-scale')
      // Otherwise, the largest scale that fits, to within a part in a thousand.
      let fits = SMALLEST_FIT
      let tooTall = 1
      for (let i = 0; i < 8; i++) {
        const tried = (fits + tooTall) / 2
        scale(tried)
        if (scroller!.scrollHeight <= scroller!.clientHeight) fits = tried
        else tooTall = tried
      }
      scale(fits)
    }
    function again() {
      if (!watching) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    }
    fit()
    const sizes = new ResizeObserver(again)
    sizes.observe(scroller)
    sizes.observe(stage)
    void document.fonts?.ready.then(again)
    return () => {
      watching = false
      cancelAnimationFrame(frame)
      sizes.disconnect()
      page.style.removeProperty('--li-details-scale')
    }
  }, [family])
  return ref
}
