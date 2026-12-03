import { BANNERS } from '../../lib/art'

// The pictures Learning Identity uses. Two were approved for it: the youthful Architect, cut out, and the empty hall
// of the reveal. Both are the approved files re-encoded for the web, with nothing redrawn (the statue's edge is the
// source's own, to the pixel). The colonnade and the olive frond are pictures Lyceo already had.
export const IDENTITY_ART = {
  /** 1024 × 1536, transparent around the figure. */
  architect: '/images/lyceo/identity/architect.webp',
  /** 1672 × 941. One fixed room: the statue is revealed in it, the room never changes. */
  hall: '/images/lyceo/identity/hall.webp',
  colonnade: BANNERS[0].src,
  frond: '/images/lyceo/tree/props/frond.webp',
} as const

/**
 * Where the statue stands in the hall, as shares of the hall's picture: on the pedestal, its plinth a little
 * narrower than the pedestal's top. Measured once on the two approved pictures.
 */
export const HALL_STATUE = { left: 0.3936, top: 0.105, width: 0.2205 } as const
