'use client'

// The scene: the courtyard far behind, the tree (painted layers and medallions) under the camera, the light over
// everything, and the controls. It frames whatever the student has open — the whole tree, a branch being explored,
// a skill being inspected — and leaves the camera to their hands in between.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { TREE_ART } from '../../lib/knowledge-tree/assets'
import { fitRect, toScreen, type Camera, type View } from '../../lib/knowledge-tree/camera'
import type { AcademicCourse } from '../../lib/knowledge-tree/academic'
import { foliageFor, foliageSeed } from '../../lib/knowledge-tree/foliage'
import type { Rect } from '../../lib/knowledge-tree/geometry'
import type { TreeAction, TreeUI } from '../../lib/knowledge-tree/interaction'
import { placeLabels, type LabelCandidate, type LabelSide } from '../../lib/knowledge-tree/labels'
import { focusRect, limbsTo, nodeZoom, type TreeLayout } from '../../lib/knowledge-tree/placement'
import { inGrowthOrder, type TreeStructure } from '../../lib/knowledge-tree/structure'
import type { Tally } from '../../lib/knowledge-tree/summary'
import { FrameIcon, MinusIcon, PlusIcon } from './glyphs'
import { TreeArt } from './TreeArt'
import { shorten, TreeNodes } from './TreeNodes'
import { useTreeCamera } from './useTreeCamera'

/** What covers the scene: the top bar and the page's heading above, the controls below, the inspector on the right. */
export const INSETS = { top: 196, bottom: 24, side: 28, panel: 404 }

export function TreeScene({
  course,
  structure,
  layout,
  tallies,
  ui,
  act,
  panelOpen,
  reducedMotion,
  fill = false,
  headerRect,
}: {
  course: AcademicCourse
  structure: TreeStructure
  layout: TreeLayout
  tallies: Record<string, Tally>
  ui: TreeUI
  act: (a: TreeAction) => void
  panelOpen: boolean
  reducedMotion: boolean
  /** In the gallery the scene fills its frame; on the page it reaches up behind the top bar. */
  fill?: boolean
  /** Where the heading sits on screen (scene pixels): labels keep out of it. */
  headerRect: Rect | null
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)

  const view = useMemo<View | null>(
    () =>
      size && size.width > 0
        ? {
            width: size.width,
            height: size.height,
            insets: {
              top: INSETS.top - (fill ? 64 : 0),
              bottom: INSETS.bottom,
              left: INSETS.side,
              right: panelOpen ? INSETS.panel : INSETS.side,
            },
          }
        : null,
    [size, panelOpen, fill],
  )

  const overview = useMemo(() => (view ? fitRect(layout.bounds, view, { pad: 16, maxK: 0.98 }) : null), [view, layout.bounds])
  const focusId = ui.selected ?? ui.expanded[ui.expanded.length - 1] ?? null
  const focusBranch = ui.expanded[ui.expanded.length - 1] ?? null
  const target = useMemo<Camera | null>(() => {
    if (!view || !overview) return null
    if (!focusId) return overview
    return fitRect(focusRect(layout, structure, focusId), view, { pad: 26, maxK: 1.5, minK: overview.k })
  }, [view, overview, focusId, layout, structure])

  const camera = useTreeCamera({ view, bounds: layout.bounds, overview, reducedMotion })
  const { animateTo, sceneRef, worldRef, envRef } = camera

  // The scene's size, as it is laid out (the window, the sidebar folded or not).
  useEffect(() => {
    const el = sceneRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize((s) => (s && Math.abs(s.width - width) < 1 && Math.abs(s.height - height) < 1 ? s : { width, height }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [sceneRef])


  // Frame what is open whenever it changes (or the scene's size does). The first frame is set without a glide.
  const framed = useRef<{ key: string; focus: string | null } | null>(null)
  const targetKey = target
    ? `${focusId}|${Math.round(target.x)}|${Math.round(target.y)}|${target.k.toFixed(3)}|${view?.width}|${view?.height}`
    : null
  useEffect(() => {
    if (!target || !targetKey) return
    const last = framed.current
    if (last?.key === targetKey) return
    const sameBranch = !!last && !!focusId && structure.nodes[focusId]?.parent === last.focus
    const ms = !last ? 0 : last.focus === focusId ? 0 : sameBranch || structure.nodes[last.focus ?? '']?.parent === focusId ? 420 : 640
    framed.current = { key: targetKey, focus: focusId }
    animateTo(target, ms)
  }, [targetKey, target, focusId, structure, animateTo])

  const order = useMemo(() => {
    const out: string[] = []
    const walk = (id: string) => {
      for (const c of inGrowthOrder(structure, structure.nodes[id].children)) {
        out.push(c)
        if (layout.nodes[c]?.shown) walk(c)
      }
    }
    walk(structure.root)
    return out
  }, [structure, layout])

  // Labels with room to show, decided where the camera has settled.
  const settled = camera.settled
  const labels = useMemo(() => {
    if (!settled || !view) return new Map<string, LabelSide>()
    const candidates: LabelCandidate[] = []
    const discs: { id: string; at: { x: number; y: number }; radius: number }[] = []
    for (const id of order) {
      const n = layout.nodes[id]
      if (!n?.shown) continue
      const node = structure.nodes[id]
      const inFocus = !!focusBranch && (id === focusBranch || node.parent === focusBranch)
      // While a branch is explored, only its own parts compete for room: the rest has stepped back.
      if (focusBranch && !inFocus) continue
      const at = toScreen(settled, view, n)
      const radius = (n.size * nodeZoom(settled.k)) / 2
      discs.push({ id, at, radius })
      candidates.push({
        id,
        at,
        radius,
        text: shorten(node.label, node.kind === 'leaf' ? 34 : 32),
        priority: id === ui.selected ? 100 : inFocus ? 60 - node.growth * 0.01 : node.kind === 'branch' ? 30 - node.growth * 0.01 : 10,
        check: node.kind === 'leaf' ? node.state === 'confirmed' : false,
      })
    }
    const top = fill ? 4 : 68
    const screen: Rect = {
      x: 4,
      y: top,
      width: view.width - (panelOpen ? view.insets.right : 8) - 4,
      height: view.height - 72 - top,
    }
    return placeLabels(candidates, screen, discs, headerRect ? [headerRect] : [])
  }, [settled, view, order, layout, structure, focusBranch, ui.selected, panelOpen, fill, headerRect])

  const clusters = useMemo(() => foliageFor(layout, foliageSeed(course.id)), [layout, course.id])
  const states = useMemo(() => {
    const out: Record<string, (typeof structure.nodes)[string]['state']> = {}
    for (const n of Object.values(structure.nodes)) if (n.kind === 'leaf') out[n.id] = n.state
    return out
  }, [structure])
  // The light runs along every limb that leads to something confirmed.
  const litLimbs = useMemo(() => {
    const lit = new Set<string>()
    for (const n of Object.values(structure.nodes)) {
      if (n.kind !== 'leaf' || n.state !== 'confirmed') continue
      const at = layout.nodes[n.id]?.shown ? n.id : n.parent
      if (at) for (const l of limbsTo(layout, at)) lit.add(l)
    }
    return lit
  }, [structure, layout])

  const reveal = useCallback(
    (id: string) => {
      const c = camera.current()
      const n = layout.nodes[id]
      if (!c || !view || !n) return
      const s = toScreen(c, view, n)
      const margin = 60
      const inside = s.x > view.insets.left + margin && s.x < view.width - view.insets.right - margin && s.y > view.insets.top && s.y < view.height - view.insets.bottom - margin
      if (!inside) animateTo({ ...c, x: n.x, y: n.y }, 360)
    },
    [camera, view, layout, animateTo],
  )

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const onScene = e.target === sceneRef.current
    if (e.key === '+' || e.key === '=') camera.zoomBy(1.25)
    else if (e.key === '-' || e.key === '_') camera.zoomBy(0.8)
    else if (e.key === '0') act({ type: 'reset' })
    else if (onScene && e.key === 'ArrowLeft') camera.pan(90, 0)
    else if (onScene && e.key === 'ArrowRight') camera.pan(-90, 0)
    else if (onScene && e.key === 'ArrowUp') camera.pan(0, 90)
    else if (onScene && e.key === 'ArrowDown') camera.pan(0, -90)
    else return
    e.preventDefault()
  }

  const b = layout.bounds
  const pad = 200
  const artBounds = { x: b.x - pad, y: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2 }
  const zoomRight = panelOpen ? INSETS.panel : 22

  return (
    <>
      <div
        ref={sceneRef}
        className="tok-scene"
        tabIndex={0}
        role="group"
        aria-label={`Tree of Knowledge: ${course.name}`}
        aria-describedby="tok-help"
        onKeyDown={onKeyDown}
      >
        <p id="tok-help" className="tok-sr">
          Each branch is a lecture and each medallion on it a skill. Press Enter on a branch to explore it, Escape to go
          back, plus and minus to zoom, and 0 to see the whole tree again. The list view says the same in a list.
        </p>
        <div ref={envRef} className="tok-env" data-layer="environment" data-provisional={TREE_ART.environment.provisional || undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={TREE_ART.environment.src} alt="" draggable={false} />
          <div className="tok-haze" />
        </div>
        <div ref={worldRef} className="tok-world">
          <TreeArt
            layout={layout}
            states={states}
            litLimbs={litLimbs}
            clusters={clusters}
            focusBranch={focusBranch}
            courseName={course.name}
            seed={course.id}
            bounds={artBounds}
          />
          <TreeNodes
            layout={layout}
            structure={structure}
            tallies={tallies}
            order={order}
            selected={ui.selected}
            focusBranch={focusBranch}
            expanded={ui.expanded}
            labels={labels}
            onOpen={(id) =>
              // A branch already open and selected closes again: the same button expands and collapses it.
              act(ui.selected === id && ui.expanded.includes(id) && structure.nodes[id]?.kind === 'branch' ? { type: 'collapse', id } : { type: 'open', id })
            }
            onReveal={reveal}
          />
        </div>
        <div className="tok-light" data-layer="lighting" />
        <div data-layer="particles" />
        <div data-layer="foreground" aria-hidden="true">
          <div className="tok-foreground" style={{ left: -60, bottom: -70, width: 340, height: 220, background: 'radial-gradient(ellipse at 40% 70%, rgba(52,70,38,0.85), rgba(52,70,38,0) 65%)' }} />
          <div className="tok-foreground" style={{ right: -40, bottom: -80, width: 300, height: 200, background: 'radial-gradient(ellipse at 60% 70%, rgba(60,78,44,0.8), rgba(60,78,44,0) 65%)' }} />
        </div>
      </div>
      <div className="tok-dock" style={{ right: zoomRight }} role="toolbar" aria-label="Zoom">
        <button type="button" onClick={() => camera.zoomBy(0.8)} aria-label="Zoom out">
          <MinusIcon />
        </button>
        <button type="button" onClick={() => act({ type: 'reset' })} aria-label="Reset view: the whole tree">
          <FrameIcon />
        </button>
        <button type="button" onClick={() => camera.zoomBy(1.25)} aria-label="Zoom in">
          <PlusIcon />
        </button>
      </div>
    </>
  )
}
