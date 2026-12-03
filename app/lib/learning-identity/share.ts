// What goes on the card a student can save to show their identity. It is built from the catalogue alone: this
// function is handed an archetype and nothing about the student, so a card cannot carry evidence, a course, a date,
// a figure or anyone else's identity, whatever the page around it knows.

import { ARCHETYPES, FAMILIES, type ArchetypeId } from './catalog'

export type ShareCard = {
  kicker: string
  title: string
  family: string
  quote: string
  /** Said on the card when it is an example and not a result. Null on a real one. */
  notice: string | null
  /** A name for the saved file: letters, digits, spaces and hyphens. */
  fileName: string
  /** The card in words, for someone who cannot see it. */
  description: string
}

/** The card's size in pixels: four by five, upright. */
export const SHARE_SIZE = { width: 1080, height: 1350 } as const

export function shareCard(archetype: ArchetypeId, opts: { demo: boolean }): ShareCard {
  const a = ARCHETYPES[archetype]
  const f = FAMILIES[a.family]
  const notice = opts.demo ? 'Illustrative profile · demonstration' : null
  return {
    kicker: 'LYCEO · LEARNING IDENTITY',
    title: a.name,
    family: f.name.toUpperCase(),
    quote: `“${f.quote}”`,
    notice,
    fileName: `Lyceo identity - ${a.name}${opts.demo ? ' - illustrative' : ''}.png`,
    description: `Identity card. ${a.name}, of ${f.name}. ${f.quote}${notice ? ' Marked as an illustrative profile.' : ''}`,
  }
}
