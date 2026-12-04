'use client'

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { anchorAt, pinAt, scrollFor, type ReadingAnchor } from '../../lib/written-lesson'
import { HEADER } from '../shell/Shell'

// Keeps the student's exact place in the lesson, in two ways.
//
// The place that is remembered is the block at the top of the view and how far into it the view starts, not a pixel
// offset: it comes back on another visit or another device, whatever the width of the page then.
//
// The place that is held while the page is open is what the student is looking at: the first block that starts
// below the top of the view, and how far down the lesson it is. Whenever the lesson changes size (a figure arrives
// above, a formula's font loads, Ask Lyceo opens, closes or is dragged, the sidebar folds, the window is resized, a
// section is still being written), the page is scrolled by exactly what that block moved, before the frame is
// painted. So the passage being read stays where it is.
//
// Browsers that anchor scrolling themselves (Safari doesn't) would do part of this, each by its own rules, and the
// two would add up: while a lesson is open its page column is told to leave that to this file (overflow-anchor), so
// every browser does the same thing.

type Options = {
  scrollRef: React.RefObject<HTMLElement | null>
  contentRef: React.RefObject<HTMLElement | null>
  /** This device's copy of the place, for an instant restore. Null where nothing is kept (a preview). */
  storageKey: string | null
  /** The place saved on the server, used when this device has none. */
  saved: ReadingAnchor | null
  /** True once the blocks the place points to are on the page. */
  ready: boolean
  /** Called (at most every few seconds) with the place to keep on the server. */
  onSave?: (anchor: ReadingAnchor) => void
  /**
   * Called with the section at the reading line, once when the place is first put back and then whenever the view
   * moves into another section. This is where the student is reading, which is not how far the lesson has got.
   */
  onSection?: (sectionId: string) => void
}

/**
 * The reading line: just below the top bar (the page scrolls under it), so a block that has all but left the view
 * isn't the place.
 */
const LINE = HEADER + 4

// A layout effect runs before the browser paints; on the server there is nothing to place.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

type Measured = { id: string; section: string; top: number; height: number }

/** Every block of the lesson: its top in the scrolled content, and its height. */
function measure(scroll: HTMLElement, content: HTMLElement): Measured[] {
  const base = scroll.getBoundingClientRect().top - scroll.scrollTop
  return Array.from(content.querySelectorAll<HTMLElement>('[data-block]')).map((el) => {
    const rect = el.getBoundingClientRect()
    return { id: el.dataset.block!, section: el.dataset.section ?? '', top: rect.top - base, height: rect.height }
  })
}

export function useReadingPosition({ scrollRef, contentRef, storageKey, saved, ready, onSave, onSection }: Options) {
  /** The place to remember. */
  const anchor = useRef<ReadingAnchor | null>(null)
  /**
   * The place to hold: a block, and how far down the scrolled content its top is. Scrolling doesn't change that
   * number, only the lesson changing size above the block does: the difference is what to scroll by.
   */
  const pin = useRef<{ id: string; top: number } | null>(null)
  /** The page was just scrolled from here, to hold the place: the scroll that follows isn't the student moving. */
  const held = useRef(false)
  const restored = useRef(false)
  /** The student has moved to a place the server hasn't been told about yet. */
  const unsaved = useRef(false)
  const saveTimer = useRef<number | null>(null)
  const onSaveRef = useRef(onSave)
  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])
  /** The section last reported as the one being read. */
  const reading = useRef<string | null>(null)
  const onSectionRef = useRef(onSection)
  useEffect(() => {
    onSectionRef.current = onSection
  }, [onSection])

  /** Notes where the view is: the place to remember and the place to hold. Returns the place to remember. */
  const note = useCallback(() => {
    const scroll = scrollRef.current
    const content = contentRef.current
    if (!scroll || !content) return null
    const blocks = measure(scroll, content)
    const first = pinAt(scroll.scrollTop + LINE, blocks)
    pin.current = first ? { id: first.id, top: first.top } : null
    const a = anchorAt(scroll.scrollTop + LINE, blocks)
    if (a) anchor.current = a
    if (a?.section && a.section !== reading.current) {
      reading.current = a.section
      onSectionRef.current?.(a.section)
    }
    return a
  }, [scrollRef, contentRef])

  /** Puts the view back on the remembered place. False when the place isn't on the page. */
  const restore = useCallback(() => {
    const scroll = scrollRef.current
    const content = contentRef.current
    const a = anchor.current
    if (!scroll || !content || !a) return false
    const blocks = measure(scroll, content)
    // A place saved against a lesson whose blocks were numbered differently (an older lesson, a rewritten section)
    // may name a block that isn't there: the start of its section is the nearest place there is.
    const block = blocks.find((b) => b.id === a.block)
    const at = block
      ? scrollFor(a, block)
      : scrollFor(
          { ...a, offset: 0 },
          blocks.find((b) => b.id === `${a.section}-title`),
        )
    if (at === null) return false
    const top = Math.max(0, at - LINE)
    if (Math.abs(scroll.scrollTop - top) >= 1) scroll.scrollTop = top
    return true
  }, [scrollRef, contentRef])

  /**
   * Scrolls by what the held block has moved down the lesson since it was noted, so it is on screen where it was.
   * Nothing happens when nothing above it changed, however the page was scrolled in between.
   */
  const hold = useCallback(() => {
    const scroll = scrollRef.current
    const content = contentRef.current
    const kept = pin.current
    if (!scroll || !content || !kept) return
    const el = content.querySelector<HTMLElement>(`[data-block="${CSS.escape(kept.id)}"]`)
    if (!el) {
      // The block is gone (its section was rewritten): the remembered place is the next best thing.
      pin.current = null
      if (restore()) held.current = true
      note()
      return
    }
    const top = el.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop
    const moved = top - kept.top
    if (Math.abs(moved) < 0.5) return
    const before = scroll.scrollTop
    scroll.scrollTop = before + moved
    const applied = scroll.scrollTop - before
    // A browser scrolls by whole pixels: the fraction it left out is kept, so a hundred small moves (an edge being
    // dragged) don't add up to a drift. When the page couldn't scroll that far (its top or its end came up), what
    // is left over is let go: the place is where the page could put it.
    const left = moved - applied
    kept.top = Math.abs(left) < 1 ? top - left : top
    if (applied !== 0) held.current = true
  }, [scrollRef, contentRef, restore, note])

  // First, once the content is there: this device's place, or the server's. Before the page is painted, so the
  // lesson is never seen at its top first.
  useBeforePaint(() => {
    if (!ready || restored.current) return
    restored.current = true
    let local: ReadingAnchor | null = null
    if (storageKey)
      try {
        local = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null')
      } catch {}
    anchor.current = isAnchor(local) ? local : isAnchor(saved) ? saved : null
    if (anchor.current && restore()) held.current = true
    const from = anchor.current
    note()
    // The place that was saved stays the place: what the view happens to show after being put there is the same
    // passage, to within a rounding.
    if (from) anchor.current = from
  }, [ready, storageKey, saved, restore, note])

  // Follow the reading as the student scrolls.
  useEffect(() => {
    const scroll = scrollRef.current
    if (!scroll || !ready) return
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // Anything that changed size since the place was last noted is made up for first, so what is noted is where
        // the student is, not where a late figure pushed the page.
        hold()
        const own = held.current
        held.current = false
        const before = anchor.current
        if (own) {
          // The page moved to hold the place, not the student: the place to hold is noted afresh, and the place to
          // remember stays as it is.
          note()
          anchor.current = before
          return
        }
        const a = note()
        if (!a || (before && before.block === a.block && before.offset === a.offset)) return
        if (storageKey)
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(a))
          } catch {}
        unsaved.current = true
        if (saveTimer.current) window.clearTimeout(saveTimer.current)
        saveTimer.current = window.setTimeout(() => {
          unsaved.current = false
          onSaveRef.current?.(a)
        }, 2500)
      })
    }
    scroll.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroll.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [scrollRef, ready, storageKey, note, hold])

  // Hold the place whenever the lesson, or anything it sits in, changes size. The browser reports sizes after it has
  // laid the page out and before it paints, so the page is put right in the same frame.
  useEffect(() => {
    const content = contentRef.current
    const scroll = scrollRef.current
    if (!content || !scroll || !ready || typeof ResizeObserver === 'undefined') return
    // While this holds the place, the browser's own scroll anchoring is asked to stand down (see the top).
    const anchoring = scroll.style.overflowAnchor
    scroll.style.overflowAnchor = 'none'
    const observer = new ResizeObserver(hold)
    for (let el: HTMLElement | null = content; el && el !== scroll; el = el.parentElement) observer.observe(el)
    return () => {
      observer.disconnect()
      scroll.style.overflowAnchor = anchoring
    }
  }, [contentRef, scrollRef, ready, hold])

  // Save the last place when leaving, if the student moved since it was last saved: a lecture opened and left
  // where it was has nothing new to say.
  useEffect(
    () => () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current)
      if (unsaved.current && anchor.current) onSaveRef.current?.(anchor.current)
      unsaved.current = false
    },
    [],
  )

  return {
    /** Moves the view to a block (a section's start, say) and makes it the place. */
    goTo: (blockId: string, section: string) => {
      const scroll = scrollRef.current
      const content = contentRef.current
      if (!scroll || !content) return
      anchor.current = { section, block: blockId, offset: 0 }
      const block = measure(scroll, content).find((b) => b.id === blockId)
      if (block) scroll.scrollTo({ top: Math.max(0, block.top - HEADER - 24), behavior: 'smooth' })
    },
  }
}

/** Whether what was read from storage (or sent by a server) is a place: a block of a section, and how far into it. */
export function isAnchor(value: unknown): value is ReadingAnchor {
  if (!value || typeof value !== 'object') return false
  const a = value as Record<string, unknown>
  return (
    typeof a.section === 'string' &&
    typeof a.block === 'string' &&
    typeof a.offset === 'number' &&
    Number.isFinite(a.offset) &&
    a.offset >= 0 &&
    a.offset <= 1
  )
}
