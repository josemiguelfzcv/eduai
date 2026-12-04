'use client'

import './plate.css'

// The Tree of Knowledge on the two approved pictures: a development prototype of a hybrid scene, where a finished
// picture is treated as a place with depth instead of being redrawn by code.
//
//   Course View       the whole tree on its pedestal: the course's main branches as medallions on its limbs, the
//                     course's name carved on the pedestal
//   Branch View       the close-up under the canopy: the parts of the branch that is open, along its two limbs, and
//                     the skills of the part that is open as smaller medallions beside it
//   between them      the camera moves toward the branch's limb on the whole tree, and the close-up comes in over
//                     it, still moving the same way. The two pictures were made apart and share no geometry, so
//                     nothing pretends one becomes the other: it is a change of picture, timed to the move.
//
// Under each: the still picture, alive on top (LivingPlate) where WebGL is there and motion is wanted; shadows on
// the bark only; the golden light in the bark's own grooves; medallions that are real buttons. The camera is on
// rails: the whole tree, one limb on the way in, the close-up. No orbit.
//
// It shows what the tree's structure holds and nothing else: the same states, counts and names as the painted tree
// and the list. Where a course has more parts than the wood has places, they take the places a page at a time
// (plate.ts), each always on the same page and at the same place.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { between, ease, visibleCentre, type Camera, type View } from '../../../lib/knowledge-tree/camera'
import { clamp, lerp } from '../../../lib/knowledge-tree/geometry'
import {
  BRANCH_PLATE,
  CLOSE_PUSH,
  closeFits,
  closeFocus,
  closeShot,
  coverOrigin,
  inscribe,
  limbShot,
  matrix3d,
  nameShift,
  nameSide,
  OLIVE_PLATE,
  onScreen,
  openNameSide,
  pageRange,
  plateFraming,
  plateOverview,
  plateScene,
  plateTransform,
  plateUrl,
  pushIn,
  quadMatrix,
  threadsOn,
  whereShown,
  type ClosePlate,
  type LooseFraming,
  type Page,
  type Plate,
  type PlateBase,
  type PlateScene as SceneOnWood,
  type PlateSeat,
  type PlateSprite,
} from '../../../lib/knowledge-tree/plate'
import { pathTo, type TreeNode } from '../../../lib/knowledge-tree/structure'
import { confirmedLine, confirmedShare } from '../../../lib/knowledge-tree/summary'
import { ChevronLeft, FrameIcon } from '../glyphs'
import type { TreeSceneProps } from '../TreeOfKnowledge'
import { Fronds, Passage } from './Fronds'
import { LivingPlate, type PlateLive } from './LivingPlate'
import { Medallion, MEDALLION_VARS, medallionFinish, Plaque, seatVars } from './Medallion'
import { Motes, type Bloom } from './Motes'

/** What covers the scene: the top bar and heading, the controls, the inspector. */
const INSETS = { top: 104, bottom: 84, side: 26, panel: 404 }

/** How long the light takes from the roots to a medallion (by the length of its way), and until the scene is at rest. */
const LIGHT = { perPixel: 1.05, min: 760, max: 1150, whole: 3000 }

/** How long both pictures are on screen when the scene goes from one to the other. */
const CHANGE_MS = 1600

/** One medallion the light runs to: where it is, how long the run takes, and the skills just confirmed that it holds. */
type Light = { stage: 'course' | 'close'; node: string; seat: PlateSeat; energy: PlateSprite | null; run: number; skills: string[] }
type Celebration = { key: number; lights: Light[] }

/** What the parts of a branch are called, by what they stand for in the records. */
const PART_NAMES: Record<string, [string, string]> = {
  skill: ['skill', 'skills'],
  concept: ['concept', 'concepts'],
  topic: ['area', 'areas'],
  lecture: ['lecture', 'lectures'],
}
const partNames = (kind: string | undefined, n: number, of?: (TreeNode | undefined)[]) => {
  // A course by lecture can end with a group of ideas no lecture teaches: "branches" says both.
  if (of && of.some((x) => x && x.ref.kind !== kind)) return n === 1 ? 'branch' : 'branches'
  return (PART_NAMES[kind ?? ''] ?? ['part', 'parts'])[n === 1 ? 0 : 1]
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function Sprite({ plate, sprite, opacity, className, mask }: { plate: PlateBase; sprite: PlateSprite; opacity?: number; className?: string; mask?: string }) {
  return (
    <image
      href={plateUrl(plate, sprite.src)}
      x={sprite.x}
      y={sprite.y}
      width={sprite.width}
      height={sprite.height}
      preserveAspectRatio="none"
      className={className}
      style={opacity === undefined ? undefined : { opacity }}
      mask={mask}
    />
  )
}

/**
 * The golden light of one picture: at rest, each limb's grooves as bright as the share of its skills that are
 * confirmed; and, when a skill has just been confirmed, the run of light along the wood to the medallion that holds it.
 */
function Energy({ plate, uid, rest, flare }: { plate: PlateBase; uid: string; rest: { sprite: PlateSprite; opacity: number }[]; flare: Celebration | null }) {
  const { width: W, height: H } = plate.size
  // Two drawings: the light at rest breathes as a whole (the browser fades one finished drawing, and draws nothing
  // again for it); the run of light is drawn only while one is running.
  return (
    <>
      <svg className="tok-plate-energy tok-plate-rest" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {rest.map((r) => (
          <Sprite key={r.sprite.src} plate={plate} sprite={r.sprite} opacity={r.opacity} />
        ))}
      </svg>
      {flare && flare.lights.length > 0 && (
        <svg key={flare.key} className="tok-plate-energy tok-plate-flare" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <defs>
            {flare.lights.map((l, i) => {
              const run = { '--run': `${l.run}ms` } as React.CSSProperties
              const wide = Math.max(l.seat.width * 1.6, 130)
              return (
                <g key={l.node}>
                  <mask id={`${uid}-run-${i}`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
                    <path d={l.seat.route} pathLength={1} className="tok-plate-run" strokeWidth={wide} style={run} />
                  </mask>
                  <mask id={`${uid}-head-${i}`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
                    <path d={l.seat.route} pathLength={1} className="tok-plate-head" strokeWidth={wide} style={run} />
                  </mask>
                </g>
              )
            })}
          </defs>
          {flare.lights.map(
            (l, i) =>
              l.energy && (
                <g key={l.node}>
                  <Sprite plate={plate} sprite={l.energy} mask={`url(#${uid}-run-${i})`} opacity={0.8} />
                  <Sprite plate={plate} sprite={l.energy} mask={`url(#${uid}-head-${i})`} className="tok-plate-bright" />
                </g>
              ),
          )}
        </svg>
      )}
    </>
  )
}

/** The pages of one level: which is shown, and a button for each of the others. */
function Pager({ page, names, onTurn }: { page: Page; names: string; onTurn: (to: number) => void }) {
  const label = capital(names)
  const said = (p: number) => `${label} ${pageRange(p, page.per, page.total)} of ${page.total}`
  return (
    <div className="tok-plate-pager" role="group" aria-label={`${label}: ${page.pages} pages`} data-pager={page.parent}>
      <span className="tok-plate-pager-label">{label}</span>
      {page.pages <= 8 ? (
        Array.from({ length: page.pages }, (_, p) => (
          <button key={p} type="button" aria-current={p === page.page ? 'true' : undefined} aria-label={said(p)} onClick={() => onTurn(p)}>
            {pageRange(p, page.per, page.total)}
          </button>
        ))
      ) : (
        <>
          <button type="button" disabled={page.page === 0} aria-label={`Previous ${names}`} onClick={() => onTurn(page.page - 1)}>
            ‹
          </button>
          <span className="tok-plate-pager-now" aria-live="polite">
            {pageRange(page.page, page.per, page.total)} of {page.total}
          </span>
          <button type="button" disabled={page.page === page.pages - 1} aria-label={`Next ${names}`} onClick={() => onTurn(page.page + 1)}>
            ›
          </button>
        </>
      )}
    </div>
  )
}

export function PlateScene({
  course,
  structure,
  tallies,
  ui,
  act,
  panelOpen,
  reducedMotion,
  fill,
  changes,
  plate = OLIVE_PLATE,
  close = BRANCH_PLATE,
  living = true,
  minFps,
  foliage = true,
  framing = 1,
  wind = true,
  onFramed,
}: TreeSceneProps & {
  plate?: Plate
  close?: ClosePlate
  /** Whether the pictures may move (sway, light, parallax). Off: the still pictures, everything else the same. */
  living?: boolean
  /** See LivingPlate: the frame rate under which a living picture gives way to the still one. */
  minFps?: number
  /** The approved hanging foliage in front of the close-up and between the pictures. Off: the two pictures alone. */
  foliage?: boolean
  /**
   * Experiments of the development gallery; nothing else passes them, and left out the scene is as it was.
   * `framing`: the whole tree drawn at this size against the overview, under 1. The overview is already the smallest
   * the picture covers the scene at, so the picture then stops short of the scene's top (plateFraming), and the
   * scene shows it again there, mirrored at its own edge and out of focus: a stand-in for a taller picture, to judge
   * the framing by. `wind`: off, the pictures' pixels hold still unless the viewer or the camera moves them;
   * the thread, the light and everything else carry on. `onFramed` is told what a framing came to in this scene.
   */
  framing?: number
  wind?: boolean
  onFramed?: (framing: LooseFraming | null) => void
}) {
  const sceneRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<HTMLDivElement | null>(null)
  const courseLive = useRef<PlateLive>({ leanX: 0, leanY: 0, push: 0, focusX: plate.size.width / 2, focusY: plate.size.height / 2, focusDepth: plate.depth.tree })
  const closeLive = useRef<PlateLive>({ leanX: 0, leanY: 0, push: 0, focusX: close.size.width / 2, focusY: close.size.height / 2, focusDepth: close.depth.tree, asleep: true })
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [alive, setAlive] = useState({ course: false, close: false })
  // A machine that can't draw one living picture fast enough isn't asked to draw the other.
  const [slow, setSlow] = useState(false)
  const onCourseState = useCallback((s: 'live' | 'still') => (s === 'still' ? setSlow(true) : setAlive((a) => ({ ...a, course: true }))), [])
  const onCloseState = useCallback((s: 'live' | 'still') => (s === 'still' ? setSlow(true) : setAlive((a) => ({ ...a, close: true }))), [])
  const moving = living && !reducedMotion && !slow

  useEffect(() => {
    const el = sceneRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize((s) => (s && Math.abs(s.width - width) < 1 && Math.abs(s.height - height) < 1 ? s : { width, height }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ---- what is on the wood: the whole tree, or the close-up of the branch that is open; a page of each level ----
  const [turned, setTurned] = useState<Record<string, number>>({})
  const scene = useMemo(() => plateScene(structure, ui, turned, plate, close), [structure, ui, turned, plate, close])
  const stage = scene.stage
  // The close-up last shown stays drawn while it fades out over the whole tree.
  const [kept, setKept] = useState<SceneOnWood | null>(null)
  if (stage === 'close' && kept !== scene) setKept(scene)
  const near = stage === 'close' ? scene : kept
  // How many times the scene has gone from one picture to the other (none yet: nothing to play).
  const [move, setMove] = useState({ stage, n: 0 })
  if (move.stage !== stage) setMove({ stage, n: move.n + 1 })

  const view = useMemo<View | null>(
    () =>
      size && size.width > 0
        ? { width: size.width, height: size.height, insets: { top: INSETS.top - (fill ? 64 : 0), bottom: INSETS.bottom, left: INSETS.side, right: panelOpen ? INSETS.panel : INSETS.side } }
        : null,
    [size, panelOpen, fill],
  )
  const overview = useMemo(() => (view ? plateOverview(plate.size, view) : null), [view, plate])
  // The gallery's experiment: the whole tree at rest, drawn smaller than the overview. Only the resting camera
  // changes; a limb is still approached to the same shot, measured from the overview as before.
  const loose = useMemo(() => (view ? plateFraming(plate.size, view, framing) : null), [view, plate, framing])
  const rest = loose && loose.short > 0 ? loose.camera : overview
  useEffect(() => onFramed?.(loose), [onFramed, loose])
  const focus = useMemo(() => {
    const at = scene.branch ? scene.limbs.items.find((i) => i.node === scene.branch) : undefined
    return at ? plate.limbs[at.place] : null
  }, [scene, plate])
  const target = useMemo<Camera | null>(() => (view && overview ? (focus ? limbShot(focus, plate.size, view, overview.k) : rest) : null), [view, overview, rest, focus, plate])
  // The close-up's camera doesn't move while all its seats fit beside the inspector: its picture is already near,
  // and it only settles as it arrives (in the styles). In a smaller window it follows what is being looked at: the
  // medallion the keyboard is on, the concept that is open with its skills, the skill that is selected.
  const [focused, setFocused] = useState<string | null>(null)
  const aim = useMemo(() => (near ? closeFocus(near, close, focused, ui.selected) : null), [near, close, focused, ui.selected])
  const aimX = aim?.x
  const aimY = aim?.y
  const closeCam = useMemo(() => (view ? closeShot(close, view, aimX === undefined || aimY === undefined ? null : { x: aimX, y: aimY }) : null), [view, close, aimX, aimY])
  const closePans = !!view && !closeFits(close, view)

  // ---- the camera on the whole tree: glides between all of it and a limb; tells the picture how far it has pushed in ----
  const camera = useRef<Camera | null>(null)
  const gliding = useRef(0)
  const framed = useRef<string | null>(null)
  const focusDepth = focus?.anchor.depth ?? plate.depth.tree
  const put = useCallback(
    (c: Camera, v: View, baseK: number, depth: number) => {
      camera.current = c
      const world = worldRef.current
      const el = sceneRef.current
      if (world) world.style.transform = plateTransform(c, v)
      const push = pushIn(c.k, baseK)
      if (el) {
        el.style.setProperty('--tok-k', c.k.toFixed(4))
        // Medallions grow less than the picture as the camera pushes in. Drawn smaller than the overview (the
        // gallery's framing experiment) they shrink with it: the same scene, smaller.
        el.style.setProperty('--tok-ns', Math.pow(Math.max(1, c.k / baseK), -0.42).toFixed(4))
        el.style.setProperty('--tok-push', push.toFixed(3))
        // The depth of field is only worked out while the camera is pushed in.
        if (push > 0.004) el.dataset.pushed = ''
        else delete el.dataset.pushed
      }
      const s = courseLive.current
      s.push = push
      s.focusX = c.x
      s.focusY = c.y
      s.focusDepth = lerp(plate.depth.tree, depth, push)
    },
    [plate],
  )
  const targetKey = target && view ? `${focus?.id ?? 'all'}|${target.x.toFixed(1)}|${target.y.toFixed(1)}|${target.k.toFixed(4)}|${view.width}|${view.height}` : null
  useEffect(() => {
    if (!target || !view || !overview || !targetKey || framed.current === targetKey) return
    const from = camera.current
    const sameLimb = framed.current?.split('|')[0] === targetKey.split('|')[0]
    framed.current = targetKey
    cancelAnimationFrame(gliding.current)
    const ms = !from || reducedMotion || sameLimb ? 0 : 900
    if (!ms) return put(target, view, overview.k, focusDepth)
    const began = performance.now()
    const world = worldRef.current
    if (world) world.style.willChange = 'transform'
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / ms)
      put(between(from!, target, ease(t)), view, overview.k, focusDepth)
      if (t < 1) gliding.current = requestAnimationFrame(step)
      // Arrived: let the browser draw the medallions and names again at this size.
      else if (world) world.style.willChange = 'auto'
    }
    gliding.current = requestAnimationFrame(step)
  }, [targetKey, target, view, overview, reducedMotion, focusDepth, put])
  useEffect(() => () => cancelAnimationFrame(gliding.current), [])
  useEffect(() => {
    courseLive.current.calm = !wind
    closeLive.current.calm = !wind
  }, [wind])

  // ---- between the two pictures: both are drawn while one comes in over the other, then the covered one rests ----
  useEffect(() => {
    const whole = courseLive.current
    const closeUp = closeLive.current
    const settle = () => {
      whole.busy = closeUp.busy = false
      whole.asleep = stage === 'close'
      closeUp.asleep = stage !== 'close'
    }
    if (move.n === 0) return settle()
    // The medallion that was pressed is now out of reach: the keyboard stays in the scene.
    const el = sceneRef.current
    if (el && (el.contains(document.activeElement) || document.activeElement === document.body)) el.focus({ preventScroll: true })
    if (reducedMotion) return settle()
    whole.asleep = closeUp.asleep = false
    whole.busy = closeUp.busy = true
    const timer = window.setTimeout(settle, CHANGE_MS)
    return () => window.clearTimeout(timer)
  }, [move.n, stage, reducedMotion])

  // ---- the keyboard stays in the scene when the medallion it was on leaves the wood (a page turned, a part closed) ----
  const focusWithin = useRef(false)
  useEffect(() => {
    const el = sceneRef.current
    if (el && focusWithin.current && document.activeElement === document.body) el.focus({ preventScroll: true })
  }, [scene])

  // ---- the viewer leans: the pictures' depth answers, and the metal's glint shifts ----
  const onPointerMove = (e: React.PointerEvent) => {
    const el = sceneRef.current
    if (!el || reducedMotion) return
    const r = el.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * 2 - 1
    const y = ((e.clientY - r.top) / r.height) * 2 - 1
    courseLive.current.leanX = closeLive.current.leanX = x
    courseLive.current.leanY = closeLive.current.leanY = y
    el.style.setProperty('--tok-px', x.toFixed(3))
    el.style.setProperty('--tok-py', y.toFixed(3))
  }

  // ---- a skill really confirmed since last time: the light runs to the medallion that holds it, once ----
  // The tree says what changed a moment after the course itself changes. So that no medallion shows its new gold
  // for that moment and then loses it again until the light arrives, the skills that turned to confirmed between
  // one drawing of the course and the next are held back at once; the light then takes them over, or they are let
  // go if no light comes for them.
  const [drawn, setDrawn] = useState(structure)
  const [early, setEarly] = useState<string[]>([])
  if (drawn !== structure) {
    const before = drawn.nodes
    setDrawn(structure)
    setEarly(reducedMotion ? [] : Object.values(structure.nodes).flatMap((n) => (n.kind === 'leaf' && n.state === 'confirmed' && before[n.id] && before[n.id].state !== 'confirmed' ? [n.id] : [])))
  }
  useEffect(() => {
    if (!early.length) return
    const timer = window.setTimeout(() => setEarly([]), 700)
    return () => window.clearTimeout(timer)
  }, [early])
  const [celebration, setCelebration] = useState<Celebration | null>(null)
  const [arrived, setArrived] = useState(0)
  const [bloom, setBloom] = useState<Bloom | null>(null)
  const played = useRef<typeof changes | null>(null)
  const counter = useRef(0)
  const timers = useRef<number[]>([])
  const now = useRef({ structure, scene, view, closeCam })
  useEffect(() => {
    now.current = { structure, scene, view, closeCam }
  })
  useEffect(() => {
    if (played.current === changes) return
    const ids = [...changes.confirmed, ...changes.kept]
    if (changes.firstVisit || ids.length === 0) {
      played.current = changes
      return
    }
    const frame = requestAnimationFrame(() => {
      played.current = changes
      const at = now.current
      const lights = new Map<string, Light>()
      for (const id of ids) {
        // Where it is on the wood right now. A skill on another page, or of a branch the close-up isn't showing,
        // has no medallion in sight: the heading still says it was confirmed.
        const shown = whereShown(at.structure, at.scene, id, plate, close)
        if (!shown) continue
        const lit = lights.get(shown.node)
        if (lit) lit.skills.push(id)
        else lights.set(shown.node, { ...shown, run: clamp(shown.seat.routeLength * LIGHT.perPixel, LIGHT.min, LIGHT.max), skills: [id] })
      }
      if (!lights.size) return
      const key = ++counter.current
      const list = [...lights.values()]
      setCelebration({ key, lights: list })
      setEarly([])
      for (const t of timers.current) window.clearTimeout(t)
      timers.current = [
        window.setTimeout(() => {
          // The light is there: the medallion takes its new look, and sparks rise where the camera has it now.
          setArrived(key)
          const first = list[0]
          const v = now.current.view
          const c = first.stage === 'course' ? camera.current : now.current.closeCam
          if (c && v) setBloom({ key, ...onScreen(c, v, first.seat) })
        }, list[0].run),
        window.setTimeout(() => setCelebration((cur) => (cur?.key === key ? null : cur)), LIGHT.whole),
      ]
    })
    return () => cancelAnimationFrame(frame)
  }, [changes, plate, close])
  useEffect(
    () => () => {
      for (const t of timers.current) window.clearTimeout(t)
    },
    [],
  )
  const lighting = !reducedMotion && celebration ? celebration : null
  const flare = (of: 'course' | 'close'): Celebration | null => (lighting ? { key: lighting.key, lights: lighting.lights.filter((l) => l.stage === of) } : null)

  // ---- what each picture carries ----
  const share = (id: string | null) => (id && tallies[id] ? confirmedShare(tallies[id]) : 0)
  const carved = useMemo(() => inscribe(course.name, plate.pedestal.box), [course.name, plate])
  const carvedOn = useMemo(() => matrix3d(quadMatrix(plate.pedestal.quad, plate.pedestal.box)), [plate])
  const newBranches = useMemo(() => new Set(changes.firstVisit ? [] : changes.newBranches), [changes])
  const lectureNumber = useMemo(() => new Map(course.lectures.map((l) => [l.id, l.number])), [course])
  const numberOf = (n: TreeNode) => (n.ref.kind === 'lecture' ? (lectureNumber.get(Number(n.ref.id)) ?? null) : null)
  const [hot, setHot] = useState<string | null>(null)

  const nodes = structure.nodes
  const onLimbs = scene.limbs.items.flatMap((i) => (nodes[i.node] ? [{ node: nodes[i.node], limb: plate.limbs[i.place] }] : []))
  const branch = near?.branch ? (nodes[near.branch] ?? null) : null
  const onSeats = branch && near?.parts ? near.parts.items.flatMap((i) => (nodes[i.node] ? [{ node: nodes[i.node], seat: close.seats[i.place] }] : [])) : []
  const openSeat = branch && near && near.openPlace !== null ? close.seats[near.openPlace] : null
  const openNode = branch && near?.open ? (nodes[near.open] ?? null) : null
  const onBeads = openSeat && openNode && near?.beads ? near.beads.items.flatMap((i) => (nodes[i.node] ? [{ node: nodes[i.node], seat: openSeat.beads[i.place] }] : [])) : []
  // What is selected may not have a medallion of its own in sight: the one that holds it is marked.
  const selectedOn = ui.selected ? (whereShown(structure, scene, ui.selected, plate, close)?.node ?? null) : null
  const beadNamed = onBeads.some((b) => b.node.id === hot) ? hot : onBeads.some((b) => b.node.id === selectedOn) ? selectedOn : null
  const hotOn = (id: string) => (h: boolean) => setHot((cur) => (h ? id : cur === id ? null : cur))

  const lightOf = (id: string) => lighting?.lights.find((l) => l.node === id)
  // Until the light arrives, the medallion it runs to keeps the look it had before the skill was confirmed, and so
  // does every medallion above it: a concept doesn't turn to gold while the light is still on its way to its skill.
  const pending = [...(lighting && arrived !== lighting.key ? lighting.lights.flatMap((l) => l.skills) : []), ...early]
  const heldBy = (id: string) => (pending.length ? pending.filter((skill) => pathTo(structure, skill).includes(id)).length : 0)
  const medallion = (n: TreeNode, seat: PlateSeat, rank: 'limb' | 'part' | 'skill', extra: { limb?: string; dim?: boolean; index?: number; open?: boolean; onHot?: (h: boolean) => void }) => {
    const light = lightOf(n.id)
    const open = extra.open ?? false
    return (
      <Medallion
        key={n.id}
        node={n}
        seat={seat}
        tally={n.kind === 'leaf' ? null : (tallies[n.id] ?? null)}
        rank={rank}
        number={numberOf(n)}
        limb={extra.limb}
        open={open}
        selected={selectedOn === n.id}
        dim={extra.dim}
        fresh={rank === 'limb' && newBranches.has(n.id)}
        index={extra.index}
        light={light ? { run: light.run } : null}
        held={heldBy(n.id)}
        expandable={n.kind !== 'leaf'}
        // A branch already open and selected closes again: the same button opens and closes it.
        onPress={() => act(ui.selected === n.id && open && n.kind !== 'leaf' ? { type: 'collapse', id: n.id } : { type: 'open', id: n.id })}
        onHot={extra.onHot}
      />
    )
  }
  const golden = (n: TreeNode) => medallionFinish(n, n.kind === 'leaf' ? null : (tallies[n.id] ?? null), heldBy(n.id) > 0) === 'gold'

  // ---- the golden thread: its ambient flow runs in each limb that carries a part of the course, in either picture ----
  const threads = useMemo(() => (near ? threadsOn(near, plate, close) : null), [near, plate, close])
  const wholeThreads = useMemo(() => threadsOn(scene, plate, close).course, [scene, plate, close])
  useEffect(() => {
    courseLive.current.threads = wholeThreads
    closeLive.current.threads = threads?.close
  }, [wholeThreads, threads])

  // ---- pages ----
  const turn = (page: Page, to: number) => {
    // What is selected under this parent would bring its own page back: let go of it first.
    const on = ui.selected ? pathTo(structure, ui.selected) : []
    const at = on.indexOf(page.parent)
    if (at >= 0 && at < on.length - 1) act({ type: 'open', id: page.parent })
    setTurned((t) => ({ ...t, [page.parent]: to }))
  }
  const kindOf = (page: Page | null) => (page && page.items[0] ? nodes[page.items[0].node]?.ref.kind : undefined)
  const pagers: { page: Page; names: string }[] = []
  if (stage === 'course' && scene.limbs.pages > 1) pagers.push({ page: scene.limbs, names: partNames(kindOf(scene.limbs), 2, (nodes[structure.root]?.children ?? []).map((c) => nodes[c])) })
  if (stage === 'close' && scene.parts && scene.parts.pages > 1) pagers.push({ page: scene.parts, names: partNames(kindOf(scene.parts), 2) })
  if (stage === 'close' && scene.beads && scene.beads.pages > 1) pagers.push({ page: scene.beads, names: partNames(kindOf(scene.beads), 2) })
  const innermost = pagers[pagers.length - 1]

  const centre = view ? visibleCentre(view) : null
  const focusAt = view && centre ? { '--fx': `${((centre.x / view.width) * 100).toFixed(1)}%`, '--fy': `${((centre.y / view.height) * 100).toFixed(1)}%` } : {}
  const origin = view && closeCam ? coverOrigin(closeCam, view, close.size) : { x: 0.5, y: 0.5 }
  const uid = `tokp${course.id}`
  // How far above the picture's top edge the scene shows while framed loosely, in the picture's pixels.
  const past = loose && loose.short > 0 ? Math.ceil(loose.short / loose.camera.k) + 2 : 0
  const worldOf = (p: PlateBase) =>
    ({ width: p.size.width, height: p.size.height, '--pw': p.size.width, '--ph': p.size.height, '--occlusion': `url(${plateUrl(p, p.occlusion)})`, '--light-map': `url(${plateUrl(p, p.light)})` }) as React.CSSProperties
  const maskOf = (p: PlateBase) => ({ WebkitMaskImage: `url(${plateUrl(p, p.surface)})`, maskImage: `url(${plateUrl(p, p.surface)})` })
  const branchTally = branch ? (tallies[branch.id] ?? null) : null
  const branchParts = branch ? branch.children.length : 0
  const branchKind = branch && branch.children[0] ? nodes[branch.children[0]]?.ref.kind : undefined
  const branchShare = share(branch?.id ?? null)

  return (
    <>
      <div
        ref={sceneRef}
        className="tok-plate-scene"
        tabIndex={0}
        role="group"
        aria-label={`Tree of Knowledge: ${course.name}${stage === 'close' && branch ? `. ${branch.label}, seen from close` : ''}`}
        aria-describedby="tok-plate-help"
        data-plate={plate.id}
        data-stage={stage}
        data-picture={moving && alive[stage] ? 'live' : 'still'}
        style={{ ...MEDALLION_VARS, ...focusAt } as React.CSSProperties}
        onPointerMove={onPointerMove}
        onScroll={(e) => {
          // Where "overflow: clip" isn't known, a browser may still scroll the scene to a focused medallion: undo it.
          if (e.currentTarget.scrollLeft || e.currentTarget.scrollTop) e.currentTarget.scrollTo(0, 0)
        }}
        onFocus={(e) => {
          focusWithin.current = true
          // Which medallion the keyboard is on, if any: the close-up's camera keeps it in sight.
          setFocused(e.target instanceof Element ? (e.target.closest('[data-node]')?.getAttribute('data-node') ?? null) : null)
        }}
        onBlur={(e) => {
          // Gone elsewhere on the page; a medallion that was simply taken off the wood leaves no such trace.
          if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) {
            focusWithin.current = false
            setFocused(null)
          }
        }}
        onKeyDown={(e) => {
          if (e.metaKey || e.ctrlKey || e.altKey) return
          if (e.key === '0') {
            e.preventDefault()
            act({ type: 'reset' })
          } else if (innermost && (e.key === 'PageDown' || e.key === 'PageUp')) {
            const to = innermost.page.page + (e.key === 'PageDown' ? 1 : -1)
            if (to >= 0 && to < innermost.page.pages) {
              e.preventDefault()
              turn(innermost.page, to)
            }
          }
        }}
      >
        <p id="tok-plate-help" className="tok-sr">
          Each medallion on a limb is a main branch of the course. Press Enter on one to go close to its limb and see its
          parts; Enter on a part opens it or selects it. Escape goes back, and 0 shows the whole tree again. Where there
          are more parts than the wood has places, the buttons under the tree turn to the others, and so do Page Down and
          Page Up. The list view says the same in a list.
        </p>

        {/* ---------- Course View: the whole tree ---------- */}
        <div className="tok-plate-stage" data-stage-of="course" inert={stage !== 'course'} aria-hidden={stage !== 'course' || undefined}>
          <div ref={worldRef} className="tok-plate-world" style={worldOf(plate)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="tok-plate-img" src={plateUrl(plate, plate.plate)} width={plate.size.width} height={plate.size.height} alt="" draggable={false} />
            {/* The picture again, mirrored, past its right edge: what shows around the inspector when the camera has
                to bring a limb of the far right clear of it. Out of focus there, and mostly covered. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="tok-plate-img tok-plate-mirror" src={plateUrl(plate, plate.plate)} width={plate.size.width} height={plate.size.height} alt="" draggable={false} />
            {moving && <LivingPlate plate={plate} live={courseLive} onState={onCourseState} minFps={minFps} />}

            <div className="tok-plate-shadows" style={maskOf(plate)} aria-hidden="true">
              {onLimbs.map(({ node, limb }) => (
                <i key={node.id} style={seatVars(limb.anchor)} data-dim={focus && focus !== limb ? '' : undefined} />
              ))}
            </div>

            <Energy
              plate={plate}
              uid={`${uid}-c`}
              rest={[
                ...(plate.trunk.energy ? [{ sprite: plate.trunk.energy, opacity: 0.06 + 0.22 * share(structure.root) }] : []),
                ...plate.limbs.flatMap((l) => {
                  if (!l.energy) return []
                  const held = onLimbs.find((x) => x.limb === l)
                  const s = share(held?.node.id ?? null)
                  return [{ sprite: l.energy, opacity: s > 0 ? 0.12 + 0.36 * s : 0 }]
                }),
              ]}
              flare={flare('course')}
            />
            {lighting?.lights.map(
              (l) =>
                l.stage === 'course' && (
                  <i key={`${lighting.key}:${l.node}`} className="tok-plate-bloom" style={{ ...seatVars(l.seat), '--delay': `${l.run - 70}ms` } as React.CSSProperties} aria-hidden="true" />
                ),
            )}

            {/* The gallery's framing experiment: above the picture's top edge there is no picture. It is shown again
                there, mirrored at that edge and out of focus, and goes out of focus a little below the edge too, over
                the picture and the light on its bark alike, so no line shows where it ends. */}
            {past > 0 && (
              <div className="tok-plate-past" style={{ '--past': `${past}px`, '--plate': `url(${plateUrl(plate, plate.plate)})` } as React.CSSProperties} aria-hidden="true">
                <span>
                  <i />
                  <i />
                </span>
              </div>
            )}

            <div
              className="tok-plate-inscription"
              style={{ width: plate.pedestal.box.width, height: plate.pedestal.box.height, transform: carvedOn, fontSize: carved.size, letterSpacing: `${carved.spacing}em` }}
              data-layer="pedestal"
              aria-hidden="true"
            >
              <span className="tok-plate-cut-light">
                {carved.lines.map((line) => (
                  <span key={line} style={{ display: 'block' }}>
                    {line}
                  </span>
                ))}
              </span>
              <span className="tok-plate-cut">
                {carved.lines.map((line) => (
                  <span key={line} style={{ display: 'block' }}>
                    {line}
                  </span>
                ))}
              </span>
            </div>

            <div className="tok-plate-names">
              {onLimbs.map(({ node, limb }) => (
                <Plaque key={node.id} node={node} seat={limb.anchor} side={limb.anchor.label} rank="limb" golden={golden(node)} quiet={!!focus && focus !== limb} />
              ))}
            </div>
            <div className="tok-plate-nodes">
              {onLimbs.map(({ node, limb }) => medallion(node, limb.anchor, 'limb', { limb: limb.id, dim: !!focus && focus !== limb, open: ui.expanded.includes(node.id) }))}
            </div>
          </div>
          <div className="tok-plate-dof" data-layer="depth-of-field" />
        </div>

        {/* ---------- Branch View: the close-up of the branch that is open ---------- */}
        <div
          className="tok-plate-stage"
          data-stage-of="close"
          data-plate={close.id}
          inert={stage !== 'close'}
          aria-hidden={stage !== 'close' || undefined}
          style={
            {
              '--tok-k': closeCam ? closeCam.k.toFixed(4) : 1,
              '--tok-ns': 1,
              '--tok-enter': (1 / CLOSE_PUSH).toFixed(4),
              transformOrigin: `${(origin.x * 100).toFixed(2)}% ${(origin.y * 100).toFixed(2)}%`,
            } as React.CSSProperties
          }
        >
          <div className="tok-plate-world" data-pans={closePans ? '' : undefined} style={{ ...worldOf(close), transform: closeCam && view ? plateTransform(closeCam, view) : undefined }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="tok-plate-img" src={plateUrl(close, close.plate)} width={close.size.width} height={close.size.height} alt="" draggable={false} />
            {moving && <LivingPlate plate={close} live={closeLive} onState={onCloseState} minFps={minFps} />}

            <div className="tok-plate-shadows" style={maskOf(close)} aria-hidden="true">
              {onSeats.map(({ node, seat }) => (
                <i key={node.id} style={seatVars(seat)} data-dim={openNode && openNode !== node ? '' : undefined} />
              ))}
              {onBeads.map(({ node, seat }) => (
                <i key={node.id} style={seatVars(seat)} />
              ))}
            </div>

            <Energy
              plate={close}
              uid={`${uid}-b`}
              rest={close.limbs.flatMap((l) => (l.energy ? [{ sprite: l.energy, opacity: branchShare > 0 ? 0.1 + 0.3 * branchShare : 0 }] : []))}
              flare={flare('close')}
            />
            {lighting?.lights.map(
              (l) =>
                l.stage === 'close' && (
                  <i key={`${lighting.key}:${l.node}`} className="tok-plate-bloom" style={{ ...seatVars(l.seat), '--delay': `${l.run - 70}ms` } as React.CSSProperties} aria-hidden="true" />
                ),
            )}

            <div className="tok-plate-names">
              {onSeats.map(({ node, seat }) => {
                const open = openNode === node
                // The part that is open has its skills beside it: its name goes where it covers none of them. The other
                // parts' names step back for those skills, and each returns while the pointer or the keyboard is on it.
                const side = !closeCam || !view ? (open && onBeads.length > 0 ? 'above' : seat.label) : open && onBeads.length > 0 ? openNameSide(seat, onBeads.map((b) => b.seat), closeCam, view) : nameSide(seat, closeCam, view)
                // In a window too small for every seat, a medallion may be under the inspector or past the scene's edge
                // until the camera goes to it: its name isn't left behind without it.
                const at = closeCam && view ? onScreen(closeCam, view, seat) : null
                const outOfSight = !!at && !!view && (at.x < 0 || at.x > view.width - view.insets.right)
                return <Plaque key={node.id} node={node} seat={seat} side={side} shift={closeCam && view ? nameShift(seat, side, closeCam, view) : 0} rank="part" golden={golden(node)} quiet={outOfSight || (!!openNode && !open && hot !== node.id)} />
              })}
              {onBeads.map(({ node, seat }) => (
                <Plaque key={node.id} node={node} seat={seat} side="below" shift={closeCam && view ? nameShift(seat, 'below', closeCam, view) : 0} rank="skill" golden={golden(node)} quiet={beadNamed !== node.id} limit={64} />
              ))}
            </div>
            <div className="tok-plate-nodes">
              {onSeats.map(({ node, seat }, index) => medallion(node, seat, 'part', { index, open: openNode === node, dim: !!openNode && openNode !== node, onHot: hotOn(node.id) }))}
              {onBeads.map(({ node, seat }, index) => medallion(node, seat, 'skill', { index, onHot: hotOn(node.id) }))}
            </div>
          </div>
        </div>

        {foliage && <Fronds on={stage === 'close'} />}
        {foliage && move.n > 0 && !reducedMotion && <Passage n={move.n} to={stage} />}
        {move.n > 0 && !reducedMotion && <i key={move.n} className="tok-plate-veil" data-to={stage} aria-hidden="true" />}
        <div className="tok-plate-vignette" data-layer="lighting" />
        {!reducedMotion && <Motes live={stage === 'close' ? closeLive : courseLive} bloom={bloom} />}

        {/* Where the student is, over the close-up: the branch's name and its count, in the words the inspector uses. */}
        <div className="tok-plate-title" data-on={stage === 'close' ? '' : undefined} inert={stage !== 'close'}>
          {branch && (
            <>
              <p className="tok-plate-title-kicker">
                <button type="button" onClick={() => act({ type: 'reset' })} aria-label={`Back to the whole tree of ${course.name}`}>
                  <ChevronLeft size={11} />
                  {course.code ?? course.name}
                </button>
                {branch.caption && <span> · {branch.caption}</span>}
              </p>
              <p className="tok-plate-title-name" aria-hidden="true">
                {branch.label}
              </p>
              <p className="tok-plate-title-tally" aria-hidden="true">
                {branchParts > 0 && branchKind !== 'skill' && (
                  <span>
                    {branchParts} {partNames(branchKind, branchParts)}
                  </span>
                )}
                <span>{branchTally && branchTally.skills > 0 ? confirmedLine(branchTally) : 'No skills mapped yet'}</span>
              </p>
            </>
          )}
        </div>
      </div>

      {pagers.length > 0 && (
        <div className="tok-plate-pagers" style={view && centre ? { left: centre.x } : undefined}>
          {pagers.map((p) => (
            <Pager key={p.page.parent} page={p.page} names={p.names} onTurn={(to) => turn(p.page, to)} />
          ))}
        </div>
      )}
      <div className="tok-dock" style={{ right: panelOpen ? INSETS.panel : 22 }} role="toolbar" aria-label="View of the tree">
        <button type="button" onClick={() => act({ type: 'reset' })} disabled={stage === 'course' && !ui.selected} aria-label="The whole tree">
          <FrameIcon />
        </button>
      </div>
    </>
  )
}

/** The still picture alone: while the course loads, and when it couldn't. */
export function PlateBackdrop({ plate = OLIVE_PLATE, fill = false }: { plate?: Plate; fill?: boolean }) {
  return (
    <div className="tok-plate-scene" style={fill ? { inset: 0 } : undefined} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={plateUrl(plate, plate.plate)} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '54.5% 50%' }} />
      <div className="tok-plate-vignette" />
    </div>
  )
}
