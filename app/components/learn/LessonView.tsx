'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clockBody } from '../../lib/clock'
import type { LectureView } from '../../lib/views'
import type { OutlineSection, ReadingAnchor } from '../../lib/written-lesson'
import { postJSON, putJSON } from '../../lib/supabase'
import { DEPTH_DESCRIPTION, DEPTH_LABEL, type TechnicalDepth } from '../../lib/depth'
import { DepthChoice, DepthSwitch } from './DepthControl'
import { ArrowLeftIcon, ArrowRightIcon, ChatIcon, ClockIcon, MoreIcon, PlayIcon, SparkleIcon } from './icons'
import { DeleteLecture } from './DeleteLecture'
import { LaurelMark } from './LaurelMark'
import { SectionBody, type AskAbout } from './LessonDocument'
import { Breadcrumbs } from '../shell/Breadcrumbs'
import { HEADER } from '../shell/Shell'
import type { StreamState } from '../../lib/stream-events'
import { postEvents, putKeepalive, WritingFailed } from './stream'
import { useReadingPosition } from './useReadingPosition'

// The main lesson. Lyceo teaches the lecture section by section: each section is written when the student reaches
// it (streamed, then kept) and the next one is prepared while they read. Everything read stays on the page, so the
// student can scroll back; the place they're reading is kept exactly, on this device and on the server.

type Props = {
  view: LectureView
  setView: (v: LectureView) => void
  scrollRef: React.RefObject<HTMLDivElement | null>
  onAsk: AskAbout
  onPractice: (skillIds: number[]) => Promise<void>
  /** Called when the lesson's progress changed, so the sidebar can update. */
  onProgress: () => void
  /** Called once the lecture has been deleted: leave it for the course. */
  onDeleted: () => void
}

export function LessonView({ view, setView, scrollRef, onAsk, onPractice, onProgress, onDeleted }: Props) {
  const lesson = view.lesson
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
  const [practicing, setPracticing] = useState(false)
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
    [lectureId],
  )

  // The section being read is written if it isn't yet; once it is, the next one is prepared quietly.
  useEffect(() => {
    if (!lesson || !section || problem || failures[section.id]) return
    if (!finished.has(section.id)) {
      if (!inFlight.current.has(section.id)) write(section.id, true)
    } else if (next && !finished.has(next.id) && !failures[next.id] && !inFlight.current.has(next.id))
      write(next.id, false)
  }, [lesson, section, next, finished, failures, problem, write])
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
  const doneCount = completed.filter((id) => outline.some((s) => s.id === id)).length
  const minutesLeft = outline.filter((s) => !completed.includes(s.id)).reduce((n, s) => n + s.minutes, 0)
  const courseId = view.lecture.courseId

  return (
    <div ref={rootRef} className="relative px-8 pb-12 pt-5" onMouseUp={onSelect} onKeyUp={onSelect}>
      <div className="mx-auto max-w-[60rem]">
        <Breadcrumbs className="mb-4" />
        <header>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[0.86rem] text-ink-soft">
                {view.number
                  ? `Lecture ${view.number} of ${view.total}`
                  : view.lecture.role === 'assignment'
                    ? 'Assignment'
                    : view.lecture.role === 'reading'
                      ? 'Reading'
                      : 'Material'}
              </p>
              <h1 className="mt-1 font-display text-[clamp(1.55rem,2.3vw,2.05rem)] font-bold leading-[1.15] tracking-[-0.015em] text-[#1d1c19]">
                {view.lecture.title}
              </h1>
            </div>
            <div className="flex shrink-0 gap-2.5 pt-0.5">
              <NeighborLink
                courseId={courseId}
                id={view.prevId}
                label="Previous lecture"
                icon={<ArrowLeftIcon size={18} />}
              />
              <NeighborLink
                courseId={courseId}
                id={view.nextId}
                label="Next lecture"
                icon={<ArrowRightIcon size={18} />}
              />
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenu((v) => !v)}
                  aria-label={`More for this ${noun}`}
                  aria-haspopup="menu"
                  aria-expanded={menu}
                  className="grid size-10 place-items-center rounded-full border border-[#e2d5bf] bg-[#fffaf2] text-[#1d1c19] shadow-[0_1px_2px_rgba(80,60,30,0.08)] transition-colors hover:border-gold"
                >
                  <MoreIcon size={18} />
                </button>
                {menu && (
                  <div
                    role="menu"
                    className="absolute right-0 top-12 z-20 w-56 rounded-xl border border-line bg-panel py-1.5 shadow-xl"
                  >
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setMenu(false)
                        setDeleting(true)
                      }}
                      className="block w-full px-4 py-2 text-left text-[0.92rem] text-terracotta hover:bg-ink/[0.04]"
                    >
                      Delete this {noun}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          {deleting && (
            <div className="mt-4">
              <DeleteLecture
                materialId={lectureId}
                noun={noun}
                onDeleted={onDeleted}
                onCancel={() => setDeleting(false)}
              />
            </div>
          )}
          {total > 0 && (
            <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <div
                className="h-2 flex-1 overflow-hidden rounded-full bg-[#ebdfcf]"
                role="progressbar"
                aria-label="Lesson progress"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={doneCount}
                aria-valuetext={`${doneCount} of ${total} sections read`}
              >
                <div
                  className="h-full rounded-full bg-grove-soft transition-[width] duration-500 motion-reduce:transition-none"
                  style={{ width: `${(doneCount / total) * 100}%` }}
                />
              </div>
              <p className="flex shrink-0 items-center gap-1.5 text-[0.88rem] font-semibold text-[#1d1c19]">
                <ClockIcon size={17} />
                {minutesLeft ? `${minutesLeft} min` : 'Done'}
                <span className="sr-only">{minutesLeft ? ' left in this lecture' : ''}</span>
              </p>
              <DepthSwitch value={depth} onChange={changeDepth} />
            </div>
          )}
          {total > 0 && depthNote && (
            <p className="mt-2 text-[0.84rem] text-ink-soft" aria-live="polite">
              {depthNote}
            </p>
          )}
        </header>

        <div ref={contentRef} className="mt-5">
          {view.lecture.status !== 'mapped' ? (
            <Notice>
              Lyceo is still reading this material.{' '}
              <Link href={`/materials/${view.lecture.id}`} className="text-grove underline underline-offset-4">
                See its progress
              </Link>
            </Notice>
          ) : !lesson ? (
            <Notice>
              {planning ? (
                <span className="flex items-center gap-3" aria-live="polite">
                  <span className="spinner" aria-hidden="true" /> Lyceo is planning this lesson from your lecture, at{' '}
                  {DEPTH_LABEL[depth]} depth. It takes about a minute.
                </span>
              ) : (
                <div>
                  <h2 className="font-display text-[1.3rem] font-semibold leading-snug text-[#1d1c19]">
                    How should Lyceo teach this lecture?
                  </h2>
                  <p className="mt-1.5 max-w-[42rem] text-[0.94rem] leading-relaxed text-ink-soft">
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
            </Notice>
          ) : (
            <article className="rounded-[18px] border border-[#eee3d2] bg-[#fffaf3] px-4 py-5 shadow-[0_3px_18px_-8px_rgba(95,65,25,0.2)] sm:px-6 sm:py-6">
              <div className="sm:grid sm:grid-cols-[34px_minmax(0,1fr)] sm:gap-x-3.5">
                <LaurelMark size={34} className="hidden text-grove sm:block" />
                <div className="min-w-0">
                  <p className="flex items-center gap-2 pt-1 text-[0.86rem] font-semibold text-[#1d1c19]">
                    <LaurelMark size={26} className="text-grove sm:hidden" /> Lyceo
                  </p>
                  <div className="mt-2 space-y-10">
                    {shown.map((s, i) => (
                      <section
                        key={s.id}
                        aria-labelledby={`${s.id}-title`}
                        className="group/box"
                        // The section being read can always come up to the top of the view, even while it's short
                        // (still being written): the space below it fills as it arrives.
                        style={
                          i === shown.length - 1 && shown.length > 1 ? { minHeight: 'calc(100dvh - 15rem)' } : undefined
                        }
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <h2
                            id={`${s.id}-title`}
                            data-block={`${s.id}-title`}
                            data-section={s.id}
                            className="font-display text-[1.3rem] font-semibold leading-snug text-[#1d1c19]"
                          >
                            {s.title}
                          </h2>
                          {texts[s.id] && (
                            <button
                              type="button"
                              onClick={() => onAsk({ sectionId: s.id })}
                              aria-label={`Ask about this: ${s.title}`}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[0.78rem] font-medium text-grove opacity-100 transition-opacity hover:bg-grove/[0.07] sm:px-2.5 sm:py-0.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-visible:opacity-100 [@media(hover:hover)]:group-hover/box:opacity-100"
                            >
                              <ChatIcon size={16} />
                              <span className="hidden sm:inline">Ask about this</span>
                            </button>
                          )}
                        </div>
                        <div className="mt-3">
                          {texts[s.id] ? (
                            <SectionBody sectionId={s.id} text={texts[s.id]} onAsk={onAsk} writing={writing(s.id)} />
                          ) : writing(s.id) ? (
                            <p className="flex items-center gap-3 text-[0.92rem] text-ink-soft" aria-live="polite">
                              <span className="spinner" aria-hidden="true" /> {WRITING_LABEL[states[s.id] ?? 'generating']}
                            </p>
                          ) : null}
                          {writing(s.id) && texts[s.id] && (
                            <p className="mt-4 flex items-center gap-2 text-[0.86rem] text-ink-soft" aria-live="polite">
                              <span className="spinner" aria-hidden="true" />{' '}
                              {states[s.id] === 'validating'
                                ? 'Checking'
                                : states[s.id] === 'retrying'
                                  ? 'Rewriting the parts that didn’t come out right'
                                  : 'Writing'}
                            </p>
                          )}
                          {failures[s.id] && (
                            <div role="alert" className="border-l-2 border-terracotta pl-4">
                              <p className="text-terracotta">{failures[s.id].message}</p>
                              {failures[s.id].retryable && (
                                <button
                                  type="button"
                                  className="mt-2 text-[0.92rem] text-grove underline underline-offset-4"
                                  onClick={() => write(s.id, true)}
                                >
                                  Try again
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </section>
                    ))}
                  </div>

                  {problem && (
                    <div role="alert" className="mt-8 border-l-2 border-terracotta pl-4">
                      <p className="text-terracotta">{problem}</p>
                      <button
                        type="button"
                        className="mt-2 text-[0.92rem] text-grove underline underline-offset-4"
                        onClick={() => setProblem(null)}
                      >
                        Try again
                      </button>
                    </div>
                  )}

                  {section && finished.has(section.id) && (
                    <div className="mt-9 flex flex-wrap items-center gap-3">
                      {next ? (
                        <button type="button" onClick={goOn} className={PRIMARY}>
                          <PlayIcon size={17} /> Continue: {next.title}
                        </button>
                      ) : !lessonComplete ? (
                        <p className="text-[0.92rem] text-ink-soft">
                          A section above didn’t come out right. Once it’s rewritten, you can finish the lecture.
                        </p>
                      ) : completed.includes(section.id) ? (
                        view.nextId && courseId ? (
                          <Link
                            href={`/courses/${courseId}/lectures/${view.nextId}`}
                            className={`${PRIMARY} no-underline`}
                          >
                            <PlayIcon size={17} /> Next lecture
                          </Link>
                        ) : (
                          <p className="font-display text-[1.1rem] text-grove">You’ve read the whole lecture.</p>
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
                    </div>
                  )}
                </div>
              </div>
            </article>
          )}
        </div>
      </div>

      {selection && (
        <div
          style={{ top: selection.top, left: selection.left }}
          className="absolute z-10 flex -translate-x-1/2 items-center rounded-full bg-grove text-[0.86rem] font-medium text-ivory shadow-lg"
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
      )}
    </div>
  )
}

const PRIMARY =
  'inline-flex items-center gap-2.5 rounded-full bg-grove px-6 py-3 text-[0.9rem] font-semibold text-ivory shadow-[0_6px_16px_-8px_rgba(20,45,20,0.7)] transition-colors hover:bg-grove-soft disabled:opacity-60'
const SECONDARY =
  'inline-flex items-center gap-2.5 rounded-full border border-[#dcc9a3] bg-[#fffbf4] px-6 py-3 text-[0.9rem] font-semibold text-grove transition-colors hover:border-gold disabled:opacity-60'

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
  const look =
    'grid size-10 place-items-center rounded-full border border-[#e2d5bf] bg-[#fffaf2] text-[#1d1c19] shadow-[0_1px_2px_rgba(80,60,30,0.08)] transition-colors'
  if (!id || !courseId)
    return (
      <span aria-hidden="true" className={`${look} opacity-35`}>
        {icon}
      </span>
    )
  return (
    <Link
      href={`/courses/${courseId}/lectures/${id}`}
      aria-label={label}
      title={label}
      className={`${look} hover:border-gold`}
    >
      {icon}
    </Link>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-[18px] border border-[#eee3d2] bg-[#fffaf3] px-6 py-8 text-[0.98rem] shadow-[0_3px_18px_-8px_rgba(95,65,25,0.2)]">
      {children}
    </div>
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
