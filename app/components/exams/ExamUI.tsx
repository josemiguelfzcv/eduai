'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { DatedDeadline, AcademyCourse } from '../../lib/academy'
import type { ExamBlueprint, PracticeState, PracticeView } from '../../lib/exam-practice'
import { postJSON, patchJSON } from '../../lib/supabase'

export type Run = (action: string, data?: Record<string, unknown>) => Promise<PracticeView | null>
export type ExamProps = { exam: DatedDeadline; state: PracticeState; run: Run; busy: string }
export type Settings = Required<Pick<ExamBlueprint, 'examType' | 'duration'>>

export function SourceProcessingNotice({
  blueprint,
  preparing = false,
}: {
  blueprint?: ExamBlueprint
  preparing?: boolean
}) {
  const records = blueprint?.sourceProcessing?.sources
  const known = !!records?.length && records.length === blueprint?.sources.length
  const sampled = records?.filter((s) => s.mode === 'sampled') ?? []
  if (known && !sampled.length && !preparing) return null
  return (
    <div className="ex-note">
      <p>
        {!blueprint
          ? 'Long materials may be sampled when Lyceo builds your plan.'
          : !known
            ? 'This saved plan does not record whether its materials were sampled.'
            : sampled.length
              ? `This plan uses text excerpts from ${sampled.length} of ${records!.length} materials.`
              : 'This saved plan used all available extracted text. New or longer materials may be sampled.'}{' '}
        Check the topic list against your syllabus. Readiness measures the criteria in your confirmed scope, not
        whether every topic was extracted from the materials.
      </p>
      {known && (
        <details>
          <summary>Text used for this plan</summary>
          <ul>
            {records!.map((s, i) => (
              <li key={i}>{s.title} · {s.mode === 'sampled' ? 'Sampled text' : 'Full available text'}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

export function day(date: string) {
  return new Date(date.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  const pad = (n: number) => String(n).padStart(2, '0')
  return (s >= 3600 ? pad(Math.floor(s / 3600)) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60)
}

const paths = {
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  more: 'M5 12a.7.7 0 1 0-1.4 0 .7.7 0 1 0 1.4 0m7.7 0a.7.7 0 1 0-1.4 0 .7.7 0 1 0 1.4 0m7.7 0a.7.7 0 1 0-1.4 0 .7.7 0 1 0 1.4 0',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M11 11h1v6m-1 0h2M12 7h.01',
  tick: 'M5 12l4 4L19 6',
  repeat: 'M20 10a8 8 0 0 0-14-3L3 10m0-5v5h5M4 14a8 8 0 0 0 14 3l3-3m0 5v-5h-5',
  trophy: 'M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v2q0 4 5 5m9-7h4v2q0 4-5 5m-4 2v6m-4 1h8',
  book: 'M12 6C8 4 4 4 2 5v14q4-2 10 0 6-2 10 0V5q-4-2-10 1v13',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4m8-4v4',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  target: 'M20 11a8.5 8.5 0 1 1-7-7M16 12a4.5 4.5 0 1 1-4-4M12 12l6-6m0 0V3l4-2-1 4z',
  chart: 'M3 21h18M5 17v-5h3v5m3 0V7h3v10m3 0V3h3v14',
  time: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M12 6v6l4 2',
  bookmark: 'M6 4q0-2 2-2h8q2 0 2 2v18l-6-4-6 4z',
  camera: 'M2 6h6l2-3h4l2 3h6v14H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  temple: 'M2 9l10-6 10 6zM3 21h18M5 18V12m5 6V12m4 6V12m5 6V12',
  scroll:
    'M7 18V5a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v2h-5M19 2q-2 0-2 3v14a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-2h9v2q0 3 3 3M10 8h4m-4 4h4',
  mixed: 'M18 8a6 6 0 1 1-12 0 6 6 0 1 1 12 0M14 15a6 6 0 1 1-12 0 6 6 0 1 1 12 0M22 15a6 6 0 1 1-12 0 6 6 0 1 1 12 0',
  cap: 'm1 9 11-5 11 5-11 5zM5 11v6q7 5 14 0v-6M22 10v6',
  settings:
    'M10 2h4l.7 2.6 2 .9L19 4.3l2.7 3-1.4 2.3.6 1.8 2 1v3l-2.6.7-.9 1.6.7 2.3-3 2-2-1.6-2 .5-1.1 2h-3l-.8-2.8-1.5-.8-2.5.8-2-3 1.5-2-.6-2L1 12V9l2.7-.8.9-1.8L4 4.1l3-1.6 2 1.3zM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  question: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01',
  chat: 'M21.5 11.5a9.5 9 0 0 1-13.9 8L2 21l1.7-5a9.5 9 0 1 1 17.8-4.5Z',
  check: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
  sigma: 'M19 6V3H5l8 9-8 9h14v-3',
  clip: 'M21 11 11 21A6 6 0 0 1 3 13L13 3a4 4 0 0 1 6 6L9 19a2 2 0 1 1-3-3L16 6',
  brain:
    'M12 5a3 3 0 0 0-6-.1A4 4 0 0 0 3 11q-3 4 2 6a3.5 3.5 0 0 0 7 2 3.5 3.5 0 0 0 7-2q5-2 2-6a4 4 0 0 0-3-6.1A3 3 0 0 0 12 5v14M6 5q0 2 2 2M4 11q3 0 3 3m2-2q0-2 3-2m0 5q-3 0-3 2m9-12q0 2-2 2m4 4q-3 0-3 3m-2-2q0-2-3-2m0 5q3 0 3 2',
  bulb: 'M9 18c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9H9zm1 3h4',
}
export function Icon({ name, size = 19 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
// Reuse the same leaves on the seal, the progress dial and the score.
function Branch() {
  return (
    <g fill="currentColor">
      <path fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" d="M35 52C9 45 4 24 17 8" />
      <path d="M14 13Q13 6 22 2Q21 10 14 13M11 21Q6 13 11 7Q14 14 11 21M10 25Q11 17 19 15Q17 22 10 25M10 29Q3 26 3 16Q10 21 10 29M11 33Q11 26 18 23Q18 29 11 33M13 38Q4 36 1 28Q10 30 13 38M16 41Q13 33 19 30Q21 36 16 41M20 45Q11 46 6 39Q15 39 20 45M23 47Q17 42 22 36Q26 41 23 47M29 50Q20 55 13 48Q21 46 29 50M30 50Q24 46 26 42Q31 44 30 50" />
    </g>
  )
}
export function Laurel({
  size = 44,
  seal = false,
  sprig = false,
  wide = false,
}: {
  size?: number
  seal?: boolean
  sprig?: boolean
  wide?: boolean
}) {
  return (
    <svg
      className="ex-laurel"
      aria-hidden="true"
      width={size}
      height={size * (sprig ? 0.44 : wide ? 0.609 : 0.875)}
      viewBox={sprig ? '0 27 64 28' : wide ? '0 0 92 56' : '0 0 64 56'}
    >
      <Branch />
      <g transform={wide ? 'translate(92 0) scale(-1 1)' : 'translate(64 0) scale(-1 1)'}>
        <Branch />
      </g>
      {seal && (
        <path
          fill="currentColor"
          d="M21 13h22v4H21zm2 6h18v2H23zm2 4h3v13h-3zm5.5 0h3v13h-3zm5.5 0h3v13h-3zM24 38h16v3H24z"
        />
      )}
    </svg>
  )
}

export function Ornament() {
  return (
    <div className="ex-ornament" aria-hidden="true">
      <Laurel sprig size={46} />
    </div>
  )
}

export function courseIcon(name: string, code?: string | null) {
  const subject = (name + ' ' + (code ?? '')).toLowerCase()
  if (/probability|statistics|calculus|\b(math|stat)\b/.test(subject)) return 'sigma'
  if (/econom|financ|\becon\b/.test(subject)) return 'chart'
  if (/artificial intelligence|machine learning|\b(ai|psychology)\b/.test(subject)) return 'brain'
  if (/history|classic|architecture/.test(subject)) return 'temple'
  return 'book'
}
export function Ring({
  value,
  label = 'Readiness',
  small = false,
}: {
  value: number | null
  label?: string
  small?: boolean
}) {
  const id = useId()
  const n = Math.max(0, Math.min(100, value ?? 0))
  return (
    <div className={'ex-ring' + (small ? ' small' : '')}>
      <svg aria-hidden="true" viewBox="0 0 100 100" fill="none" strokeWidth="8" className="ex-dial">
        <defs>
          <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop stopColor="#50804c" />
            <stop offset="1" stopColor="#093b27" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="46" stroke="#e7dcc8" />
        {n > 0 && (
          <circle
            cx="50"
            cy="50"
            r="46"
            pathLength="100"
            stroke={'url(#' + id + ')'}
            transform="rotate(-90 50 50)"
            strokeLinecap="round"
            strokeDasharray={n + ' 100'}
          />
        )}
      </svg>
      <div>
        <b>{value === null ? '—' : value + '%'}</b>
        <span>{label}</span>
        {!small && <Laurel sprig size={48} />}
      </div>
    </div>
  )
}
export function Bar({ n }: { n: number }) {
  return (
    <span className="ex-bar">
      <span style={{ width: n + '%' }} />
    </span>
  )
}
export function Modal({ children, close, title }: { children: ReactNode; close: () => void; title: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="ex-modal"
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <button type="button" aria-label="Close" className="ex-close" onClick={close}>
        ×
      </button>
      {children}
    </dialog>
  )
}
export function Setup({ step, children }: { step: 1 | 2; children: ReactNode }) {
  return (
    <div className="ex-page ex-split">
      <aside>
        <Laurel />
        <h2>Exam Setup</h2>
        <p>Choose what to study and how you want to practice.</p>
        <div className="ex-rule" />
        {['Exam Details', 'Exam Scope & Materials'].map((s, i) => (
          <div className="ex-side" key={s} aria-current={step === i + 1 ? 'step' : undefined}>
            <b>{step > i + 1 ? '✓' : i + 1}</b>
            <span>
              {s}
              <small>{i === 0 ? 'Course, name, type and date' : 'Lectures and practice materials'}</small>
            </span>
          </div>
        ))}
      </aside>
      <section>
        <div className="ex-kicker">Step {step} of 2</div>
        <h1>{step === 1 ? 'Exam Details' : 'Exam Scope & Materials'}</h1>
        {children}
      </section>
    </div>
  )
}
export function Details({
  courses,
  exam,
  settings,
  back,
  save,
}: {
  courses: AcademyCourse[]
  exam?: DatedDeadline
  settings?: Settings
  back: () => void
  save: (id: number, settings: Settings) => void
}) {
  const [courseId, course] = useState(exam?.courseId ?? courses[0]?.id)
  const [title, name] = useState(exam?.title ?? '')
  const [scope, topics] = useState(exam?.topics ?? '')
  const [dueOn, date] = useState(exam?.dueOn ?? '')
  const [type, kind] = useState(
    settings?.examType ??
      (exam?.kind === 'quiz'
        ? 'Quiz'
        : /midterm/i.test(title)
          ? 'Midterm'
          : /final/i.test(title)
            ? 'Final exam'
            : 'Exam'),
  )
  const [minutes, time] = useState(String(settings?.duration ?? ''))
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Setup step={1}>
      <p>Tell us about the exam you’re preparing for.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy || !title.trim()) return
          setBusy(true)
          fail('')
          try {
            const body = {
              courseId,
              title: title.trim(),
              kind: type === 'Quiz' ? 'quiz' : 'exam',
              dueOn,
              topics: scope.trim(),
            }
            const result = exam
              ? await patchJSON<{ deadline: { id: number } }>('/api/academy/deadlines/' + exam.id, body)
              : await postJSON<{ deadline: { id: number } }>('/api/academy/deadlines', body)
            save(result.deadline.id, { examType: type, duration: minutes ? Number(minutes) : null })
          } catch (e) {
            fail(e instanceof Error ? e.message : 'Unable to save details.')
            setBusy(false)
          }
        }}
      >
        <fieldset disabled={busy}>
          <div className="ex-grid two">
            <label>
              Course
              <select disabled={!!exam} value={courseId} onChange={(e) => course(Number(e.target.value))}>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.code}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Exam name
              <input
                required
                maxLength={120}
                value={title}
                placeholder="Final Examination"
                onChange={(e) => name(e.target.value)}
              />
            </label>
          </div>
          <div className="ex-grid three">
            <label>
              Exam type
              <select value={type} onChange={(e) => kind(e.target.value)}>
                {['Exam', 'Midterm', 'Final exam', 'Quiz'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Exam date
              <input required type="date" value={dueOn} onChange={(e) => date(e.target.value)} />
            </label>
            <label>
              Duration (minutes)
              <input
                type="number"
                min="1"
                max="720"
                value={minutes}
                placeholder="Optional"
                onChange={(e) => time(e.target.value)}
              />
            </label>
          </div>
          <details>
            <summary>Topics listed by your professor (optional)</summary>
            <textarea
              aria-label="Exam topics"
              rows={3}
              value={scope}
              maxLength={500}
              onChange={(e) => topics(e.target.value)}
            />
            {exam && (
              <small>
                Changing the topic list requires rebuilding your preparation. Keep this list unchanged to preserve the
                current plan.
              </small>
            )}
          </details>
          <div className="ex-note">
            <Icon name="bulb" /> Continuing saves the exam to My Academy. Next, choose the lectures and practice
            materials Lyceo should use.
          </div>
          {error && <p role="alert">{error}</p>}
          <footer>
            <button type="button" onClick={back}>
              ← Back
            </button>
            <button className="primary" disabled={!title.trim() || !courseId}>
              {busy ? 'Saving…' : 'Continue to materials →'}
            </button>
          </footer>
        </fieldset>
      </form>
    </Setup>
  )
}
