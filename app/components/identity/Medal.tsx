import { ARCHETYPES, type ArchetypeId } from '../../lib/learning-identity/catalog'
import { ARCHETYPE_GLYPH, FAMILY_TINT } from '../../lib/learning-identity/emblems'

// An archetype's medallion: one large object inside a light laurel. The approved design shows the Builders' three as
// sculpted reliefs (a plan under a compass, a mountain, a gear). These are drawings of the same three objects, made
// here as SVG: PROVISIONAL stand-ins for those reliefs, not reproductions of them. The other nine archetypes have no
// approved object yet and show their line glyph in the same frame.

const STONE = '#f7ecd6'
const SHADE = '#e3cea3'
const BRONZE = '#9a7532'
const LAUREL = '#d9bb6e'

/** One leaf, lying along +x from the origin. */
const leaf = (length: number, width: number) =>
  `M0 0C${(length * 0.28).toFixed(2)} ${(-width).toFixed(2)} ${(length * 0.74).toFixed(2)} ${(-width * 0.92).toFixed(2)} ${length} 0C${(length * 0.74).toFixed(2)} ${(width * 0.92).toFixed(2)} ${(length * 0.28).toFixed(2)} ${width} 0 0z`

/** Half of the laurel: a branch from the foot of the medal up its left side. The other half is its mirror. */
function Branch() {
  const leaves: React.ReactNode[] = []
  for (let i = 0; i < 9; i++) {
    // Clockwise from just left of the foot (bottom is 90°) to the upper left.
    const angle = 106 + i * 15.6
    const rad = (angle * Math.PI) / 180
    const grow = angle + 90
    for (const [radius, tilt, length, width] of [
      [50.5, -34, 12.5 - i * 0.35, 2.7],
      [45.5, 30, 10.5 - i * 0.3, 2.3],
    ] as const) {
      const x = 60 + radius * Math.cos(rad)
      const y = 60 + radius * Math.sin(rad)
      leaves.push(<path key={`${i}:${tilt}`} d={leaf(length, width)} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(grow + tilt).toFixed(1)})`} />)
    }
  }
  return (
    <g fill={LAUREL}>
      <path d="M59 109.5C36 106 17 86 17.5 60 18 41 29 24 45 16.5" fill="none" stroke={LAUREL} strokeWidth="1.3" strokeLinecap="round" opacity="0.8" />
      {leaves}
    </g>
  )
}

/** The Architect: a plan with a temple front drawn on it, and a compass laid across. */
function Plan() {
  return (
    <>
      <g transform="rotate(-9 60 63)">
        <path d="M33 42.5h53.5a2.5 2.5 0 0 1 2.5 2.5v39a2.5 2.5 0 0 1-2.5 2.5H33z" fill={STONE} stroke={BRONZE} strokeWidth="1.4" strokeLinejoin="round" />
        {/* the rolled edge of the sheet */}
        <path d="M33 42.5c-4.2 0-6.6 2.2-6.6 5v36.3c0 2.8 2.9 2.9 6.6 2.7z" fill={SHADE} stroke={BRONZE} strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M44 63 61 52.5 78 63z" fill="none" stroke={BRONZE} strokeWidth="1.35" strokeLinejoin="round" />
        <path d="M45.5 65.6h31M47 79.4h28M45 82h32" fill="none" stroke={BRONZE} strokeWidth="1.3" strokeLinecap="round" />
        <path d="M49.5 67.6v9.8M56.5 67.6v9.8M65.5 67.6v9.8M72.5 67.6v9.8" fill="none" stroke={BRONZE} strokeWidth="1.6" strokeLinecap="round" />
      </g>
      <g transform="rotate(22 72 34)" fill="none" strokeLinecap="round">
        <path d="M72 35 61.5 88M72 35 82.5 88" stroke="#7d5c20" strokeWidth="4" />
        <path d="M72 35 61.5 88M72 35 82.5 88" stroke="#ecd08a" strokeWidth="1.5" />
        <path d="M65.6 66.5c4.2 1.9 8.6 1.9 12.8 0" stroke="#7d5c20" strokeWidth="2.2" />
        <path d="M72 29.5v-6" stroke="#7d5c20" strokeWidth="3" />
        <circle cx="72" cy="34" r="5" fill="#ecd08a" stroke="#7d5c20" strokeWidth="1.5" />
      </g>
    </>
  )
}

/** The Climber: a summit and its two shoulders, one face in the light. */
function Summit() {
  return (
    <g strokeLinejoin="round">
      <path d="M21 88 42 53l12 15 8 20z" fill={SHADE} stroke={BRONZE} strokeWidth="1.3" />
      <path d="M99 88 83 58 71 75l-5 13z" fill={SHADE} stroke={BRONZE} strokeWidth="1.3" />
      <path d="M32 88 61 28l28 60z" fill={STONE} stroke={BRONZE} strokeWidth="1.45" />
      <path d="M61 28l28 60H65l3-25z" fill="#d6bd8b" opacity="0.9" />
      <path d="M61 28 51.8 47l5.4-2.6 4.2 5.6 3.6-5.2 5.2 2.8z" fill="#fffaf0" stroke={BRONZE} strokeWidth="1.1" />
      <path d="M32 88 61 28l28 60z" fill="none" stroke={BRONZE} strokeWidth="1.45" />
      <path d="M19 88.5h82" fill="none" stroke={BRONZE} strokeWidth="1.7" strokeLinecap="round" />
    </g>
  )
}

/** The Engineer: a gear. */
function Gear() {
  const teeth = 10
  const points: string[] = []
  for (let k = 0; k < teeth; k++) {
    const at = (deg: number, r: number) => {
      const rad = ((k * (360 / teeth) + deg - 90) * Math.PI) / 180
      return `${(60 + r * Math.cos(rad)).toFixed(2)} ${(61 + r * Math.sin(rad)).toFixed(2)}`
    }
    points.push(at(-10.5, 25.5), at(-6.5, 33), at(6.5, 33), at(10.5, 25.5))
  }
  return (
    <g strokeLinejoin="round">
      <path d={`M${points.join('L')}z`} fill={STONE} stroke={BRONZE} strokeWidth="1.45" />
      <circle cx="60" cy="61" r="16.5" fill={SHADE} stroke={BRONZE} strokeWidth="1.3" />
      <circle cx="60" cy="61" r="6.6" fill="#fffaf0" stroke={BRONZE} strokeWidth="1.3" />
      {[0, 72, 144, 216, 288].map((deg) => {
        const rad = ((deg - 90) * Math.PI) / 180
        return <circle key={deg} cx={(60 + 11.4 * Math.cos(rad)).toFixed(2)} cy={(61 + 11.4 * Math.sin(rad)).toFixed(2)} r="1.7" fill="#fffaf0" stroke={BRONZE} strokeWidth="0.9" />
      })}
    </g>
  )
}

const RELIEF: Partial<Record<ArchetypeId, () => React.ReactNode>> = { architect: Plan, climber: Summit, engineer: Gear }

/**
 * An archetype's medal, as large as it is told to be and, where it is allowed to give (`fluid`), no larger than its
 * column allows.
 */
export function Medal({ archetype, size = 76, fluid = false }: { archetype: ArchetypeId; size?: number; fluid?: boolean }) {
  const Relief = RELIEF[archetype]
  const tint = FAMILY_TINT[ARCHETYPES[archetype].family]
  return (
    <span aria-hidden="true" className="li-medal relative block shrink-0" data-fluid={fluid ? '' : undefined} data-relief={Relief ? '' : undefined} style={{ '--medal': `${size}px` } as React.CSSProperties}>
      <svg viewBox="0 0 120 120" width="100%" height="100%" className="block overflow-visible [filter:drop-shadow(0_2px_1.6px_rgba(96,64,18,0.38))]">
        <Branch />
        <g transform="translate(120 0) scale(-1 1)">
          <Branch />
        </g>
        <circle cx="60" cy="109.6" r="2.4" fill={LAUREL} />
        {Relief ? (
          // A little larger than it was drawn: the object is what the medal shows, the laurel only frames it.
          <g transform="translate(60 61) scale(1.1) translate(-60 -61)">
            <Relief />
          </g>
        ) : (
          <>
            <circle cx="60" cy="60" r="27.5" fill={STONE} stroke="#c4a660" strokeWidth="1.2" />
            <g transform="translate(40.8 40.8) scale(1.6)" fill="none" stroke={tint.ink} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              {ARCHETYPE_GLYPH[archetype].map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
          </>
        )}
      </svg>
    </span>
  )
}
