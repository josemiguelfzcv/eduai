'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Course } from './courses'
import { completed, nextLesson, type Entry } from './progress'
import './path.css'

type Chapter = { title: string; description: string; count: number }
const mlChapters: Chapter[] = [
  { title: 'Data foundations', description: 'Turn a prediction question into data you can learn from.', count: 3 },
  { title: 'Training a model', description: 'Make a prediction, measure the error, and improve the fit.', count: 3 },
  { title: 'Testing a model', description: 'Find out how well your model handles trips it has never seen.', count: 3 },
  {
    title: 'Decisions in practice',
    description: 'Decide when a delay prediction is reliable enough to act on.',
    count: 3,
  },
]
function chapters(course: Course): Chapter[] {
  if (course.id === 'machine-learning') return mlChapters
  return [{ title: 'Course lessons', description: '', count: course.lessons.length }]
}
function sectionStart(units: Chapter[], g: number) {
  return units.slice(0, g).reduce((n, u) => n + u.count, 0)
}
const two = (n: number) => String(n).padStart(2, '0')

export function CoursePath({
  course,
  log,
  enrolled,
  enroll,
  atlas,
  focusLesson,
}: {
  course: Course
  focusLesson?: number
  log: Entry[]
  enrolled: boolean
  enroll: () => Promise<boolean>
  atlas: string
}) {
  const units = chapters(course)
  const upcoming = nextLesson(course, log)
  const finished = course.lessons.reduce((n, _, i) => n + Number(completed(log, course.id, i)), 0)
  const progress = Math.round((100 * finished) / course.lessons.length)
  const [busy, setBusy] = useState(false),
    [active, setActive] = useState(0)
  const selectedSection = useRef<number | null>(null)
  const unitRefs = useRef<(HTMLElement | null)[]>([])
  const lessonRefs = useRef<(HTMLButtonElement | null)[]>([])
  useEffect(() => {
    if (focusLesson === undefined) return
    const frame = requestAnimationFrame(() => {
      const node = lessonRefs.current[focusLesson]
      node?.focus({ preventScroll: true })
      node?.scrollIntoView({ block: 'center', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [focusLesson])
  const jump = (i: number) => {
    selectedSection.current = i
    unitRefs.current[i]?.scrollIntoView({ behavior: 'instant', block: 'start' })
    setActive(i)
  }
  useEffect(() => {
    let frame = 0
    function measure() {
      frame = 0
      const limit = Math.min(innerHeight * 0.45, 365)
      let current = 0
      unitRefs.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top < limit) current = i
      })
      const last = unitRefs.current.at(-1)?.getBoundingClientRect()
      if (last && last.bottom <= innerHeight && last.bottom > 0) current = unitRefs.current.length - 1
      // The last few sections can share the same maximum scroll offset on a large screen.
      const chosen = selectedSection.current
      const chosenTop = chosen === null ? undefined : unitRefs.current[chosen]?.getBoundingClientRect().top
      if (chosen !== null && chosenTop !== undefined && chosenTop >= -1 && chosenTop < innerHeight) current = chosen
      setActive(current)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const followScroll = () => {
      selectedSection.current = null
    }
    document.addEventListener('wheel', followScroll, { passive: true })
    document.addEventListener('touchmove', followScroll, { passive: true })
    document.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    schedule()
    return () => {
      document.removeEventListener('wheel', followScroll)
      document.removeEventListener('touchmove', followScroll)
      document.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
    }
  }, [])
  async function start(i: number) {
    if (busy) return
    setBusy(true)
    try {
      if (enrolled || (await enroll())) location.hash = course.id + '/lesson/' + (i + 1)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="campus">
      <nav className="campus-crumb" aria-label="Course navigation">
        <a href="#library">← Course library</a>
      </nav>
      <div className="trail-layout">
        <aside className="trail-sidebar">
          <p className="campus-subject">{course.subject}</p>
          <h1>{course.title}</h1>
          <p className="campus-aim">{course.aim}</p>
          <button className="campus-start" onClick={() => start(upcoming < 0 ? 0 : upcoming)} disabled={busy}>
            {upcoming < 0 ? 'Revisit course' : enrolled ? 'Continue course' : 'Start course'}{' '}
            <span aria-hidden="true">→</span>
          </button>
          <div className="campus-progress">
            <div>
              <b>Your progress</b>
              <span>{progress}%</span>
            </div>
            <progress value={finished} max={course.lessons.length} aria-label="Course progress" />
            <small>
              {finished} of {course.lessons.length} lessons completed
            </small>
          </div>
          <nav className="campus-desktop-index" aria-label="Course sections">
            <h2>Course sections</h2>
            <ol>
              {units.map((u, g) => (
                <li key={u.title}>
                  <button
                    onClick={() => jump(g)}
                    aria-current={active === g ? 'location' : undefined}
                    aria-label={'Go to section ' + (g + 1) + ', ' + u.title}
                  >
                    <span>{two(g + 1)}</span>
                    {u.title}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          {units.length > 1 && (
            <label className="campus-mobile-nav">
              Section{' '}
              <select aria-label="Course sections" value={active} onChange={(e) => jump(Number(e.target.value))}>
                {units.map((u, g) => (
                  <option key={u.title} value={g}>
                    {two(g + 1)} · {u.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </aside>
        <div className="trail-sheet">
          <header className="trail-heading">
            <h2>Course map</h2>
            <span>
              {units.length} {units.length === 1 ? 'section' : 'sections'} · {course.lessons.length} lessons
            </span>
          </header>
          <div className="trail-canvas" style={{ backgroundImage: `url("${atlas}")` }}>
            {units.map((u, g) => {
              const offset = sectionStart(units, g)
              const lessons = course.lessons.slice(offset, offset + u.count)
              const stations = lessonStations(lessons.length, g)
              return (
                <section
                  key={u.title}
                  className="campus-region"
                  ref={(el) => {
                    unitRefs.current[g] = el
                  }}
                  aria-labelledby={'course-section-' + g}
                >
                  <RouteLine points={stations} />
                  <header className="campus-section-head">
                    <span>Section {two(g + 1)}</span>
                    <h2 id={'course-section-' + g}>{u.title}</h2>
                  </header>
                  <ol className="trail-lessons" start={offset + 1}>
                    {lessons.map((l, j) => {
                      const i = offset + j,
                        done = completed(log, course.id, i),
                        now = i === upcoming
                      return (
                        <li
                          key={l.title}
                          className={'campus-stop' + (now ? ' current' : done ? ' done' : '')}
                          style={
                            { '--station-x': stations[j].x + '%', '--station-y': stations[j].y + '%' } as CSSProperties
                          }
                        >
                          <button
                            onClick={() => start(i)}
                            disabled={busy}
                            ref={(el) => {
                              lessonRefs.current[i] = el
                            }}
                            aria-current={now ? 'step' : undefined}
                            aria-label={
                              'Lesson ' + (i + 1) + ', ' + l.title + (done ? ', completed' : now ? ', up next' : '')
                            }
                          >
                            <span className="trail-pin" aria-hidden="true">
                              {done ? '✓' : two(i + 1)}
                            </span>
                            <span className="trail-tag">
                              {now && <small>Up next</small>}
                              <strong>{l.title}</strong>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ol>
                </section>
              )
            })}
          </div>
          {finished === course.lessons.length && <p className="campus-complete">✓ Course complete</p>}
        </div>
      </div>
    </div>
  )
}
type Point = { x: number; y: number }
function lessonStations(count: number, group: number): Point[] {
  const positions = group % 2 ? [38, 54, 32] : [29, 47, 34]
  return Array.from({ length: count }, (_, j) => ({
    x: positions[j % positions.length],
    y: count === 1 ? 61 : 34 + (j * 49) / (count - 1),
  }))
}
function RouteLine({ points, horizontal = false }: { points: Point[]; horizontal?: boolean }) {
  const axis = horizontal ? 'x' : 'y'
  let previous = horizontal ? { x: 0, y: 58 } : { x: 43, y: 0 }
  let path = `M ${previous.x} ${previous.y}`
  for (const p of [...points, horizontal ? { x: 100, y: 50 } : { x: 43, y: 100 }]) {
    const mid = (previous[axis] + p[axis]) / 2
    path += horizontal
      ? ` C ${mid} ${previous.y}, ${mid} ${p.y}, ${p.x} ${p.y}`
      : ` C ${previous.x} ${mid}, ${p.x} ${mid}, ${p.x} ${p.y}`
    previous = p
  }
  return (
    <svg className="trail-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={path} className="trail-verge" />
      <path d={path} className="trail-track" />
    </svg>
  )
}
export function LessonMap({
  course,
  index,
  log,
  atlas,
}: {
  course: Course
  index: number
  log: Entry[]
  atlas: string
}) {
  const units = chapters(course)
  const group = units.findIndex((u, g) => index < sectionStart(units, g) + u.count)
  if (group < 0) return null
  const offset = sectionStart(units, group)
  const unit = units[group]
  const stops = course.lessons.slice(offset, offset + unit.count)
  const points = stops.map((_, j) => ({
    x: stops.length === 1 ? 50 : 15 + (70 * j) / (stops.length - 1),
    y: j % 2 === 0 ? 62 : 32,
  }))
  return (
    <nav className="lesson-map" aria-label="Map of this section">
      <div className="lesson-map-top">
        <strong>Course map</strong>
        <a className="ly-back" href={'#' + course.id + '/path/' + (index + 1)}>
          Full map ↗
        </a>
      </div>
      <div
        className="lesson-route"
        style={{ backgroundImage: `url("${atlas}")`, backgroundPosition: 'center ' + (group * 25 + 12) + '%' }}
      >
        <RouteLine points={points} horizontal />
        {stops.map((l, j) => {
          const i = offset + j
          return (
            <a
              key={l.title}
              className={'lesson-station' + (i === index ? ' here' : '')}
              href={'#' + course.id + '/lesson/' + (i + 1)}
              aria-label={'Lesson ' + (i + 1) + ', ' + l.title}
              title={l.title}
              aria-current={i === index ? 'step' : undefined}
              style={{ left: points[j].x + '%', top: points[j].y + '%' }}
            >
              <span>{completed(log, course.id, i) ? '✓' : two(i + 1)}</span>
            </a>
          )
        })}
      </div>
      <p>
        Section {two(group + 1)} <span>·</span> {unit.title}
      </p>
    </nav>
  )
}
