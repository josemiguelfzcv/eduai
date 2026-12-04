// The medallions and their labels: HTML over the painted tree, so each is a real button a keyboard reaches and a
// screen reader names, and each label stays the size it is on screen whatever the zoom.

import { memo } from 'react'
import type { LabelSide } from '../../lib/knowledge-tree/labels'
import type { TreeLayout } from '../../lib/knowledge-tree/placement'
import type { TreeStructure } from '../../lib/knowledge-tree/structure'
import { confirmedLine, confirmedShare, LEAF_FINISH, branchFinish, type Tally } from '../../lib/knowledge-tree/summary'
import { STATE_LABEL } from '../../lib/mastery'
import { BookGlyph, CheckGlyph, GroupGlyph, ReviewGlyph, SprigGlyph } from './glyphs'

export const shorten = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

export type TreeNodesProps = {
  layout: TreeLayout
  structure: TreeStructure
  tallies: Record<string, Tally>
  /** Ids in the order a keyboard visits them. */
  order: string[]
  selected: string | null
  focusBranch: string | null
  expanded: readonly string[]
  /** Labels with room to show, and on which side of their medallion. */
  labels: ReadonlyMap<string, LabelSide>
  onOpen: (id: string) => void
  onReveal: (id: string) => void
}

export const TreeNodes = memo(function TreeNodes({ layout, structure, tallies, order, selected, focusBranch, expanded, labels, onOpen, onReveal }: TreeNodesProps) {
  return (
    <div className="tok-nodes">
      {order.map((id) => {
        const ln = layout.nodes[id]
        const node = structure.nodes[id]
        if (!ln?.shown || !node || node.kind === 'root') return null
        const leaf = node.kind === 'leaf'
        const tally = leaf ? null : tallies[id]
        const finish = leaf ? LEAF_FINISH[node.state ?? 'new'] : branchFinish(tally!)
        const inFocus = !!focusBranch && (id === focusBranch || node.parent === focusBranch)
        const dim = !!focusBranch && !inFocus
        const open = expanded.includes(id)
        const confirmed = leaf ? node.state === 'confirmed' : finish === 'gold'
        const name = leaf
          ? `${node.label}. ${STATE_LABEL[node.state ?? 'new']}.`
          : `${node.caption ? `${node.caption}: ` : ''}${node.label}. ${confirmedLine(tally!)}${tally!.counts.review ? `, ${tally!.counts.review} due for review` : ''}.`
        const style = {
          '--x': ln.x.toFixed(2),
          '--y': ln.y.toFixed(2),
          '--half': (ln.size / 2).toFixed(1),
          ...(leaf && ln.olive ? { '--ox': ln.olive.x.toFixed(2), '--oy': ln.olive.y.toFixed(2) } : {}),
        } as React.CSSProperties
        return (
          <div
            key={id}
            className={`tok-node${leaf ? ' is-leaf' : ''}${inFocus ? ' is-focus' : ''}${dim ? ' is-dim' : ''}${selected === id ? ' is-selected' : ''}`}
            style={style}
            data-node={id}
            data-from={leaf ? '' : undefined}
          >
            <div className="tok-node-scale">
              <button
                type="button"
                className="tok-medallion"
                data-finish={finish}
                aria-label={name}
                title={node.label}
                {...(leaf ? { 'aria-pressed': selected === id } : { 'aria-expanded': open })}
                onClick={(e) => {
                  e.stopPropagation()
                  onOpen(id)
                }}
                onFocus={() => onReveal(id)}
              >
                {!leaf && tally && tally.skills > 0 && (
                  <span
                    className="tok-ring"
                    style={{ '--c': confirmedShare(tally).toFixed(3), '--r': (tally.counts.review / tally.skills).toFixed(3) } as React.CSSProperties}
                  />
                )}
                <span className="tok-glyph">
                  {leaf ? <SprigGlyph /> : node.ref.kind === 'group' ? <GroupGlyph /> : <BookGlyph />}
                </span>
                {leaf && node.state === 'review' && (
                  <span className="tok-badge" aria-hidden="true">
                    <ReviewGlyph size={10} />
                  </span>
                )}
              </button>
            </div>
            <div className="tok-label-anchor" data-side={labels.get(id) ?? 'below'} aria-hidden="true">
              <span className="tok-label" {...(labels.has(id) ? { 'data-shown': '' } : {})}>
                <span className="tok-label-text">{shorten(node.label, leaf ? 34 : 32)}</span>
                {confirmed && <CheckGlyph className="tok-check" />}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
})
