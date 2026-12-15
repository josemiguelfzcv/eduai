'use client'

import './workspace.css'
import { Breadcrumbs } from '../shell/Breadcrumbs'
import type { TechnicalDepth } from '../../lib/depth'
import { knowledgeParts, type LessonProgress as Progress } from '../../lib/lesson-progress'
import { DepthSwitch } from './DepthControl'
import { ClockIcon } from './icons'
import { AskMark } from './LessonDocument'
import { STATE_HEX } from './progress'

// The pieces of a lesson's page in the Learning Workspace: the sheet it is read on, its header, a section, and what
// stands at its end. They hold no state and ask for nothing, so the lecture page (LessonView) and the development
// preview draw the same page from the same parts.
//
// Two widths (workspace.css): the title, a section's title and everything that is a sentence sit in the text's
// column; a section's body is as wide as the page column, and each block in it takes the width its kind needs.

/** The sheet a lesson is read on: the workspace's type and colours, and a column as wide as the widest thing a lesson holds. */
export function LessonSheet({
  rootRef,
  onSelect,
  over,
  children,
}: {
  rootRef?: React.Ref<HTMLDivElement>
  /** Called when the selection may have changed (the lesson offers to ask about a selected passage). */
  onSelect?: () => void
  /** What floats over the sheet, placed from its top left corner. */
  over?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div ref={rootRef} className="lw lw-sheet relative px-8 pb-16 pt-5" onPointerUp={onSelect} onKeyUp={onSelect}>
      <div className="lw-column">{children}</div>
      {over}
    </div>
  )
}

/** Where the lecture sits, what it is, and its title, with the lecture's own controls at the end of the first line. */
export function LessonHeader({
  kicker,
  title,
  trail,
  actions,
  children,
}: {
  kicker: string
  title: string
  /** Where the lecture sits. The academy's own breadcrumbs unless the page has a trail of its own to show. */
  trail?: React.ReactNode
  /** The lectures on either side and the lecture's menu. */
  actions?: React.ReactNode
  /** Under the title: the progress line, and anything the lecture has to say about itself. */
  children?: React.ReactNode
}) {
  return (
    <header className="lw-measure">
      <div className="lw-header-bar flex min-h-[34px] items-center gap-3">
        <div className="min-w-0 flex-1">{trail ?? <Breadcrumbs />}</div>
        {actions && <div className="lw-header-actions ml-auto flex shrink-0 items-center gap-1.5">{actions}</div>}
      </div>
      <p className="lw-kicker mt-4">{kicker}</p>
      <h1 className="lw-title mt-1.5">{title}</h1>
      {children}
    </header>
  )
}

/**
 * How far the lesson has been read, how long is left, and the depth the next sections are written at.
 *
 * With `progress` (the learning loop) the header tells three things apart, each under its own name
 * (lib/lesson-progress.ts): where the student is reading (the unit on screen, its own length and what comes after
 * it), how much of the lesson is read and how much is written, and what their answers show about its skills. The
 * time shown is the unit's, not the whole lecture's.
 */
export function LessonProgress({
  done,
  total,
  minutesLeft,
  depth,
  onDepth,
  note,
  progress,
}: {
  done: number
  total: number
  minutesLeft: number
  depth: TechnicalDepth
  onDepth: (depth: TechnicalDepth) => void
  /** What changing the depth did, said once it has changed. */
  note?: string | null
  progress?: Progress | null
}) {
  const p = progress ?? null
  return (
    <>
      <div className="mt-[18px] flex flex-wrap items-center gap-x-5 gap-y-3">
        {p ? (
          // One bar, two lengths: what is read, and behind it what is written. They differ whenever Lyceo has
          // written further than the student has read, and a lesson read before is full of both.
          <div
            className="lw-progress lw-progress-two min-w-[6rem] flex-1"
            role="progressbar"
            aria-label="Units read"
            aria-valuemin={0}
            aria-valuemax={p.units}
            aria-valuenow={p.reading.read}
            aria-valuetext={`${p.reading.read} of ${p.units} units read, ${p.generation.written} written`}
          >
            <span style={{ width: `${(p.generation.written / p.units) * 100}%` }} />
            <div style={{ width: `${(p.reading.read / p.units) * 100}%` }} />
          </div>
        ) : (
          <div
            className="lw-progress min-w-[6rem] flex-1"
            role="progressbar"
            aria-label="Lesson progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-valuetext={`${done} of ${total} sections read`}
          >
            <div style={{ width: `${(done / total) * 100}%` }} />
          </div>
        )}
        {p ? (
          <p className="flex shrink-0 items-center gap-1.5 text-[14.5px] font-semibold text-ws-ink">
            <span>
              Unit {p.reading.unit} of {p.units}
            </span>
            {p.reading.minutes > 0 && (
              <>
                <span aria-hidden="true" className="text-ws-soft">
                  ·
                </span>
                <ClockIcon size={17} />
                About {p.reading.minutes} min
                <span className="sr-only"> for this unit</span>
              </>
            )}
          </p>
        ) : (
          <p className="flex shrink-0 items-center gap-1.5 text-[14.5px] font-semibold text-ws-ink">
            <ClockIcon size={17} />
            {minutesLeft ? `${minutesLeft} min` : 'Done'}
            <span className="sr-only">{minutesLeft ? ' left in this lecture' : ''}</span>
          </p>
        )}
        <DepthSwitch value={depth} onChange={onDepth} />
      </div>
      {p && (
        <>
          <p className="mt-2 text-[14px] leading-normal text-ws-soft">{p.reading.next ? `Next: ${p.reading.next}` : 'This is the last unit of the lecture.'}</p>
          <dl className="lw-three mt-2.5">
            <div>
              <dt>Read</dt>
              <dd>
                {p.reading.read} of {p.units}
              </dd>
            </div>
            <div>
              <dt>Written</dt>
              <dd>
                {p.generation.written} of {p.units}
              </dd>
            </div>
            {p.knowledge.skills > 0 && (
              <div>
                <dt>Skills</dt>
                <dd>
                  {knowledgeParts(p.knowledge.counts).map((k) => (
                    <span key={k.state} className="lw-three-state">
                      <i aria-hidden="true" style={{ background: STATE_HEX[k.state] }} />
                      {k.count} {k.label}
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        </>
      )}
      {note && (
        <p className="mt-2 text-[14px] leading-normal text-ws-soft" aria-live="polite">
          {note}
        </p>
      )}
    </>
  )
}

/** The lesson's sections, one under another, each set apart from the one before by space alone. */
export function LessonSections({ children }: { children: React.ReactNode }) {
  return <div className="lw-sections">{children}</div>
}

/**
 * One section: its title in the text's column, with "Ask about this" as a mark at the end of the line, and its body
 * under it. The title is a place the reading position can point at (data-block), like every block of the body.
 */
export function LessonSection({
  id,
  title,
  kicker,
  onAsk,
  fill = false,
  children,
}: {
  id: string
  title: string
  /** A line above the title. Under the learning loop: which unit this is, and how long it takes. */
  kicker?: string
  /** Asks Lyceo about the section. Absent while the section has no text to ask about. */
  onAsk?: () => void
  /**
   * The section being read can always come up to the top of the view, even while it's short (still being written):
   * the space below it fills as its text arrives.
   */
  fill?: boolean
  children: React.ReactNode
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="group/box"
      style={fill ? { minHeight: 'calc(100dvh - 15rem)' } : undefined}
    >
      {kicker && <p className="lw-measure lw-kicker mb-1.5">{kicker}</p>}
      <div className="lw-measure flex items-baseline justify-between gap-3">
        <h2 id={`${id}-title`} data-block={`${id}-title`} data-section={id} className="lw-h2">
          {title}
        </h2>
        {onAsk && <AskMark about={title} onClick={onAsk} />}
      </div>
      <div className="mt-[18px]">{children}</div>
    </section>
  )
}

/** A line in the text's column that isn't the lesson's own text: Lyceo is writing, a section failed, what to do next. */
export function LessonLine({ className = '', children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`lw-measure ${className}`} {...rest}>
      {children}
    </div>
  )
}

/** What stands where the lesson will be: the material is still being read, or the student is choosing how deep it goes. */
export function LessonNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="lw-measure">
      <div className="lw-notice">{children}</div>
    </div>
  )
}

/** The lesson's buttons: go on, finish, practice. */
export const LESSON_PRIMARY =
  'inline-flex items-center gap-2.5 rounded-full bg-grove px-6 py-3 text-[15px] font-semibold text-ivory shadow-[0_6px_16px_-8px_rgba(20,45,20,0.7)] transition-colors hover:bg-grove-soft disabled:opacity-60'
export const LESSON_SECONDARY =
  'inline-flex items-center gap-2.5 rounded-full border border-ws-rule bg-ws-panel px-6 py-3 text-[15px] font-semibold text-grove transition-colors hover:border-[#b9bfb6] disabled:opacity-60'
