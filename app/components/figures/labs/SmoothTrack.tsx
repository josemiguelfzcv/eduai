'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'

// Energy on a track: a cart released from rest on a smooth circular track, trading height for speed. The lab is a
// page of its own (public/figures/labs/energy-track.html: its drawing, its controls and its script, with no
// request to anywhere), shown here in a frame that is kept as tall as the lab is.

export const TRACK_SRC = '/figures/labs/energy-track.html'

export default function SmoothTrack({ frame }: { frame: RefObject<HTMLIFrameElement | null> }) {
  const [height, setHeight] = useState(680)
  const watch = useRef<ResizeObserver | null>(null)
  useEffect(() => () => watch.current?.disconnect(), [])
  return (
    <iframe
      title="Interactive cart on a frictionless track"
      ref={frame}
      src={TRACK_SRC}
      style={{ width: '100%', border: 0, display: 'block', height }}
      onLoad={() => {
        watch.current?.disconnect()
        const article = frame.current?.contentDocument?.querySelector('article')
        if (!article) return
        const fit = () => setHeight(Math.ceil(article.getBoundingClientRect().height) + 4)
        watch.current = new ResizeObserver(fit)
        watch.current.observe(article)
        fit()
      }}
    />
  )
}
