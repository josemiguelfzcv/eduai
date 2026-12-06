'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { courses, type Course } from './courses'
import {
  appendEntry,
  completed,
  localDay,
  nextLesson,
  reviewQueue,
  streak,
  type Entry,
  type Journal,
  type Turn,
} from './progress'
import './lyceum.css'
import { CoursePath, LessonMap } from './course-path'

/* eslint-disable @next/next/no-img-element -- These small bundled WebP thumbnails are also used in the offline reader. */

const asset = (path: string) => path
const atlas = asset('/images/lyceo/lyceum/trail-atlas.webp')
const mark = asset('/images/lyceo/lyceum/academy-mark.svg')
const art = (course: Course) => asset('/images/lyceo/lyceum/' + course.image + '.webp')
function listen(change: () => void) {
  window.addEventListener('hashchange', change)
  return () => window.removeEventListener('hashchange', change)
}
const getPath = () => window.location.hash.slice(1)
const lessonPath = (course: Course, i: number, review = false) =>
  '#' + course.id + '/' + (review ? 'review' : 'lesson') + '/' + (i + 1)
const position = (course: Course, log: Entry[]) => course.lessons.filter((_, i) => completed(log, course.id, i)).length

function Lens({ course }: { course: Course }) {
  if (course.id === 'machine-learning')
    return (
      <figure className="ly-lens">
        <div className="ly-ml-flow">
          <b>Departure</b>
          <span aria-hidden="true">→</span>
          <b>Predict delay</b>
          <span aria-hidden="true">→</span>
          <b>Observe arrival</b>
        </div>
        <figcaption>The prediction is made before the outcome is known.</figcaption>
      </figure>
    )
  if (course.id === 'probability')
    return (
      <figure className="ly-lens">
        <div className="ly-dots" aria-hidden="true">
          {Array.from({ length: 40 }, (_, i) => (
            <i key={i} className={i < 4 ? 'hit' : i < 10 ? 'eligible' : ''} />
          ))}
        </div>
        <figcaption>
          40 commuters · <b>10 cyclists</b> · 4 early cyclists
        </figcaption>
      </figure>
    )
  if (course.id === 'algorithms')
    return (
      <figure className="ly-lens">
        <div className="ly-sequence" aria-hidden="true">
          {[4, 9, 16, 22, 31].map((v, i) => (
            <b key={v} className={i < 3 ? 'out' : ''}>
              {v}
            </b>
          ))}
        </div>
        <figcaption>Target 22 · Values through 16 have been ruled out.</figcaption>
      </figure>
    )
  return (
    <figure className="ly-lens">
      <svg
        viewBox="0 0 300 77"
        role="img"
        aria-label="Four tiled hallway lines converge at a middle point on the horizon"
      >
        <rect width="300" height="77" fill="#f4eae1" />
        <g fill="none" stroke="#9d7466" strokeWidth="1.3">
          <path d="M0 75L150 28L300 75M68 77L150 28L232 77M0 2L150 28L300 2" />
        </g>
        <path d="M0 28H300" stroke="#205a47" strokeDasharray="4 3" />
        <circle cx="150" cy="28" r="4" fill="#ac542c" />
      </svg>
      <figcaption>Follow the receding edges to the horizon.</figcaption>
    </figure>
  )
}

function Tutor({
  journal,
  course,
  index,
  choice,
  review,
}: {
  journal: Journal
  course: Course
  index: number
  choice: string
  review: boolean
}) {
  const [turns, setTurns] = useState<Turn[]>([]),
    [question, setQuestion] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const unit = course.lessons[index]
  const tail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (tail.current) tail.current.scrollTop = tail.current.scrollHeight
  }, [turns, busy])
  async function send(text: string, guide?: string) {
    if (busy || !text.trim()) return
    const conversation: Turn[] = [...turns, { role: 'user', content: text.trim() }]
    setError('')
    setBusy(true)
    try {
      const answer = journal.ask ? await journal.ask(course.id, index, conversation.slice(-7), choice, review) : guide
      if (!answer) throw Error('Choose one of the guided questions.')
      setTurns([...conversation, { role: 'assistant', content: answer }])
      setQuestion('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lyceo is unavailable. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <aside className="ly-panel ly-tutor">
      <div className="ly-tutor-head">
        <span className="ly-monogram" aria-hidden="true">
          <img src={mark} alt="" width={26} height={20} />
        </span>
        <div>
          <h2>Ask Lyceo</h2>
          <small>{journal.ask ? 'Your lesson tutor' : 'Guided tutor preview'}</small>
        </div>
      </div>
      <p>What would you like to unpack?</p>
      <div className="ly-questions">
        {[
          ['Explain it another way', unit.analogy],
          ['Walk me through an example', unit.example],
          ['Give me a hint', unit.checks[review ? 1 : 0].hint],
        ].map(([q, a]) => (
          <button disabled={busy} key={q} onClick={() => send(q, a)}>
            {q} <span aria-hidden="true">↗</span>
          </button>
        ))}
      </div>
      <div ref={tail} className="ly-thread" aria-live="polite" role="log">
        {turns.map((t, i) => (
          <div key={i} className={t.role}>
            <b>{t.role === 'user' ? 'You' : 'Lyceo'}</b>
            <p>{t.content}</p>
          </div>
        ))}
        {busy && <small>Lyceo is thinking…</small>}
      </div>
      {journal.ask && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void send(question)
          }}
        >
          <label htmlFor="ly-q">Your question</label>
          <textarea
            id="ly-q"
            rows={2}
            maxLength={1000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <button type="submit" className="ly-small" disabled={!question.trim() || busy}>
            Ask Lyceo
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </aside>
  )
}
function Reader({
  course,
  index,
  review,
  log,
  journal,
  save,
}: {
  course: Course
  index: number
  review: boolean
  log: Entry[]
  journal: Journal
  save: (e: Entry) => Promise<boolean>
}) {
  const unit = course.lessons[index]
  const returnPath = '#' + course.id + '/path/' + (index + 1)
  const [variant] = useState(() =>
    review
      ? log.filter((e) => e.course === course.id && e.lesson === index && e.kind === 'review').length % 2 === 0
        ? 1
        : 0
      : 0,
  )
  const check = unit.checks[variant]
  const [pick, setPick] = useState<number | null>(null),
    [hint, setHint] = useState(false),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(false)
  const won = pick === check.correct,
    next = nextLesson(course, log)
  async function finish() {
    if (!won || busy) return
    setBusy(true)
    if (await save({ course: course.id, lesson: index, day: localDay(), kind: review ? 'review' : 'complete' }))
      setSaved(true)
    setBusy(false)
  }
  return (
    <>
      <div className="lesson-mast">
        <header className="ly-heading">
          <div className="ly-kicker">
            {course.subject} <i /> {review ? 'Daily review' : 'Lesson ' + (index + 1) + ' of ' + course.lessons.length}
          </div>
          <h1>{unit.title}</h1>
          <a className="lesson-course" href={returnPath}>
            {course.title} <span aria-hidden="true">↗</span>
          </a>
        </header>
        <LessonMap course={course} index={index} log={log} atlas={atlas} />
      </div>
      <div className="ly-readgrid">
        <article className="ly-panel ly-reading">
          {!review && (
            <>
              <h2>The idea</h2>
              <p>{unit.idea}</p>
              <div className="ly-worked">
                <h3>Worked example</h3>
                <p>{unit.example}</p>
              </div>
              {index === 0 && <Lens course={course} />}
            </>
          )}
          <div className="ly-check">
            <div className="ly-kicker">{review ? 'Recall & apply' : 'Try it yourself'}</div>
            <h2>{check.prompt}</h2>
            <div className="ly-answers">
              {check.choices.map((c, i) => (
                <button
                  key={c}
                  disabled={won || busy}
                  aria-pressed={pick === i}
                  className={pick === i ? (won ? 'correct' : 'retry') : ''}
                  onClick={() => setPick(i)}
                >
                  <span aria-hidden="true">{String.fromCharCode(65 + i)}</span>
                  {c}
                </button>
              ))}
            </div>
            {pick !== null && (
              <p role="status" className={won ? 'ly-good' : 'ly-feedback'}>
                <b>{won ? 'That’s right. ' : 'Try again. '}</b>
                {won ? check.reason : check.hint}
              </p>
            )}
            {!won && (
              <button className="ly-link" onClick={() => setHint(!hint)}>
                {hint ? 'Hide hint' : 'Show a hint'}
              </button>
            )}
            {hint && pick === null && <p>{check.hint}</p>}
            {won && !saved && (
              <button className="ly-primary" disabled={busy} onClick={finish}>
                {busy ? 'Saving…' : review ? 'Save review' : 'Complete lesson'} →
              </button>
            )}
            {saved && (
              <div className="ly-saved" role="status">
                <h3>{review ? 'Review complete' : next < 0 ? 'Course complete' : 'Lesson complete'}</h3>
                <p>
                  {review
                    ? 'Your next review has been scheduled.'
                    : 'This idea will return for practice on a later day.'}
                </p>
                {!review && next >= 0 ? (
                  <a className="ly-primary" href={lessonPath(course, next)}>
                    Continue to lesson {next + 1} →
                  </a>
                ) : (
                  <a className="ly-primary" href="#library">
                    Return to The Lyceum →
                  </a>
                )}
                <a className="ly-return-path" href={returnPath}>
                  View full course map →
                </a>
              </div>
            )}
          </div>
        </article>
        <Tutor
          journal={journal}
          course={course}
          index={index}
          choice={pick === null ? '' : check.choices[pick]}
          review={variant === 1}
        />
      </div>
    </>
  )
}

function Home({ log }: { log: Entry[] }) {
  const [filter, setFilter] = useState('All courses')
  const today = localDay(),
    queue = reviewQueue(log, today),
    due = queue[0],
    enrolled = courses.filter((c) => log.some((e) => e.course === c.id))
  const current = [...log]
    .reverse()
    .map((e) => courses.find((c) => c.id === e.course))
    .find((c) => c && nextLesson(c, log) >= 0)
  const daily = log.some((e) => e.kind !== 'enroll' && e.day === today)
  const available = courses.filter((c) => filter === 'All courses' || enrolled.includes(c))
  return (
    <>
      <section
        className="ly-hero"
        style={{
          backgroundImage:
            'linear-gradient(90deg,#122f26 3%,rgba(18,47,38,.95) 28%,rgba(22,45,34,.38) 64%,rgba(22,45,34,.02) 100%),url("' +
            asset('/images/lyceo/landing/04_lyceum_landscape.webp') +
            '")',
        }}
      >
        <div className="ly-kicker">
          Lyceo <i /> Course library
        </div>
        <h1>The Lyceum</h1>
        <p>Choose a course, work through an idea with Lyceo, and put it into practice.</p>
        <a className="ly-gold" href={'#' + (current?.id ?? 'machine-learning')}>
          {current ? 'Resume your course' : 'Explore Machine Learning'} <span>→</span>
        </a>
      </section>
      <div className="ly-daily">
        <div className="ly-streak">
          <span className="ly-symbol" aria-hidden="true">
            ☀
          </span>
          <div>
            <b>
              {streak(log, today)} day{streak(log, today) === 1 ? '' : 's'} in a row
            </b>
            <small>{daily ? 'Daily practice complete' : 'Complete a lesson or review today'}</small>
          </div>
        </div>
        <div className="ly-next">
          <div>
            <b>
              {due
                ? 'Ready to review'
                : current
                  ? 'Up next'
                  : enrolled.length
                    ? 'Your next review'
                    : 'Your first session'}
            </b>
            <small>
              {due
                ? due.course.lessons[due.lesson].title
                : current
                  ? current.lessons[nextLesson(current, log)].title
                  : enrolled.length
                    ? 'Come back as your reviews become due.'
                    : 'Start with a short lesson and one question.'}
            </small>
          </div>
          {due ? (
            <a href={lessonPath(due.course, due.lesson, true)}>Review now →</a>
          ) : current ? (
            <a href={lessonPath(current, nextLesson(current, log))}>Continue →</a>
          ) : null}
        </div>
      </div>
      <div className="ly-section-title">
        <h2>Explore courses</h2>
        <div className="ly-filters">
          {['All courses', 'My courses'].map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f}
              {f === 'My courses' ? ' · ' + enrolled.length : ''}
            </button>
          ))}
        </div>
      </div>
      <div className="ly-catalog">
        {available.map((c) => (
          <a className="ly-card" key={c.id} href={'#' + c.id}>
            <img src={art(c)} alt="" />
            <div className="ly-card-text">
              <small style={{ color: c.accent }}>{c.subject}</small>
              <h3>{c.title}</h3>
              <p>{c.aim}</p>
              <footer>
                <span>
                  {enrolled.includes(c)
                    ? position(c, log) + ' of ' + c.lessons.length + ' completed'
                    : c.lessons.length + ' lessons'}
                </span>
                <b aria-hidden="true">↗</b>
              </footer>
            </div>
          </a>
        ))}
      </div>
      {!available.length && (
        <div className="ly-panel">
          <p>Your courses appear here when you start your first lesson.</p>
          <button onClick={() => setFilter('All courses')} className="ly-link">
            Browse all courses →
          </button>
        </div>
      )}
    </>
  )
}
export function Lyceum({ journal }: { journal: Journal }) {
  const path = useSyncExternalStore(listen, getPath, () => ''),
    [log, setLog] = useState<Entry[]>([]),
    [ready, setReady] = useState(false),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0)
  const [id, mode, num] = (path || (journal.mode === 'preview' ? 'machine-learning' : 'library')).split('/'),
    course = courses.find((c) => c.id === id),
    index = Number(num) - 1
  const valid = course && Number.isInteger(index) && course.lessons[index] && (mode === 'review' || mode === 'lesson')
  const area = useRef<HTMLDivElement>(null),
    previous = useRef(path)
  useEffect(() => {
    let active = true
    journal
      .load()
      .then((records) => {
        if (active) {
          setLog(records)
          setReady(true)
          setError('')
        }
      })
      .catch(() => {
        if (active) setError('Your progress could not be loaded. Please try again.')
      })
    return () => {
      active = false
    }
  }, [journal, retry])
  useEffect(() => {
    if (previous.current !== path) {
      previous.current = path
      area.current?.focus({ preventScroll: true })
      area.current?.scrollIntoView({ block: 'start' })
    }
  }, [path])
  async function save(e: Entry) {
    try {
      await journal.record(e)
      setLog((l) => appendEntry(l, e))
      setError('')
      return true
    } catch {
      setError('Your progress could not be saved. Please try again.')
      return false
    }
  }
  return (
    <div className="ly-workspace" ref={area} tabIndex={-1}>
      <nav className="lyceum-brandbar" aria-label="The Lyceum navigation">
        <a href="#library" aria-label="Lyceo, The Lyceum course library">
          <img src={mark} width={40} height={30} alt="" />
          <span>Lyceo</span>
        </a>
        <span>The Lyceum</span>
      </nav>
      {error && (
        <div role="alert" className="ly-feedback">
          {error} {!ready && <button onClick={() => setRetry((n) => n + 1)}>Retry</button>}
        </div>
      )}
      {!ready && !error && <p role="status">Opening your course library…</p>}
      {ready &&
        (course ? (
          valid ? (
            <Reader
              key={path}
              course={course}
              index={index}
              review={mode === 'review'}
              log={log}
              journal={journal}
              save={save}
            />
          ) : (
            <CoursePath
              atlas={atlas}
              key={course.id}
              focusLesson={mode === 'path' && course.lessons[index] ? index : undefined}
              course={course}
              log={log}
              enrolled={log.some((e) => e.course === course.id)}
              enroll={() => save({ course: course.id, lesson: -1, kind: 'enroll', day: localDay() })}
            />
          )
        ) : (
          <Home log={log} />
        ))}
    </div>
  )
}
