'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { clockBody } from '../../lib/clock'
import type { LessonMessage } from '../../lib/views'
import { deleteJSON } from '../../lib/supabase'
import { ChatIcon, CloseIcon, MoreIcon, PlusIcon, SendIcon } from './icons'
import { LyceoMark } from '../LyceoMark'
import { RichText } from './LessonDocument'
import { postEvents } from './stream'

// Ask Lyceo: a conversation beside the lesson. Asking never moves the lesson; the conversation scrolls on its own and
// is kept per lecture. A question can carry a passage of the lesson (selected, or a box's "Ask about this").
//
// It is a tool beside the lesson, not a second page: a narrow panel (the shell sets its width, and lets its edge be
// dragged), one line of header, the student's questions as bubbles on the right and Lyceo's answers as plain text
// in the Learning Workspace's type (workspace.css), so an answer has the panel's whole width to read in.

/**
 * What a question is about: a section of the lesson, or a passage quoted from it. With intent "intuitive" the panel
 * asks at once for a more intuitive explanation of the passage (the lecture's own depth doesn't change).
 */
export type AskContext = { sectionId?: string; quote?: string; intent?: 'intuitive' }

const INTUITIVE_ASK = 'Explain this more intuitively.'

type Props = {
  lectureId: number
  initial: LessonMessage[]
  context: AskContext | null
  setContext: (c: AskContext | null) => void
  /** The lesson's section titles by id, to name what a question was about. */
  titles: Record<string, string>
  /** The section at the top of the lesson right now, for the + button (null without a lesson). */
  reading: (() => string | null) | null
  onClose: () => void
}

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

export function AskPanel({ lectureId, initial, context, setContext, titles, reading, onClose }: Props) {
  const [messages, setMessages] = useState<LessonMessage[]>(initial)
  const [draft, setDraft] = useState('')
  const [answer, setAnswer] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const busy = answer !== null

  // The conversation scrolls on its own. A new message brings it to its end; from then on it stays at its end while
  // an answer arrives, the box for the question grows or the panel changes width, unless the student has scrolled
  // up to read something: then it is left where they put it.
  const atEnd = useRef(true)
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    list.scrollTop = list.scrollHeight
    atEnd.current = true
  }, [messages])
  useEffect(() => {
    const list = listRef.current
    if (list && atEnd.current) list.scrollTop = list.scrollHeight
  }, [answer])
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const onScroll = () => {
      atEnd.current = list.scrollHeight - list.scrollTop - list.clientHeight < 8
    }
    list.addEventListener('scroll', onScroll, { passive: true })
    const observer = new ResizeObserver(() => {
      if (atEnd.current) list.scrollTop = list.scrollHeight
    })
    observer.observe(list)
    return () => {
      list.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [])

  // The box for the question is as tall as what is typed in it, up to a few lines, and goes back to one line when
  // the question is sent.
  useLayoutEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = draft ? `${Math.min(input.scrollHeight, 140)}px` : ''
  }, [draft])

  // A passage to ask about: put the cursor in the box.
  useEffect(() => {
    if (context && !context.intent) inputRef.current?.focus({ preventScroll: true })
  }, [context])

  const send = async (intent?: 'intuitive') => {
    const message = intent ? INTUITIVE_ASK : draft.trim()
    if (!message || busy) return
    const asked: LessonMessage = {
      id: -Date.now(),
      role: 'student',
      content: message,
      context:
        context && (context.sectionId || context.quote) ? { sectionId: context.sectionId, quote: context.quote } : null,
      createdAt: new Date().toISOString(),
    }
    setMessages((m) => [...m, asked])
    if (!intent) setDraft('')
    setContext(null)
    setError(null)
    setAnswer('')
    try {
      const text = await postEvents(
        `/api/lectures/${lectureId}/ask`,
        { message, context: asked.context, ...(intent ? { intent } : {}), ...clockBody() },
        { onDraft: (t) => setAnswer(t) },
      )
      setMessages((m) => [
        ...m,
        { id: -Date.now(), role: 'lyceo', content: text, context: null, createdAt: new Date().toISOString() },
      ])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lyceo could not answer. Try again.')
    } finally {
      setAnswer(null)
    }
  }

  // "Explain more intuitively" on a selected passage: asked at once, once for each selection.
  const askedFor = useRef<AskContext | null>(null)
  useEffect(() => {
    if (context?.intent !== 'intuitive' || !context.quote || busy || askedFor.current === context) return
    askedFor.current = context
    void send('intuitive')
    // send reads the context it's given at this moment; it isn't a dependency to re-run on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context, busy])

  const clear = async () => {
    setMenu(false)
    try {
      await deleteJSON(`/api/lectures/${lectureId}/messages`)
      setMessages([])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not clear the conversation.')
    }
  }

  return (
    <section aria-labelledby="ask-title" className="lw lw-ask-panel flex h-full min-w-0 flex-col">
      <header className="flex h-[52px] shrink-0 items-center gap-2 border-b border-ws-rule pl-4 pr-2">
        <span className="text-grove">
          <ChatIcon size={18} />
        </span>
        <h2 id="ask-title" className="min-w-0 flex-1 truncate font-sans text-[15.5px] font-semibold leading-none tracking-[-0.005em] text-ws-ink">
          Ask Lyceo
        </h2>
        <div className="relative flex items-center">
          <button
            type="button"
            onClick={() => setMenu((v) => !v)}
            aria-label="Conversation options"
            aria-haspopup="menu"
            aria-expanded={menu}
            className="grid size-8 place-items-center rounded-lg text-ws-soft hover:bg-ink/[0.05] hover:text-ws-ink"
          >
            <MoreIcon size={18} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask Lyceo"
            className="grid size-8 place-items-center rounded-lg text-ws-soft hover:bg-ink/[0.05] hover:text-ws-ink"
          >
            <CloseIcon size={17} />
          </button>
          {menu && (
            <div role="menu" className="absolute right-0 top-9 z-10 w-56 rounded-xl border border-ws-rule bg-ws-panel py-1.5 shadow-xl">
              <button
                role="menuitem"
                type="button"
                onClick={clear}
                disabled={!messages.length || busy}
                className="block w-full px-4 py-2 text-left text-[14.5px] hover:bg-ink/[0.04] disabled:opacity-50"
              >
                Clear this conversation
              </button>
            </div>
          )}
        </div>
      </header>

      <div ref={listRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
        {messages.length === 0 && answer === null && (
          <p className="rounded-[12px] border border-dashed border-[#cfd4cb] px-3.5 py-3 text-[14px] leading-relaxed text-ws-soft">
            Ask anything about this lecture. To ask about a passage, select it in the lesson or use “Ask about this”.
          </p>
        )}
        {messages.map((m) =>
          m.role === 'student' ? (
            <StudentMessage key={m.id} m={m} titles={titles} />
          ) : (
            <LyceoMessage key={m.id} text={m.content} at={m.createdAt} />
          ),
        )}
        {answer !== null && <LyceoMessage text={answer} at={null} pending={!answer} />}
        {error && (
          <p role="alert" className="text-[14.5px] text-terracotta">
            {error}
          </p>
        )}
      </div>

      <div className="lw-ask-composer shrink-0 px-3 pb-3 pt-2">
        {context && (
          <div className="mb-2 flex items-start gap-2 rounded-xl bg-[#eef0ea] px-3 py-2 text-[13px] leading-snug text-grove">
            <span className="line-clamp-2 min-w-0 flex-1">
              <About context={context} titles={titles} />
            </span>
            <button
              type="button"
              onClick={() => setContext(null)}
              aria-label="Remove the passage"
              className="shrink-0 rounded p-0.5 hover:bg-forest/10"
            >
              <CloseIcon size={15} />
            </button>
          </div>
        )}
        <form
          className="flex items-end gap-1 rounded-[14px] border border-ws-rule bg-white p-1 shadow-[0_2px_10px_-6px_rgba(40,50,40,0.25)] focus-within:border-grove/40"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <button
            type="button"
            disabled={!reading || busy}
            onClick={() => {
              const sectionId = reading?.()
              if (sectionId) setContext({ sectionId })
            }}
            title="Ask about the section you're reading"
            aria-label="Ask about the section you're reading"
            className="grid size-9 shrink-0 place-items-center rounded-[10px] text-ws-ink hover:bg-ink/[0.05] disabled:opacity-40"
          >
            <PlusIcon size={19} />
          </button>
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              }
            }}
            placeholder="Ask a question…"
            aria-label="Your question"
            enterKeyHint="send"
            className="max-h-[140px] min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-[14.5px] leading-[1.4] text-ws-ink outline-none placeholder:text-ws-soft"
          />
          <button
            type="submit"
            disabled={!draft.trim() || busy}
            aria-label="Send"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-grove text-ivory transition-colors hover:bg-grove-soft disabled:cursor-default disabled:bg-grove/80"
          >
            <SendIcon size={17} />
          </button>
        </form>
      </div>
    </section>
  )
}

/** A quoted passage as words to read: without the lesson's markup. */
const readable = (quote: string) =>
  quote
    .replace(/\$\$?([^$]*)\$\$?/g, '$1')
    .replace(/\*\*?([^*]+)\*\*?/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

/** Names what a question is about: the quoted passage, or the section. */
function About({ context, titles }: { context: AskContext; titles: Record<string, string> }) {
  if (context.quote)
    return (
      <>
        <span className="font-medium">About </span>
        <span className="italic">“{readable(context.quote)}”</span>
      </>
    )
  const title = context.sectionId ? titles[context.sectionId] : undefined
  return (
    <>
      <span className="font-medium">About the section </span>
      <span className="italic">{title ? `“${title}”` : 'you’re reading'}</span>
    </>
  )
}

/** The student's question: a bubble on the right, with the passage it was about, if any, quoted at its top. */
function StudentMessage({ m, titles }: { m: LessonMessage; titles: Record<string, string> }) {
  return (
    <div className="flex flex-col items-end">
      <div className="max-w-[90%] rounded-[14px] bg-[#eef0ea] px-3.5 py-2.5 text-[14.5px] leading-[1.5] text-ws-ink">
        <span className="sr-only">You asked: </span>
        {m.context && (m.context.quote || m.context.sectionId) && (
          <p className="mb-1.5 line-clamp-3 border-l-2 border-grove/30 pl-2.5 text-[13px] leading-snug text-ws-soft">
            <About context={m.context} titles={titles} />
          </p>
        )}
        <p className="whitespace-pre-wrap">{m.content}</p>
      </div>
      <p className="mt-1 text-[11.5px] text-ws-soft">{time(m.createdAt)}</p>
    </div>
  )
}

/** Lyceo's answer: its name, then simply the text, as wide as the panel. No card around it. */
function LyceoMessage({ text, at, pending = false }: { text: string; at: string | null; pending?: boolean }) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-[13.5px] font-semibold leading-none text-ws-ink">
        <LyceoMark height={17} className="text-grove" /> Lyceo
      </p>
      <div className="mt-2">
        {pending ? (
          <p className="flex items-center gap-2 text-[14px] text-ws-soft">
            <span className="spinner" aria-hidden="true" /> Thinking
          </p>
        ) : (
          <RichText text={text} />
        )}
      </div>
      {at && <p className="mt-1 text-right text-[11.5px] text-ws-soft">{time(at)}</p>}
    </div>
  )
}
