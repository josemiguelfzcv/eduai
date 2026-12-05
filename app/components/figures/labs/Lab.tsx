'use client'

import './labs.css'
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react'
import { LABS, type LabId } from '../../../lib/figures/labs'
import { useFigureSettled } from '../Slot'
import SmoothTrack from './SmoothTrack'

// A lab in a lesson: its name, a way to ask Lyceo about it as it stands, the lab itself, and a way to put it back
// as it opened. Each lab's own code is downloaded by the first lesson that shows that lab.

const VIEWS: Record<Exclude<LabId, 'smooth-track'>, ComponentType> = {
  'three-world-drop': lazy(() => import('./ThreeWorldDrop')),
  'planet-orbit': lazy(() => import('./PlanetOrbit')),
  'bond-dipoles': lazy(() => import('./BondDipoles')),
  'commuter-table': lazy(() => import('./CommuterTable')),
}

type Ask = (context: { sectionId: string; quote?: string }) => void

export default function Lab({ id, sectionId, note, onAsk }: { id: LabId; sectionId: string; /** A line under the lab's name: where it belongs. */ note?: string; onAsk?: Ask }) {
  const lab = LABS[id]
  const frame = useRef<HTMLIFrameElement | null>(null)
  const root = useRef<HTMLElement | null>(null)
  // Resetting a lab draws it again from nothing: every lab keeps its own state.
  const [version, setVersion] = useState(0)
  // The lesson holds the lab's place until it is told the lab is on the page (Slot).
  const settled = useFigureSettled()
  useEffect(() => {
    settled(true)
  }, [settled])

  /** The lab as it stands, in words: its readings, or the sentence the track keeps of itself. */
  function ask() {
    const words =
      id === 'smooth-track'
        ? frame.current?.contentDocument?.getElementById('words')?.textContent
        : [...(root.current?.querySelectorAll('.ml-values div') ?? [])].map((row) => `${row.querySelector('dt')?.textContent ?? ''} ${row.querySelector('dd')?.textContent ?? ''}`).join('. ')
    onAsk?.({ sectionId, quote: `Figure: ${lab.title}. ${words || ''}`.slice(0, 1200) })
  }

  const View = id === 'smooth-track' ? null : VIEWS[id]
  return (
    <section className="maya-lab" ref={root} data-lab={id} aria-label={`Figure: ${lab.title}`}>
      <header className="ml-head">
        <div>
          <h3 aria-label={`Interactive figure: ${lab.title}`}>{lab.title}</h3>
          <small>Lyceo figure · {note ?? lab.subject}</small>
        </div>
        {onAsk && (
          <button type="button" onClick={ask}>
            Ask about this
          </button>
        )}
      </header>
      {View ? (
        <>
          <div key={version}>
            <Suspense fallback={<div className="h-[260px] animate-pulse rounded-[10px] bg-[#eef0ea] motion-reduce:animate-none" role="status" aria-label="Drawing the figure" />}>
              <View />
            </Suspense>
          </div>
          <button type="button" className="ml-reset" onClick={() => setVersion((v) => v + 1)}>
            Reset figure
          </button>
        </>
      ) : (
        <SmoothTrack frame={frame} />
      )}
    </section>
  )
}
