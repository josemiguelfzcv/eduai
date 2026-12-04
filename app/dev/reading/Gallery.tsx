'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AskPanel, type AskContext } from '../../components/learn/AskPanel'
import { warmLessonFonts } from '../../components/learn/fonts'
import { ArrowLeftIcon, PlayIcon } from '../../components/learn/icons'
import { LaurelMark } from '../../components/learn/LaurelMark'
import { SectionBody, type AskAbout } from '../../components/learn/LessonDocument'
import {
  LESSON_PRIMARY,
  LessonHeader,
  LessonLine,
  LessonProgress,
  LessonSection,
  LessonSections,
  LessonSheet,
} from '../../components/learn/LessonParts'
import { AcademyProvider } from '../../components/shell/academy'
import { AcademyShell, ASK, SIDEBAR_OPEN, SIDEBAR_RAIL, useShell, useWorkspaceTone } from '../../components/shell/Shell'
import { useFeatures } from '../../components/study/client'
import type { TechnicalDepth } from '../../lib/depth'
import { supabase } from '../../lib/supabase'
import { readingMinutes } from '../../lib/written-lesson'
import { useReadingPosition } from '../../components/learn/useReadingPosition'
import { EARLIER } from './earlier'
import { GENERATED_ID, readGeneratedLesson } from './generated'
import { LESSONS, type GalleryLesson } from './lessons'

// The Learning Workspace, shown with lessons written by hand: the page a lecture's lesson is read on, without a
// lecture. The sheet, the header, the sections, the figures and Ask Lyceo are the app's own components, the very
// ones a lecture's page is made of (LessonParts, LessonDocument, AskPanel), so what is seen here is what a real
// lesson gets. Beside the three lessons in today's format it shows three in the formats lessons were stored in
// before (earlier.ts), to see that what is already kept is still drawn whole. It can also open a lesson a run of
// the figures evaluation wrote (generated.ts), from its file: read in this browser, sent nowhere. No model is called
// from here and nothing is saved.
//
// Signed in where the learning environment is on, it opens inside the app's own shell, so the page is seen with the
// sidebar and Ask Lyceo open or folded. Anywhere else it stands alone, with a block in the sidebar's place.

/** What was chosen last time in this tab, so a reload comes back to the same lesson. */
function remembered<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = window.sessionStorage.getItem(key)
    return allowed.includes(value as T) ? (value as T) : fallback
  } catch {
    return fallback
  }
}
function remember(key: string, value: string) {
  try {
    window.sessionStorage.setItem(key, value)
  } catch {
    // A browser that keeps nothing: the choice lasts until the page is left.
  }
}

const ALL = [...LESSONS, ...EARLIER]
const IDS = ALL.map((l) => l.id)

/** The lesson on show. Only ever mounted in the browser (the page draws nothing until it knows who is signed in). */
function useLesson() {
  const [lessonId, setLessonId] = useState<GalleryLesson['id']>(() => remembered('lyceo-reading-lesson', IDS, IDS[0]))
  // A lesson opened from a file lasts as long as the page: it is not remembered, and a reload shows the others.
  const [opened, setOpened] = useState<GalleryLesson | null>(null)
  return {
    lesson: (lessonId === GENERATED_ID ? opened : null) ?? ALL.find((l) => l.id === lessonId) ?? LESSONS[0],
    opened,
    chooseLesson: (next: GalleryLesson['id']) => {
      if (next !== GENERATED_ID) remember('lyceo-reading-lesson', next)
      setLessonId(next)
    },
    openLesson: (lesson: GalleryLesson) => {
      setOpened(lesson)
      setLessonId(GENERATED_ID)
    },
  }
}

export function ReadingGallery() {
  const features = useFeatures()
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(
      ({ data }) => active && setSignedIn(!!data.session),
      () => active && setSignedIn(false),
    )
    return () => {
      active = false
    }
  }, [])
  if (signedIn === null || (signedIn && !features)) return null
  return signedIn && features?.learningLoop ? (
    <AcademyProvider>
      <AcademyShell>
        <InShell />
      </AcademyShell>
    </AcademyProvider>
  ) : (
    <Standalone />
  )
}

/** Inside the app's shell: the page column and the right panel are the real ones. */
function InShell() {
  const shell = useShell()
  useWorkspaceTone()
  const { lesson, opened, chooseLesson, openLesson } = useLesson()
  const [context, setContext] = useState<AskContext | null>(null)
  const setAside = shell?.setAside
  const closeAside = shell?.closeAside
  const openAside = shell?.openAside
  // Before the page is painted, as a lecture's page does: the lesson is laid out once, at the width it will have.
  useLayoutEffect(() => {
    if (!setAside || !closeAside) return
    setAside(<AskDemo lesson={lesson} context={context} setContext={setContext} onClose={closeAside} />)
  }, [setAside, closeAside, lesson, context])
  useEffect(() => () => setAside?.(null), [setAside])
  const scroll = shell?.scrollRef
  if (!scroll) return null
  return (
    <Sheet
      lesson={lesson}
      opened={opened}
      scrollRef={scroll}
      onOpen={(next) => {
        setContext(null)
        openLesson(next)
        scroll.current?.scrollTo({ top: 0 })
      }}
      onLesson={(next) => {
        setContext(null)
        chooseLesson(next)
        scroll.current?.scrollTo({ top: 0 })
      }}
      onAsk={(about) => {
        setContext(about)
        openAside?.()
      }}
    />
  )
}

/** Outside the shell: a block holds the sidebar's place at its real widths, and Ask Lyceo sits where the shell puts it. */
function Standalone() {
  const { lesson, opened, chooseLesson, openLesson } = useLesson()
  const [sidebar, setSidebar] = useState(true)
  const [ask, setAsk] = useState(true)
  const [context, setContext] = useState<AskContext | null>(null)
  const page = useRef<HTMLElement | null>(null)
  const toggle = 'h-9 rounded-full border px-3.5 text-[0.82rem] font-medium text-grove'
  return (
    <div className="flex h-dvh min-w-[1024px] flex-col overflow-hidden bg-ws-page text-ink">
      <div className="flex h-16 shrink-0 items-center gap-3 px-6">
        <LaurelMark size={30} className="text-grove" />
        <p className="text-[1.05rem] font-semibold">Learning Workspace</p>
        <p className="text-[0.84rem] text-ink-soft">development preview, outside the app’s shell</p>
        <span className="flex-1" />
        <button type="button" aria-pressed={sidebar} onClick={() => setSidebar((v) => !v)} className={`${toggle} ${sidebar ? 'border-grove/50 bg-grove/[0.08]' : 'border-ws-rule bg-ws-panel'}`}>
          Sidebar {sidebar ? 'open' : 'folded'}
        </button>
        <button type="button" aria-pressed={ask} onClick={() => setAsk((v) => !v)} className={`${toggle} ${ask ? 'border-grove/50 bg-grove/[0.08]' : 'border-ws-rule bg-ws-panel'}`}>
          Ask Lyceo {ask ? 'open' : 'closed'}
        </button>
      </div>
      <div className="flex min-h-0 flex-1">
        <div
          style={{ width: sidebar ? SIDEBAR_OPEN : SIDEBAR_RAIL }}
          className="flex shrink-0 items-start justify-center rounded-r-[30px] bg-[linear-gradient(180deg,#1a4428,#133a22_55%,#0f3320)] p-4 text-center text-[0.78rem] text-ivory/70"
        >
          {sidebar ? 'The sidebar’s place' : ''}
        </div>
        <main ref={page} id="lesson-scroll" className="min-w-0 flex-1 overflow-y-auto overscroll-contain">
          <Sheet
            lesson={lesson}
            opened={opened}
            scrollRef={page}
            onOpen={(next) => {
              setContext(null)
              openLesson(next)
              page.current?.scrollTo({ top: 0 })
            }}
            onLesson={(next) => {
              setContext(null)
              chooseLesson(next)
              page.current?.scrollTo({ top: 0 })
            }}
            onAsk={(about) => {
              setContext(about)
              setAsk(true)
            }}
          />
        </main>
        {ask && (
          <div style={{ width: ASK.width }} className="shrink-0 pb-3 pr-3">
            <div className="h-full overflow-hidden rounded-[20px] border border-ws-rule bg-ws-panel shadow-[0_14px_34px_-28px_rgba(40,50,40,0.5)]">
              <AskDemo lesson={lesson} context={context} setContext={setContext} onClose={() => setAsk(false)} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Ask Lyceo's own panel, showing a conversation written by hand. It looks and scrolls as it does beside a lecture,
 * and a passage chosen with "Ask about this" lands in it as usual, but nothing leaves the page: sending a question
 * and clearing the conversation are stopped before the panel hears of them.
 */
function AskDemo({ lesson, context, setContext, onClose }: { lesson: GalleryLesson; context: AskContext | null; setContext: (c: AskContext | null) => void; onClose: () => void }) {
  const [stopped, setStopped] = useState(0)
  const titles = useMemo(() => Object.fromEntries(lesson.sections.map((s) => [s.id, s.title])), [lesson])
  useEffect(() => {
    if (!stopped) return
    const timer = window.setTimeout(() => setStopped(0), 2800)
    return () => window.clearTimeout(timer)
  }, [stopped])
  const stop = (event: React.SyntheticEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setStopped((n) => n + 1)
  }
  return (
    <div
      className="relative h-full"
      data-ask-demo=""
      onSubmitCapture={stop}
      onKeyDownCapture={(e) => {
        if (e.key === 'Enter' && !e.shiftKey && (e.target as Element).tagName === 'TEXTAREA') stop(e)
      }}
      onClickCapture={(e) => {
        if ((e.target as Element).closest('[role="menuitem"], button[type="submit"]')) stop(e)
      }}
    >
      <AskPanel key={lesson.id} lectureId={0} initial={lesson.asked} context={context} setContext={setContext} titles={titles} reading={null} onClose={onClose} />
      {stopped > 0 && (
        <p role="status" className="absolute inset-x-4 bottom-[84px] rounded-xl bg-[#1c2520] px-3.5 py-2.5 font-sans text-[0.8rem] leading-snug text-ivory shadow-lg">
          Nothing is sent from this preview. The conversation above was written by hand, to show how an answer reads.
        </p>
      )}
    </div>
  )
}

type SheetProps = {
  lesson: GalleryLesson
  /** The lesson opened from a file, if one was. */
  opened: GalleryLesson | null
  /** The element the page column scrolls in. */
  scrollRef: React.RefObject<HTMLElement | null>
  onLesson: (lesson: GalleryLesson['id']) => void
  onOpen: (lesson: GalleryLesson) => void
  onAsk: AskAbout
}

/** The page column: a lecture's page, put together from the same parts, with a lesson written by hand in it. */
function Sheet({ lesson, opened, scrollRef, onLesson, onOpen, onAsk }: SheetProps) {
  const [depth, setDepth] = useState<TechnicalDepth>('medium')
  // Reading time as a lecture's page counts it, section by section.
  const minutes = useMemo(() => lesson.sections.reduce((n, s) => n + readingMinutes(s.text), 0), [lesson])
  // The passage being read is held in place while the page changes around it, as on a lecture's page. Here the
  // place is not remembered: nothing is kept, on this device or anywhere else.
  const contentRef = useRef<HTMLDivElement | null>(null)
  useReadingPosition({ scrollRef, contentRef, storageKey: null, saved: null, ready: true })
  useEffect(warmLessonFonts, [])
  return (
    <LessonSheet>
      <LessonHeader
        kicker={`Lecture ${lesson.number} of ${lesson.total}`}
        title={lesson.title}
        trail={
          <div className="flex items-center gap-2.5 text-[0.86rem]">
            <span className="grid size-8 place-items-center rounded-full text-[#2a2924]">
              <ArrowLeftIcon size={18} />
            </span>
            <ol className="flex flex-wrap items-center gap-x-2 text-ink-soft">
              <li>My Academy</li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true">/</span>
                {lesson.course}
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true">/</span>
                <span className="font-medium text-[#1d1c19]">Lecture {lesson.number}</span>
              </li>
            </ol>
          </div>
        }
      >
        <LessonProgress done={1} total={lesson.sections.length} minutesLeft={minutes} depth={depth} onDepth={setDepth} />
      </LessonHeader>

      <div ref={contentRef} className="mt-[38px]">
        <article data-lesson={lesson.id}>
          <LessonSections>
            {lesson.sections.map((s) => (
              <LessonSection key={s.id} id={s.id} title={s.title} onAsk={() => onAsk({ sectionId: s.id })}>
                <SectionBody sectionId={s.id} text={s.text} onAsk={onAsk} />
              </LessonSection>
            ))}
          </LessonSections>
          <LessonLine className="mt-11 flex flex-wrap items-center gap-3">
            <button type="button" className={LESSON_PRIMARY}>
              <PlayIcon size={17} /> Finish the lecture
            </button>
          </LessonLine>
        </article>
      </div>

      <PreviewBar lesson={lesson} opened={opened} onLesson={onLesson} onOpen={onOpen} />
    </LessonSheet>
  )
}

/**
 * The preview's own bar: which lesson. It rides at the foot of the page column, so the top of the lesson is seen as
 * a lecture's page has it, and it follows the column when the sidebar or Ask Lyceo fold. A lecture's page has no
 * such bar.
 */
function PreviewBar({ lesson, opened, onLesson, onOpen }: { lesson: GalleryLesson; opened: GalleryLesson | null; onLesson: (l: GalleryLesson['id']) => void; onOpen: (l: GalleryLesson) => void }) {
  const choice = (on: boolean) => `h-8 whitespace-nowrap rounded-full px-3 text-[0.78rem] font-medium transition-colors ${on ? 'bg-ivory text-[#1c2520]' : 'text-ivory/85 hover:bg-white/10'}`
  const [problem, setProblem] = useState<string | null>(null)
  /** A lesson written by the figures evaluation, from its file: read here, in the browser, and sent nowhere. */
  const open = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const read = readGeneratedLesson(await file.text().catch(() => ''))
    setProblem(read.ok ? null : read.message)
    if (read.ok) onOpen(read.lesson)
  }
  return (
    <div data-gallery-bar="" className="pointer-events-none sticky bottom-3 z-20 mt-10 flex flex-col items-center gap-1.5">
      {problem && (
        <p role="status" className="pointer-events-auto rounded-xl bg-[#1c2520] px-3.5 py-2 font-sans text-[0.78rem] text-ivory shadow-lg">
          {problem}
        </p>
      )}
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-[22px] bg-[#1c2520] px-2 py-1.5 font-sans text-ivory shadow-[0_12px_30px_-14px_rgba(20,30,20,0.85)]">
        <span className="px-2 text-[0.78rem] text-ivory/70">Preview</span>
        <span aria-hidden="true" className="h-5 w-px bg-ivory/25" />
        <div role="group" aria-label="Lesson" className="flex items-center gap-0.5">
          {LESSONS.map((l) => (
            <button key={l.id} type="button" aria-pressed={lesson.id === l.id} onClick={() => onLesson(l.id)} className={choice(lesson.id === l.id)}>
              {l.subject}
            </button>
          ))}
        </div>
        <span aria-hidden="true" className="h-5 w-px bg-ivory/25" />
        <div role="group" aria-label="Lessons as they were stored before" className="flex items-center gap-0.5">
          {EARLIER.map((l) => (
            <button key={l.id} type="button" aria-pressed={lesson.id === l.id} onClick={() => onLesson(l.id)} className={choice(lesson.id === l.id)}>
              {l.subject}
            </button>
          ))}
        </div>
        <span aria-hidden="true" className="h-5 w-px bg-ivory/25" />
        <div role="group" aria-label="A lesson written by the figures evaluation" className="flex items-center gap-0.5">
          {opened && (
            <button type="button" aria-pressed={lesson.id === opened.id} onClick={() => onLesson(opened.id)} className={choice(lesson.id === opened.id)}>
              {opened.subject}
            </button>
          )}
          <label className={`${choice(false)} flex cursor-pointer items-center focus-within:outline focus-within:outline-2 focus-within:outline-ivory`}>
            Open a generated lesson
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void open(e.currentTarget)} />
          </label>
        </div>
      </div>
    </div>
  )
}
