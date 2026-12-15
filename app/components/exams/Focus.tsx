'use client'
import { useEffect, useRef, useState } from 'react'
import { MathText, MathInline } from '../MathText'
import { postJSON } from '../../lib/supabase'
import {
  examMetrics,
  assessedResponse,
  evidenceKind,
  examEvidenceLabel,
  topicProgress,
  roundProgress,
  phaseNames,
  ratio,
  retryableAnswer,
  roundTitle,
} from '../../lib/exam-practice'
import { Bar, clock, Icon, Modal, Ring, Laurel, Ornament, type ExamProps } from './ExamUI'

export function Editor({
  text,
  change,
  photo,
  disabled,
  rich = false,
}: {
  text: string
  change: (s: string) => void
  photo: (image: string) => Promise<string>
  disabled: boolean
  rich?: boolean
}) {
  const box = useRef<HTMLTextAreaElement>(null)
  const [loading, set] = useState(false)
  const [note, warn] = useState('')
  const [preview, show] = useState(false)
  const [stack, push] = useState<{ undo: string[]; redo: string[] }>({ undo: [], redo: [] })
  function edit(value: string) {
    if (value.length > 6000) {
      warn('Keep your response under 6,000 characters.')
      return
    }
    push((s) => ({ undo: [...s.undo.slice(-40), text], redo: [] }))
    change(value)
  }
  function wrap(prefix: string, end = '') {
    const el = box.current
    if (!el) return
    const a = el.selectionStart,
      b = el.selectionEnd
    edit(text.slice(0, a) + prefix + text.slice(a, b) + end + text.slice(b))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(a + prefix.length, b + prefix.length)
    })
  }
  async function read(file?: File) {
    if (!file) return
    set(true)
    warn('')
    try {
      const value =
        file.name.endsWith('.txt') && file.size <= 24000 ? await file.text() : await photo(await photoData(file))
      const next = [text, value].filter(Boolean).join('\n')
      if (next.length > 6000) throw new Error('Attachment exceeds the 6,000 character answer limit.')
      edit(next)
      warn('Check the transcription and verify symbols before submitting.')
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not read the file.')
    } finally {
      set(false)
    }
  }
  return (
    <fieldset className="ex-editor" disabled={disabled || loading}>
      {rich && (
        <div className="ex-row toolbar">
          {['B', 'I', 'U', '• List', '1. List'].map((label, i) => (
            <button
              type="button"
              key={label}
              onClick={() => wrap(['**', '*', '__', '\n• ', '\n1. '][i], ['**', '*', '__', '', ''][i])}
            >
              {label}
            </button>
          ))}
          <button
            aria-label="Undo"
            disabled={!stack.undo.length}
            onClick={() => {
              change(stack.undo.at(-1)!)
              push({ undo: stack.undo.slice(0, -1), redo: [...stack.redo, text] })
            }}
          >
            ↶
          </button>
          <button
            aria-label="Redo"
            disabled={!stack.redo.length}
            onClick={() => {
              change(stack.redo.at(-1)!)
              push({ redo: stack.redo.slice(0, -1), undo: [...stack.undo, text] })
            }}
          >
            ↷
          </button>
        </div>
      )}
      <textarea
        ref={box}
        rows={rich ? 8 : 5}
        aria-label="Your answer"
        maxLength={6000}
        value={text}
        onChange={(e) => edit(e.target.value)}
        placeholder="Write your answer, show your work and explain your reasoning…"
      />
      <div className="ex-row toolbar">
        <label>
          <Icon name="clip" /> Attach file
          <input
            className="ex-hidden"
            type="file"
            accept=".txt,image/jpeg,image/png,image/webp"
            onChange={(e) => {
              void read(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        <label>
          <Icon name="camera" /> Add photo
          <input
            className="ex-hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(e) => {
              void read(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        <button onClick={() => wrap('$', '$')}>
          <Icon name="sigma" />
          Insert formula
        </button>
        <button onClick={() => show(!preview)} aria-pressed={preview}>
          Preview
        </button>
        <small>{text.length} / 6000</small>
      </div>
      {preview && (
        <div className="ex-note">
          <Formatted text={text} />
        </div>
      )}
      {(loading || note) && <small role="status">{loading ? 'Reading handwriting…' : note}</small>}
    </fieldset>
  )
}

export function Formatted({ text }: { text: string }) {
  return (
    <div>
      {text.split(/(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*)/g).map((chunk, i) => {
        if (i % 2 === 0) return <MathInline key={i} text={chunk} />
        if (chunk.startsWith('**')) return <b key={i}>{chunk.slice(2, -2)}</b>
        if (chunk.startsWith('__')) return <u key={i}>{chunk.slice(2, -2)}</u>
        return <em key={i}>{chunk.slice(1, -1)}</em>
      })}
    </div>
  )
}

export function Focus({
  state,
  run,
  busy,
  home,
  checkpoint,
  review,
  url,
  version,
}: ExamProps & {
  home: () => void
  checkpoint: () => void
  review: (tab: string, topic: string) => void
  url: string
  version: number
}) {
  const {
    round,
    current: q,
    blueprint: { skills },
  } = state
  const { last, seen, target, total, number } = roundProgress(state)
  const [draft, set] = useState<{ id: string; answer: string; help: boolean } | undefined>(() => {
    if (!q || typeof window === 'undefined') return
    try {
      const saved = sessionStorage.getItem('exam-draft-' + q.id)
      if (saved) {
        const doc = JSON.parse(saved)
        if (typeof doc.answer === 'string') return { id: q.id, answer: doc.answer, help: !!doc.help }
      }
    } catch {
      /* Session storage may be blocked. */
    }
  })
  useEffect(() => {
    if (!draft) return
    try {
      if (q?.id === draft.id) sessionStorage.setItem('exam-draft-' + draft.id, JSON.stringify(draft))
      else sessionStorage.removeItem('exam-draft-' + draft.id)
    } catch {
      /* The in-memory editor remains usable. */
    }
  }, [draft, q?.id])
  const [guide, ask] = useState(false)
  const [question, type] = useState('')
  const [progress, open] = useState(false)
  const [now, tick] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const answer = q && q.id === draft?.id ? draft.answer : q?.retry ? (last?.answer ?? '') : ''
  const outside = q && q.id === draft?.id ? draft.help : false
  const m = examMetrics(state)
  const skill = q?.skill ?? last?.skill ?? round.skills[0]
  const lastKind = last ? evidenceKind(last) : undefined
  const awaitingClarification = !!last && lastKind === 'response' && !assessedResponse(last)
  return (
    <section className="ex-page ex-focus">
      <header>
        <div className="ex-row">
          <button aria-label="Back to overview" onClick={home}>
            ←
          </button>
          <div>
            <div className="ex-kicker">
              Exam Readiness · {phaseNames[round.phase]}{' '}
              {round.phase === 'topic'
                ? topicProgress(state).findIndex((t) => t.ids.includes(round.skills[0])) + 1
                : ''}
            </div>
            <h1>{roundTitle(state, round)}</h1>
          </div>
        </div>
        <div className="ex-row">
          {round.started && (
            <small>
              <Icon name="time" />
              {clock((now - round.started) / 1000)}
            </small>
          )}
          <button onClick={() => open(true)}>
            <Icon name="chart" size={17} />
            View progress
          </button>
        </div>
      </header>
      <div className="ex-row">
        <div className="ex-progress">
          {total <= 20 ? (
            Array.from({ length: total }, (_, i) => <Bar key={i} n={i < seen.length ? 100 : 0} />)
          ) : (
            <Bar n={ratio(seen.length, total)} />
          )}
        </div>
        <b>
          Question {number} of {total}
        </b>
      </div>
      {progress && (
        <Modal title="View progress" close={() => open(false)}>
          <h2>Exam Readiness</h2>
          <Ring value={m.readiness} />
          <p>
            {m.mastered} of {m.total} skills demonstrated · {m.assisted} assisted answers.
          </p>
          <p>Rounds adapt as you go. A graded error or a request for support can add a foundation exercise.</p>
          <p>An inconclusive answer leaves your earlier evidence unchanged.</p>
        </Modal>
      )}
      {q ? (
        <fieldset disabled={!!busy}>
          <div className="ex-prompt">
            <div className="ex-kicker">
              {q.clarification
                ? 'Clarify your answer'
                : q.retry
                  ? 'Assisted retry'
                  : q.level === 'foundation'
                    ? 'Foundation question'
                    : 'Question'}
            </div>
            <MathText text={q.prompt} />
            <Ornament />
          </div>
          {q.hint && (
            <div className="ex-note">
              <MathText text={q.hint} />
            </div>
          )}
          {q.help && (
            <div className="ex-note">
              <MathText text={q.help} />
            </div>
          )}
          <Editor
            key={q.id}
            text={answer}
            change={(answer) => set({ id: q.id, answer, help: outside })}
            disabled={!!busy}
            photo={async (image) =>
              (await postJSON<{ text: string }>(url, { version, action: 'transcribe', question: q.id, image })).text
            }
          />
          <footer>
            <label>
              <input
                type="checkbox"
                checked={outside}
                onChange={(e) => set({ id: q.id, answer, help: e.target.checked })}
              />{' '}
              I used outside help
            </label>
            <button
              className="primary"
              disabled={!answer.trim()}
              onClick={() => run('answer', { question: q.id, answer, outsideHelp: outside })}
            >
              {busy === 'answer' ? 'Checking…' : 'Submit answer →'}
            </button>
          </footer>
          <div className="ex-row ex-controls">
            <button
              disabled={!!q.hint || (!!q.retry && !q.clarification)}
              onClick={() => run('hint', { question: q.id })}
            >
              <Icon name="bulb" />
              Request a hint
            </button>
            <button onClick={() => run('skip', { question: q.id })}>
              <Icon name="question" />View worked solution
            </button>
            <button onClick={() => ask(!guide)}>
              <Icon name="chat" />
              Ask Lyceo
            </button>
            <button aria-pressed={!!q.marked} onClick={() => run('mark', { question: q.id })}>
              <Icon name="bookmark" />
              {q.marked ? 'Saved' : 'Review later'}
            </button>
          </div>
          {guide && (
            <div className="ex-row">
              <input
                className="grow"
                value={question}
                maxLength={500}
                aria-label="Ask Lyceo"
                onChange={(e) => type(e.target.value)}
                placeholder="What would you like clarified? This counts as help."
              />
              <button
                disabled={!question.trim()}
                onClick={async () => {
                  if (await run('guide', { question: q.id, message: question })) {
                    ask(false)
                    type('')
                  }
                }}
              >
                Get guidance
              </button>
            </div>
          )}
        </fieldset>
      ) : last ? (
        <>
          <details className="ex-card">
            <summary>Your answer · {skills[skill].name}</summary>
            <MathText text={last.prompt} />
            <h3>Your response</h3>
            <MathText
              text={last.answer || (lastKind === 'solution_view' ? 'Worked solution requested' : 'No answer submitted')}
            />
          </details>
          <div className="ex-feedback" data-verdict={lastKind === 'solution_view' ? 'unclear' : last.verdict}>
            <h2>
              <Laurel seal size={38} />
              {examEvidenceLabel(last)}
              {last.assisted && lastKind === 'response' ? ' · Assisted' : ''}
            </h2>
            <MathText text={last.feedback} />
            {!awaitingClarification && (
              <div className="ex-grid two">
                <div className="ex-card">
                  <h3>
                    <Icon name="book" />
                    Explanation
                  </h3>
                  <MathText text={last.correction || skills[skill].context} />
                </div>
                <div className="ex-card">
                  <h3>
                    <Icon name="bulb" />
                    Key takeaways
                  </h3>
                  <MathText text={skills[skill].name} />
                  <MathText text={skills[skill].quote} />
                  <small>{skills[skill].source}</small>
                </div>
              </div>
            )}
          </div>
          <footer>
            {!awaitingClarification && (
              <button onClick={() => review('Key Concepts', skills[skill].topic)}>
                <Icon name="book" />
                Review concept
              </button>
            )}
            {retryableAnswer(state) && (
              <button disabled={!!busy} onClick={() => run('retry')}>
                {awaitingClarification ? 'Clarify answer' : 'Retry for practice'}
              </button>
            )}
            <button className="primary" disabled={!!busy} onClick={() => (target ? run('next') : checkpoint())}>
              {busy ? 'Preparing…' : target ? 'Continue to next question →' : 'View checkpoint →'}
            </button>
          </footer>
        </>
      ) : (
        <button onClick={home}>Return to overview</button>
      )}
    </section>
  )
}
// Downsize phone photos locally before sending one page for transcription.
async function photoData(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('Choose a JPEG, PNG or WebP photo.')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, 2000 / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not read this image.')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}
