'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import { BST_CODE, BST_START_LINES, bstKeys, bstRoles, bstRun, stepWords, type BstSpec, type BstState, type BstStep } from '../../lib/figures/bst'
import { Pill } from './controls'
import { GREEN, INK, ORANGE, PAPER, SOFT } from './palette'
import { useWidth } from './useWidth'
import type { FigureViewProps } from './view'

// Searching a binary search tree, drawn: the tree the keys build, the search one comparison at a time, the line of
// code each comparison is, and the comparisons so far. All four come from one run (lib/figures/bst), so they agree.

const DELAY = { slow: 1700, normal: 1000, fast: 500 } as const
type Speed = keyof typeof DELAY
const SIGN = { equal: '=', less: '<', greater: '>' } as const

export default function BstSearch({ spec, state, onChange, expanded }: FigureViewProps<BstSpec, BstState>) {
  const [ref, width, measured] = useWidth<HTMLDivElement>()
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>('normal')
  /** What is being typed into "Search for", until it is a whole number. */
  const [draft, setDraft] = useState<string | null>(null)
  const group = useId()

  const { tree, trace } = useMemo(() => bstRun(spec, state), [spec, state])
  const may = (control: BstSpec['controls'][number]) => spec.controls.includes(control)
  const total = trace.steps.length
  const step = Math.min(state.step, total)
  const taken = trace.steps.slice(0, step)
  const last: BstStep | null = step > 0 ? trace.steps[step - 1] : null
  const over = step >= total
  const running = playing && !over

  // Playing takes one step at a time, at the chosen pace, and stops by itself at the end.
  useEffect(() => {
    if (!running) return
    const timer = window.setTimeout(() => {
      if (step + 1 >= total) setPlaying(false)
      onChange({ ...state, step: step + 1 })
    }, DELAY[speed])
    return () => window.clearTimeout(timer)
  }, [running, step, total, speed, state, onChange])

  const go = (next: Partial<BstState>) => {
    setPlaying(false)
    onChange({ ...state, ...next })
  }

  // The tree's own layout: left to right by size, top to bottom by depth.
  const wide = width >= 720
  const treeWidth = wide ? Math.round(width * 0.56) : width
  const count = tree.nodes.length
  // Room on the left for the value being compared, which is written beside the node it is compared with (a value
  // of four characters, like -100, needs a little more).
  const padLeft = Math.max(44, 18 + 8.6 * String(state.target).length)
  const padRight = 14
  const slot = (treeWidth - padLeft - padRight) / count
  const r = Math.max(13, Math.min(expanded ? 22 : 19, slot * 0.6))
  const gap = (tree.levels <= 4 ? 60 : tree.levels <= 6 ? 50 : 44) * (expanded ? 1.15 : 1)
  const top = r + 22
  const missing = !trace.found && trace.wouldGo ? trace.wouldGo : null
  const height = Math.round(top + (tree.levels - 1 + (missing ? 1 : 0)) * gap + r + 18)
  const x = (rank: number) => padLeft + (rank + 0.5) * slot
  const y = (depth: number) => top + depth * gap
  const place = (index: number) => ({ x: x(tree.nodes[index].rank), y: y(tree.nodes[index].depth) })
  /** Where a key that isn't in the tree would hang. */
  const gapPlace = missing && {
    x: x(tree.nodes[missing.parent].rank) + (missing.side === 'left' ? -0.5 : 0.5) * slot,
    y: y(tree.nodes[missing.parent].depth + 1),
  }

  // What each node is to the search at the step shown, from the same run as everything else here.
  const { roles, walked } = useMemo(() => bstRoles(tree, trace, step), [tree, trace, step])

  const message =
    step === 0
      ? `Searching for ${state.target}. Start at the root, ${tree.nodes[0].key}.`
      : `Step ${step} of ${total}: ${stepWords(tree, state.target, last!)}.`
  const comparisons = trace.path.length
  const verdict = over ? `That took ${comparisons} comparison${comparisons === 1 ? '' : 's'}.` : null
  const [firstLine, lastLine] = last ? last.lines : BST_START_LINES
  const current = last && last.node !== null && last.relation !== 'empty' ? last : null

  return (
    <div ref={ref} className="font-sans text-[0.82rem] text-[#24231f]" style={{ visibility: measured ? undefined : 'hidden' }}>
      {(may('target') || may('order')) && (
        <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          {may('target') && (
            <label className="flex items-center gap-2">
              Search for
              <input
                type="number"
                inputMode="numeric"
                min={-999}
                max={999}
                step={1}
                value={draft ?? String(state.target)}
                onChange={(e) => {
                  const text = e.currentTarget.value
                  setDraft(text)
                  if (/^-?\d{1,3}$/.test(text.trim())) go({ target: Number(text), step: 0 })
                }}
                onBlur={() => setDraft(null)}
                className="h-8 w-[4.6rem] rounded-[8px] border border-[#dcc9a3] bg-white px-2 text-right font-semibold tabular-nums"
              />
              <span className="text-[#6d6b62]">or pick a node</span>
            </label>
          )}
          {may('order') && spec.compare && (
            <fieldset className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
              <legend className="sr-only">The order the keys were inserted in</legend>
              {[0, 1].map((order) => (
                <label key={order} className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name={group}
                    checked={state.order === order}
                    onChange={() => go({ order, step: 0 })}
                    className="size-4 accent-[#14704c]"
                  />
                  <span>
                    Inserted as <span className="tabular-nums">{bstKeys(spec, order).join(', ')}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
      )}

      <div className={wide ? 'flex items-start gap-6' : ''}>
        <div className="shrink-0" style={{ width: treeWidth }}>
          <div className="relative select-none" style={{ height }}>
            <svg width={treeWidth} height={height} className="block" role="img" aria-label="The binary search tree. Its description follows the figure.">
              {tree.nodes.map((node, index) => {
                if (node.parent === null) return null
                const a = place(node.parent)
                const b = place(index)
                const length = Math.hypot(b.x - a.x, b.y - a.y)
                const ux = (b.x - a.x) / length
                const uy = (b.y - a.y) / length
                const taken = walked[index] && walked[node.parent]
                const out = roles[index] === 'out'
                return (
                  <line
                    key={`e${index}`}
                    x1={a.x + ux * r}
                    y1={a.y + uy * r}
                    x2={b.x - ux * r}
                    y2={b.y - uy * r}
                    stroke={taken ? GREEN : INK}
                    strokeWidth={taken ? 2.5 : 1.25}
                    opacity={out ? 0.22 : taken ? 1 : 0.6}
                    className="transition-[opacity,stroke] duration-200 motion-reduce:transition-none"
                  />
                )
              })}
              {gapPlace && missing && step >= total - 1 && (
                <g>
                  {(() => {
                    const a = place(missing.parent)
                    const length = Math.hypot(gapPlace.x - a.x, gapPlace.y - a.y)
                    const ux = (gapPlace.x - a.x) / length
                    const uy = (gapPlace.y - a.y) / length
                    return <line x1={a.x + ux * r} y1={a.y + uy * r} x2={gapPlace.x - ux * r} y2={gapPlace.y - uy * r} stroke={ORANGE} strokeWidth={1.5} strokeDasharray="4 4" />
                  })()}
                  <circle cx={gapPlace.x} cy={gapPlace.y} r={r} fill={PAPER} stroke={ORANGE} strokeWidth={1.5} strokeDasharray="4 4" />
                  <text x={gapPlace.x} y={gapPlace.y + 4} textAnchor="middle" fontSize={11} fill={SOFT}>
                    empty
                  </text>
                </g>
              )}
              {tree.nodes.map((node, index) => {
                const { x: cx, y: cy } = place(index)
                const role = roles[index]
                const pick = may('target') ? () => go({ target: node.key, step: 0 }) : undefined
                return (
                  <g
                    key={`n${index}`}
                    {...(pick
                      ? {
                          role: 'button',
                          tabIndex: 0,
                          'aria-label': `Search for ${node.key}`,
                          onClick: pick,
                          onKeyDown: (e: React.KeyboardEvent) => {
                            if (e.key !== 'Enter' && e.key !== ' ') return
                            e.preventDefault()
                            pick()
                          },
                        }
                      : {})}
                    opacity={role === 'out' ? 0.3 : 1}
                    // A node ruled out fades; it is simply fainter at once for whoever asked for less motion.
                    className={`transition-opacity duration-200 motion-reduce:transition-none ${
                      pick ? 'cursor-pointer outline-none [&:focus-visible>circle:last-of-type]:stroke-[#24231f]' : ''
                    }`}
                  >
                    {role === 'next' && <circle cx={cx} cy={cy} r={r + 5} fill="none" stroke={ORANGE} strokeWidth={1.75} strokeDasharray="4 3.5" />}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={r}
                      fill={role === 'found' ? GREEN : role === 'current' ? '#fbe5d6' : role === 'visited' ? '#dcebe2' : PAPER}
                      stroke={role === 'found' || role === 'visited' ? GREEN : role === 'current' ? ORANGE : INK}
                      strokeWidth={role === 'current' ? 3 : role === 'found' || role === 'visited' ? 2 : 1.25}
                    />
                    <text
                      x={cx}
                      y={cy + 4.5}
                      textAnchor="middle"
                      fontSize={String(node.key).length > 3 ? 11 : 13}
                      fontWeight={role === 'current' || role === 'found' ? 700 : 500}
                      fill={role === 'found' ? PAPER : INK}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {node.key}
                    </text>
                    {/* The ring that shows which node the keyboard is on. */}
                    <circle cx={cx} cy={cy} r={r + 3} fill="none" stroke="transparent" strokeWidth={2} />
                  </g>
                )
              })}
            </svg>
            {current && current.node !== null && current.relation !== 'empty' && (
              // The comparison, written where it happens: the value searched for and the sign, then the node itself.
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -translate-x-full -translate-y-1/2 whitespace-nowrap rounded-[6px] border bg-[#fffaf3] px-1.5 py-0.5 text-[0.8rem] font-semibold tabular-nums leading-none"
                style={{ left: place(current.node).x - r - 6, top: place(current.node).y, borderColor: current.relation === 'equal' ? GREEN : ORANGE }}
              >
                {state.target} {SIGN[current.relation]}
              </span>
            )}
          </div>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[0.76rem] text-[#6d6b62]" aria-label="What the marks mean">
            <Key ring={ORANGE} fill="#fbe5d6" width={3} label="being compared" />
            <Key ring={ORANGE} fill={PAPER} width={1.75} dashed label="next" />
            <Key ring={GREEN} fill="#dcebe2" width={2} label="already compared" />
            <Key ring={INK} fill={PAPER} width={1.25} faded label="ruled out" />
          </ul>
        </div>

        <div className={`min-w-0 flex-1 ${wide ? '' : 'mt-3'}`}>
          <p className="min-h-[2.6em] font-sans text-[0.95rem] leading-snug" aria-live="polite" data-readout="step">
            {message}
            {verdict && <span className="font-semibold"> {verdict}</span>}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Pill onClick={() => go({ step: step - 1 })} disabled={step === 0}>
              Back
            </Pill>
            <Pill onClick={() => go({ step: step + 1 })} disabled={over}>
              Next
            </Pill>
            <Pill
              onClick={() => {
                if (running) return setPlaying(false)
                if (over) onChange({ ...state, step: 0 })
                setPlaying(true)
              }}
              pressed={running}
            >
              {running ? 'Pause' : over ? 'Play again' : 'Play'}
            </Pill>
            <label className="ml-1 flex items-center gap-1.5 text-[0.78rem] text-[#6d6b62]">
              Speed
              <select
                value={speed}
                onChange={(e) => setSpeed(e.currentTarget.value as Speed)}
                className="h-8 rounded-[8px] border border-[#dcc9a3] bg-[#fffbf4] px-1.5 text-[0.78rem] text-[#24231f]"
              >
                <option value="slow">Slow</option>
                <option value="normal">Normal</option>
                <option value="fast">Fast</option>
              </select>
            </label>
          </div>

          <ol className="mt-3 overflow-x-auto rounded-[10px] border border-[#ecdfca] bg-[#f8efe1] py-1.5 font-mono text-[0.78rem] leading-[1.7]" aria-label="The search, as code">
            {BST_CODE.map((line, i) => {
              const active = i + 1 >= firstLine && i + 1 <= lastLine
              return (
                <li
                  key={i}
                  aria-current={active ? 'step' : undefined}
                  className={`flex whitespace-pre border-l-[3px] pr-3 ${active ? 'border-[#e2621f] bg-[#fbe5d6] font-semibold' : 'border-transparent'}`}
                >
                  <span className="w-7 shrink-0 select-none pr-2 text-right text-[#8a8577]">{i + 1}</span>
                  <span>{line}</span>
                </li>
              )
            })}
          </ol>

          <div className="mt-3">
            <p className="text-[0.78rem] text-[#6d6b62]">
              Comparisons so far: <span className="font-semibold tabular-nums text-[#24231f]" data-readout="comparisons">{taken.filter((s) => s.node !== null).length}</span>
              {'. '}
              This tree has {tree.levels} level{tree.levels === 1 ? '' : 's'}, so no search in it needs more than {tree.levels}.
            </p>
            <ol className="mt-1.5 space-y-0.5 tabular-nums" aria-label="The comparisons made">
              {taken.map((s, i) => (
                <li key={i} className="flex gap-2">
                  <span className="w-5 shrink-0 text-right text-[#8a8577]">{i + 1}.</span>
                  {s.node === null || s.relation === 'empty' ? (
                    <span>nothing there: not found</span>
                  ) : (
                    <span>
                      {state.target} {SIGN[s.relation]} {tree.nodes[s.node].key}
                      <span className="text-[#6d6b62]">{s.relation === 'equal' ? ', found' : `, go ${s.side}`}</span>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  )
}

/** One entry of the tree's key: a small node drawn as the tree draws it, and what that look means. */
function Key({ ring, fill, width, dashed, faded, label }: { ring: string; fill: string; width: number; dashed?: boolean; faded?: boolean; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <svg width="18" height="18" aria-hidden="true" opacity={faded ? 0.3 : 1}>
        <circle cx="9" cy="9" r="6.5" fill={fill} stroke={ring} strokeWidth={width} strokeDasharray={dashed ? '3 2.5' : undefined} />
      </svg>
      {label}
    </li>
  )
}
