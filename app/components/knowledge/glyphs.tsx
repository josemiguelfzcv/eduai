// The small drawings the Tree of Knowledge uses: what a medallion is engraved with, and the controls' icons. A
// medallion shows what kind of part it is (a lecture, a skill, a group), never a topic it can't know.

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
