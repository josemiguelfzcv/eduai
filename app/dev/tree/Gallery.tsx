'use client'

// The Tree of Knowledge on SYNTHETIC courses: every size and every change the tree has to take, without an account,
// a database or a model. Nothing here is a student's data. The frame around the tree stands where the app's sidebar
// and top bar would; it is only a placeholder.

import { useMemo, useState, useSyncExternalStore } from 'react'
import { TreeOfKnowledge, type TreeActions } from '../../components/knowledge/TreeOfKnowledge'
import { treeFixtures } from '../../lib/knowledge-tree/fixtures'
import type { SnapshotStore } from '../../lib/knowledge-tree/snapshot'
import { FrameMeter } from '../FrameMeter'

const memoryStore = (): SnapshotStore => {
  const kept = new Map<string, string>()
  return { read: (k) => kept.get(k) ?? null, write: (k, v) => void kept.set(k, v) }
}

const subscribeToNothing = () => () => {}

export function TreeGallery() {
  const fixtures = useMemo(() => treeFixtures(), [])
  // The course in the address (?fixture=thirty), until one is picked here.
  const asked = useSyncExternalStore(subscribeToNothing, () => new URLSearchParams(window.location.search).get('fixture'), () => null)
  const [picked, setPicked] = useState<string | null>(null)
  const id = picked ?? asked ?? 'ten'
  const [after, setAfter] = useState(false)
  const [reduced, setReduced] = useState(false)
  const [frame, setFrame] = useState(true)
  const [note, setNote] = useState<string | null>(null)
  // Rendered in the browser only: the tree measures the room it has.
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false)
  const fixture = fixtures.find((f) => f.id === id) ?? fixtures[0]
  const detail = fixture.before && !after ? fixture.before : fixture.detail
  // A memory of the last visit per fixture: a change applied shows as one.
  const memory = useMemo(() => ({ store: memoryStore(), key: `dev:${fixture.id}` }), [fixture.id])
  const actions = useMemo<TreeActions>(
    () => ({
      openLecture: (lecture) => setNote(`Would open lecture ${lecture} in the Learning Workspace (not in the gallery).`),
      quickCheck: async (o) => setNote(`Would start a Quick Check ${JSON.stringify(o)} (not in the gallery: it writes questions with a model).`),
      addMaterialHref: null,
    }),
    [],
  )

  const choose = (next: string) => {
    setPicked(next)
    setAfter(false)
    setNote(null)
    const url = new URL(window.location.href)
    url.searchParams.set('fixture', next)
    window.history.replaceState(null, '', url)
  }

  return (
    <div className="flex h-dvh flex-col bg-[#f3ede1] text-[#202d24]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#e1d6c2] bg-[#fbf8f1] px-5 py-2.5 text-[13px]">
        <strong className="font-display text-[17px]">Tree of Knowledge · development</strong>
        <span className="rounded-full bg-[#7a2f14] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#fff7ec]">Synthetic data</span>
        <label className="flex items-center gap-2">
          Course
          <select value={fixture.id} onChange={(e) => choose(e.target.value)} className="rounded-md border border-[#d9cdb9] bg-white px-2 py-1">
            {fixtures.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        {fixture.before && (
          <button type="button" onClick={() => setAfter((a) => !a)} className="rounded-full bg-[#1c4430] px-3.5 py-1 font-semibold text-[#f5f0e5]">
            {after ? 'Show the course before' : 'Apply the change'}
          </button>
        )}
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={reduced} onChange={(e) => setReduced(e.target.checked)} /> Reduced motion
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={frame} onChange={(e) => setFrame(e.target.checked)} /> App frame
        </label>
        <span className="text-[#5b665e]">
          <FrameMeter />
        </span>
        <span className="basis-full text-[12.5px] text-[#4d5a51]">
          {fixture.note} Keyboard: Tab through the branches, Enter to explore, Escape to go back, + and − to zoom, 0 for the whole tree.
          {note ? <b className="ml-2 text-[#7a2f14]">{note}</b> : null}
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1">
        {frame && (
          <div className="w-[280px] flex-none rounded-r-[30px] bg-[linear-gradient(180deg,#1a4428,#133a22_55%,#0f3320)] p-6 text-[13px] text-[#e9dcae]/70">
            Sidebar (placeholder)
          </div>
        )}
        <div className="relative min-w-0 flex-1">
          {mounted && (
            <TreeOfKnowledge
              key={`${fixture.id}`}
              detail={detail}
              problem={fixture.problem ?? null}
              onRetry={() => setNote('Would load the course again.')}
              actions={actions}
              memory={memory}
              demo="Synthetic"
              fill
              reducedMotion={reduced ? true : undefined}
            />
          )}
        </div>
      </div>
    </div>
  )
}
