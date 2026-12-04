'use client'

// The Tree of Knowledge as a list: the same course, lecture by lecture in the course's order, each skill with the
// policy's state and its own sentence — what the Knowledge Map list has always shown, grouped as the tree is. For
// reading at a glance, for the keyboard, and for screen readers.

import { useState } from 'react'
import type { AcademicCourse } from '../../lib/knowledge-tree/academic'
import type { TreeAction } from '../../lib/knowledge-tree/interaction'
import { nodeId } from '../../lib/knowledge-tree/relations'
import { inGrowthOrder, leavesUnder, OTHER_GROUP, type TreeStructure } from '../../lib/knowledge-tree/structure'
import { confirmedLine, type Tally } from '../../lib/knowledge-tree/summary'
import { StateChip } from '../study/Closure'
import type { TreeActions } from './TreeInspector'

export function TreeList({
  course,
  structure,
  tallies,
  act,
  actions,
  top,
}: {
  course: AcademicCourse
  structure: TreeStructure
  tallies: Record<string, Tally>
  act: (a: TreeAction) => void
  actions: TreeActions
  /** Where the list starts: under the page's heading, so nothing scrolls beneath it. */
  top: number
}) {
  const [starting, setStarting] = useState<'quick_check' | 'guided_review' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  // By lecture, in the course's order. Another hierarchy (areas, then concepts) is listed as it is, main branches first.
  const groups =
    structure.strategy === 'lectures'
      ? [...course.lectures.map((l) => nodeId('lecture', l.id)).filter((id) => structure.nodes[id]), ...(structure.nodes[OTHER_GROUP] ? [OTHER_GROUP] : [])]
      : inGrowthOrder(structure, structure.nodes[structure.root]?.children ?? [])
  const toPractice = Object.values(structure.nodes).some((n) => n.kind === 'leaf' && n.state !== 'confirmed')
  const start = async (mode: 'quick_check' | 'guided_review') => {
    if (!actions.quickCheck) return
    setStarting(mode)
    setProblem(null)
    try {
      await actions.quickCheck({ mode })
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not start the session.')
      setStarting(null)
    }
  }
  const show = (id: string) => {
    act({ type: 'open', id })
    act({ type: 'view', view: 'tree' })
  }
  return (
    <div className="tok-listview" data-tok-scroll="" style={{ top }}>
      <div className="mx-auto max-w-[860px]">
        {actions.quickCheck && toPractice && (
          <div className="mb-5 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={starting !== null}
              onClick={() => start('guided_review')}
              className="inline-flex items-center rounded-full border border-[#dcc9a3] bg-[#fffbf4] px-5 py-2.5 text-[0.88rem] font-semibold text-[#1c4430] hover:border-[#c3a364] disabled:opacity-60"
            >
              {starting === 'guided_review' ? 'Writing the review' : 'Guided Review'}
            </button>
            <button
              type="button"
              disabled={starting !== null}
              onClick={() => start('quick_check')}
              className="inline-flex items-center rounded-full bg-[#1c4430] px-5 py-2.5 text-[0.88rem] font-semibold text-[#f5f0e5] hover:bg-[#245238] disabled:opacity-60"
            >
              {starting === 'quick_check' ? 'Writing questions' : 'Quick Check'}
            </button>
          </div>
        )}
        {problem && (
          <p role="alert" className="mb-4 text-[#8a3b1c]">
            {problem}
          </p>
        )}
        {groups.length === 0 && (
          <p className="rounded-[18px] border border-[#e6dcc8] bg-white/80 px-6 py-5 text-[0.95rem] text-[#45524a]">
            Ideas show up here once Lyceo has read a lecture of this course.
          </p>
        )}
        {groups.map((gid) => {
          const g = structure.nodes[gid]
          const t = tallies[gid]
          // Its skills; under a branch of its own (a concept), with that branch's name over them.
          const kids = inGrowthOrder(structure, g.children).flatMap((k) =>
            structure.nodes[k].kind === 'leaf' ? [k] : [k, ...leavesUnder(structure, k)],
          )
          return (
            <section key={gid} aria-labelledby={`tok-l-${gid}`} className="mb-4 rounded-[20px] border border-[#e6dcc8] bg-[#fffdf8]/90 px-6 py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id={`tok-l-${gid}`} className="font-display text-[1.25rem] font-semibold text-[#193d2b]">
                  {g.caption && g.ref.kind === 'lecture' ? <span className="mr-2 font-sans text-[0.8rem] font-semibold tracking-[0.08em] text-[#8a7343]">{g.caption.split(' of ')[0]}</span> : null}
                  {g.label}
                </h2>
                <p className="text-[0.84rem] text-[#4d5a51]">{t.skills ? confirmedLine(t) : 'No skills mapped yet'}</p>
              </div>
              {kids.length > 0 && (
                <ul className="mt-2 divide-y divide-[#efe5d5]">
                  {kids.map((k) => {
                    if (structure.nodes[k].kind !== 'leaf')
                      return (
                        <li key={k} className="pb-1 pt-3.5">
                          <h3 className="font-sans text-[0.74rem] font-semibold uppercase tracking-[0.1em] text-[#8a7343]">{structure.nodes[k].label}</h3>
                        </li>
                      )
                    const skill = course.skills.find((s) => nodeId('skill', s.id) === k)
                    if (!skill) return null
                    return (
                      <li key={k} className="py-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-display text-[1.05rem] font-medium text-[#1d1c19]">{skill.name}</span>
                          <StateChip state={skill.state} label={skill.stateLabel} />
                          <button type="button" onClick={() => show(k)} className="ml-auto text-[0.8rem] font-medium text-[#2a5a40] underline-offset-2 hover:underline">
                            Show in tree
                          </button>
                        </div>
                        <p className="mt-1 text-[0.86rem] text-ink-soft">{skill.next ? `${skill.reason} ${skill.next}` : skill.reason}</p>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
