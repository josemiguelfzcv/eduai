'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { LaurelMark } from '../../components/learn/LaurelMark'
import { SectionBody, type AskAbout } from '../../components/learn/LessonDocument'
import { AcademyProvider } from '../../components/shell/academy'
import { AcademyShell, SIDEBAR_OPEN, SIDEBAR_RAIL, useShell } from '../../components/shell/Shell'
import { useFeatures } from '../../components/study/client'
import { clampFigureState, describeFigure, readFigure } from '../../lib/figures/registry'
import { supabase } from '../../lib/supabase'
import { parseSection } from '../../lib/written-lesson'
import { FrameMeter } from '../FrameMeter'
import { BROKEN, PLAIN, SAMPLES, VARIANTS, type Sample } from './samples'

// The development gallery: Lyceo's figures inside real lesson text, written by hand, with no model involved. It is
// the place to look at a figure, try its controls and see what happens when a specification is wrong, before any
// lesson is allowed to contain one. Signed in where the learning environment is on, it opens inside the app's own
// shell, so the figures have exactly the room a lecture gives them, with the sidebar and the right panel open or
// folded. Anywhere else it stands alone, with plain blocks holding the place of the two side panels.

type Asked = { sectionId: string; quote?: string } | null

export function FigureGallery() {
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
  const [asked, setAsked] = useState<Asked>(null)
  const setAside = shell?.setAside
  const closeAside = shell?.closeAside
  useEffect(() => {
    if (!setAside || !closeAside) return
    setAside(<AskStandIn asked={asked} onClose={closeAside} />)
  }, [setAside, closeAside, asked])
  useEffect(() => () => setAside?.(null), [setAside])
  const openAside = shell?.openAside
  return (
    <Sheet
      onAsk={(context) => {
        setAsked(context)
        openAside?.()
      }}
      note="You are inside the app's shell: fold the sidebar or the right panel with their own buttons to see each figure at every width a lecture has."
    />
  )
}

/** Outside the shell: two plain blocks hold the place of the sidebar and of Ask Lyceo, at their real widths. */
function Standalone() {
  const [sidebar, setSidebar] = useState(true)
  const [ask, setAsk] = useState(true)
  const [asked, setAsked] = useState<Asked>(null)
  return (
    <div className="flex h-dvh min-w-[1024px] flex-col overflow-hidden bg-[#f8f1e6] text-ink">
      <div className="flex h-16 shrink-0 items-center gap-3 px-6">
        <LaurelMark size={30} className="text-grove" />
        <p className="font-display text-[1.1rem] font-semibold">Figures</p>
        <p className="text-[0.84rem] text-ink-soft">development gallery</p>
        <span className="flex-1" />
        <Toggle on={sidebar} onClick={() => setSidebar((v) => !v)}>
          Sidebar {sidebar ? 'open' : 'folded'}
        </Toggle>
        <Toggle on={ask} onClick={() => setAsk((v) => !v)}>
          Ask Lyceo {ask ? 'open' : 'closed'}
        </Toggle>
      </div>
      <div className="flex min-h-0 flex-1">
        <div
          style={{ width: sidebar ? SIDEBAR_OPEN : SIDEBAR_RAIL }}
          className="m-0 flex shrink-0 items-start justify-center rounded-r-[30px] border border-dashed border-[#cdbf9f] p-4 text-center text-[0.78rem] text-ink-soft"
        >
          {sidebar ? 'The sidebar’s place (280 px)' : '76'}
        </div>
        <main id="lesson-scroll" className="min-w-0 flex-1 overflow-y-auto overscroll-contain">
          <Sheet
            onAsk={(context) => {
              setAsked(context)
              setAsk(true)
            }}
            note="You are outside the app's shell (not signed in, or the learning environment is off here). The two blocks at the sides hold the place of the sidebar and of Ask Lyceo at their real widths: fold them with the buttons above."
          />
        </main>
        {ask && (
          <div className="w-[380px] shrink-0 pb-3 pr-3 2xl:w-[440px]">
            <div className="h-full overflow-hidden rounded-[20px] border border-[#ebdfcc] bg-[#fbf4eb]">
              <AskStandIn asked={asked} onClose={() => setAsk(false)} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`h-9 rounded-full border px-3.5 text-[0.82rem] font-medium text-grove ${on ? 'border-grove/50 bg-grove/[0.08]' : 'border-[#dcc9a3] bg-[#fffbf4]'}`}
    >
      {children}
    </button>
  )
}

/** Where Ask Lyceo sits. Here it only shows what a figure hands over when "Ask about this" is pressed. */
function AskStandIn({ asked, onClose }: { asked: Asked; onClose: () => void }) {
  return (
    <div className="flex h-full flex-col p-5">
      <div className="flex items-center justify-between">
        <p className="font-display text-[1.05rem] font-semibold text-[#1d1c19]">Ask Lyceo’s place</p>
        <button type="button" onClick={onClose} className="rounded-full px-2.5 py-1 text-[0.8rem] text-grove hover:bg-grove/[0.07]">
          Close
        </button>
      </div>
      <p className="mt-2 text-[0.84rem] leading-relaxed text-ink-soft">
        No question is sent from this page. Press <span className="font-semibold">Ask about this</span> on a figure to see what it would hand to
        Ask Lyceo: the figure as it stands at that moment, in words computed from its numbers.
      </p>
      <div className="mt-4 min-h-0 flex-1 overflow-y-auto rounded-[12px] border border-[#eadcc3] bg-[#fffaf3] p-3.5 text-[0.84rem] leading-relaxed text-[#24231f]">
        {asked ? (
          <>
            <p className="text-[0.74rem] font-semibold text-ink-soft">Section {asked.sectionId}</p>
            <p className="mt-1.5 whitespace-pre-wrap" data-testid="asked">
              {asked.quote}
            </p>
          </>
        ) : (
          <p className="text-ink-soft">Nothing asked yet.</p>
        )}
      </div>
    </div>
  )
}

/** The page column, with the same wrappers a lecture's lesson has, so a figure gets the same room. */
function Sheet({ onAsk, note }: { onAsk: AskAbout; note: string }) {
  const column = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState<number | null>(null)
  useEffect(() => {
    const el = column.current
    if (!el) return
    const measure = () => setWidth(Math.round(el.clientWidth))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <div className="relative px-8 pb-12 pt-5">
      <div className="mx-auto max-w-[60rem]">
        <header>
          <p className="text-[0.86rem] text-ink-soft">Development only · never shown in production</p>
          <h1 className="mt-1 font-display text-[clamp(1.55rem,2.3vw,2.05rem)] font-bold leading-[1.15] tracking-[-0.015em] text-[#1d1c19]">
            Figures in a lesson
          </h1>
          <p className="mt-2 max-w-[44rem] text-[0.92rem] leading-relaxed text-ink-soft">
            Every figure below comes from a specification written by hand inside ordinary lesson text. No model is called from this page, and nothing
            here is saved. {note}
          </p>
          <p className="mt-2 text-[0.84rem] font-semibold text-[#1d1c19]" aria-live="polite">
            A figure is {width ?? '…'} px wide right now.
          </p>
          {/* For trying how a figure moves on this machine: turn the 3D surface and watch the count. */}
          <p className="mt-1 text-[0.84rem] text-ink-soft">
            This window is drawing <FrameMeter />.
          </p>
        </header>

        <article className="mt-5 rounded-[18px] border border-[#eee3d2] bg-[#fffaf3] px-4 py-5 shadow-[0_3px_18px_-8px_rgba(95,65,25,0.2)] sm:px-6 sm:py-6">
          <div className="sm:grid sm:grid-cols-[34px_minmax(0,1fr)] sm:gap-x-3.5">
            <LaurelMark size={34} className="hidden text-grove sm:block" />
            <div className="min-w-0">
              <p className="flex items-center gap-2 pt-1 text-[0.86rem] font-semibold text-[#1d1c19]">Lyceo</p>
              <div ref={column} className="mt-2 space-y-10">
                {SAMPLES.map((s) => (
                  <Section key={s.id} sample={s} onAsk={onAsk} />
                ))}
                {VARIANTS.map((s) => (
                  <Section key={s.id} sample={s} onAsk={onAsk} />
                ))}
                <Replay />
                <Refused />
                <BrowserState />
                <Section sample={PLAIN} onAsk={onAsk} />
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>
  )
}

function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={`${id}-title`} className="font-display text-[1.3rem] font-semibold leading-snug text-[#1d1c19]">
      {children}
    </h2>
  )
}

function Section({ sample, onAsk }: { sample: Sample; onAsk: AskAbout }) {
  return (
    <section aria-labelledby={`${sample.id}-title`} className="group/box" data-sample={sample.id}>
      <Heading id={sample.id}>{sample.title}</Heading>
      <div className="mt-3">
        <SectionBody sectionId={sample.id} text={sample.text} onAsk={onAsk} />
      </div>
    </section>
  )
}

/** A section arriving a few characters at a time, as it does while Lyceo writes it. */
function Replay() {
  const full = SAMPLES[0].text
  const [shown, setShown] = useState(full.length)
  const timer = useRef<number | null>(null)
  const stop = () => {
    if (timer.current !== null) window.clearInterval(timer.current)
    timer.current = null
  }
  useEffect(() => stop, [])
  const play = () => {
    stop()
    setShown(0)
    timer.current = window.setInterval(() => {
      setShown((n) => {
        const next = Math.min(full.length, n + 9)
        if (next >= full.length) stop()
        return next
      })
    }, 30)
  }
  const writing = shown < full.length
  return (
    <section aria-labelledby="replay-title" data-sample="replay">
      <Heading id="replay">While a section is being written</Heading>
      <p className="lesson-text mt-3 max-w-[38rem] font-display text-[0.98rem] leading-[1.62] text-[#24231f]">
        A section reaches the page a few characters at a time. Until a figure’s block is complete its place is held, and none of its
        specification is ever shown as text.
      </p>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={play} className="h-9 rounded-full border border-[#dcc9a3] bg-[#fffbf4] px-3.5 text-[0.82rem] font-medium text-grove hover:border-gold">
          {writing ? 'Start again' : 'Write this section again'}
        </button>
        <p className="text-[0.82rem] text-ink-soft" aria-live="polite" data-testid="replay-progress">
          {writing ? `Writing: ${shown} of ${full.length} characters` : 'Written.'}
        </p>
      </div>
      <div className="mt-4 rounded-[12px] border border-dashed border-[#e0d3bb] p-4">
        <SectionBody sectionId="replay" text={full.slice(0, shown)} writing={writing} />
      </div>
    </section>
  )
}

/** Specifications that must not be drawn: what the page shows instead, and what the checks reported. */
function Refused() {
  return (
    <section aria-labelledby="refused-title" data-sample="refused">
      <Heading id="refused">When a figure can’t be drawn</Heading>
      <p className="lesson-text mt-3 max-w-[38rem] font-display text-[0.98rem] leading-[1.62] text-[#24231f]">
        A specification is checked before anything is drawn. One that fails is replaced by a quiet line, the text around it stays, and the reason
        goes to the log, not to the student.
      </p>
      <div className="mt-4 space-y-5">
        {BROKEN.map((b, i) => {
          const figure = parseSection(`refused-${i}`, b.text).find((x) => x.type === 'figure')
          const read = figure?.type === 'figure' ? readFigure(figure.raw, figure.open) : null
          return (
            <div key={b.name} className="rounded-[12px] border border-dashed border-[#e0d3bb] p-4" data-broken={i}>
              <p className="text-[0.8rem] font-semibold text-[#1d1c19]">{b.name}</p>
              <p className="mt-0.5 text-[0.78rem] text-ink-soft" data-testid="verdict">
                {read?.ok ? 'The checks accepted it: it is drawn.' : `The checks said: ${read?.message ?? 'no figure block found'}`}
              </p>
              <div className="mt-3">
                <SectionBody sectionId={`refused-${i}`} text={b.text} />
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** What the server will do with a figure's state sent by a browser: bring it inside what the specification allows. */
function BrowserState() {
  const spec = useMemo(() => {
    const figure = parseSection('state', SAMPLES[0].text).find((x) => x.type === 'figure')
    const read = figure?.type === 'figure' ? readFigure(figure.raw) : null
    return read?.ok ? read.spec : null
  }, [])
  const [text, setText] = useState('{"mean": 99, "sd": -4, "from": "left", "to": 0.123456, "extra": "<script>alert(1)</script>"}')
  const result = useMemo(() => {
    if (!spec) return null
    let sent: unknown
    try {
      sent = JSON.parse(text)
    } catch {
      sent = undefined
    }
    return { kept: clampFigureState(spec, sent), words: describeFigure(spec, sent), json: sent !== undefined }
  }, [spec, text])
  return (
    <section aria-labelledby="state-title" data-sample="state">
      <Heading id="state">What a browser sends is checked too</Heading>
      <p className="lesson-text mt-3 max-w-[38rem] font-display text-[0.98rem] leading-[1.62] text-[#24231f]">
        When a student asks about a figure, the browser will send where its controls stand. That is untrusted: every value is brought back inside
        what the figure’s own specification allows before anything is computed or said from it. Type any state for the first figure:
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        rows={2}
        spellCheck={false}
        aria-label="A state, as a browser might send it"
        className="mt-3 w-full rounded-[10px] border border-[#e0d3bb] bg-white px-3 py-2 font-mono text-[0.8rem] text-[#24231f]"
      />
      {result && (
        <div className="mt-2 space-y-1.5 text-[0.84rem] leading-relaxed text-[#24231f]">
          {!result.json && <p className="text-ink-soft">That isn’t JSON, so the figure’s opening state is used.</p>}
          <p>
            <span className="font-semibold">Kept:</span> <code className="font-mono text-[0.8rem]" data-testid="kept">{JSON.stringify(result.kept)}</code>
          </p>
          <p data-testid="said">
            <span className="font-semibold">Said to Ask Lyceo:</span> {result.words}
          </p>
        </div>
      )}
    </section>
  )
}
