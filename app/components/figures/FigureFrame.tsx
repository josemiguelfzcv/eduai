'use client'

import { useEffect, useState } from 'react'
import { ChatIcon, CloseIcon } from '../learn/icons'
import { Pill } from './controls'
import { Rich } from './text'

// The frame every figure sits in: its title, what it is for, what to look for, the drawing and its controls, and the
// same few actions everywhere (ask about it, put it back as it was, see it larger, read it in words). It is drawn as
// the Learning Workspace draws a lesson (learn/workspace.css): one quiet border on the page's own white, the title
// in the lesson's sans, so a figure reads as part of the page it explains.

export type FrameProps = {
  title: string
  goal: string
  look?: string
  pages?: number[]
  /** The figure as it stands, in words: computed, never written by a model. */
  description: string
  /** The student has changed something since it opened. */
  changed: boolean
  onReset: () => void
  /** Asks Lyceo about the figure as it stands. Absent where there is nobody to ask. */
  onAsk?: () => void
  /** True in the larger view, which closes instead of opening. */
  expanded: boolean
  onExpand?: () => void
  onClose?: () => void
  expandRef?: React.Ref<HTMLButtonElement>
  children: React.ReactNode
}

const OWN = 'A figure Lyceo drew to explain this idea. It isn’t taken from your lecture.'
const FROM_PAGES =
  'Lyceo drew this figure using values stated on those pages. It doesn’t reproduce a drawing from your lecture: Lyceo reads the text of your material, not its images.'

/** "values from p. 3" or "values from pp. 3, 4". */
const fromPages = (pages: number[]) => `values from ${pages.length > 1 ? 'pp.' : 'p.'} ${pages.join(', ')}`

/** A value once it has stopped changing for a moment, so a screen reader hears where a drag ended, not every step. */
function useSettled<T>(value: T, ms = 700) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return settled
}

export function FigureFrame(p: FrameProps) {
  const [words, setWords] = useState(false)
  const said = useSettled(p.description)
  const pages = p.pages?.length ? p.pages : null
  const name = p.title.replace(/\$/g, '')
  return (
    <section className="lw-figure-frame" aria-label={`Figure: ${name}`}>
      <header className="lw-figure-head">
        <h3 className="lw-figure-title">
          <Rich text={p.title} />
          <span title={pages ? FROM_PAGES : OWN} className="lw-figure-tag">
            Lyceo figure{pages ? ` · ${fromPages(pages)}` : ''}
          </span>
        </h3>
        {p.onAsk && (
          <button
            type="button"
            onClick={p.onAsk}
            aria-label={`Ask about this figure: ${name}`}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full px-2.5 py-1 font-sans text-[13px] font-medium text-grove hover:bg-grove/[0.07]"
          >
            <ChatIcon size={16} />
            <span>Ask about this</span>
          </button>
        )}
        {p.expanded && p.onClose && (
          <button
            type="button"
            onClick={p.onClose}
            aria-label="Close the larger view"
            className="inline-flex size-8 shrink-0 items-center justify-center self-start rounded-full text-ws-ink hover:bg-ink/[0.07]"
          >
            <CloseIcon size={18} />
          </button>
        )}
      </header>
      <div className="lw-figure-body">
        <p className="lesson-text lw-figure-goal">
          <Rich text={p.goal} />
        </p>
        {p.look && (
          <p className="lesson-text lw-figure-look">
            <Rich text={p.look} />
          </p>
        )}
        <div className="mt-3">{p.children}</div>
        <div className="lw-figure-actions">
          <Pill onClick={() => setWords((w) => !w)} pressed={words}>
            In words
          </Pill>
          <span className="flex-1" />
          <Pill onClick={p.onReset} disabled={!p.changed}>
            Reset
          </Pill>
          {!p.expanded && p.onExpand && (
            <Pill onClick={p.onExpand} buttonRef={p.expandRef}>
              Expand
            </Pill>
          )}
        </div>
        {words && (
          <p data-figure-words className="mt-2.5 font-sans text-[0.82rem] leading-relaxed text-[#4f5852]">
            {p.description}
          </p>
        )}
        {/* For a screen reader: the figure as it stands, said once the student stops changing it. */}
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  )
}
