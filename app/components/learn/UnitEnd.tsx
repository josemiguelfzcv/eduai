'use client'

import Link from 'next/link'
import { checkScreen, questionsLeft, type CheckState } from '../../lib/unit-check'
import { PlayIcon, SparkleIcon } from './icons'
import { LESSON_PRIMARY as PRIMARY, LESSON_SECONDARY as SECONDARY, LessonLine } from './LessonParts'
import { UnitCheckCard } from './UnitCheck'
import { useUnitCheck } from './useUnitCheck'

// What stands at the end of a unit under the learning loop: its Quick Check, taken right here, and going on.
//
// A unit that teaches something checkable offers its Quick Check first and going on without it second. Started, the
// check is answered in place, one question at a time, and the student can go on at any moment: what they did not
// answer records nothing. Once nothing is left to answer, or for a unit with nothing to check, going on is the one
// thing offered. Nothing here asks for the next unit: only going on does.

type Common = {
  /** undefined: nothing to check in this unit. null: not started. Otherwise where its Quick Check stands. */
  check: { status: 'active' | 'done' } | null | undefined
  /** The next unit's title, or null on the last one. */
  next: string | null
  /** Whether this unit was already gone on from (on the last unit: the lecture is finished). */
  read: boolean
  lessonComplete: boolean
  nextLecture: string | null
}

/** The end of a unit as it is drawn, for whatever state its Quick Check is in. */
export function UnitEndView(
  p: Common & {
    state: CheckState
    /** Absent where the page cannot start a Quick Check: going on is then all there is. */
    onStart?: () => void
    onDraft: (itemId: string, text: string) => void
    onSubmit: (dontKnow?: boolean) => void
    onNext: () => void
    onExplain: () => void
    onGoOn: () => void
  },
) {
  const { state } = p
  const screen = checkScreen(state)
  const offered = p.check !== undefined && !!p.onStart
  // Nothing is left to answer: the check was done before, has just been closed, or shows its last verdict.
  const over = p.check?.status === 'done' || state.phase === 'closed' || screen?.kind === 'done' || (screen?.kind === 'feedback' && screen.last)
  const pending = offered && !over
  const open = state.phase === 'open' || state.phase === 'closed'
  const left = questionsLeft(state)
  const going = pending ? SECONDARY : PRIMARY
  const without = left ? 'Skip the rest and' : null

  return (
    <LessonLine className="mt-11">
      {open && screen && (
        <UnitCheckCard state={state} screen={screen} onDraft={p.onDraft} onSubmit={p.onSubmit} onNext={p.onNext} onExplain={p.onExplain} />
      )}
      {!open && p.check?.status === 'done' && <p className="mb-3 text-[15px] text-ws-soft">You’ve done this unit’s Quick Check.</p>}
      <div className={`flex flex-wrap items-center gap-3 ${open && screen ? 'mt-6' : ''}`}>
        {pending && !open && (
          <button type="button" onClick={p.onStart} disabled={state.phase === 'starting'} className={PRIMARY}>
            {state.phase === 'starting' ? (
              <>
                <span className="spinner" aria-hidden="true" /> {p.check?.status === 'active' ? 'Opening your Quick Check' : 'Writing your questions'}
              </>
            ) : (
              <>
                <SparkleIcon size={17} /> {p.check?.status === 'active' ? 'Continue your Quick Check' : 'Quick Check · 2–3 questions'}
              </>
            )}
          </button>
        )}
        {p.next ? (
          <button type="button" onClick={p.onGoOn} className={going}>
            {!pending && <PlayIcon size={17} />} {without ? `${without} continue` : pending ? 'Continue without checking' : `Continue: ${p.next}`}
          </button>
        ) : !p.lessonComplete ? (
          <p className="text-[15px] text-ws-soft">A section above didn’t come out right. Once it’s rewritten, you can finish the lecture.</p>
        ) : p.read ? (
          p.nextLecture ? (
            <Link href={p.nextLecture} className={`${going} no-underline`}>
              {!pending && <PlayIcon size={17} />} Next lecture
            </Link>
          ) : (
            <p className="text-[17px] font-semibold text-grove">You’ve read the whole lecture.</p>
          )
        ) : (
          <button type="button" onClick={p.onGoOn} className={going}>
            {!pending && <PlayIcon size={17} />} {without ? `${without} finish` : pending ? 'Finish without checking' : 'Finish the lecture'}
          </button>
        )}
      </div>
      {pending && !open && !state.error && (
        <p className="mt-3 text-[14px] leading-normal text-ws-soft">
          {p.check?.status === 'active' ? 'It opens where you left it.' : 'About 2 minutes, on what this unit taught.'} Skipping it doesn’t count for or against you.
        </p>
      )}
      {left && <p className="mt-3 text-[14px] leading-normal text-ws-soft">What you don’t answer isn’t counted, for or against you.</p>}
      {!open && state.error && (
        <p role="alert" className="mt-3 text-[15px] text-terracotta">
          {state.error}
        </p>
      )}
    </LessonLine>
  )
}

/**
 * The end of the unit being read, with its Quick Check's own state. Going on first settles the check on the server
 * (closed when nothing is left, set aside as it is otherwise) and never waits for that: the answers given are already
 * kept, and the lesson asks for its next unit only once every answer on its way is.
 */
export function UnitClose(
  p: Common & {
    courseId: number | null
    materialId: number
    sectionId: string
    onGoOn: () => void
    /** Called when the check has been closed or set aside, so the lecture reads its skills and checks again. */
    onChecked?: () => void
  },
) {
  const check = useUnitCheck({ courseId: p.courseId ?? 0, materialId: p.materialId, sectionId: p.sectionId, onSettled: p.onChecked })
  const goOn = () => {
    check.settle()
    p.onGoOn()
  }
  return (
    <UnitEndView
      check={p.check}
      next={p.next}
      read={p.read}
      lessonComplete={p.lessonComplete}
      nextLecture={p.nextLecture}
      state={check.state}
      onStart={p.courseId ? check.start : undefined}
      onDraft={check.setDraft}
      onSubmit={check.submit}
      onNext={check.next}
      onExplain={check.explain}
      onGoOn={goOn}
    />
  )
}
