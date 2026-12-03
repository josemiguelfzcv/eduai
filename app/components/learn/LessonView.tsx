'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clockBody } from '../../lib/clock'
import type { LectureView } from '../../lib/views'
import type { OutlineSection, ReadingAnchor } from '../../lib/written-lesson'
import { postJSON, putJSON } from '../../lib/supabase'
import { DEPTH_DESCRIPTION, DEPTH_LABEL, type TechnicalDepth } from '../../lib/depth'
import { DepthChoice } from './DepthControl'
import { ArrowLeftIcon, ArrowRightIcon, MoreIcon, PlayIcon, SparkleIcon } from './icons'
import { DeleteLecture } from './DeleteLecture'
import { SectionBody, type AskAbout } from './LessonDocument'
import {
  LESSON_PRIMARY as PRIMARY,
  LESSON_SECONDARY as SECONDARY,
  LessonHeader,
  LessonLine,
  LessonNotice,
  LessonProgress,
  LessonSection,
  LessonSections,
  LessonSheet,
} from './LessonParts'
import { HEADER } from '../shell/Shell'
import type { StreamState } from '../../lib/stream-events'
import { answersSettled } from '../../lib/answers-in-flight'
import { sectionToRequest } from '../../lib/lesson-loop'
import { lessonProgress, unitLine } from '../../lib/lesson-progress'
import { postEvents, putKeepalive, WritingFailed } from './stream'
import { useReadingPosition } from './useReadingPosition'

// The main lesson. Lyceo teaches the lecture section by section: each section is written when the student reaches
// it (streamed, then kept) and the next one is prepared while they read. Everything read stays on the page, so the
// student can scroll back; the place they're reading is kept exactly, on this device and on the server.
//
// Under the learning loop (LYCEO_LOOP; the lecture then carries `loop`) a section is a unit: nothing is prepared
// ahead, a unit that teaches something checkable ends with its own Quick Check, which can be skipped, and the next
// unit is written only once the student goes on to it (lib/lesson-loop.ts).
//
// The page itself is the Learning Workspace (LessonParts, LessonDocument, workspace.css): this file holds what the
// lesson knows and does, and those draw it.

type Props = {
  view: LectureView
  setView: (v: LectureView) => void
  scrollRef: React.RefObject<HTMLDivElement | null>
  onAsk: AskAbout
  onPractice: (skillIds: number[]) => Promise<void>
  /** The learning loop: start, or go back to, the Quick Check of one unit. */
  onCheck?: (sectionId: string) => Promise<void>
  /** Called when the lesson's progress changed, so the sidebar can update. */
  onProgress: () => void
  /** Called once the lecture has been deleted: leave it for the course. */
  onDeleted: () => void
}

export function LessonView({ view, setView, scrollRef, onAsk, onPractice, onCheck, onProgress, onDeleted }: Props) {
  const lesson = view.lesson
  // The learning loop, when this deployment teaches that way: one unit at a time, nothing written ahead.
  const loop = view.loop ?? null
  const looping = !!loop
  const lectureId = view.lecture.id
  // Each section's text as far as it has arrived, and which ones are complete.
  const [texts, setTexts] = useState<Record<string, string>>(lesson?.sections ?? {})
  // Complete means written and passed Lyceo's checks: only then can the student go on.
  const [finished, setFinished] = useState<ReadonlySet<string>>(() => new Set(Object.keys(lesson?.sections ?? {})))
  // Sections that couldn't be written to standard, with what Lyceo said; they wait for the student to retry.
  const [failures, setFailures] = useState<Record<string, { message: string; retryable: boolean }>>(() =>
    failuresOf(lesson?.failed),
  )
  // What Lyceo is doing with a section being written: writing, checking it, or rewriting it.
  const [states, setStates] = useState<Record<string, StreamState>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [completed, setCompleted] = useState<string[]>(lesson?.completed ?? [])
  const [current, setCurrent] = useState<string | null>(lesson?.currentSection ?? lesson?.outline[0]?.id ?? null)
  // The unit on screen, as the reading position reports it (the learning loop). `current` is how far the lesson has
  // got: what is drawn, and what going on moves. A lecture read to its end and opened again is at its last unit by
  // that count while the student reads its first.
  const [readingId, setReadingId] = useState<string | null>(lesson?.position?.section ?? null)
  const [practicing, setPracticing] = useState(false)
  // A unit's Quick Check being started (its questions take a while to write), and what went wrong if it couldn't be.
  const [checking, setChecking] = useState(false)
  const [checkProblem, setCheckProblem] = useState<string | null>(null)
  const startingCheck = useRef(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const inFlight = useRef(new Set<string>())
  const [planning, setPlanning] = useState(false)
  // The lecture's own menu (delete), and the deletion panel once asked for.
  const [menu, setMenu] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const noun =
    view.lecture.role === 'assignment' ? 'assignment' : view.lecture.role === 'reading' ? 'reading' : view.lecture.role === 'lecture' ? 'lecture' : 'material'
  // The lecture's technical depth. A change is saved before the next section is asked for, so every section request
  // reads one depth on the server; sections already written, or being written, keep theirs.
  const [depth, setDepthState] = useState<TechnicalDepth>(view.depth)
  const [depthNote, setDepthNote] = useState<string | null>(null)
  const depthSaved = useRef<Promise<unknown>>(Promise.resolve())

  const outline = useMemo(() => lesson?.outline ?? [], [lesson])
  const index = Math.max(
    0,
    outline.findIndex((s) => s.id === current),
  )
  const shown = outline.slice(0, index + 1)
  const next: OutlineSection | undefined = outline[index + 1]
  const section = outline[index]
  const writing = (id: string) => !finished.has(id) && !failures[id] && !(id === section?.id && problem)

  // Plan the lesson once the student has chosen how deep it goes (the choice starts at their own default).
  const plan = () => {
    if (lesson || planning || view.lecture.status !== 'mapped') return
    setPlanning(true)
    setProblem(null)
    postJSON<LectureView>(`/api/lectures/${lectureId}/lesson`, { ...clockBody(), depth })
      .then((v) => {
        setView(v)
        setDepthState(v.depth)
        setTexts(v.lesson?.sections ?? {})
        setFinished(new Set(Object.keys(v.lesson?.sections ?? {})))
        setFailures(failuresOf(v.lesson?.failed))
        setCurrent(v.lesson?.currentSection ?? v.lesson?.outline[0]?.id ?? null)
      })
      .catch((e) => setProblem(e instanceof Error ? e.message : 'Could not plan this lesson.'))
      .finally(() => setPlanning(false))
  }

  /** Changes the depth for what Lyceo hasn't written yet. Nothing on the page is rewritten or asked for again. */
  const changeDepth = (next: TechnicalDepth) => {
    if (next === depth) return
    const before = depth
    setDepthState(next)
    const busy = outline.filter((s) => states[s.id] && !finished.has(s.id))
    setDepthNote(
      `New sections will be written at ${DEPTH_LABEL[next]}: ${DEPTH_DESCRIPTION[next].toLowerCase()} What you’ve read stays as it is.${
        busy.length ? ` “${busy[0].title}” is being written now, so it keeps ${DEPTH_LABEL[before]}.` : ''
      }`,
    )
    if (!lesson) return
    depthSaved.current = putJSON(`/api/lectures/${lectureId}/depth`, { depth: next }).catch((e) => {
      setDepthState(before)
      setDepthNote(e instanceof Error ? e.message : 'Could not save the technical depth.')
    })
  }

  /**
   * Writes a section, its text arriving as it streams; a draft that fails Lyceo's checks is replaced by its rewrite.
   * The section is complete only when the server says it passed. A failure on a section the student is reading is
   * shown on it, with a retry; one prepared ahead is tried again when the student gets there.
   */
  const write = useCallback(
    async (id: string, shown: boolean) => {
      inFlight.current.add(id)
      setFailures((all) => without(all, id))
      try {
        // A depth change still being saved goes first, so this section is written at the depth on screen.
        await depthSaved.current
        // Under the learning loop, so does an answer of a Quick Check that is still being kept: the unit is asked for
        // with it in the student's record.
        if (looping) await answersSettled()
        const text = await postEvents(`/api/lectures/${lectureId}/sections/${id}`, clockBody(), {
          onDraft: (t) => setTexts((all) => ({ ...all, [id]: t })),
          onState: (state) => setStates((all) => ({ ...all, [id]: state })),
        })
        setTexts((all) => ({ ...all, [id]: text }))
        setFinished((all) => new Set([...all, id]))
      } catch (e) {
        setTexts((all) => without(all, id))
        if (shown)
          setFailures((all) => ({
            ...all,
            [id]: {
              message: e instanceof Error ? e.message : 'Could not write this section.',
              retryable: !(e instanceof WritingFailed) || e.retryable,
            },
          }))
      } finally {
        setStates((all) => without(all, id))
        inFlight.current.delete(id)
      }
    },
    [lectureId, looping],
  )

  // The section being read is written if it isn't yet; once it is, the next one is prepared quietly. Under the
  // learning loop nothing is prepared: the next unit is asked for when the student goes on to it, so whatever they
  // answered in this unit's Quick Check is already kept when it is written (lib/lesson-loop.ts decides).
  useEffect(() => {
    if (!lesson) return
    const ask = sectionToRequest({
      loop: looping,
      current: section,
      next,
      finished,
      failed: new Set(Object.keys(failures)),
      inFlight: inFlight.current,
      problem: !!problem,
    })
    if (ask) write(ask.id, ask.shown)
  }, [lesson, section, next, finished, failures, problem, write, looping])
  const lessonComplete = outline.length > 0 && outline.every((s) => finished.has(s.id))

  const save = useCallback(
    (body: { currentSection?: string; completed?: string[]; position?: ReadingAnchor }) =>
      putKeepalive(`/api/lectures/${lectureId}/progress`, body),
    [lectureId],
  )

  const reading = useReadingPosition({
    scrollRef,
    contentRef,
    storageKey: `lyceo.lesson.${lectureId}.place`,
    saved: lesson?.position ?? null,
    ready: !!lesson && shown.every((s) => !!texts[s.id] || writing(s.id)),
    onSave: (position) => save({ position }),
    onSection: looping ? setReadingId : undefined,
  })

  const goOn = () => {
    if (!section) return
    const done = [...new Set([...completed, section.id])]
    setCompleted(done)
    if (next) {
      setCurrent(next.id)
      window.requestAnimationFrame(() => reading.goTo(`${next.id}-title`, next.id))
    }
    save(next ? { currentSection: next.id, completed: done } : { completed: done }).then(onProgress)
  }

  const practice = async () => {
    setPracticing(true)
    try {
      await onPractice(section?.skillIds.length ? section.skillIds : view.skills.map((s) => s.id))
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not start the practice.')
      setPracticing(false)
    }
  }

  // The unit's own Quick Check (the learning loop). One start at a time: a second click does nothing while the first
  // is on its way. Once it has answered, the unit has its session, and asking again only opens that one.
  const check = async () => {
    if (!section || !onCheck || startingCheck.current) return
    startingCheck.current = true
    setChecking(true)
    setCheckProblem(null)
    try {
      await onCheck(section.id)
    } catch (e) {
      setCheckProblem(e instanceof Error ? e.message : 'Could not start the Quick Check.')
    } finally {
      setChecking(false)
      startingCheck.current = false
    }
  }
  // undefined: this unit has nothing to check. null: its Quick Check hasn't been started (or was skipped).
  const unitCheck = loop && section && loop.checkable.includes(section.id) ? (loop.checks[section.id] ?? null) : undefined

  // Ask about a selected passage.
  const [selection, setSelection] = useState<{ top: number; left: number; quote: string; sectionId: string } | null>(
    null,
  )
  const rootRef = useRef<HTMLDivElement>(null)
  const onSelect = () => {
    const sel = window.getSelection()
    const scroll = scrollRef.current
    const root = rootRef.current
    const text = sel?.toString().replace(/\s+/g, ' ').trim() ?? ''
    if (!sel || !scroll || !root || text.length < 3 || !contentRef.current?.contains(sel.anchorNode))
      return setSelection(null)
    const rect = sel.getRangeAt(0).getBoundingClientRect()
    const box = root.getBoundingClientRect()
    const viewTop = scroll.getBoundingClientRect().top + HEADER
    const anchorEl = (
      sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement
    )?.closest<HTMLElement>('[data-section]')
    // Above the selection, or below it when it starts at the top of the view.
    const above = rect.top - viewTop > 56
    setSelection({
      top: (above ? rect.top - 46 : rect.bottom + 8) - box.top,
      left: Math.min(Math.max(rect.left - box.left + rect.width / 2, 80), box.width - 80),
      quote: text.slice(0, 1500),
      sectionId: anchorEl?.dataset.section ?? current ?? 's1',
    })
  }

  const total = outline.length
  // Under the learning loop: reading, generation and knowledge, each counted on its own (lib/lesson-progress.ts).
  const progress = loop
    ? lessonProgress({ outline, readingId, fallback: current, completed, written: finished, skills: view.skills })
    : null
  const doneCount = completed.filter((id) => outline.some((s) => s.id === id)).length
  const minutesLeft = outline.filter((s) => !completed.includes(s.id)).reduce((n, s) => n + s.minutes, 0)
  const courseId = view.lecture.courseId

  const kicker = view.number
    ? `Lecture ${view.number} of ${view.total}`
    : view.lecture.role === 'assignment'
      ? 'Assignment'
      : view.lecture.role === 'reading'
        ? 'Reading'
        : 'Material'

  return (
    <LessonSheet
      rootRef={rootRef}
      onSelect={onSelect}
      over={
        selection && (
          <div
            style={{ top: selection.top, left: selection.left }}
            className="absolute z-10 flex -translate-x-1/2 items-center rounded-full bg-grove text-[14.5px] font-medium text-ivory shadow-lg"
            onMouseDown={(e) => e.preventDefault()}
          >
            <button
              type="button"
              className="rounded-l-full py-2 pl-4 pr-3 hover:bg-grove-soft"
              onClick={() => {
                onAsk({ sectionId: selection.sectionId, quote: selection.quote })
                setSelection(null)
              }}
            >
              Ask about this
            </button>
            <span aria-hidden="true" className="h-4 w-px bg-ivory/30" />
            <button
              type="button"
              className="rounded-r-full py-2 pl-3 pr-4 hover:bg-grove-soft"
              onClick={() => {
                onAsk({ sectionId: selection.sectionId, quote: selection.quote, intent: 'intuitive' })
                setSelection(null)
              }}
            >
              Explain more intuitively
            </button>
          </div>
        )
      }
    >
      <LessonHeader
        kicker={kicker}
        title={view.lecture.title}
        actions={
          <>
            <NeighborLink courseId={courseId} id={view.prevId} label="Previous lecture" icon={<ArrowLeftIcon size={17} />} />
            <NeighborLink courseId={courseId} id={view.nextId} label="Next lecture" icon={<ArrowRightIcon size={17} />} />
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenu((v) => !v)}
                aria-label={`More for this ${noun}`}
                aria-haspopup="menu"
                aria-expanded={menu}
                className="lw-round"
              >
                <MoreIcon size={17} />
              </button>
              {menu && (
                <div role="menu" className="absolute right-0 top-10 z-20 w-56 rounded-xl border border-ws-rule bg-ws-panel py-1.5 shadow-xl">
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenu(false)
                      setDeleting(true)
                    }}
                    className="block w-full px-4 py-2 text-left text-[15px] text-terracotta hover:bg-ink/[0.04]"
                  >
                    Delete this {noun}
                  </button>
                </div>
              )}
            </div>
          </>
        }
      >
        {deleting && (
          <div className="mt-4">
            <DeleteLecture materialId={lectureId} noun={noun} onDeleted={onDeleted} onCancel={() => setDeleting(false)} />
          </div>
        )}
        {total > 0 && (
          <LessonProgress
            done={doneCount}
            total={total}
            minutesLeft={minutesLeft}
            depth={depth}
            onDepth={changeDepth}
            note={depthNote}
            progress={progress}
          />
        )}
      </LessonHeader>

      <div ref={contentRef} className="mt-[38px]">
        {view.lecture.status !== 'mapped' ? (
          <LessonNotice>
            Lyceo is still reading this material.{' '}
            <Link href={`/materials/${view.lecture.id}`} className="text-grove underline underline-offset-4">
              See its progress
            </Link>
          </LessonNotice>
        ) : !lesson ? (
          <LessonNotice>
            {planning ? (
              <span className="flex items-center gap-3" aria-live="polite">
                <span className="spinner" aria-hidden="true" /> Lyceo is planning this lesson from your lecture, at{' '}
                {DEPTH_LABEL[depth]} depth. It takes about a minute.
              </span>
            ) : (
              <div>
                <h2 className="lw-h2">How should Lyceo teach this lecture?</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-ws-soft">
                  Every depth covers the same ideas, results and formulas from your lecture; it changes the path to
                  them. You can change it while you read: it applies to the sections Lyceo hasn’t written yet.
                </p>
                <DepthChoice value={depth} onChange={setDepthState} />
                {problem && (
                  <p role="alert" className="mt-4 text-terracotta">
                    {problem}
                  </p>
                )}
                <button type="button" onClick={plan} className={`${PRIMARY} mt-6`}>
                  <PlayIcon size={17} /> {problem ? 'Try again' : 'Write the lesson'}
                </button>
              </div>
            )}
          </LessonNotice>
        ) : (
          <article>
            <LessonSections>
              {shown.map((s, i) => (
                <LessonSection
                  key={s.id}
                  id={s.id}
                  title={s.title}
                  kicker={loop ? unitLine(i + 1, total, s.minutes) : undefined}
                  onAsk={texts[s.id] ? () => onAsk({ sectionId: s.id }) : undefined}
                  fill={i === shown.length - 1 && shown.length > 1}
                >
                  {texts[s.id] ? (
                    <SectionBody sectionId={s.id} text={texts[s.id]} onAsk={onAsk} writing={writing(s.id)} />
                  ) : writing(s.id) ? (
                    <LessonLine className="flex items-center gap-3 text-[15px] text-ws-soft" aria-live="polite">
                      <span className="spinner" aria-hidden="true" /> {WRITING_LABEL[states[s.id] ?? 'generating']}
                    </LessonLine>
                  ) : null}
                  {writing(s.id) && texts[s.id] && (
                    <LessonLine className="mt-5 flex items-center gap-2 text-[14.5px] text-ws-soft" aria-live="polite">
                      <span className="spinner" aria-hidden="true" />{' '}
                      {states[s.id] === 'validating'
                        ? 'Checking'
                        : states[s.id] === 'retrying'
                          ? 'Rewriting the parts that didn’t come out right'
                          : 'Writing'}
                    </LessonLine>
                  )}
                  {failures[s.id] && (
                    <LessonLine role="alert">
                      <div className="border-l-2 border-terracotta pl-4">
                        <p className="text-terracotta">{failures[s.id].message}</p>
                        {failures[s.id].retryable && (
                          <button
                            type="button"
                            className="mt-2 text-[15px] text-grove underline underline-offset-4"
                            onClick={() => write(s.id, true)}
                          >
                            Try again
                          </button>
                        )}
                      </div>
                    </LessonLine>
                  )}
                </LessonSection>
              ))}
            </LessonSections>

            {problem && (
              <LessonLine role="alert" className="mt-8">
                <div className="border-l-2 border-terracotta pl-4">
                  <p className="text-terracotta">{problem}</p>
                  <button
                    type="button"
                    className="mt-2 text-[15px] text-grove underline underline-offset-4"
                    onClick={() => setProblem(null)}
                  >
                    Try again
                  </button>
                </div>
              </LessonLine>
            )}

            {loop && section && finished.has(section.id) && (
              <UnitEnd
                check={unitCheck}
                checking={checking}
                problem={checkProblem}
                onCheck={onCheck ? check : undefined}
                next={next?.title ?? null}
                read={completed.includes(section.id)}
                lessonComplete={lessonComplete}
                onGoOn={goOn}
                nextLecture={view.nextId && courseId ? `/courses/${courseId}/lectures/${view.nextId}` : null}
              />
            )}

            {!loop && section && finished.has(section.id) && (
              <LessonLine className="mt-11 flex flex-wrap items-center gap-3">
                {next ? (
                  <button type="button" onClick={goOn} className={PRIMARY}>
                    <PlayIcon size={17} /> Continue: {next.title}
                  </button>
                ) : !lessonComplete ? (
                  <p className="text-[15px] text-ws-soft">
                    A section above didn’t come out right. Once it’s rewritten, you can finish the lecture.
                  </p>
                ) : completed.includes(section.id) ? (
                  view.nextId && courseId ? (
                    <Link href={`/courses/${courseId}/lectures/${view.nextId}`} className={`${PRIMARY} no-underline`}>
                      <PlayIcon size={17} /> Next lecture
                    </Link>
                  ) : (
                    <p className="text-[17px] font-semibold text-grove">You’ve read the whole lecture.</p>
                  )
                ) : (
                  <button type="button" onClick={goOn} className={PRIMARY}>
                    <PlayIcon size={17} /> Finish the lecture
                  </button>
                )}
                {view.skills.length > 0 && (
                  <button type="button" onClick={practice} disabled={practicing} className={SECONDARY}>
                    {practicing ? (
                      <>
                        <span className="spinner" aria-hidden="true" /> Writing questions
                      </>
                    ) : (
                      <>
                        <span className="text-gold">
                          <SparkleIcon size={17} />
                        </span>
                        Practice this section
                      </>
                    )}
                  </button>
                )}
              </LessonLine>
            )}
          </article>
        )}
      </div>
    </LessonSheet>
  )
}

/**
 * What stands at the end of a unit under the learning loop. A unit that teaches something checkable offers its Quick
 * Check first and going on without it second: skipping is the student's to choose, and leaves no trace. Once the
 * check is done, or for a unit with nothing to check, going on is the one thing offered. Nothing here asks for the
 * next unit: only going on does.
 */
export function UnitEnd(p: {
  /** undefined: nothing to check in this unit. null: not started. Otherwise where its Quick Check stands. */
  check: { status: 'active' | 'done' } | null | undefined
  checking: boolean
  problem: string | null
  onCheck?: () => void
  /** The next unit's title, or null on the last one. */
  next: string | null
  /** Whether this unit was already gone on from (the last unit: the lecture is finished). */
  read: boolean
  lessonComplete: boolean
  onGoOn: () => void
  nextLecture: string | null
}) {
  const pending = p.check !== undefined && p.check?.status !== 'done' && !!p.onCheck
  const going = pending ? SECONDARY : PRIMARY
  return (
    <LessonLine className="mt-11">
      {p.check?.status === 'done' && <p className="mb-3 text-[15px] text-ws-soft">You’ve done this unit’s Quick Check.</p>}
      <div className="flex flex-wrap items-center gap-3">
        {pending && (
          <button type="button" onClick={p.onCheck} disabled={p.checking} className={PRIMARY}>
            {p.checking ? (
              <>
                <span className="spinner" aria-hidden="true" /> Writing your questions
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
            {!pending && <PlayIcon size={17} />} {pending ? 'Continue without checking' : `Continue: ${p.next}`}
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
            {!pending && <PlayIcon size={17} />} {pending ? 'Finish without checking' : 'Finish the lecture'}
          </button>
        )}
      </div>
      {pending && !p.problem && <p className="mt-3 text-[14px] leading-normal text-ws-soft">About 2 minutes, on what this unit taught. Skipping it doesn’t count for or against you.</p>}
      {p.problem && (
        <p role="alert" className="mt-3 text-[15px] text-terracotta">
          {p.problem}
        </p>
      )}
    </LessonLine>
  )
}

function NeighborLink({
  courseId,
  id,
  label,
  icon,
}: {
  courseId: number | null
  id: number | null
  label: string
  icon: React.ReactNode
}) {
  if (!id || !courseId)
    return (
      <span aria-hidden="true" className="lw-round opacity-35">
        {icon}
      </span>
    )
  return (
    <Link href={`/courses/${courseId}/lectures/${id}`} aria-label={label} title={label} className="lw-round no-underline">
      {icon}
    </Link>
  )
}

const WRITING_LABEL: Record<StreamState, string> = {
  generating: 'Lyceo is writing this section',
  validating: 'Lyceo is checking this section',
  retrying: 'Lyceo is rewriting the parts of this section that didn’t come out right',
}

function failuresOf(failed: Record<string, string> | undefined) {
  return Object.fromEntries(Object.entries(failed ?? {}).map(([id, message]) => [id, { message, retryable: true }]))
}

function without<T>(all: Record<string, T>, id: string): Record<string, T> {
  if (!(id in all)) return all
  const rest = { ...all }
  delete rest[id]
  return rest
}
