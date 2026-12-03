'use client'

import './plate.css'

// The Tree of Knowledge on the approved picture: a development prototype of a hybrid scene, where one finished
// picture is treated as a place with depth instead of being redrawn by code.
//
//   the picture       still underneath; alive on top (LivingPlate) where WebGL is there and motion is wanted
//   shadows           each medallion's, multiplied onto the bark and only the bark
//   the golden light  the bark's own grooves, lit along each limb by the share of its skills that are confirmed
//   the inscription   the course's name, live text laid on the pedestal's face in its perspective
//   medallions        real buttons on the limbs: turned as the bark faces, lit as the bark is lit, hidden where the
//                     picture's own foliage hangs in front of them
//   the camera        on rails: the whole picture, or one limb. No orbit.
//
// It shows what the tree's structure holds and nothing else: the same states, counts and names as the painted tree
// and the list. What the picture has no wood for (a sixth branch, a fourth part of a limb) is said in words.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { between, ease, visibleCentre, type Camera, type View } from '../../../lib/knowledge-tree/camera'
import { lerp } from '../../../lib/knowledge-tree/geometry'
import {
  inscribe,
  limbShot,
  matrix3d,
  OLIVE_PLATE,
  placeOnPlate,
  plateOverview,
  plateTransform,
  plateUrl,
  pushIn,
  quadMatrix,
  seatOf,
  type Plate,
  type PlateLimb,
  type PlateSeat,
  type PlateSprite,
} from '../../../lib/knowledge-tree/plate'
import type { TreeNode } from '../../../lib/knowledge-tree/structure'
import { branchFinish, confirmedLine, confirmedShare, LEAF_FINISH, type Tally } from '../../../lib/knowledge-tree/summary'
import { STATE_LABEL } from '../../../lib/mastery'
import { BookGlyph, CheckGlyph, FrameIcon, GroupGlyph, ReviewGlyph, SprigGlyph } from '../glyphs'
import { shorten } from '../TreeNodes'
import type { TreeSceneProps } from '../TreeOfKnowledge'
import { LivingPlate, type PlateLive } from './LivingPlate'
import { Motes, type Bloom } from './Motes'

/** What covers the scene when a limb is framed: the top bar and heading, the controls, the inspector. */
const INSETS = { top: 104, bottom: 84, side: 26, panel: 404 }

/** How long the light takes from the roots to a medallion (by the length of its way), and until the scene is at rest. */
const LIGHT = { perPixel: 1.05, min: 760, max: 1150, whole: 3000 }

/** One medallion the light runs to: where it is, how long the run takes, how many skills under it were just confirmed. */
type Light = { limb: PlateLimb; seat: PlateSeat; node: string; run: number; count: number }
type Celebration = { key: number; lights: Light[] }

function seatVars(seat: PlateSeat): React.CSSProperties {
  // How the bark leans under it: which way on screen, and how much narrower the medallion reads that way.
  const rx = (seat.rx * Math.PI) / 180
  const ry = (seat.ry * Math.PI) / 180
  return {
    '--x': seat.x,
    '--y': seat.y,
    '--s': seat.size,
    '--lx': seat.light[0],
    '--ly': seat.light[1],
    '--lit': seat.lit,
    // The light's side, as an angle from straight up (for the rim), and the side of the edge that shows.
    '--la': Math.round((Math.atan2(seat.light[0], -seat.light[1]) * 180) / Math.PI),
    '--ex': (-seat.light[0] * 0.75 - Math.sin(ry) * 1.6).toFixed(2),
    '--ey': (-seat.light[1] * 0.75 + Math.sin(rx) * 1.6).toFixed(2),
    '--ta': ((Math.atan2(-Math.sin(rx), Math.sin(ry)) * 180) / Math.PI).toFixed(1),
    '--tf': (Math.cos(rx) * Math.cos(ry)).toFixed(4),
  } as React.CSSProperties
}

function Sprite({ plate, sprite, opacity, className, mask }: { plate: Plate; sprite: PlateSprite; opacity?: number; className?: string; mask?: string }) {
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
  living = true,
  minFps,
}: TreeSceneProps & {
  plate?: Plate
  /** Whether the picture may move (sway, light, parallax). Off: the still picture, everything else the same. */
  living?: boolean
  /** See LivingPlate: the frame rate under which the living picture gives way to the still one. */
  minFps?: number
}) {
  const sceneRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<HTMLDivElement | null>(null)
  const live = useRef<PlateLive>({ leanX: 0, leanY: 0, push: 0, focusX: plate.size.width / 2, focusY: plate.size.height / 2, focusDepth: plate.depth.tree })
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [plateState, setPlateState] = useState<'live' | 'still'>('still')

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

  const placement = useMemo(() => placeOnPlate(structure, plate), [structure, plate])
  const openId = ui.expanded[0] ?? null
  const focus = useMemo(() => placement.limbs.find((l) => l.node === openId) ?? null, [placement, openId])

  const view = useMemo<View | null>(
    () =>
      size && size.width > 0
        ? { width: size.width, height: size.height, insets: { top: INSETS.top - (fill ? 64 : 0), bottom: INSETS.bottom, left: INSETS.side, right: panelOpen ? INSETS.panel : INSETS.side } }
        : null,
    [size, panelOpen, fill],
  )
  const overview = useMemo(() => (view ? plateOverview(plate.size, view) : null), [view, plate])
  const target = useMemo<Camera | null>(
    () => (view && overview ? (focus ? limbShot(focus.limb, plate.size, view, overview.k) : overview) : null),
    [view, overview, focus, plate],
  )

  // ---- the camera: glides between the whole picture and a limb; tells the picture how far it has pushed in ----
  const camera = useRef<Camera | null>(null)
  const gliding = useRef(0)
  const framed = useRef<string | null>(null)
  const focusDepth = focus?.limb.anchor.depth ?? plate.depth.tree
  const put = useCallback(
    (c: Camera, v: View, baseK: number, depth: number) => {
      camera.current = c
      const world = worldRef.current
      const scene = sceneRef.current
      if (world) world.style.transform = plateTransform(c, v)
      const push = pushIn(c.k, baseK)
      if (scene) {
        scene.style.setProperty('--tok-k', c.k.toFixed(4))
        scene.style.setProperty('--tok-ns', Math.pow(c.k / baseK, -0.42).toFixed(4))
        scene.style.setProperty('--tok-push', push.toFixed(3))
        // The depth of field is only worked out while the camera is pushed in.
        if (push > 0.004) scene.dataset.pushed = ''
        else delete scene.dataset.pushed
      }
      const s = live.current
      s.push = push
      s.focusX = c.x
      s.focusY = c.y
      s.focusDepth = lerp(plate.depth.tree, depth, push)
    },
    [plate],
  )
  const targetKey = target && view ? `${focus?.limb.id ?? 'all'}|${target.x.toFixed(1)}|${target.y.toFixed(1)}|${target.k.toFixed(4)}|${view.width}|${view.height}` : null
  useEffect(() => {
    if (!target || !view || !overview || !targetKey || framed.current === targetKey) return
    const from = camera.current
    const sameLimb = framed.current?.split('|')[0] === targetKey.split('|')[0]
    framed.current = targetKey
    cancelAnimationFrame(gliding.current)
    const ms = !from || reducedMotion || sameLimb ? 0 : from.k < overview.k * 1.05 || target.k < overview.k * 1.05 ? 900 : 720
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

  // ---- the viewer leans: the picture's depth answers, and the metal's glint shifts ----
  const onPointerMove = (e: React.PointerEvent) => {
    const el = sceneRef.current
    if (!el || reducedMotion) return
    const r = el.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * 2 - 1
    const y = ((e.clientY - r.top) / r.height) * 2 - 1
    live.current.leanX = x
    live.current.leanY = y
    el.style.setProperty('--tok-px', x.toFixed(3))
    el.style.setProperty('--tok-py', y.toFixed(3))
  }

  // ---- a skill really confirmed since last time: the light runs to the medallion that holds it, once ----
  const [celebration, setCelebration] = useState<Celebration | null>(null)
  const [arrived, setArrived] = useState(0)
  const [bloom, setBloom] = useState<Bloom | null>(null)
  const played = useRef<typeof changes | null>(null)
  const counter = useRef(0)
  const timers = useRef<number[]>([])
  const now = useRef({ structure, placement, openId, view })
  useEffect(() => {
    now.current = { structure, placement, openId, view }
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
        const seat = seatOf(at.structure, at.placement, id, at.openId)
        if (!seat) continue
        const lit = lights.get(seat.node)
        if (lit) lit.count++
        else lights.set(seat.node, { ...seat, run: Math.min(LIGHT.max, Math.max(LIGHT.min, seat.seat.routeLength * LIGHT.perPixel)), count: 1 })
      }
      if (!lights.size) return
      const key = ++counter.current
      const list = [...lights.values()]
      setCelebration({ key, lights: list })
      for (const t of timers.current) window.clearTimeout(t)
      timers.current = [
        window.setTimeout(() => {
          // The light is there: the medallion takes its new look, and sparks rise where the camera has it now.
          setArrived(key)
          const c = camera.current
          const v = now.current.view
          const first = list[0]
          if (c && v) setBloom({ key, x: (first.seat.x - c.x) * c.k + v.width / 2, y: (first.seat.y - c.y) * c.k + v.height / 2 })
        }, list[0].run),
        window.setTimeout(() => setCelebration((cur) => (cur?.key === key ? null : cur)), LIGHT.whole),
      ]
    })
    return () => cancelAnimationFrame(frame)
  }, [changes])
  useEffect(
    () => () => {
      for (const t of timers.current) window.clearTimeout(t)
    },
    [],
  )
  const lighting = !reducedMotion && celebration ? celebration : null

  // ---- what is on the picture ----
  const share = (id: string) => (tallies[id] ? confirmedShare(tallies[id]) : 0)
  const wholeShare = share(structure.root)
  const carved = useMemo(() => inscribe(course.name, plate.pedestal.box), [course.name, plate])
  const carvedOn = useMemo(() => matrix3d(quadMatrix(plate.pedestal.quad, plate.pedestal.box)), [plate])
  const newBranches = useMemo(() => new Set(changes.firstVisit ? [] : changes.newBranches), [changes])

  const shown: { node: TreeNode; seat: PlateSeat; limb: PlateLimb; part: boolean; index: number }[] = []
  for (const l of placement.limbs) {
    const node = structure.nodes[l.node]
    if (!node) continue
    shown.push({ node, seat: l.limb.anchor, limb: l.limb, part: false, index: 0 })
    if (l.node === openId) l.slots.forEach((s, i) => structure.nodes[s.node] && shown.push({ node: structure.nodes[s.node], seat: s.seat, limb: l.limb, part: true, index: i }))
  }

  // What is selected may not be on the picture itself (a skill of a concept): the medallion that holds it is marked.
  const selectedOn = ui.selected ? (seatOf(structure, placement, ui.selected, openId)?.node ?? null) : null

  const more = focus?.more ?? 0
  const unplaced = placement.unplaced.length
  const notes = [
    more > 0 ? `${more} more ${more === 1 ? 'part' : 'parts'} of this branch ${more === 1 ? 'is' : 'are'} in the panel: the picture has three places along a limb.` : null,
    unplaced > 0 ? `${unplaced} more ${unplaced === 1 ? 'branch is' : 'branches are'} in the list view: the picture has ${plate.limbs.length} limbs.` : null,
  ].filter((n): n is string => !!n)

  const W = plate.size.width
  const H = plate.size.height
  const worldVars = {
    width: W,
    height: H,
    '--pw': W,
    '--ph': H,
    '--occlusion': `url(${plateUrl(plate, plate.occlusion)})`,
    '--light-map': `url(${plateUrl(plate, plate.light)})`,
  } as React.CSSProperties
  const surfaceMask = `url(${plateUrl(plate, plate.surface)})`
  const centre = view ? visibleCentre(view) : null
  const focusAt = view && centre ? { '--fx': `${((centre.x / view.width) * 100).toFixed(1)}%`, '--fy': `${((centre.y / view.height) * 100).toFixed(1)}%` } : {}
  const uid = `tokp${course.id}`

  return (
    <>
      <div
        ref={sceneRef}
        className="tok-plate-scene"
        tabIndex={0}
        role="group"
        aria-label={`Tree of Knowledge: ${course.name}`}
        aria-describedby="tok-plate-help"
        data-plate={plate.id}
        data-picture={living && !reducedMotion ? plateState : 'still'}
        style={focusAt as React.CSSProperties}
        onPointerMove={onPointerMove}
        onKeyDown={(e) => {
          if (e.key === '0' && !e.metaKey && !e.ctrlKey && !e.altKey) {
            e.preventDefault()
            act({ type: 'reset' })
          }
        }}
      >
        <p id="tok-plate-help" className="tok-sr">
          Each medallion on a limb is a branch of the course. Press Enter on one to go to its limb and see its parts, Escape
          to go back, and 0 to see the whole tree again. The list view says the same in a list.
        </p>
        <div ref={worldRef} className="tok-plate-world" style={worldVars}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="tok-plate-img" src={plateUrl(plate, plate.plate)} width={W} height={H} alt="" draggable={false} />
          {/* The picture again, mirrored, past its right edge: what shows around the inspector when the camera has
              to bring a limb of the far right clear of it. Out of focus there, and mostly covered. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="tok-plate-img tok-plate-mirror" src={plateUrl(plate, plate.plate)} width={W} height={H} alt="" draggable={false} />
          {living && !reducedMotion && <LivingPlate plate={plate} live={live} onState={setPlateState} minFps={minFps} />}

          <div className="tok-plate-shadows" style={{ WebkitMaskImage: surfaceMask, maskImage: surfaceMask }} aria-hidden="true">
            {shown.map(({ node, seat, limb }) => (
              <i key={node.id} style={seatVars(seat)} data-dim={focus && focus.limb !== limb ? '' : undefined} />
            ))}
          </div>

          <svg className="tok-plate-energy" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
            <g className="tok-plate-rest">
              {plate.trunk.energy && <Sprite plate={plate} sprite={plate.trunk.energy} opacity={0.06 + 0.22 * wholeShare} />}
              {placement.limbs.map((l) => l.limb.energy && <Sprite key={l.limb.id} plate={plate} sprite={l.limb.energy} opacity={share(l.node) > 0 ? 0.12 + 0.36 * share(l.node) : 0} />)}
            </g>
            {lighting && (
              <g key={lighting.key} className="tok-plate-flare">
                <defs>
                  {lighting.lights.map((l, i) => {
                    const run = { '--run': `${l.run}ms` } as React.CSSProperties
                    const wide = Math.max(l.limb.tube * 1.5, 120)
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
                {lighting.lights.map(
                  (l, i) =>
                    l.limb.energy && (
                      <g key={l.node}>
                        <Sprite plate={plate} sprite={l.limb.energy} mask={`url(#${uid}-run-${i})`} opacity={0.8} />
                        <Sprite plate={plate} sprite={l.limb.energy} mask={`url(#${uid}-head-${i})`} className="tok-plate-bright" />
                      </g>
                    ),
                )}
              </g>
            )}
          </svg>

          {lighting?.lights.map((l) => (
            <i key={`${lighting.key}:${l.node}`} className="tok-plate-bloom" style={{ ...seatVars(l.seat), '--delay': `${l.run - 70}ms` } as React.CSSProperties} aria-hidden="true" />
          ))}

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

          <div className="tok-plate-nodes">
            {shown.map(({ node, seat, limb, part, index }) => {
              const leaf = node.kind === 'leaf'
              const tally: Tally | null = leaf ? null : (tallies[node.id] ?? null)
              const open = ui.expanded.includes(node.id)
              const selected = selectedOn === node.id
              const dim = !!focus && focus.limb !== limb
              const light = lighting?.lights.find((l) => l.node === node.id)
              // Until the light reaches it, a medallion keeps the look it had before the skill was confirmed.
              const waiting = !!light && arrived !== lighting?.key
              const now_ = leaf ? LEAF_FINISH[node.state ?? 'new'] : tally ? branchFinish(tally) : 'stone'
              const finish = waiting && now_ === 'gold' ? 'enamel' : now_
              const golden = finish === 'gold'
              const confirmedShown = tally ? Math.max(0, tally.counts.confirmed - (waiting && light ? light.count : 0)) : 0
              const name = leaf
                ? `${node.label}. ${STATE_LABEL[node.state ?? 'new']}.`
                : `${node.caption ? `${node.caption}: ` : ''}${node.label}. ${tally ? confirmedLine(tally) : 'No skills yet'}${tally?.counts.review ? `, ${tally.counts.review} due for review` : ''}.`
              return (
                <div
                  key={node.id}
                  className={`tok-plate-node${part ? ' is-part' : ''}${open ? ' is-open' : ''}${selected ? ' is-selected' : ''}${dim ? ' is-dim' : ''}${light ? ' is-lighting' : ''}${!part && newBranches.has(node.id) ? ' is-new' : ''}`}
                  style={{ ...seatVars(seat), '--i': index, ...(light ? { '--delay': `${light.run - 90}ms` } : {}) } as React.CSSProperties}
                  data-node={node.id}
                  data-limb={limb.id}
                >
                  <div className="tok-plate-occlude" data-masked={seat.hidden > 0.002 ? '' : undefined}>
                    <button
                      type="button"
                      className="tok-plate-coin"
                      data-finish={finish}
                      data-share={tally && tally.skills > 0 ? '' : undefined}
                      style={tally && tally.skills > 0 ? ({ '--c': (confirmedShown / tally.skills).toFixed(3), '--r': (tally.counts.review / tally.skills).toFixed(3) } as React.CSSProperties) : undefined}
                      aria-label={name}
                      title={node.label}
                      {...(leaf ? { 'aria-pressed': selected } : { 'aria-expanded': open })}
                      onClick={(e) => {
                        e.stopPropagation()
                        // A branch already open and selected closes again: the same button opens and closes it.
                        act(ui.selected === node.id && open && !leaf ? { type: 'collapse', id: node.id } : { type: 'open', id: node.id })
                      }}
                    >
                      <span className="tok-plate-face">
                        <span className="tok-plate-glyph">
                          {leaf ? <SprigGlyph size={Math.round(seat.size * 0.42)} /> : node.ref.kind === 'lecture' ? <BookGlyph size={Math.round(seat.size * 0.4)} /> : <GroupGlyph size={Math.round(seat.size * 0.4)} />}
                        </span>
                      </span>
                      <span className="tok-plate-env" />
                      <span className="tok-plate-spec" />
                      {leaf && node.state === 'review' && (
                        <span className="tok-badge" aria-hidden="true">
                          <ReviewGlyph size={10} />
                        </span>
                      )}
                    </button>
                  </div>
                  <div className="tok-plate-name" data-side={seat.label} aria-hidden="true">
                    <span>
                      <b>{shorten(node.label, part ? 30 : 28)}</b>
                      {golden && <CheckGlyph className="tok-check" />}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="tok-plate-dof" data-layer="depth-of-field" />
        <div className="tok-plate-vignette" data-layer="lighting" />
        {!reducedMotion && <Motes live={live} bloom={bloom} />}
      </div>

      {notes.length > 0 && (
        <p className="tok-plate-note" role="note">
          {notes.join(' ')}
        </p>
      )}
      <div className="tok-dock" style={{ right: panelOpen ? INSETS.panel : 22 }} role="toolbar" aria-label="View of the tree">
        <button type="button" onClick={() => act({ type: 'reset' })} disabled={!openId && !ui.selected} aria-label="The whole tree">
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
