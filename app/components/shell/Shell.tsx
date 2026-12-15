'use client'

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { GlobalSidebar, SidebarRail } from './Sidebar'
import { MobileNavigation } from './MobileNavigation'
import { TopBar } from './TopBar'
import { useMedia, usePreference, usePreferenceNumber, within } from './store'
import './shell.css'

// The application shell, the same on every page inside Lyceo. On a narrow screen the same course navigation opens
// from the header in a drawer, leaving the page its full width; the desktop keeps the sidebar below.
//
//   ┌ Lyceo ──────────────┬──────────────────────────── search · Ask Lyceo · bell · you ┬──────────────────────┐
//   │ My Academy          │ breadcrumbs (inside a course)                              │ Ask Lyceo (optional) │
//   │ Study Plan          │ the page                                                   │                      │
//   │ Global Progress     │                                                            │                      │
//   │ Your Courses ▾      │                                                            │                      │
//   └─────────────────────┴────────────────────────────────────────────────────────────┴──────────────────────┘
//
// It stays mounted across pages, so the sidebar keeps its open courses and sections and the page column keeps its
// own scroll. The sidebar folds to a rail and Ask Lyceo folds away, independently; both choices are remembered.
//
// Ask Lyceo is a narrow panel beside the page (ASK): its left edge can be dragged, or moved with the arrow keys, and
// the width is remembered. Opening and closing it changes the page column's width in one step, with no slide: a
// lesson holds figures as wide as the column, and a width that eased for a third of a second would redraw each of
// them thirty times and move the text under them every time. The panel itself fades in.
//
// Two tones. My Academy's pages sit on ivory, the classic look. A lesson is read in the Learning Workspace, on a
// near-white page: the page that shows one says so while it is open (useWorkspaceTone), and the shell draws the page
// column and the band under the top bar to match. The sidebar and the top bar's controls are the same in both.

export type Tone = 'classic' | 'workspace'

type Shell = {
  /** The page column's scroll container. Its top runs under the top bar (HEADER pixels). */
  scrollRef: React.RefObject<HTMLDivElement | null>
  /** Kept for pages with a scene of their own behind the top bar; the bar is clear now, so it does nothing. */
  holdScene: () => () => void
  /** Puts Ask Lyceo (or nothing) in the right panel; learning workspaces register it while they're open. */
  setAside: (node: React.ReactNode | null) => void
  openAside: () => void
  closeAside: () => void
  asideVisible: boolean
  /** The tone the page column is drawn in. Pages don't set it directly: see useWorkspaceTone. */
  setTone: (tone: Tone) => void
}

const ShellContext = createContext<Shell | null>(null)
export const useShell = () => useContext(ShellContext)

export const SIDEBAR_OPEN = 236
/** The top bar's height. Pages scroll under it, so a page's own top starts this far down. */
export const HEADER = 54
export const SIDEBAR_RAIL = 64
/** Ask Lyceo's width in px: what it opens at, how far its edge can be dragged, and what one press of an arrow moves it. */
export const ASK = { width: 312, min: 280, max: 480, step: 16 } as const

/**
 * While the page that calls it is open, the shell draws the page column as the Learning Workspace does. It is set
 * before the page is painted, so a lesson never appears on ivory first, and it is put back when the page leaves.
 */
export function useWorkspaceTone() {
  const setTone = useShell()?.setTone
  useLayoutEffect(() => {
    if (!setTone) return
    setTone('workspace')
    return () => setTone('classic')
  }, [setTone])
}

export function AcademyShell({ children }: { children: React.ReactNode }) {
  const [sidebar, setSidebar] = usePreference('lyceo.nav.sidebar', 'open', ['open', 'rail'] as const)
  const [ask, setAsk] = usePreference('lyceo.learn.ask', 'open', ['open', 'closed'] as const)
  const [askWidth, setAskWidth] = usePreferenceNumber('lyceo.learn.ask.width', ASK.width, ASK.min, ASK.max)
  // The width while the edge is being dragged; it is kept once the drag ends.
  const [dragged, setDragged] = useState<number | null>(null)
  const asideWidth = dragged ?? askWidth
  const [aside, setAside] = useState<React.ReactNode | null>(null)
  const [tone, setTone] = useState<Tone>('classic')
  const [animate, setAnimate] = useState(false)
  const [navigation, setNavigation] = useState(false)
  const closeNavigation = useCallback(() => setNavigation(false), [])
  // Wide desktops keep Ask Lyceo beside the page; narrower laptop screens open it over the page.
  const wide = useMedia('(min-width: 1280px)')
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const holdScene = useCallback(() => () => {}, [])
  // Once the page has scrolled, the top bar sets itself on ivory so it reads over the page. A mark at the page's top
  // says when: the browser reports it leaving and coming back, so nothing of Lyceo's runs while the page scrolls.
  const top = useRef<HTMLSpanElement | null>(null)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const el = scrollRef.current
    const mark = top.current
    if (!el || !mark) return
    const watch = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting), { root: el })
    watch.observe(mark)
    return () => watch.disconnect()
  }, [])

  // No sliding on first paint: the remembered choices apply at once, transitions start after.
  useEffect(() => {
    const t = window.setTimeout(() => setAnimate(true), 80)
    return () => window.clearTimeout(t)
  }, [])

  // On narrower screens Ask Lyceo covers part of the page, so it opens only when asked, for this visit.
  const [overlay, setOverlay] = useState(false)
  const openAside = useCallback(() => (wide ? setAsk('open') : setOverlay(true)), [wide, setAsk])
  const closeAside = useCallback(() => (wide ? setAsk('closed') : setOverlay(false)), [wide, setAsk])
  const asideVisible = !!aside && (wide ? ask === 'open' : overlay)
  const asideRef = useRef<HTMLDivElement | null>(null)
  // An overlaid conversation is a dialog. Keep the lesson mounted (and its draft/scroll position intact), but
  // make it inert until the conversation closes. On desktop the side-by-side panel remains ordinary navigation.
  useEffect(() => {
    if (!asideVisible || wide) return
    const panel = asideRef.current
    if (!panel) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const controls = () => [...panel.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]')]
      .filter((el) => el.tabIndex >= 0 && !el.hasAttribute('disabled') && el.getClientRects().length > 0)
    if (!panel.contains(document.activeElement))
      (panel.querySelector<HTMLElement>('[aria-label="Close Ask Lyceo"]') ?? controls()[0] ?? panel).focus({ preventScroll: true })
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeAside()
      } else if (event.key === 'Tab') {
        const list = controls()
        const first = list[0]
        const last = list.at(-1)
        if (!first) {
          event.preventDefault()
          panel.focus()
        } else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    panel.addEventListener('keydown', keydown)
    return () => {
      panel.removeEventListener('keydown', keydown)
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [asideVisible, wide, closeAside])
  const shell = useMemo<Shell>(
    () => ({ scrollRef, holdScene, setAside, openAside, closeAside, asideVisible, setTone }),
    [holdScene, openAside, closeAside, asideVisible],
  )
  const open = sidebar === 'open'
  const motion = animate
    ? 'duration-300 ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:transition-none'
    : 'transition-none'

  return (
    <ShellContext.Provider value={shell}>
      <div
        data-student-workspace=""
        data-tone={tone}
        className={`lyceo-shell relative flex h-dvh min-w-0 flex-col overflow-hidden text-ink ${
          tone === 'workspace' ? 'bg-ws-page' : 'bg-[#f8f1e6]'
        }`}
      >
        <TopBar
          left={open ? SIDEBAR_OPEN : SIDEBAR_RAIL}
          height={HEADER}
          motion={motion}
          scrolled={scrolled}
          tone={tone}
          ask={aside ? { visible: asideVisible, toggle: () => (asideVisible ? closeAside() : openAside()) } : null}
          navigation={{ open: navigation, toggle: () => setNavigation((value) => !value), close: closeNavigation }}
          blocked={asideVisible && !wide}
        />

        <div className="relative flex min-h-0 flex-1">
          <nav
            id="app-sidebar"
            aria-label="Lyceo"
            inert={asideVisible && !wide}
            style={{ width: open ? SIDEBAR_OPEN : SIDEBAR_RAIL }}
            className={`lyceo-desktop-navigation relative z-30 shrink-0 overflow-hidden rounded-r-[30px] bg-[linear-gradient(180deg,#1a4428,#133a22_55%,#0f3320)] text-ivory shadow-[10px_0_34px_-24px_rgba(20,40,20,0.75)] transition-[width] ${motion}`}
          >
            {open ? (
              <GlobalSidebar onCollapse={() => setSidebar('rail')} />
            ) : (
              <SidebarRail onExpand={() => setSidebar('open')} />
            )}
          </nav>

          <main className="relative flex min-h-0 min-w-0 flex-1">
            <div
              ref={scrollRef}
              id="lesson-scroll"
              style={{ paddingTop: 'var(--lyceo-header-height, 54px)', scrollPaddingTop: 'var(--lyceo-header-height, 54px)' }}
              className="lyceo-page-scroll min-w-0 flex-1 overflow-y-auto overscroll-contain"
              inert={asideVisible && !wide}
            >
              <div aria-hidden="true" className="pointer-events-none relative h-0">
                <span ref={top} className="absolute left-0 h-[6px] w-px" style={{ top: -HEADER }} />
              </div>
              {children}
            </div>

            {aside && asideVisible && !wide && (
              <button
                type="button"
                aria-label="Close Ask Lyceo"
                tabIndex={-1}
                className="absolute inset-0 z-20 cursor-default bg-ink/10"
                onClick={closeAside}
              />
            )}
            {aside && asideVisible && wide && (
              <AsideEdge
                width={asideWidth}
                onDrag={setDragged}
                onSet={(next) => {
                  setDragged(null)
                  setAskWidth(next)
                }}
              />
            )}
            {aside && (
              <div
                id="ask-lyceo"
                ref={asideRef}
                role={!wide && asideVisible ? 'dialog' : undefined}
                aria-modal={!wide && asideVisible ? true : undefined}
                aria-label={!wide && asideVisible ? 'Ask Lyceo' : undefined}
                tabIndex={!wide && asideVisible ? -1 : undefined}
                // The width changes in one step (see the top of this file); only the panel's own fade is eased.
                style={{ width: asideVisible ? asideWidth : 0 }}
                className={`lyceo-ask-panel shrink-0 overflow-hidden ${wide ? 'relative' : 'absolute inset-y-0 right-0 z-30'} ${
                  asideVisible ? '' : 'pointer-events-none'
                }`}
                aria-hidden={!asideVisible}
                inert={!asideVisible}
              >
                <div className="lyceo-ask-inset h-full pb-3 pr-3" style={{ width: asideWidth, paddingTop: 'var(--lyceo-header-height, 54px)' }}>
                  <div
                    className={`h-full overflow-hidden rounded-[20px] border border-ws-rule bg-ws-panel ${
                      animate ? 'transition-opacity duration-200 motion-reduce:transition-none' : ''
                    } ${asideVisible ? 'opacity-100' : 'opacity-0'} ${
                      wide
                        ? 'shadow-[0_14px_34px_-28px_rgba(40,50,40,0.5)]'
                        : 'shadow-[0_20px_60px_-20px_rgba(30,40,30,0.45)]'
                    }`}
                  >
                    {aside}
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
        {/* Keep an open drawer mounted across rotation, including any Add Course draft inside it. */}
        {navigation && <MobileNavigation onClose={closeNavigation} />}
      </div>
    </ShellContext.Provider>
  )
}

/**
 * Ask Lyceo's left edge: a separator that can be dragged, or moved from the keyboard (the arrows by a step, Home and
 * End to the narrowest and the widest), and put back to the usual width with a double click. It sits over the edge,
 * half on the page and half on the panel, and shows only when it is pointed at, focused or held.
 *
 * While it is dragged the page follows at most once a frame, and the pointer stays with the edge even when it moves
 * faster than the page can follow (the edge captures it), so the drag never selects text or drops halfway.
 */
export function AsideEdge({ width, onDrag, onSet }: { width: number; onDrag: (width: number) => void; onSet: (width: number) => void }) {
  const drag = useRef<{ x: number; from: number; to: number } | null>(null)
  const frame = useRef(0)
  const [held, setHeld] = useState(false)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const fit = (value: number) => within(value, ASK.min, ASK.max) ?? ASK.width
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Width of Ask Lyceo"
      aria-controls="ask-lyceo"
      aria-valuemin={ASK.min}
      aria-valuemax={ASK.max}
      aria-valuenow={width}
      aria-valuetext={`${width} pixels wide`}
      tabIndex={0}
      title="Drag to resize. Double-click for the usual width."
      data-held={held ? '' : undefined}
      style={{ right: width - 6, top: HEADER + 10, bottom: 22 }}
      className="group/edge absolute z-40 w-3 cursor-col-resize touch-none outline-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        // No text selection, and no click on what lies under the edge.
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, from: width, to: width }
        setHeld(true)
        onDrag(width)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        // Dragging left makes the panel wider.
        d.to = fit(d.from + d.x - e.clientX)
        cancelAnimationFrame(frame.current)
        frame.current = requestAnimationFrame(() => drag.current && onDrag(drag.current.to))
      }}
      // The one way a drag ends: the pointer was released, or the browser took it away.
      onLostPointerCapture={() => {
        const d = drag.current
        if (!d) return
        drag.current = null
        cancelAnimationFrame(frame.current)
        setHeld(false)
        onSet(d.to)
      }}
      onDoubleClick={() => onSet(ASK.width)}
      onKeyDown={(e) => {
        const to =
          e.key === 'ArrowLeft'
            ? width + ASK.step
            : e.key === 'ArrowRight'
              ? width - ASK.step
              : e.key === 'Home'
                ? ASK.min
                : e.key === 'End'
                  ? ASK.max
                  : null
        if (to === null) return
        e.preventDefault()
        onSet(fit(to))
      }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 rounded-full bg-grove opacity-0 transition-opacity duration-150 group-hover/edge:opacity-30 group-focus-visible/edge:opacity-60 group-data-[held]/edge:opacity-60 motion-reduce:transition-none"
      />
    </div>
  )
}
