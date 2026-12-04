'use client'

import { useCallback, useSyncExternalStore } from 'react'

// Where a figure's state lives while the lesson is open: outside the components that draw it. A section is parsed
// again every time more of it arrives, and a figure moves between its place in the lesson and the larger view; one
// small store, keyed by the figure, keeps its state through both. Nothing is kept between visits: exploring a figure
// isn't something Lyceo remembers.

const states = new Map<string, unknown>()
const listeners = new Map<string, Set<() => void>>()

function subscribe(key: string, listener: () => void) {
  const set = listeners.get(key) ?? new Set()
  listeners.set(key, set)
  set.add(listener)
  return () => {
    set.delete(listener)
    if (!set.size) listeners.delete(key)
  }
}

const notify = (key: string) => listeners.get(key)?.forEach((l) => l())

/** A short fingerprint of a specification's text: a rewritten figure starts from its own beginning. */
function fingerprint(text: string) {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export const figureKey = (sectionId: string, blockId: string, raw: string) => `${sectionId}/${blockId}/${fingerprint(raw)}`

/**
 * A figure's state, shared by everything showing that figure. `initial` must be the same object from one render to
 * the next (it is what the figure shows until the student changes something).
 */
export function useFigureState<S>(key: string, initial: S) {
  const state = useSyncExternalStore(
    useCallback((l: () => void) => subscribe(key, l), [key]),
    () => (states.has(key) ? (states.get(key) as S) : initial),
    () => initial,
  )
  const set = useCallback(
    (next: S) => {
      states.set(key, next)
      notify(key)
    },
    [key],
  )
  const reset = useCallback(() => {
    states.delete(key)
    notify(key)
  }, [key])
  return [state, set, reset] as const
}
