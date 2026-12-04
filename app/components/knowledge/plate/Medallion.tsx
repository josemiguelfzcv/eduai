'use client'

// The medallions on the wood. Two kinds, both real buttons, named in words with the counts the page gives elsewhere.
//
// A limb's medallion (LimbMedallion), on the whole tree, is the one approved with the overview: a warm ivory face in
// a double fillet of gold, a green line drawing of what the branch is about, and its name on a cream tag over the
// disc's lower edge. Every limb's is the same disc; a badge is added only where every skill of the branch is
// confirmed.
//
// A part's or a skill's medallion (Medallion), in a close-up, is the approved travertine face in its antique brass
// rim, the same picture for every part of every course. What changes from one to the next is laid on it by the page:
//
//   its material    the state of what it stands for, on the stone face: plain travertine (not checked yet), green
//                   enamel (learning), bronze (needs practice), gilt (confirmed), gilt with a patina (review due)
//   its rim         for a branch, how much of the brass is polished: the share of its skills that are confirmed
//   its engraving   what kind of part it is, a lecture's number, or a pictogram where the hierarchy names one
//   how it lies     turned as the bark faces under it, lit as the bark is lit, shadowed where it touches the wood
//

import { MEDALLION, type PlateSeat } from '../../../lib/knowledge-tree/plate'
import type { LabelSide } from '../../../lib/knowledge-tree/labels'
import type { TreeNode } from '../../../lib/knowledge-tree/structure'
import { branchFinish, confirmedLine, LEAF_FINISH, type Finish, type Tally } from '../../../lib/knowledge-tree/summary'
import { STATE_LABEL } from '../../../lib/mastery'
import { BookGlyph, CheckGlyph, GroupGlyph, LeafGlyph, PICTOGRAMS, Pictogram, ReviewGlyph, SprigGlyph, TempleGlyph } from '../glyphs'

/** Where a seat is and how the bark faces and is lit there, as the styles read it. */
export function seatVars(seat: PlateSeat): React.CSSProperties {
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
    '--ta': ((Math.atan2(-Math.sin(rx), Math.sin(ry)) * 180) / Math.PI).toFixed(1),
    '--tf': (Math.cos(rx) * Math.cos(ry)).toFixed(4),
  } as React.CSSProperties
}

const pct = (v: number) => `${(v * 100).toFixed(2)}%`

/** The approved medallion and where its stone face is, for the styles: set once on the scene. */
export const MEDALLION_VARS = {
  '--medal': `url(${MEDALLION.src})`,
  '--mf-l': pct(MEDALLION.face.cx - MEDALLION.face.rx),
  '--mf-t': pct(MEDALLION.face.cy - MEDALLION.face.ry),
  '--mf-w': pct(MEDALLION.face.rx * 2),
  '--mf-h': pct(MEDALLION.face.ry * 2),
  '--mf-cx': pct(MEDALLION.face.cx),
  '--mf-cy': pct(MEDALLION.face.cy),
  '--mf-rx': pct(MEDALLION.face.rx),
  '--mf-ry': pct(MEDALLION.face.ry),
  '--mf-turn': `${MEDALLION.face.turn}deg`,
} as React.CSSProperties

/** How large a close-up's medallion is in the hierarchy: a part of a branch, or a skill beside its concept. */
export type MedallionRank = 'part' | 'skill'

/** What a medallion says in words: what it is, and where it stands. */
export function medallionName(node: TreeNode, tally: Tally | null): string {
  if (node.kind === 'leaf') return `${node.label}. ${STATE_LABEL[node.state ?? 'new']}.`
  return `${node.caption ? `${node.caption}: ` : ''}${node.label}. ${tally && tally.skills > 0 ? confirmedLine(tally) : 'No skills yet'}${tally?.counts.review ? `, ${tally.counts.review} due for review` : ''}.`
}

/** Its material now; `waiting` (a light is on its way to it) keeps the one it had before the skill was confirmed. */
export function medallionFinish(node: TreeNode, tally: Tally | null, waiting: boolean): Finish {
  const now = node.kind === 'leaf' ? LEAF_FINISH[node.state ?? 'new'] : tally ? branchFinish(tally) : 'stone'
  return waiting && now === 'gold' ? 'enamel' : now
}

function Engraving({ node, number, size }: { node: TreeNode; number: number | null; size: number }) {
  if (node.icon && PICTOGRAMS[node.icon]) return <Pictogram name={node.icon} size={Math.round(size * 0.46)} />
  if (node.ref.kind === 'lecture' && number !== null) return <span className="tok-plate-medal-number">{number}</span>
  // A skill's medallion is small: its sprig takes more of the face, so it still reads.
  if (node.kind === 'leaf') return <SprigGlyph size={Math.round(size * (size < 50 ? 0.62 : 0.5))} />
  if (node.ref.kind === 'topic') return <TempleGlyph size={Math.round(size * 0.46)} />
  if (node.ref.kind === 'concept') return <LeafGlyph size={Math.round(size * 0.44)} />
  return <GroupGlyph size={Math.round(size * 0.42)} />
}

export function Medallion({
  node,
  seat,
  tally,
  rank,
  number = null,
  open = false,
  selected = false,
  dim = false,
  index = 0,
  light = null,
  held = 0,
  expandable,
  onPress,
  onHot,
}: {
  node: TreeNode
  seat: PlateSeat
  tally: Tally | null
  rank: MedallionRank
  /** A lecture's place in the course, engraved on its medallion. */
  number?: number | null
  open?: boolean
  selected?: boolean
  /** Stepped back: another part has the student's attention. */
  dim?: boolean
  /** Its turn among those that come out together. */
  index?: number
  /** A light is running to it: when it arrives (ms). */
  light?: { run: number } | null
  /**
   * How many skills it holds (itself, if it is one) were just confirmed and wait for that light: until it arrives,
   * the medallion keeps the look it had before, and so does every medallion above it.
   */
  held?: number
  /** Pressing it opens or closes something (a branch), rather than selecting it (a skill). */
  expandable: boolean
  onPress: () => void
  /** The pointer or the keyboard is on it (true) or has left it (false). */
  onHot?: (hot: boolean) => void
}) {
  const finish = medallionFinish(node, tally, held > 0)
  const share = tally && tally.skills > 0 ? tally : null
  const confirmedShown = share ? Math.max(0, share.counts.confirmed - held) : 0
  return (
    <div
      className={`tok-plate-node${open ? ' is-open' : ''}${selected ? ' is-selected' : ''}${dim ? ' is-dim' : ''}${light ? ' is-lighting' : ''}`}
      style={{ ...seatVars(seat), '--i': index, ...(light ? { '--delay': `${light.run - 90}ms` } : {}) } as React.CSSProperties}
      data-node={node.id}
      data-rank={rank}
    >
      <div className="tok-plate-occlude" data-masked={seat.hidden > 0.002 ? '' : undefined}>
        <button
          type="button"
          className="tok-plate-medal"
          data-finish={finish}
          // How much of its rim is polished: none of it, all of it, or the share said in --c (and --r, a patina).
          data-share={share ? (confirmedShown >= share.skills ? 'all' : confirmedShown + share.counts.review === 0 ? 'none' : 'part') : undefined}
          style={share ? ({ '--c': (confirmedShown / share.skills).toFixed(3), '--r': (share.counts.review / share.skills).toFixed(3) } as React.CSSProperties) : undefined}
          aria-label={medallionName(node, tally)}
          title={node.label}
          {...(expandable ? { 'aria-expanded': open } : { 'aria-pressed': selected })}
          onClick={(e) => {
            e.stopPropagation()
            onPress()
          }}
          onPointerEnter={onHot && (() => onHot(true))}
          onPointerLeave={onHot && (() => onHot(false))}
          onFocus={onHot && (() => onHot(true))}
          onBlur={onHot && (() => onHot(false))}
        >
          {share && <span className="tok-plate-medal-rim" />}
          <span className="tok-plate-medal-face">
            <span className="tok-plate-medal-glyph">
              <Engraving node={node} number={number} size={seat.size} />
            </span>
          </span>
          <span className="tok-plate-medal-light" />
          <span className="tok-plate-medal-glint" />
          {node.kind === 'leaf' && node.state === 'review' && (
            <span className="tok-badge" aria-hidden="true">
              <ReviewGlyph size={10} />
            </span>
          )}
        </button>
      </div>
    </div>
  )
}

/**
 * The gradients of the limb medallion's gold and of its face: drawn once in a scene, used by every medallion in it.
 * (Taken from the approved medallion files, where each carried its own copy.)
 */
export function LimbMedallionInks({ uid }: { uid: string }) {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${uid}-gold`} x2=".75" y2="1">
          <stop stopColor="#fff1b7" />
          <stop offset=".24" stopColor="#e7bf6b" />
          <stop offset=".48" stopColor="#9c651e" />
          <stop offset=".72" stopColor="#d7a344" />
          <stop offset="1" stopColor="#805520" />
        </linearGradient>
        <radialGradient id={`${uid}-face`} cx=".31" cy=".26" r=".9">
          <stop stopColor="#fff9de" />
          <stop offset=".78" stopColor="#f7e9bf" />
          <stop offset="1" stopColor="#e8d39c" />
        </radialGradient>
      </defs>
    </svg>
  )
}

/** What is drawn on a limb's medallion: the pictogram its hierarchy names, a lecture's number, or what kind of part it is. */
function LimbDrawing({ node, number }: { node: TreeNode; number: number | null }) {
  if (node.icon && PICTOGRAMS[node.icon]) return <Pictogram name={node.icon} size={48} />
  if (node.ref.kind === 'lecture' && number !== null)
    return (
      <text x="24" y="25" textAnchor="middle" dominantBaseline="central" className="tok-plate-area-number" fontSize={number > 99 ? 22 : number > 9 ? 28 : 34}>
        {number}
      </text>
    )
  if (node.ref.kind === 'lecture') return <BookGlyph size={48} />
  if (node.ref.kind === 'topic') return <TempleGlyph size={48} />
  if (node.ref.kind === 'concept') return <LeafGlyph size={48} />
  return <GroupGlyph size={48} />
}

/** Whether every skill of a branch is confirmed: the one thing its medallion's badge says. */
export const fullyConfirmed = (tally: Tally | null, held = 0) => !!tally && tally.skills > 0 && tally.counts.confirmed - held >= tally.skills

/**
 * A main branch's medallion on its limb of the whole tree, as approved: the disc and its name are one button. The
 * frame is the approved file's (96 units across); the drawing takes the 48 units in its middle.
 */
export function LimbMedallion({
  node,
  seat,
  tally,
  uid,
  number = null,
  limb,
  open = false,
  dim = false,
  fresh = false,
  light = null,
  held = 0,
  limit = 44,
  onPress,
  onIntent,
}: {
  node: TreeNode
  /** Where it sits, and how large its disc is (pixels of the picture). */
  seat: PlateSeat
  tally: Tally | null
  /** The scene's own prefix: where LimbMedallionInks put the gradients. */
  uid: string
  /** A lecture's place in the course, drawn on its medallion where its hierarchy names no drawing. */
  number?: number | null
  /** The limb it is on (for tests and for looking at the page). */
  limb?: string
  open?: boolean
  /** Stepped back: another limb has the student's attention. */
  dim?: boolean
  /** It joined the course since the last visit: it settles onto the wood. */
  fresh?: boolean
  /** A light is running to it: when it arrives (ms). */
  light?: { run: number } | null
  /** Skills just confirmed that wait for the light: until it arrives, they don't count toward the badge. */
  held?: number
  limit?: number
  onPress: () => void
  /** The pointer or the keyboard has come to it: the student may be about to open it. */
  onIntent?: () => void
}) {
  const confirmed = fullyConfirmed(tally, held)
  return (
    <div
      className={`tok-plate-node${open ? ' is-open' : ''}${dim ? ' is-dim' : ''}${light ? ' is-lighting' : ''}${fresh ? ' is-new' : ''}`}
      style={{ ...seatVars(seat), ...(light ? { '--delay': `${light.run - 90}ms` } : {}) } as React.CSSProperties}
      data-node={node.id}
      data-rank="limb"
      data-limb={limb}
    >
      <button
        type="button"
        className="tok-plate-area"
        // Only what the records say: every skill of the branch confirmed. Never because it is open or selected.
        data-mastery={confirmed ? 'confirmed' : undefined}
        // Its name says the same in words: "11 of 11 skills confirmed".
        aria-label={medallionName(node, tally)}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation()
          onPress()
        }}
        onPointerEnter={onIntent}
        onFocus={onIntent}
      >
        <span className="tok-plate-area-face">
          <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
            <circle cx="48" cy="48" r="46.3" fill={`url(#${uid}-gold)`} stroke="#8c662e" strokeWidth="1.2" />
            <circle cx="48" cy="47.3" r="43.7" stroke="#ffe8a9" strokeWidth="1.1" fill={`url(#${uid}-face)`} />
            <circle cx="48" cy="47.3" r="41.5" fill="none" stroke="#c19a55" strokeWidth="1" />
            <g transform="translate(24 22)" className="tok-plate-area-drawing">
              <LimbDrawing node={node} number={number} />
            </g>
          </svg>
          {confirmed && (
            <span className="tok-plate-area-badge">
              <CheckGlyph size={11} />
            </span>
          )}
        </span>
        <span className="tok-plate-area-name">{node.label.length > limit ? `${node.label.slice(0, limit - 1).trimEnd()}…` : node.label}</span>
      </button>
    </div>
  )
}

/** A medallion's name, on a forest-green plaque beside it. For the eye only: the button itself carries the name. */
export function Plaque({
  node,
  seat,
  side,
  rank,
  golden = false,
  quiet = false,
  limit = 44,
  shift = 0,
}: {
  node: TreeNode
  seat: PlateSeat
  side: LabelSide
  rank: MedallionRank
  /** Above or below its medallion: how far it is moved sideways (screen pixels) to stay clear of what covers the scene. */
  shift?: number
  golden?: boolean
  /** Not shown: its medallion has stepped back, or is a skill nobody points at. */
  quiet?: boolean
  limit?: number
}) {
  return (
    <div
      className={`tok-plate-name${quiet ? ' is-quiet' : ''}`}
      style={shift ? ({ ...seatVars(seat), '--shift': `${shift}px` } as React.CSSProperties) : seatVars(seat)}
      data-side={side}
      data-rank={rank}
      data-name-of={node.id}
      aria-hidden="true"
    >
      <span>
        <b>{node.label.length > limit ? `${node.label.slice(0, limit - 1).trimEnd()}…` : node.label}</b>
        {golden && <CheckGlyph className="tok-check" />}
      </span>
    </div>
  )
}
