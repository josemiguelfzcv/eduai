'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { useRequiredUser } from '../AppShell'
import { useCourseWorkspace } from '../shell/academy'
import { HEADER, useShell, useWorkspaceTone } from '../shell/Shell'
import { useSignInAgain } from '../shell/SignedOut'
import { startQuickCheck, startUnitCheck } from '../study/client'
import { clockQuery } from '../../lib/clock'
import { checkAddress } from '../../lib/lesson-loop'
import { ApiError, getJSON } from '../../lib/supabase'
import type { LectureView } from '../../lib/views'
import { AskPanel, type AskContext } from './AskPanel'
import { warmLessonFonts } from './fonts'
import type { AskAbout } from './LessonDocument'
import { LESSON_PRIMARY, LessonSheet } from './LessonParts'
import { LessonView } from './LessonView'

/**
 * A lecture (or any course material) taught as a written lesson, with Ask Lyceo beside it in the shell. Used by the
 * lecture pages and, until the assignment workspace has its own tabs, by assignments.
 */
export function LectureWorkspace({
  courseId,
  lectureId,
  section = 'lectures',
}: {
  courseId: number
  lectureId: number
  /** Which part of the course its address lives under. */
  section?: 'lectures' | 'assignments'
}) {
  const user = useRequiredUser()
  const router = useRouter()
  const shell = useShell()
  // A lesson is read in the Learning Workspace: the page behind it is the workspace's, from the first frame.
  useWorkspaceTone()
  const workspace = useCourseWorkspace()
  const [view, setView] = useState<LectureView | null>(null)
  const [problem, setProblem] = useState<{ status: number; message: string } | null>(null)
  const [askContext, setAskContext] = useState<AskContext | null>(null)

  // The lesson's own faces are asked for while the lecture is fetched, so its first layout is its last.
  useEffect(warmLessonFonts, [])

  useEffect(() => {
    if (!user) return
    let active = true
    getJSON<LectureView>(`/api/lectures/${lectureId}?${clockQuery()}`).then(
      (v) => active && setView(v),
      (e) =>
        active &&
        setProblem({
          status: e instanceof ApiError ? e.status : 500,
          message: e instanceof Error ? e.message : 'Could not open this lecture.',
        }),
    )
    return () => {
      active = false
    }
  }, [user, lectureId])

  // A lecture opened under another course's address moves to its own course.
  useEffect(() => {
    const owner = view?.lecture.courseId
    if (owner && owner !== courseId) router.replace(`/courses/${owner}/${section}/${lectureId}`)
  }, [view, courseId, lectureId, router, section])

  const outline = view?.lesson?.outline
  const titles = useMemo(() => Object.fromEntries((outline ?? []).map((s) => [s.id, s.title])), [outline])
  const scrollRef = shell?.scrollRef

  // Ask Lyceo lives in the shell's right panel while this lecture is open. It is put there before the lesson is first
  // painted: the panel takes its width from the page column, and a lesson laid out once without it and again with it
  // would move under the reader (its figures are as wide as the column).
  const setAside = shell?.setAside
  const closeAside = shell?.closeAside
  const messages = view?.messages
  useLayoutEffect(() => {
    if (!setAside || !closeAside || !messages) return
    /** The section at the top of the lesson column now. */
    const readingNow = () => {
      const scroll = scrollRef?.current
      if (!scroll || !outline?.length) return null
      const line = scroll.getBoundingClientRect().top + HEADER + 96
      let id = outline[0].id
      for (const el of scroll.querySelectorAll<HTMLElement>('[data-section]')) {
        if (el.getBoundingClientRect().top > line) break
        if (el.dataset.section && titles[el.dataset.section]) id = el.dataset.section
      }
      return id
    }
    setAside(
      <AskPanel
        key={lectureId}
        lectureId={lectureId}
        initial={messages}
        context={askContext}
        setContext={setAskContext}
        titles={titles}
        reading={outline?.length ? readingNow : null}
        onClose={closeAside}
      />,
    )
  }, [setAside, closeAside, lectureId, messages, askContext, titles, outline, scrollRef])
  useEffect(() => () => setAside?.(null), [setAside])

  const openAside = shell?.openAside
  const ask: AskAbout = (context) => {
    setAskContext(context)
    openAside?.()
  }

  const practice = async (skillIds: number[]) => {
    const sessionId = await startQuickCheck({ courseId, skillIds, mode: 'quick_check' })
    router.push(`/sessions/${sessionId}`)
  }

  // The Quick Check of one unit (the learning loop). It knows its way back here, where the student goes on from.
  const check = async (sectionId: string) => {
    const owner = view?.lecture.courseId ?? courseId
    const sessionId = await startUnitCheck({ courseId: owner, materialId: lectureId, sectionId })
    router.push(checkAddress(sessionId, `/courses/${owner}/${section}/${lectureId}`))
  }

  if (!shell || !scrollRef) {
    // Outside the learning environment (it's off here): the material's own page still works.
    return (
      <p className="p-8">
        <Link href={`/materials/${lectureId}`}>Open this material</Link>
      </p>
    )
  }

  if (!view)
    return (
      <LessonSheet>
        <div className="lw-measure pt-5">{problem ? <LectureProblem {...problem} courseId={courseId} /> : <LectureSkeleton />}</div>
      </LessonSheet>
    )

  return (
    <LessonView
      view={view}
      setView={setView}
      scrollRef={scrollRef}
      onAsk={ask}
      onPractice={practice}
      onCheck={check}
      onProgress={() => workspace?.reload()}
      onDeleted={() => {
        workspace?.reload()
        router.push(`/courses/${view.lecture.courseId ?? courseId}`)
      }}
    />
  )
}

/**
 * A lecture that couldn't be opened, and the one thing to do about it. A session the server stops accepting while the
 * student is in Lyceo (it ended, or was signed out elsewhere) is not something the course's page can fix, and the
 * landing page would only offer My Academy again, since this device still holds the session: the way on is to sign in
 * again from here. (A visit that starts with such a session never gets this far: the shell's frame says so first.)
 */
export function LectureProblem({ status, message, courseId }: { status: number; message: string; courseId: number }) {
  const signedOut = status === 401
  const { busy, failed, signIn } = useSignInAgain()
  return (
    <div className="lw-notice" role="alert">
      <h1 className="lw-h2">{signedOut ? 'You’re signed out' : status === 404 ? 'This lecture isn’t here' : 'Something went wrong'}</h1>
      <p className="mt-2 text-ws-soft">{signedOut ? 'Your session ended. Sign in again to go on: your lessons and your place in them are kept.' : message}</p>
      {signedOut ? (
        <button type="button" onClick={signIn} disabled={busy} className={`${LESSON_PRIMARY} mt-5`}>
          {busy && <span className="spinner" aria-hidden="true" />} Sign in again
        </button>
      ) : (
        <Link href={`/courses/${courseId}`} className={`${LESSON_PRIMARY} mt-5 no-underline`}>
          Back to the course
        </Link>
      )}
      {failed && <p className="mt-3 text-[15px] text-terracotta">{failed}</p>}
    </div>
  )
}

/** The lesson's own shape while it is fetched: a kicker, a title, the progress line, a heading and a paragraph. */
function LectureSkeleton() {
  const bar = 'block animate-pulse rounded-lg bg-[#e9ebe5] motion-reduce:animate-none'
  return (
    <div aria-busy="true" aria-label="Opening the lecture">
      <span className={`${bar} h-3.5 w-28`} />
      <span className={`${bar} mt-3 h-9 w-2/3`} />
      <span className={`${bar} mt-6 h-1.5 w-full`} />
      <span className={`${bar} mt-12 h-6 w-1/2`} />
      <div className="mt-6 space-y-3.5">
        {[92, 100, 84, 96, 60].map((w, i) => (
          <span key={i} className={`${bar} h-4`} style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  )
}
