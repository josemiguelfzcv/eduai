import { BANNERS } from '../../lib/art'

// The pictures Learning Identity uses. Three were approved for it. The youthful Architect, cut out, and the empty
// hall of the reveal are the approved files re-encoded for the web, with nothing redrawn (the statue's edge is the
// source's own, to the pixel). The temple at the foot of the sidebar is the painting of the approved Four Families
// design, cut out of that design as it is, pixel for pixel. The colonnade, the olive canopy and the olive frond are
// pictures Lyceo already had: they stand in for the light and the leaves of the approved designs, whose own artwork
// was not delivered as separate files.
export const IDENTITY_ART = {
  /** 1024 × 1536, transparent around the figure. */
  architect: '/images/lyceo/identity/architect.webp',
  /** 1672 × 941. One fixed room: the statue is revealed in it, the room never changes. */
  hall: '/images/lyceo/identity/hall.webp',
  colonnade: BANNERS[0].src,
  /** An old olive against the sun: the leaves and the light over the section's heading. */
  canopy: BANNERS[1].src,
  frond: '/images/lyceo/tree/props/frond.webp',
  /** 255 × 385: all the approved design holds of it. Not to be swapped for a larger picture of another building. */
  temple: '/images/lyceo/identity/temple.webp',
} as const

/**
 * The temple as the sidebar needs it described. It was cut out of the approved Four Families mockup at x 0–254,
 * y 556–940 of its 1671 × 941: the painting from where its sky begins to the foot, without the three columns of the
 * mockup's own sidebar edge. Its top edge is that mockup's sidebar green. From just above the pediment down, 65% of
 * its height, is the temple and what stands before it: the list never covers that.
 */
export const SIDEBAR_TEMPLE = { src: IDENTITY_ART.temple, width: 255, height: 385, edge: '#0c331f', clear: 0.65 } as const

/**
 * Where the statue stands in the hall, as shares of the hall's picture: on the pedestal, its plinth a little
 * narrower than the pedestal's top. Measured once on the two approved pictures.
 */
export const HALL_STATUE = { left: 0.3936, top: 0.105, width: 0.2205 } as const
