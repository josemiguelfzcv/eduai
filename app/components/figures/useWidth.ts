'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// A layout effect measures before the browser paints; on the server there is nothing to measure.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * The width of an element in pixels, kept up to date. A figure is laid out for the width it really has (the lesson
 * column narrows when Ask Lyceo opens, and widens when the sidebar folds), never drawn once and scaled: lines keep
 * their weight, handles stay large enough to grab, and labels stay readable at every width.
 *
 * Returns the element's ref, its width (`fallback` until it has been measured) and whether it has been measured: a
 * figure stays hidden until then, so it is never seen laid out for a width it doesn't have.
 */
export function useWidth<T extends HTMLElement>(fallback = 640) {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState<number | null>(null)
  useBeforePaint(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const w = Math.round(el.clientWidth)
      if (w > 0) setWidth(w)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width ?? fallback, width !== null] as const
}
