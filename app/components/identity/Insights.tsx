'use client'

import { useId, useState } from 'react'
import type { Insight } from '../../lib/learning-identity/types'
import { EmptyNote } from '../academy/board'
import { ChevronDownIcon, SearchIcon, SparkleIcon } from '../learn/icons'
import { BulbIcon } from './glyphs'
import { Closing } from './IdentityFrame'
import { useIdentity } from './IdentityProvider'
import { DEMO_DATA, ExampleBlock, Note, Panel } from './parts'

// Learning Insights: what Lyceo noticed, the example it rests on, what that may mean, and something to try. A
// proposed layout: the tab is part of the approved design, the detail below it was not drawn.
//
// Two things it never does. It does not present a suggestion as something Lyceo has already changed in how it
// teaches: nothing reads these to adapt a lesson. And with nothing observed it says so; it does not fill the page
// with a guess about the student.

function InsightCard({ insight, synthetic }: { insight: Insight; synthetic: boolean }) {
  const [why, setWhy] = useState(false)
  const id = useId()
  const teaching = insight.action.kind === 'teaching'
  return (
    <article data-insight={insight.id} className="rounded-[18px] border border-[#ecdcc3] bg-[#fdf4e8] px-6 pb-4 pt-[18px] shadow-[0_6px_20px_-12px_rgba(120,80,25,0.34)]">
      <div className="grid grid-cols-1 gap-x-8 gap-y-4 @4xl:grid-cols-[1.15fr_1fr]">
        <div>
          <p className="m-0 flex items-center gap-2 text-[0.74rem] font-medium uppercase tracking-[0.2em] text-[#4b4a43]">
            <SearchIcon size={16} /> Observed
          </p>
          <h3 className="mt-1 font-display text-[1.36rem] font-semibold leading-[1.2] text-[#1d1c19]">{insight.observed}</h3>
          <div className="mt-3">
            <ExampleBlock example={insight.example} synthetic={synthetic} />
          </div>
        </div>
        <div className="flex flex-col gap-3.5">
          <div>
            <p className="m-0 flex items-center gap-2 text-[0.74rem] font-medium uppercase tracking-[0.2em] text-[#4b4a43]">
              <BulbIcon size={16} /> What it may suggest
            </p>
            <p className="m-0 mt-1 text-[1rem] leading-[1.45] text-[#2b2a26]">{insight.suggests}</p>
          </div>
          <div className="rounded-[12px] bg-[#eef1e2] px-4 py-3">
            <p className="m-0 flex flex-wrap items-center gap-2 text-[0.74rem] font-medium uppercase tracking-[0.2em] text-[#1f4a2c]">
              <SparkleIcon size={16} /> {teaching ? 'Suggested teaching response' : 'Suggested next step'}
              <span className="rounded-full bg-[#fdf4e8] px-2 py-[1px] text-[0.7rem] normal-case tracking-normal text-[#4b4a43]">
                {teaching ? 'A suggestion. Lyceo has not changed how it teaches you.' : 'A suggestion, for you to try'}
              </span>
            </p>
            <p className="m-0 mt-1 font-display text-[1.14rem] font-semibold leading-[1.3] text-[#1d1c19]">{insight.action.text}</p>
          </div>
        </div>
      </div>
      <div className="mt-3 border-t border-[#ecdcc3] pt-2.5">
        <button type="button" aria-expanded={why} aria-controls={id} onClick={() => setWhy((v) => !v)} className="inline-flex items-center gap-1.5 text-[0.92rem] font-medium text-[#1f4a2c]">
          Why am I seeing this?
          <ChevronDownIcon size={15} className={`transition-transform motion-reduce:transition-none ${why ? 'rotate-180' : ''}`} />
        </button>
        <p id={id} hidden={!why} className="m-0 mt-1.5 max-w-[46rem] text-[0.94rem] leading-[1.45] text-[#4b4a43]">
          {insight.why} It is a pattern in what you did, read from the example above. It is not a score, and it does not mean it will always be so.
        </p>
      </div>
    </article>
  )
}

export function Insights() {
  const { data } = useIdentity()
  const synthetic = data.mode === 'demo'
  return (
    <div data-view="insights">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 max-w-[46rem] text-[1rem] leading-[1.45] text-[#33382f]">
          What Lyceo has noticed about how you learn. Each one comes with the example it rests on, what it may mean, and something to try.
        </p>
        {synthetic && <Note title={DEMO_DATA}>Demo data</Note>}
      </div>
      {data.insights.length ? (
        <div className="grid gap-3.5">
          {data.insights.map((i) => (
            <InsightCard key={i.id} insight={i} synthetic={synthetic} />
          ))}
        </div>
      ) : (
        <Panel icon={<BulbIcon size={28} />} title="Nothing to point out yet">
          <EmptyNote>
            Lyceo needs to see more of how you learn before it can point out a pattern. Nothing here means not enough has been observed. It does not mean something is wrong.
          </EmptyNote>
        </Panel>
      )}
      <Closing />
    </div>
  )
}
