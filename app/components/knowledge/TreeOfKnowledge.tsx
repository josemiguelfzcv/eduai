'use client'

import './tree.css'

// The Tree of Knowledge: a course as an olive tree that grows with it. Lectures grow branches (Knowledge Expansion);
// skills confirmed by the student's own answers turn to gold (Knowledge Mastery). Adding material never counts as
// knowing it. Everything shown comes from the course's records (lib/knowledge-tree/); the page only arranges it.
//
// The parts, kept apart: the course's records (academic.ts), their relations (relations.ts), the hierarchy shown
// (structure.ts), its layout (placement.ts), the painting (TreeArt, TreeNodes), what is open (interaction.ts), the
// camera (useTreeCamera) and what changed since the last visit (snapshot.ts).

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import type { CourseDetail } from '../../lib/academy'
import { academicFromDetail, type AcademicCourse } from '../../lib/knowledge-tree/academic'
import type { Rect } from '../../lib/knowledge-tree/geometry'
import { initialUI, pruneUI, reduceTree, type TreeAction, type TreeUI, type TreeView } from '../../lib/knowledge-tree/interaction'
import { layoutTree } from '../../lib/knowledge-tree/placement'
import { academicRelations } from '../../lib/knowledge-tree/relations'
import { changesSince, NO_CHANGES, readSnapshot, snapshotOf, writeSnapshot, type SnapshotStore, type TreeChanges } from '../../lib/knowledge-tree/snapshot'
import { lectureStructure, type TreeStructure } from '../../lib/knowledge-tree/structure'
import { confirmedLine, tallyUnder, type Tally } from '../../lib/knowledge-tree/summary'
import { TREE_ART } from '../../lib/knowledge-tree/assets'
import { ListIcon, TreeIcon } from './glyphs'
import { TreeInspector, type TreeActions } from './TreeInspector'
import { TreeList } from './TreeList'
import { TreeScene } from './TreeScene'

export type { TreeActions } from './TreeInspector'

/** What a scene is given to show: the course as the tree reads it, what is open, and what changed since last time. */
export type TreeSceneProps = {
  course: AcademicCourse
  structure: TreeStructure
  tallies: Record<string, Tally>
  ui: TreeUI
  act: (a: TreeAction) => void
  panelOpen: boolean
  reducedMotion: boolean
  fill: boolean
  changes: TreeChanges
  /** Where the page's heading stands over the scene, in the scene's own pixels, with a little air around it. */
  headerRect?: Rect | null
}

const TALLY_DOT: Record<string, string> = {
  confirmed: 'radial-gradient(circle at 35% 30%, #fff1b8, #c9952f)',
  learning: 'radial-gradient(circle at 35% 30%, #8fd0a5, #18603f)',
  review: 'radial-gradient(circle at 35% 30%, #efe1b4, #9c8a52)',
  needs_practice: 'radial-gradient(circle at 35% 30%, #ecc9a2, #8a5a30)',
  new: 'radial-gradient(circle at 35% 30%, #ffffff, #bfb39c)',
}

function reducer(ui: TreeUI, m: { a: TreeAction; structure: TreeStructure | null }) {
  return reduceTree(ui, m.a, m.structure)
}

const motionQuery = '(prefers-reduced-motion: reduce)'
function useReducedMotion() {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(motionQuery)
      mq.addEventListener('change', notify)
      return () => mq.removeEventListener('change', notify)
    },
    () => window.matchMedia(motionQuery).matches,
    () => false,
  )
}

export function TreeOfKnowledge({
  detail,
  problem = null,
  onRetry,
  actions,
  memory,
  demo = null,
  fill = false,
  reducedMotion: forcedReduced,
  structureOf,
  Scene,
  backdrop,
  lede = 'Every lecture grows a branch. Every skill your answers confirm turns to gold.',
  how = 'Select a medallion to explore its branch.',
}: {
  detail: CourseDetail | null
  problem?: string | null
  onRetry?: () => void
  actions: TreeActions
  /** Where the last visit is remembered, to tell what really changed since. Null: nothing is remembered. */
  memory: { store: SnapshotStore | null; key: string } | null
  /** Says the data is simulated (the gallery). Never set on a real course. */
  demo?: string | null
  /** Fill the parent (the gallery) instead of the page under the top bar. */
  fill?: boolean
  reducedMotion?: boolean
  /** The hierarchy to show. By default the one the records hold: lectures as branches, skills as leaves. */
  structureOf?: (course: AcademicCourse) => TreeStructure
  /**
   * Another scene in place of the painted tree (the tree on its approved pictures). The inspector, the list view
   * and everything they say stay the same. Over such a scene the page's heading is a short summary (the course,
   * the title, how many skills are confirmed, how to go on) that the scene's styles place clear of its picture's
   * subject; the paragraph and the count of every state are in the list view.
   */
  Scene?: React.ComponentType<TreeSceneProps>
  /** What that scene shows while there is no course to show. */
  backdrop?: React.ReactNode
  /** The line under the title: what a branch stands for in the hierarchy shown. */
  lede?: string
  /** Over another scene: the short line under the count that says how to go on. */
  how?: string
}) {
  const course = useMemo(() => (detail ? academicFromDetail(detail) : null), [detail])
  const structure = useMemo(
    () => (course ? (structureOf ? structureOf(course) : lectureStructure(course, academicRelations(course))) : null),
    [course, structureOf],
  )
  const [raw, dispatch] = useReducer(reducer, initialUI)
  const ui = pruneUI(raw, structure)
  const act = useCallback((a: TreeAction) => dispatch({ a, structure }), [structure])
  const expanded = ui.expanded
  const painted = !Scene
  const layout = useMemo(
    () => (painted && structure && course ? layoutTree(structure, { expanded: new Set(expanded), seed: course.id }) : null),
    [painted, structure, course, expanded],
  )
  const tallies = useMemo(() => {
    const out: Record<string, Tally> = {}
    if (structure) for (const n of Object.values(structure.nodes)) if (n.kind !== 'leaf') out[n.id] = tallyUnder(structure, n.id)
    return out
  }, [structure])
  const systemReduced = useReducedMotion()
  const reducedMotion = forcedReduced ?? systemReduced

  // What changed since the last visit: read and replaced once per version of the course.
  const [changes, setChanges] = useState<TreeChanges>(NO_CHANGES)
  const seen = useRef<{ sig: string; changes: TreeChanges } | null>(null)
  useEffect(() => {
    if (!structure || !memory) return
    const snap = snapshotOf(structure)
    const sig = `${memory.key}|${JSON.stringify(snap)}`
    if (seen.current?.sig !== sig) {
      const prev = readSnapshot(memory.store, memory.key)
      writeSnapshot(memory.store, memory.key, snap)
      seen.current = { sig, changes: changesSince(prev, snap) }
    }
    const next = seen.current.changes
    const frame = requestAnimationFrame(() => setChanges(next))
    return () => cancelAnimationFrame(frame)
  }, [structure, memory])

  // How wide the tree is on screen, for a scene that sizes the heading's letters by it (--tok-w).
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [wide, setWide] = useState<number | null>(null)
  useEffect(() => {
    const el = rootRef.current
    if (!el || !Scene) return
    const ro = new ResizeObserver(([entry]) => setWide(Math.round(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [Scene])

  // Where the heading sits over the scene, so labels keep out from under it.
  const headRef = useRef<HTMLDivElement | null>(null)
  const [headerRect, setHeaderRect] = useState<Rect | null>(null)
  useLayoutEffect(() => {
    const el = headRef.current
    if (!el) return
    const measure = () => {
      const next = { x: el.offsetLeft - 8, y: el.offsetTop + (fill ? 0 : 64) - 6, width: el.offsetWidth + 16, height: el.offsetHeight + 12 }
      setHeaderRect((r) => (r && r.x === next.x && r.y === next.y && r.width === next.width && r.height === next.height ? r : next))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    // Over a picture the heading stands at the foot of the page: it moves with the page's height without changing size.
    if (rootRef.current) ro.observe(rootRef.current)
    return () => ro.disconnect()
  }, [fill, ui.view])

  const root = structure?.nodes[structure.root]
  const whole = root ? tallyUnder(structure!, root.id) : null
  const lectures = course?.lectures.length ?? 0
  const view: TreeView = ui.view
  const panelOpen = view === 'tree' && !!ui.selected && !!structure?.nodes[ui.selected]
  const empty = !!course && lectures === 0 && course.skills.length === 0
  const byLecture = structure?.strategy === 'lectures'
  const newParts = changes.newBranches.length + changes.newLeaves.length
  const newlyConfirmed = changes.confirmed.length + changes.kept.length
  // Over another scene's picture the heading is brief; in the list it is whole again.
  const brief = !!Scene && view === 'tree'
  // That scene fills the page, with no band above it: the heading's box in the scene's own pixels.
  const overScene = useMemo(() => (headerRect ? { ...headerRect, y: headerRect.y - (fill ? 0 : 64) } : null), [headerRect, fill])

  return (
    <div
      ref={rootRef}
      style={wide ? ({ '--tok-w': wide } as React.CSSProperties) : undefined}
      className={`tok${fill ? ' tok-fill' : ''}${Scene ? ' tok-on-plate' : ''}`}
      data-motion={reducedMotion ? 'reduced' : undefined}
      data-view={view}
      data-art={Scene ? 'plate' : TREE_ART.environment.provisional ? 'provisional' : 'final'}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && view === 'tree' && (ui.selected || ui.expanded.length)) {
          e.preventDefault()
          act({ type: 'back' })
        }
      }}
    >
      {view === 'tree' && course && structure && Scene ? (
        <Scene course={course} structure={structure} tallies={tallies} ui={ui} act={act} panelOpen={panelOpen} reducedMotion={reducedMotion} fill={fill} changes={changes} headerRect={overScene} />
      ) : view === 'tree' && course && structure && layout ? (
        <TreeScene
          course={course}
          structure={structure}
          layout={layout}
          tallies={tallies}
          ui={ui}
          act={act}
          panelOpen={panelOpen}
          reducedMotion={reducedMotion}
          fill={fill}
          headerRect={headerRect}
        />
      ) : view === 'tree' || !course ? (
        (backdrop ?? <Backdrop fill={fill} />)
      ) : null}

      {view === 'list' && course && structure && (
        <TreeList
          course={course}
          structure={structure}
          tallies={tallies}
          act={act}
          actions={actions}
          top={headerRect ? headerRect.y - (fill ? 0 : 64) + headerRect.height + 2 : 190}
        />
      )}

      <header ref={headRef} className="tok-head">
        <p className="tok-kicker">
          {course ? (
            <>
              {course.code && <b>{course.code}</b>}
              {course.code && ' · '}
              {course.name}
            </>
          ) : (
            ' '
          )}
        </p>
        <h1 className="tok-title">
          Tree of Knowledge
          {demo && <span className="tok-demo-badge">{demo}</span>}
        </h1>
        {!brief && <p className="tok-lede">{lede}</p>}
        {course && whole && (
          <p className="tok-tally" aria-live="polite">
            {whole.skills > 0 ? (
              <>
                <span>
                  {!brief && <i style={{ background: TALLY_DOT.confirmed }} />}
                  <strong>{confirmedLine(whole)}</strong>
                </span>
                {!brief &&
                  whole.parts
                    .filter((p) => p.state !== 'confirmed')
                    .map((p) => (
                      <span key={p.state}>
                        <i style={{ background: TALLY_DOT[p.state] }} />
                        {p.count} {p.label}
                      </span>
                    ))}
              </>
            ) : lectures > 0 ? (
              <span>No skills mapped yet</span>
            ) : null}
            {!brief && lectures > 0 && byLecture && <span>{lectures === 1 ? '1 lecture' : `${lectures} lectures`}</span>}
          </p>
        )}
        {brief && course && !empty && <p className="tok-how">{how}</p>}
        {!changes.firstVisit && (newParts > 0 || newlyConfirmed > 0) && (
          <p className="tok-tally">
            <span>
              Since your last visit:{' '}
              {[
                changes.newBranches.length ? `${changes.newBranches.length} new ${changes.newBranches.length === 1 ? 'branch' : 'branches'}` : null,
                changes.newLeaves.length ? `${changes.newLeaves.length} new ${changes.newLeaves.length === 1 ? 'skill' : 'skills'}` : null,
                newlyConfirmed ? `${newlyConfirmed} ${newlyConfirmed === 1 ? 'skill' : 'skills'} confirmed` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </p>
        )}
      </header>

      {problem && !detail && (
        <div className="tok-card" role="alert">
          <p className="font-display text-[1.3rem] font-semibold text-[#193d2b]">The tree couldn’t be loaded</p>
          <p className="mt-2 text-[0.92rem] text-[#45524a]">{problem}</p>
          {onRetry && (
            <button type="button" onClick={onRetry} className="mt-4 inline-flex rounded-full bg-[#1c4430] px-5 py-2.5 text-[0.88rem] font-semibold text-[#f5f0e5] hover:bg-[#245238]">
              Try again
            </button>
          )}
        </div>
      )}
      {!problem && !detail && (
        <div className="tok-card" role="status">
          <p className="tok-growing font-display text-[1.2rem] text-[#193d2b]">Opening the course</p>
        </div>
      )}
      {empty && view === 'tree' && (
        <div className="tok-card">
          <p className="font-display text-[1.4rem] font-semibold text-[#193d2b]">Your tree starts with a lecture</p>
          <p className="mt-2 text-[0.92rem] leading-relaxed text-[#45524a]">
            Add a lecture to this course. Lyceo reads it and maps its skills, and a branch grows here. Its medallions turn to
            gold as your answers confirm what you’ve learned.
          </p>
          {actions.addMaterialHref && (
            <a href={actions.addMaterialHref} className="mt-4 inline-flex rounded-full bg-[#1c4430] px-5 py-2.5 text-[0.88rem] font-semibold text-[#f5f0e5] no-underline hover:bg-[#245238]">
              Add a lecture
            </a>
          )}
        </div>
      )}

      {panelOpen && course && structure && ui.selected && (
        <TreeInspector course={course} structure={structure} tallies={tallies} selected={ui.selected} act={act} actions={actions} />
      )}

      {course && (
        <div className="tok-dock" style={{ left: 22 }} role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'tree'} onClick={() => act({ type: 'view', view: 'tree' })}>
            <TreeIcon />
            Tree
          </button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => act({ type: 'view', view: 'list' })}>
            <ListIcon />
            List
          </button>
        </div>
      )}
    </div>
  )
}

/** The courtyard alone: while the course loads, when it couldn't, and before its first lecture. */
function Backdrop({ fill }: { fill: boolean }) {
  return (
    <div className="tok-scene" style={fill ? { inset: 0 } : undefined} aria-hidden="true">
      <div className="tok-env">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={TREE_ART.environment.src} alt="" draggable={false} />
        <div className="tok-haze" />
      </div>
      <div className="tok-light" />
    </div>
  )
}
