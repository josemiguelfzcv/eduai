'use client'

import { useEffect, useState } from 'react'

/**
 * How many frames this window drew in the last second, and its slowest second of the last five: for trying a
 * figure's motion on the machine in front of you while it is built. It counts the browser's own frames and touches
 * nothing it measures. For the development galleries only.
 */
export function FrameMeter({ className = '' }: { className?: string }) {
  const [seen, setSeen] = useState<{ now: number; low: number } | null>(null)
  useEffect(() => {
    let frame = 0
    let frames = 0
    let since = performance.now()
    const recent: number[] = []
    const tick = (t: number) => {
      frames++
      const elapsed = t - since
      if (elapsed >= 1000) {
        // A window that was hidden draws nothing: that pause is not a slow second.
        if (elapsed < 2500) {
          recent.push(Math.round((frames * 1000) / elapsed))
          if (recent.length > 5) recent.shift()
          const next = { now: recent[recent.length - 1], low: Math.min(...recent) }
          setSeen((was) => (was && was.now === next.now && was.low === next.low ? was : next))
        }
        frames = 0
        since = t
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <span className={`tabular-nums ${className}`} title="Frames drawn in the last second, and the slowest second of the last five. Turn a figure and watch them.">
      {seen ? `${seen.now} frames a second, ${seen.low} at the slowest lately` : 'Counting frames…'}
    </span>
  )
}
