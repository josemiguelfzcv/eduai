// The emblems of the four families and the glyphs of the twelve archetypes, as line drawings on a 24-unit grid
// (stroke only, round ends). Plain path data, so the same drawing is an SVG on the page and a path on the canvas of
// the card a student can save. They are provisional: the approved artwork today is one statue, The Architect's, and
// these stand in everywhere else until each family and archetype has art of its own.

import type { ArchetypeId, FamilyId } from './catalog'

/** A family's colour: its ink, a soft wash of it for surfaces, and a deep tone for a dark stage. */
export type Tint = { ink: string; soft: string; deep: string; onDeep: string }

/** Builders: muted gold. Explorers: green. Reflectors: blue. Sprinters: terracotta. */
export const FAMILY_TINT: Record<FamilyId, Tint> = {
  builders: { ink: '#9a7422', soft: '#f6ecd2', deep: '#1b4a2a', onDeep: '#e3c675' },
  explorers: { ink: '#256645', soft: '#e3eedd', deep: '#1c4d3a', onDeep: '#a9d4b4' },
  reflectors: { ink: '#2c5682', soft: '#e2eaf2', deep: '#1f3c5c', onDeep: '#aac6e4' },
  sprinters: { ink: '#a34a22', soft: '#f6e2d6', deep: '#5c2a17', onDeep: '#f0b594' },
}

/** Temple, compass, open book, flame. */
export const FAMILY_EMBLEM: Record<FamilyId, string[]> = {
  builders: ['M3 9 12 4l9 5M4 9h16M5 9v8M9 9v8M15 9v8M19 9v8M3 20h18M4 17h16'],
  explorers: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 5.6l1.7 4.7 4.7 1.7-4.7 1.7L12 18.4l-1.7-4.7L5.6 12l4.7-1.7z'],
  reflectors: ['M3 5.5C5.5 4.5 8.5 4.5 12 6.5c3.5-2 6.5-2 9-1V19c-2.5-1-5.5-1-9 1-3.5-2-6.5-2-9-1z', 'M12 6.5V20'],
  sprinters: [
    'M12.4 2.8c.6 3 4.6 5 4.6 9.7a5.9 5.9 0 0 1-11.8 0c0-2.2 1-3.9 2.3-5.3.2 1.4.9 2.3 2 2.8-.4-3 .8-5.3 2.9-7.2z',
    'M12 18.4c-1.5 0-2.7-1.1-2.7-2.6 0-1.5 1.5-2.3 2.5-3.9 1 1.6 2.9 2.4 2.9 3.9 0 1.5-1.2 2.6-2.7 2.6z',
  ],
}

/**
 * The same emblem as a solid mark, where the approved design draws it solid (filled shapes, no stroke). Only the
 * Builders' temple has one so far; a family without one is drawn by its line emblem.
 */
export const FAMILY_EMBLEM_SOLID: Partial<Record<FamilyId, string[]>> = {
  builders: [
    'M12 2.6 22 8.1v1.1H2V8.1z',
    'M3.2 10.2h17.6v1.5H3.2z',
    'M4.4 12.6h2.5v6H4.4zM8.6 12.6h2.5v6H8.6zM12.9 12.6h2.5v6h-2.5zM17.1 12.6h2.5v6h-2.5z',
    'M3.2 19.3h17.6v1.3H3.2zM2.2 21.2h19.6v1.3H2.2z',
  ],
}

const TICK = (deg: number, from: number, to: number) => {
  const r = (deg * Math.PI) / 180
  const p = (d: number) => `${(12 + d * Math.cos(r)).toFixed(2)} ${(12 + d * Math.sin(r)).toFixed(2)}`
  return `M${p(from)}L${p(to)}`
}

export const ARCHETYPE_GLYPH: Record<ArchetypeId, string[]> = {
  // Blocks set on one another.
  architect: [
    'M12 3.5 16 5.8v4.5l-4 2.3-4-2.3V5.8zM8 5.8l4 2.3 4-2.3M12 8.1v4.5',
    'M8 10.3l4 2.3v4.5l-4 2.3-4-2.3v-4.5zM4 12.6l4 2.3 4-2.3M8 14.9v4.5',
    'M16 10.3l4 2.3v4.5l-4 2.3-4-2.3M12 12.6l4 2.3 4-2.3M16 14.9v4.5',
  ],
  // Steps going up.
  climber: ['M3.5 19.5H8V15h4.5v-4.5H17V6h3.5'],
  // A gear.
  engineer: ['M12 5.8a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4z', 'M12 9.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z', [0, 45, 90, 135, 180, 225, 270, 315].map((d) => TICK(d, 6.2, 8.7)).join('')],
  // Mountains.
  wanderer: ['M2.5 19.5 9 7.5l4 7 2.5-4 6 9z'],
  // Three points joined.
  connector: ['M6 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM18 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM18 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', 'M8.2 10.9 15.8 7.1M8.2 13.1l7.6 3.8'],
  // A star and a smaller one.
  visionary: [
    'M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5z',
    'M18.5 15.5c.2 1.4.9 2.1 2.3 2.3-1.4.2-2.1.9-2.3 2.3-.2-1.4-.9-2.1-2.3-2.3 1.4-.2 2.1-.9 2.3-2.3z',
  ],
  // A magnifying glass.
  analyst: ['M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z', 'm15 15 5.5 5.5'],
  // Two arrows that come round.
  reviewer: ['M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5'],
  // Layers.
  synthesizer: ['m12 3 9 5-9 5-9-5z', 'm3 12.5 9 5 9-5M3 16.5l9 5 9-5'],
  // A bolt.
  sprinter: ['M13.5 2.5 5 13.5h6l-1.5 8L18.5 10h-6z'],
  // A cup.
  challenger: ['M8 4h8v5a4 4 0 0 1-8 0z', 'M8 5.5H4.5v1A3.5 3.5 0 0 0 8 10M16 5.5h3.5v1A3.5 3.5 0 0 1 16 10', 'M12 13v4M9.5 17h5v3h-5zM8 20h8'],
  // A flag.
  finisher: ['M5 21V4M5 4.5h12l-2.5 4 2.5 4H5'],
}
