import { BANNERS } from '../../lib/art'

// The pictures Learning Identity uses. Two were approved for it: the youthful Architect, cut out, and the empty hall
// of the reveal. Both are the approved files re-encoded for the web, with nothing redrawn (the statue's edge is the
// source's own, to the pixel). The colonnade, the olive canopy, the olive frond and the temple on its hill are pictures
// Lyceo already had: they stand in for the light, the leaves and the sidebar's temple of the approved designs, whose
// own artwork was not delivered as separate files.
export const IDENTITY_ART = {
  /** 1024 × 1536, transparent around the figure. */
  architect: '/images/lyceo/identity/architect.webp',
  /** 1672 × 941. One fixed room: the statue is revealed in it, the room never changes. */
  hall: '/images/lyceo/identity/hall.webp',
  colonnade: BANNERS[0].src,
  /** An old olive against the sun: the leaves and the light over the section's heading. */
  canopy: BANNERS[1].src,
  frond: '/images/lyceo/tree/props/frond.webp',
  /** 240 × 169, small: the temple at the foot of the sidebar until its own painting is delivered. */
  temple: '/images/lyceo/derived/temple-hill.webp',
} as const

/**
 * Where the statue stands in the hall, as shares of the hall's picture: on the pedestal, its plinth a little
 * narrower than the pedestal's top. Measured once on the two approved pictures.
 */
export const HALL_STATUE = { left: 0.3936, top: 0.105, width: 0.2205 } as const
