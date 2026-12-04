// The small drawings the Tree of Knowledge uses: what a medallion is engraved with, and the controls' icons. A
// medallion shows what kind of part it is (a lecture, a skill, an area, a concept, a group), never a topic it can't
// know. The pictograms at the end are the exception that proves it: one is shown only where whoever made the
// hierarchy named it for that part (today, the hand-written synthetic outline of the development gallery).

type P = { size?: number; className?: string }

/** A lecture: an open book. */
export function BookGlyph({ size = 26, className }: P) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden="true">
      <path d="M16 9.2c-2.6-1.8-6.2-2.5-10.4-2.1v15.6c4.2-.4 7.8.3 10.4 2.1 2.6-1.8 6.2-2.5 10.4-2.1V7.1C22.2 6.7 18.6 7.4 16 9.2Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16 9.4v15.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.6 11.2c1.9 0 3.6.4 5 1.1M8.6 14.6c1.9 0 3.6.4 5 1.1M23.4 11.2c-1.9 0-3.6.4-5 1.1M23.4 14.6c-1.9 0-3.6.4-5 1.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity=".75" />
    </svg>
  )
}

/** A skill: an olive sprig. */
export function SprigGlyph({ size = 22, className }: P) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden="true">
      <path d="M9 25c3.4-4.6 7.4-9.6 14-16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M13.6 19.4c-3.6.2-5.9-1.3-6.8-4.2 3.2-.5 5.6.8 6.8 4.2Z" fill="currentColor" />
      <path d="M17.6 14.8c-.4-3.6 1-6 3.8-7.1.7 3.2-.5 5.7-3.8 7.1Z" fill="currentColor" />
      <path d="M19.4 16.6c3.4-1.3 6.1-.5 7.6 2.1-3 1.1-5.6.4-7.6-2.1Z" fill="currentColor" opacity=".9" />
      <ellipse cx="11.2" cy="23.4" rx="2.2" ry="2.8" transform="rotate(-35 11.2 23.4)" fill="currentColor" opacity=".85" />
    </svg>
  )
}

/** A group the structure made (ideas no lecture teaches): a small constellation. */
export function GroupGlyph({ size = 24, className }: P) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden="true">
      <path d="M9 21.5 15.5 10l7.5 7.5M15.5 10l-1 13" fill="none" stroke="currentColor" strokeWidth="1.4" opacity=".7" />
      <circle cx="9" cy="21.5" r="3" fill="currentColor" />
      <circle cx="15.5" cy="10" r="3" fill="currentColor" />
      <circle cx="23" cy="17.5" r="3" fill="currentColor" />
      <circle cx="14.5" cy="23" r="2.4" fill="currentColor" />
    </svg>
  )
}

/** An area of a course: the front of a small temple. */
export function TempleGlyph({ size = 24, className }: P) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden="true">
      <path d="M5.5 12.5 16 6l10.5 6.5Z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
      <path d="M9 15v8M16 15v8M23 15v8" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M5.5 26h21" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  )
}

/** A concept: one olive leaf. */
export function LeafGlyph({ size = 24, className }: P) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden="true">
      <path d="M7.5 24.5c-.6-9.6 5.4-16.2 17-17 .6 9.6-5.4 16.2-17 17Z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
      <path d="M7.5 24.5 18 14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/**
 * Pictograms a hierarchy's author may name for a part (TreeNode.icon). A key that isn't here shows the part's kind
 * instead, so an unknown name never leaves a medallion blank.
 */
export const PICTOGRAMS: Record<string, React.ReactNode> = {
  // A wave over its axis.
  wave: (
    <>
      <path d="M5 16h22" {...line} opacity=".45" />
      <path d="M5 16c2.2-8 4.4-8 7.3 0s5.2 8 7.4 0 4.4-8 7.3 0" {...line} />
    </>
  ),
  // A response that rises and settles.
  curve: (
    <>
      <path d="M7 6v19h19" {...line} opacity=".6" />
      <path d="M7 25c3.5-12.5 7.5-14.5 18.5-14.5" {...line} />
    </>
  ),
  bars: (
    <>
      <path d="M6 25.5h20" {...line} />
      <path d="M10 25v-6M14.7 25V12.5M19.3 25v-9.5M24 25V8.5" {...line} strokeWidth={2.2} />
    </>
  ),
  // A loop that feeds back.
  loop: (
    <>
      <path d="M24.5 17.2a8.6 8.6 0 1 1-3.4-7.6" {...line} />
      <path d="M21.8 5v5h5" {...line} />
    </>
  ),
  // Axes with two marked points.
  poles: (
    <>
      <path d="M16 5.5v21M5.5 16h21" {...line} opacity=".55" />
      <path d="M8.6 8.6l3.8 3.8m0-3.8-3.8 3.8M8.6 19.6l3.8 3.8m0-3.8-3.8 3.8" {...line} />
    </>
  ),
  // Two blocks, one feeding the next.
  block: (
    <>
      <path d="M5 12h8v8H5ZM19 12h8v8h-8Z" {...line} />
      <path d="M13 16h6m-2.3-2.3L19 16l-2.3 2.3" {...line} />
    </>
  ),
  grid: (
    <>
      <path d="M7.5 7.5h17v17h-17Z" {...line} />
      <path d="M16 7.5v17M7.5 16h17" {...line} opacity=".7" />
    </>
  ),
  // A balance.
  scale: (
    <>
      <path d="M16 6.5v19M10.5 25.5h11M8 10.5h16" {...line} />
      <path d="M8 10.5 4.8 18h6.4ZM24 10.5 20.8 18h6.4Z" {...line} strokeWidth={1.6} />
    </>
  ),
  // The five drawings approved with the tree's overview (2026-12-04), for the five areas of the synthetic course:
  // each as it was delivered, on its own grid of 24 (see `approved`).
  // A block diagram: one block over two.
  modeling: approved(
    <>
      <path d="M12 9v4.4M4 17v-3.6h16V17" />
      <rect x="8.6" y="2" width="6.8" height="6.8" rx=".45" />
      <rect x=".8" y="17" width="6.5" height="5.8" rx=".45" />
      <rect x="16.7" y="17" width="6.5" height="5.8" rx=".45" />
    </>,
  ),
  // A response that rises to its level, on its axes.
  'time-response': approved(<path d="M2.5 2.5v19h19M5 17.2c2.6 0 4-4.2 6.3-7.7s4.3-4.6 10.7-4.6" />),
  // A balance on its stand.
  stability: approved(
    <>
      <path d="M12 3v17m-4 1h8M2 7l10-1 10 1M5 8l-3.3 7.5h6.6ZM19 8l-3.3 7.5h6.6Z" />
      <circle cx="12" cy="4.8" r="1.1" />
    </>,
  ),
  // A wave that dies down.
  'frequency-methods': approved(<path d="M1 15c1.8 0 2.4-12 5.8-12s4.1 17 7.4 17c2.7 0 3.4-12.1 5.9-12.1 2 0 2.5 6.4 3.4 7.5" />),
  // Three sliders, each set.
  'control-design': approved(
    <>
      <path d="M2 5h5m4 0h11M2 12h12m4 0h4M2 19h7m4 0h9" />
      <circle cx="9" cy="5" r="1.9" />
      <circle cx="16" cy="12" r="1.9" />
      <circle cx="11" cy="19" r="1.9" />
    </>,
  ),
}

/**
 * A drawing delivered on a grid of 24 with a line of 1.35, set in this file's grid of 32: on a limb's medallion
 * (where the 32 take 48 of the medallion's 96 units) it comes out exactly as its file had it, twice its own size.
 */
function approved(drawing: React.ReactNode) {
  return (
    <g transform="scale(1.33333)" fill="none" stroke="currentColor" strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round">
      {drawing}
    </g>
  )
}

export function Pictogram({ name, size = 24, className }: P & { name: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden="true">
      {PICTOGRAMS[name]}
    </svg>
  )
}

export function CheckGlyph({ size = 12, className }: P) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} className={className} aria-hidden="true">
      <path d="M3.2 8.6 6.5 11.8 12.8 4.6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function ReviewGlyph({ size = 12, className }: P) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} className={className} aria-hidden="true">
      <path d="M12.6 6.2A5 5 0 1 0 13 9.8" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M13.2 2.8v3.6H9.6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function TreeIcon({ size = 18 }: P) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 21v-6.5M12 14.5 8.6 11.6M12 14.5l3.2-2.4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M12 3.2c-3.3 0-5.6 2.1-5.6 4.6 0 .5.1 1 .3 1.4A3.4 3.4 0 0 0 7.6 16h8.8a3.4 3.4 0 0 0 .9-6.8c.2-.4.3-.9.3-1.4 0-2.5-2.3-4.6-5.6-4.6Z" fill="currentColor" opacity=".9" />
      <path d="M8 21h8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  )
}

export function ListIcon({ size = 18 }: P) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M9 6.5h11M9 12h11M9 17.5h11" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="4.6" cy="6.5" r="1.4" fill="currentColor" />
      <circle cx="4.6" cy="12" r="1.4" fill="currentColor" />
      <circle cx="4.6" cy="17.5" r="1.4" fill="currentColor" />
    </svg>
  )
}

export function PlusIcon({ size = 18 }: P) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function MinusIcon({ size = 18 }: P) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

/** Reset view: the whole tree in frame. */
export function FrameIcon({ size = 18 }: P) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="12" cy="12" r="2.4" fill="currentColor" />
    </svg>
  )
}

export function ChevronLeft({ size = 14 }: P) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
      <path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function PlayIcon({ size = 14 }: P) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
      <path d="M5 3.4v9.2a.6.6 0 0 0 .9.5l7.2-4.6a.6.6 0 0 0 0-1L5.9 2.9a.6.6 0 0 0-.9.5Z" fill="currentColor" />
    </svg>
  )
}
