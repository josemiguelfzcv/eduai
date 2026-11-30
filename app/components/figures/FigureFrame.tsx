'use client'

import { useEffect, useState } from 'react'
import { ChartIcon, ChatIcon, CloseIcon } from '../learn/icons'
import { Pill } from './controls'
import { Rich } from './text'

// The frame every figure sits in: its title, what it is for, what to look for, the drawing and its controls, and the
// same few actions everywhere (ask about it, put it back as it was, see it larger, read it in words). It uses the
// lesson's own box (one border, one header band), so a figure reads as part of the page it explains.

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
    <section className="overflow-hidden rounded-[14px] border border-[#e9dfcd] bg-[#fffaf3]" aria-label={`Figure: ${name}`}>
      <header className="flex items-center gap-2.5 bg-parchment px-4 py-2.5">
        <span className="text-[#3b3426]">
          <ChartIcon size={18} />
        </span>
        <h3 className="min-w-0 flex-1 font-sans text-[0.78rem] font-semibold uppercase leading-snug tracking-[0.1em] text-[#3b3426]">
          <Rich text={p.title} />
          <span
            title={pages ? FROM_PAGES : OWN}
            className="ml-2.5 whitespace-nowrap text-[0.75rem] font-normal normal-case tracking-normal text-[#6d6b62]"
          >
            Lyceo figure{pages ? ` · ${fromPages(pages)}` : ''}
          </span>
        </h3>
        {p.onAsk && (
          <button
            type="button"
            onClick={p.onAsk}
            aria-label={`Ask about this figure: ${name}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-sans text-[0.78rem] font-medium text-grove hover:bg-grove/[0.07]"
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
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[#3b3426] hover:bg-ink/[0.07]"
          >
            <CloseIcon size={18} />
          </button>
        )}
      </header>
      <div className="px-4 pb-4 pt-3 sm:px-5">
        <p className="lesson-text font-display text-[0.95rem] leading-[1.5] text-[#24231f]">
          <Rich text={p.goal} />
        </p>
        {p.look && (
          <p className="lesson-text mt-1 font-display text-[0.95rem] italic leading-[1.5] text-[#3b3426]">
            <Rich text={p.look} />
          </p>
        )}
        <div className="mt-3">{p.children}</div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#eee3d2] pt-3">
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
