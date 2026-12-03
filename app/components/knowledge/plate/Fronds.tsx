'use client'

// The approved hanging foliage, as things near the lens: the one part of the scene that is not a pixel of either
// picture. It does two jobs, and neither moves the trunk, the pedestal or the background.
//
//   in the close-up    two fronds hang in front of the scene, out of the way of every medallion. Each sways about
//                      the point it hangs from, on its own time, and shifts more than the picture behind it when the
//                      viewer leans: wind that is local, and a foreground nearer than the tree's own leaves.
//   between pictures   the leaves the camera passes through on its way under the canopy, and on its way back out.
//
// They are pictures moved by the styles (no canvas, no frame of script): the same with or without the living picture,
// and still with reduced motion. They take no pointer: nothing behind them is harder to press.

import { FROND } from '../../../lib/knowledge-tree/plate'

const picture = (src: string) => ({ backgroundImage: `url(${src})` }) as React.CSSProperties

/** The fronds in front of the close-up. */
export function Fronds({ on }: { on: boolean }) {
  return (
    <div className="tok-plate-fronds" data-on={on ? '' : undefined} aria-hidden="true">
      <i className="tok-plate-frond" data-at="top" style={picture(FROND.src)} />
      <i className="tok-plate-frond" data-at="left" style={picture(FROND.soft)} />
    </div>
  )
}

/** The leaves the camera passes through, once per change of picture (`n` counts the changes). */
export function Passage({ n, to }: { n: number; to: 'course' | 'close' }) {
  return (
    <div key={n} className="tok-plate-passage" data-to={to} aria-hidden="true">
      <i style={picture(FROND.soft)} />
      <i style={picture(FROND.soft)} />
      <i style={picture(FROND.soft)} />
    </div>
  )
}
