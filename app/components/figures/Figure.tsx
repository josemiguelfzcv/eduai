'use client'

import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { readLab } from '../../lib/figures/labs'
import { figureDef, readFigure, type FigureSpec, type FigureType } from '../../lib/figures/registry'
import type { FigureCommon } from '../../lib/figures/types'
import { FigureBoundary } from './FigureBoundary'
import { FigureFrame } from './FigureFrame'
import Lab from './labs/Lab'
import { FigureUnavailable } from './Placeholder'
import { useFigureSettled } from './Slot'
import { figureKey, useFigureState } from './store'
import type { FigureViewProps } from './view'

// A figure in a lesson, from the text of its block to the drawing. This file and everything it needs (the checks, the
// frame, each kind's numbers) is downloaded only by a lesson that has a figure, and each kind's drawing only by a
// lesson that shows that kind. Nothing a specification says picks what runs: its type is looked up in a fixed list.

type AnyView = ComponentType<FigureViewProps<FigureCommon, unknown>>
const view = <Spec, State>(load: () => Promise<{ default: ComponentType<FigureViewProps<Spec, State>> }>) =>
  lazy(load as unknown as () => Promise<{ default: AnyView }>)

const VIEWS: Record<FigureType, ReturnType<typeof view>> = {
  normal_distribution: view(() => import('./NormalDistribution')),
  atlas_3d: view(() => import('./Atlas3d')),
  bst_search: view(() => import('./BstSearch')),
  gradient_field: view(() => import('./GradientField')),
}

/** Asks Lyceo about a passage of a section; a figure passes itself as it stands, in words. */
type Ask = (context: { sectionId: string; quote?: string }) => void

type Props = {
  sectionId: string
  blockId: string
  /** The block's text, as written. */
  raw: string
  onAsk?: Ask
}

/** A figure block drawn: one of the labs if it names one, otherwise a figure of the kind its specification names. */
function Figure(props: Props) {
  const lab = useMemo(() => readLab(props.raw), [props.raw])
  return lab ? <Lab key={lab.id} id={lab.id} note={lab.course} sectionId={props.sectionId} onAsk={props.onAsk} /> : <Specified {...props} />
}

function Specified({ sectionId, blockId, raw, onAsk }: Props) {
  const read = useMemo(() => readFigure(raw), [raw])
  // The lesson holds the figure's place until it is told the figure is on the page, drawn or not (Slot).
  const settled = useFigureSettled()
  useEffect(() => {
    if (read.ok) return
    console.warn('figure_invalid', { section: sectionId, block: blockId, problem: read.problem, message: read.message })
    settled(false)
  }, [read, sectionId, blockId, settled])
  if (!read.ok) return <FigureUnavailable />
  return (
    <FigureBoundary key={raw} type={read.spec.type}>
      <Drawn sectionId={sectionId} storeKey={figureKey(sectionId, blockId, raw)} spec={read.spec} onAsk={onAsk} />
    </FigureBoundary>
  )
}

export default memo(Figure)

/** Says the drawing is on the page. Put after the drawing, inside what waits for its code: it is there when the drawing is. */
function Arrived() {
  const settled = useFigureSettled()
  useEffect(() => settled(true), [settled])
  return null
}

function Drawn({ sectionId, storeKey, spec, onAsk }: { sectionId: string; storeKey: string; spec: FigureSpec; onAsk?: Ask }) {
  const def = figureDef(spec.type)!
  const View = VIEWS[spec.type]
  const initial = useMemo(() => def.initial(spec), [def, spec])
  const [kept, keep, reset] = useFigureState<unknown>(storeKey, initial)
  // Whatever is kept is brought inside what the specification allows before anything is drawn or said from it.
  const state = useMemo(() => def.clamp(spec, kept), [def, spec, kept])
  const change = useCallback((next: unknown) => keep(def.clamp(spec, next)), [def, spec, keep])
  const description = useMemo(() => def.describe(spec, state), [def, spec, state])
  const changed = useMemo(() => JSON.stringify(state) !== JSON.stringify(initial), [state, initial])

  // The larger view shows the same figure, not a copy: while it is open the figure leaves its place in the lesson,
  // which keeps its height so the text doesn't move.
  const [larger, setLarger] = useState<{ height: number } | null>(null)
  const place = useRef<HTMLDivElement | null>(null)
  const expandButton = useRef<HTMLButtonElement | null>(null)
  const wasLarger = useRef(false)
  useEffect(() => {
    // Focus goes back to the button that opened it, without scrolling: the lesson stays where the student left it.
    if (wasLarger.current && !larger) expandButton.current?.focus({ preventScroll: true })
    wasLarger.current = !!larger
  }, [larger])
  const close = useCallback(() => setLarger(null), [])

  const frame = (expanded: boolean) => (
    <FigureFrame
      title={spec.title}
      goal={spec.goal}
      look={spec.look}
      pages={spec.pages}
      description={description}
      changed={changed}
      onReset={reset}
      onAsk={onAsk ? () => onAsk({ sectionId, quote: `Figure: ${spec.title}. ${description}`.slice(0, 1200) }) : undefined}
      expanded={expanded}
      onExpand={() => setLarger({ height: place.current?.offsetHeight ?? 360 })}
      onClose={close}
      expandRef={expandButton}
    >
      <Suspense fallback={<div className="h-[260px] animate-pulse rounded-[10px] bg-[#eef0ea] motion-reduce:animate-none" role="status" aria-label="Drawing the figure" />}>
        <View spec={spec} state={state} onChange={change} expanded={expanded} />
        {!expanded && <Arrived />}
      </Suspense>
    </FigureFrame>
  )

  return (
    <div ref={place} className="lw-figure-place">
      {larger ? (
        <div
          style={{ height: larger.height }}
          className="flex items-center justify-center rounded-[14px] border border-dashed border-[#cfd4cb] font-sans text-[14px] text-ws-soft"
        >
          This figure is open in the larger view.
        </div>
      ) : (
        frame(false)
      )}
      {larger && (
        <Larger label={`Figure, larger: ${spec.title.replace(/\$/g, '')}`} onClose={close}>
          {frame(true)}
        </Larger>
      )}
    </div>
  )
}

/**
 * The larger view: a dialog over the page. The browser's own dialog keeps focus inside it, closes on Escape and
 * draws above everything else, whatever the page around the lesson does with stacking or overflow.
 */
function Larger({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement | null>(null)
  useEffect(() => {
    // Opened once, and never closed from here: leaving the page takes the dialog with it, and closing it by hand
    // would report a close the student never asked for (React runs an effect twice while developing).
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        // A click on the dimmed page around the figure closes it.
        if (e.target === e.currentTarget) onClose()
      }}
      className="m-auto max-h-[calc(100dvh-48px)] w-[min(1120px,calc(100vw-48px))] max-w-none overflow-y-auto overscroll-contain rounded-[16px] bg-transparent p-0 text-ink shadow-[0_24px_70px_-20px_rgba(36,35,31,0.55)] backdrop:bg-[#1d1c19]/45"
    >
      {children}
    </dialog>
  )
}
