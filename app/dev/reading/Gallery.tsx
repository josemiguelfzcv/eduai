'use client'

// Inter's italic face, for emphasis in a sans body: the package is already installed, and only this gallery loads it.
import '@fontsource-variable/inter/wght-italic.css'
import './variants.css'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AskPanel, type AskContext } from '../../components/learn/AskPanel'
import { DepthSwitch } from '../../components/learn/DepthControl'
import { ArrowLeftIcon, ChatIcon, ClockIcon, PlayIcon } from '../../components/learn/icons'
import { LaurelMark } from '../../components/learn/LaurelMark'
import { SectionBody, type AskAbout } from '../../components/learn/LessonDocument'
import { AcademyProvider } from '../../components/shell/academy'
import { AcademyShell, SIDEBAR_OPEN, SIDEBAR_RAIL, useShell } from '../../components/shell/Shell'
import { useFeatures } from '../../components/study/client'
import type { TechnicalDepth } from '../../lib/depth'
import { supabase } from '../../lib/supabase'
import { readingMinutes } from '../../lib/written-lesson'
import { LESSONS, type GalleryLesson } from './lessons'

// The reading gallery: the same three lessons, written by hand, shown the way lessons look today and in three other
// ways, to choose between them before any real lesson changes. The lesson, its figures and Ask Lyceo are the app's
// own components; a style is only a set of rules in variants.css, switched on by an attribute this page sets on the
// document and takes off when it goes. No model is called from here and nothing is saved.
//
// Signed in where the learning environment is on, it opens inside the app's own shell, so each style is seen with
// the sidebar and Ask Lyceo open or folded. Anywhere else it stands alone, with a block in the sidebar's place.

type Style = 'now' | 'a' | 'b' | 'c'
const STYLES: { id: Style; letter: string; name: string }[] = [
  { id: 'now', letter: '', name: 'Current' },
  { id: 'a', letter: 'A', name: 'Modern Academic' },
  { id: 'b', letter: 'B', name: 'Learning Workspace' },
  { id: 'c', letter: 'C', name: 'Editorial Hybrid' },
]

const PRIMARY =
  'inline-flex items-center gap-2.5 rounded-full bg-grove px-6 py-3 text-[0.9rem] font-semibold text-ivory shadow-[0_6px_16px_-8px_rgba(20,45,20,0.7)] transition-colors hover:bg-grove-soft disabled:opacity-60'

/** What was chosen last time in this tab, so a reload comes back to the same lesson in the same style. */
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

/** The style and the lesson on show. Only ever mounted in the browser (the gallery draws nothing until it knows who is signed in). */
function useChoices() {
  const [style, setStyle] = useState<Style>(() => remembered('lyceo-reading-style', ['now', 'a', 'b', 'c'] as const, 'now'))
  const [lessonId, setLessonId] = useState<GalleryLesson['id']>(() => remembered('lyceo-reading-lesson', ['probability', 'computing', 'calculus'] as const, 'probability'))
  return {
    style,
    lesson: LESSONS.find((l) => l.id === lessonId) ?? LESSONS[0],
    chooseStyle: (next: Style) => {
      remember('lyceo-reading-style', next)
      setStyle(next)
    },
    chooseLesson: (next: GalleryLesson['id']) => {
      remember('lyceo-reading-lesson', next)
      setLessonId(next)
    },
  }
}

/**
 * Puts the chosen style on the document, and keeps the reader where they were: the block at the top of the page
 * before the change is brought back to the same place after it, so the same passage can be compared across styles.
 */
function useStyleOnPage(style: Style, scroller: () => HTMLElement | null) {
  const place = useRef<{ block: string; top: number } | null>(null)
  const notePlace = () => {
    const page = scroller()
    place.current = null
    // At the top of the lesson there is nothing to hold on to: the page stays at its top.
    if (!page || page.scrollTop < 80) return
    // The first block in view, below the shell's top bar.
    const edge = page.getBoundingClientRect().top + 84
    for (const block of page.querySelectorAll<HTMLElement>('.rd-root [data-block]')) {
      const box = block.getBoundingClientRect()
      if (box.bottom > edge) {
        place.current = { block: block.dataset.block ?? '', top: box.top }
        return
      }
    }
  }
  useLayoutEffect(() => {
    const root = document.documentElement
    if (style === 'now') delete root.dataset.reading
    else root.dataset.reading = style
    const kept = place.current
    place.current = null
    const page = scroller()
    const block = kept && page?.querySelector<HTMLElement>(`.rd-root [data-block="${CSS.escape(kept.block)}"]`)
    if (kept && page && block) page.scrollTop += block.getBoundingClientRect().top - kept.top
    // The scroller is read when the style changes, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [style])
  useEffect(() => () => void delete document.documentElement.dataset.reading, [])
  return notePlace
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
  const choices = useChoices()
  const [context, setContext] = useState<AskContext | null>(null)
  const notePlace = useStyleOnPage(choices.style, () => shell?.scrollRef.current ?? null)
  const setAside = shell?.setAside
  const closeAside = shell?.closeAside
  const openAside = shell?.openAside
  const { lesson } = choices
  useEffect(() => {
    if (!setAside || !closeAside) return
    setAside(<AskDemo lesson={lesson} context={context} setContext={setContext} onClose={closeAside} />)
  }, [setAside, closeAside, lesson, context])
  useEffect(() => () => setAside?.(null), [setAside])
  return (
    <Sheet
      {...choices}
      onStyle={(next) => {
        notePlace()
        choices.chooseStyle(next)
      }}
      onLesson={(next) => {
        setContext(null)
        choices.chooseLesson(next)
        shell?.scrollRef.current?.scrollTo({ top: 0 })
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
  const choices = useChoices()
  const [sidebar, setSidebar] = useState(true)
  const [ask, setAsk] = useState(true)
  const [context, setContext] = useState<AskContext | null>(null)
  const page = useRef<HTMLElement | null>(null)
  const notePlace = useStyleOnPage(choices.style, () => page.current)
  const toggle = 'h-9 rounded-full border px-3.5 text-[0.82rem] font-medium text-grove'
  return (
    <div className="flex h-dvh min-w-[1024px] flex-col overflow-hidden bg-[#f8f1e6] text-ink">
      <div className="flex h-16 shrink-0 items-center gap-3 px-6">
        <LaurelMark size={30} className="text-grove" />
        <p className="font-display text-[1.1rem] font-semibold">Reading styles</p>
        <p className="text-[0.84rem] text-ink-soft">development gallery, outside the app’s shell</p>
        <span className="flex-1" />
        <button type="button" aria-pressed={sidebar} onClick={() => setSidebar((v) => !v)} className={`${toggle} ${sidebar ? 'border-grove/50 bg-grove/[0.08]' : 'border-[#dcc9a3] bg-[#fffbf4]'}`}>
          Sidebar {sidebar ? 'open' : 'folded'}
        </button>
        <button type="button" aria-pressed={ask} onClick={() => setAsk((v) => !v)} className={`${toggle} ${ask ? 'border-grove/50 bg-grove/[0.08]' : 'border-[#dcc9a3] bg-[#fffbf4]'}`}>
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
            {...choices}
                  onStyle={(next) => {
              notePlace()
              choices.chooseStyle(next)
            }}
            onLesson={(next) => {
              setContext(null)
              choices.chooseLesson(next)
              page.current?.scrollTo({ top: 0 })
            }}
            onAsk={(about) => {
              setContext(about)
              setAsk(true)
            }}
          />
        </main>
        {ask && (
          <div className="w-[380px] shrink-0 pb-3 pr-3 2xl:w-[440px]">
            <div className="h-full overflow-hidden rounded-[20px] border border-[#ebdfcc] bg-[#fbf4eb] shadow-[0_14px_34px_-28px_rgba(80,55,20,0.55)]">
              <AskDemo lesson={choices.lesson} context={context} setContext={setContext} onClose={() => setAsk(false)} />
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
          Nothing is sent from this gallery. The conversation above was written by hand, to show how an answer reads.
        </p>
      )}
    </div>
  )
}

type SheetProps = {
  style: Style
  lesson: GalleryLesson
  onStyle: (style: Style) => void
  onLesson: (lesson: GalleryLesson['id']) => void
  onAsk: AskAbout
}

/** The page column, with the wrappers and classes a lecture's lesson has today; the styles restyle these very elements. */
function Sheet({ style, lesson, onStyle, onLesson, onAsk }: SheetProps) {
  const [depth, setDepth] = useState<TechnicalDepth>('medium')
  // Reading time as a lecture's page counts it, section by section.
  const minutes = useMemo(() => lesson.sections.reduce((n, s) => n + readingMinutes(s.text), 0), [lesson])
  return (
    <div className="rd-root relative px-8 pb-12 pt-5">
      <div className="mx-auto max-w-[60rem]">
        <header className="rd-header">
          <div className="mb-4 flex items-center gap-2.5 text-[0.86rem]">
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
                <span className="font-medium text-[#1d1c19]">{lesson.title}</span>
              </li>
            </ol>
          </div>
          <p className="rd-kicker text-[0.86rem] text-ink-soft">
            Lecture {lesson.number} of {lesson.total}
          </p>
          <h1 className="rd-title mt-1 font-display text-[clamp(1.55rem,2.3vw,2.05rem)] font-bold leading-[1.15] tracking-[-0.015em] text-[#1d1c19]">{lesson.title}</h1>
          <div className="rd-progress mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#ebdfcf]" role="progressbar" aria-label="Lesson progress" aria-valuemin={0} aria-valuemax={lesson.sections.length} aria-valuenow={1} aria-valuetext={`1 of ${lesson.sections.length} sections read`}>
              <div className="h-full rounded-full bg-grove-soft" style={{ width: `${100 / lesson.sections.length}%` }} />
            </div>
            <p className="flex shrink-0 items-center gap-1.5 text-[0.88rem] font-semibold text-[#1d1c19]">
              <ClockIcon size={17} />
              {minutes} min
            </p>
            <DepthSwitch value={depth} onChange={setDepth} />
          </div>
        </header>

        <div className="mt-5">
          <article className="rd-article rounded-[18px] border border-[#eee3d2] bg-[#fffaf3] px-4 py-5 shadow-[0_3px_18px_-8px_rgba(95,65,25,0.2)] sm:px-6 sm:py-6">
            <div className="rd-grid sm:grid sm:grid-cols-[34px_minmax(0,1fr)] sm:gap-x-3.5">
              <LaurelMark size={34} className="rd-laurel hidden text-grove sm:block" />
              <div className="min-w-0">
                <p className="rd-author flex items-center gap-2 pt-1 text-[0.86rem] font-semibold text-[#1d1c19]">Lyceo</p>
                <div className="rd-sections mt-2 space-y-10" data-lesson={lesson.id}>
                  {lesson.sections.map((s) => (
                    <section key={s.id} aria-labelledby={`${s.id}-title`} className="rd-section group/box">
                      <div className="rd-h2row flex items-baseline justify-between gap-3">
                        <h2 id={`${s.id}-title`} data-block={`${s.id}-title`} data-section={s.id} className="rd-h2 font-display text-[1.3rem] font-semibold leading-snug text-[#1d1c19]">
                          {s.title}
                        </h2>
                        <button
                          type="button"
                          onClick={() => onAsk({ sectionId: s.id })}
                          aria-label={`Ask about this: ${s.title}`}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[0.78rem] font-medium text-grove opacity-100 transition-opacity hover:bg-grove/[0.07] sm:px-2.5 sm:py-0.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-visible:opacity-100 [@media(hover:hover)]:group-hover/box:opacity-100"
                        >
                          <ChatIcon size={16} />
                          <span className="hidden sm:inline">Ask about this</span>
                        </button>
                      </div>
                      <div className="rd-body mt-3">
                        <SectionBody sectionId={s.id} text={s.text} onAsk={onAsk} />
                      </div>
                    </section>
                  ))}
                </div>
                <div className="rd-end mt-9 flex flex-wrap items-center gap-3">
                  <button type="button" className={PRIMARY}>
                    <PlayIcon size={17} /> Finish the lecture
                  </button>
                </div>
              </div>
            </div>
          </article>
        </div>

        <GalleryBar style={style} lesson={lesson} onStyle={onStyle} onLesson={onLesson} />
      </div>
    </div>
  )
}

/**
 * The gallery's own bar: which style, which lesson. It rides at the foot of the page column, so the top of the
 * lesson is seen as a lecture's page has it, and it follows the column when the sidebar or Ask Lyceo fold. It is not
 * part of any style.
 */
function GalleryBar({ style, lesson, onStyle, onLesson }: { style: Style; lesson: GalleryLesson; onStyle: (s: Style) => void; onLesson: (l: GalleryLesson['id']) => void }) {
  const choice = (on: boolean) => `h-8 whitespace-nowrap rounded-full px-3 text-[0.78rem] font-medium transition-colors ${on ? 'bg-ivory text-[#1c2520]' : 'text-ivory/85 hover:bg-white/10'}`
  return (
    <div data-gallery-bar="" className="pointer-events-none sticky bottom-3 z-20 mt-10 flex justify-center">
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-[22px] bg-[#1c2520] px-2 py-1.5 font-sans text-ivory shadow-[0_12px_30px_-14px_rgba(20,30,20,0.85)]">
        <div role="group" aria-label="Reading style" className="flex items-center gap-0.5">
          {STYLES.map((s) => (
            <button key={s.id} type="button" aria-pressed={style === s.id} aria-label={s.letter ? `${s.letter} ${s.name}` : s.name} title={s.name} onClick={() => onStyle(s.id)} className={choice(style === s.id)}>
              {s.letter && <span className="font-semibold">{s.letter}</span>}
              {/* A letter is enough for the styles not on show; the one on show says its name. */}
              {(!s.letter || style === s.id) && <span className={s.letter ? 'ml-1.5' : ''}>{s.name}</span>}
            </button>
          ))}
        </div>
        <span aria-hidden="true" className="h-5 w-px bg-ivory/25" />
        <div role="group" aria-label="Lesson" className="flex items-center gap-0.5">
          {LESSONS.map((l) => (
            <button key={l.id} type="button" aria-pressed={lesson.id === l.id} onClick={() => onLesson(l.id)} className={choice(lesson.id === l.id)}>
              {l.subject}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
