'use client'

import './notes.css'
import Link from 'next/link'
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { AcademyCourse, CourseDetail } from '../../lib/academy'
import { newId, noteLink, noteTitle, todayLocal, type Note } from '../../lib/notes'
import { getJSON, postJSON } from '../../lib/supabase'
import { AppShell, useRequiredUser } from '../AppShell'
import { BookIcon } from '../learn/icons'
import { PageNote } from '../learn/LearnPage'
import { Notebook } from './Notebook'
import { OrganizeNote } from './OrganizeNote'

// Note taking: every note of the account, or a course's, and the note that is open. A note is started with one
// press and nothing to fill in: a blank page first, its topic, its date and its course whenever the student wants.

const longDate = (day: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${day}T12:00:00`))

function NotesView({ user, course }: { user: string; /** The course whose notes these are; none: every note. */ course?: number }) {
  const path = usePathname() ?? '/notes'
  const router = useRouter()
  const query = useSearchParams()
  const open = query?.get('note') ?? null
  // In a course, the notes may be those of one lecture ("m-12", "l-7"): the lecture's page leads here that way.
  const lecture = course ? (query?.get('lecture') ?? '') : ''
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [courses, setCourses] = useState<AcademyCourse[]>([])
  const [problem, setProblem] = useState('')
  const [organizing, setOrganizing] = useState(false)
  const [starting, setStarting] = useState(false)
  const [filter, setFilter] = useState('all')
  const [round, setRound] = useState(0)
  // The id of the note being started: a second press, or a retry after a lost answer, starts the same note.
  const startingId = useRef<string | null>(null)
  const busy = useRef(false)
  const [lectureTitle, setLectureTitle] = useState('')

  useEffect(() => {
    if (!course || !lecture) return
    let active = true
    getJSON<CourseDetail>(`/api/academy/courses/${course}`)
      .then((detail) => {
        const title = lecture.startsWith('m-') ? detail.lectures?.find((m) => `m-${m.id}` === lecture)?.title : detail.lessons.find((l) => `l-${l.id}` === lecture)?.title
        if (active) setLectureTitle(title ?? '')
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [course, lecture])

  const reload = useCallback(() => setRound((n) => n + 1), [])
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const { notes: list } = await getJSON<{ notes: Note[] }>('/api/notes')
        if (!active) return
        setNotes(list)
        setProblem('')
      } catch (err) {
        if (active) setProblem(err instanceof Error ? err.message : 'Could not open notes.')
      }
    }
    void load()
    // A note written on another device is in the list when this one is looked at again.
    const back = () => {
      if (!document.hidden) void load()
    }
    window.addEventListener('focus', back)
    return () => {
      active = false
      window.removeEventListener('focus', back)
    }
  }, [round])

  useEffect(() => {
    let active = true
    getJSON<{ courses: AcademyCourse[] }>('/api/academy/courses')
      .then((answer) => {
        if (active) setCourses(answer.courses)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [user])

  const here = path + (lecture ? `?lecture=${encodeURIComponent(lecture)}` : '')
  const noteHref = (id: string) => `${here}${lecture ? '&' : '?'}note=${id}`
  const courseName = (id: number | null) => (id ? courses.find((c) => c.id === id)?.code || courses.find((c) => c.id === id)?.name || 'Course' : 'Unfiled')
  const note = notes?.find((n) => n.id === open)
  const shown = (notes ?? [])
    .filter((n) => (course ? n.course_id === course && (!lecture || noteLink(n) === lecture) : filter === 'all' || (filter === 'unfiled' ? n.course_id === null : n.course_id === Number(filter))))
    .sort((a, b) => b.class_date.localeCompare(a.class_date) || noteTitle(a).localeCompare(noteTitle(b)))

  const keep = (saved: Note) => setNotes((list) => [saved, ...(list ?? []).filter((n) => n.id !== saved.id)])

  /** A new note: a blank page dated today, in the course (and with the lecture) these notes are of, if any. */
  async function start() {
    if (busy.current) return
    busy.current = true
    setStarting(true)
    setProblem('')
    startingId.current ??= newId()
    try {
      const [kind, id] = lecture.split('-')
      const created = await postJSON<Note>('/api/notes', {
        id: startingId.current,
        topic: '',
        class_date: todayLocal(),
        course_id: course ?? (Number(filter) || null),
        material_id: kind === 'm' ? Number(id) : null,
        lesson_id: kind === 'l' ? Number(id) : null,
        as_lecture: false,
      })
      keep(created)
      startingId.current = null
      setOrganizing(false)
      router.push(noteHref(created.id))
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Could not start a note.')
    } finally {
      busy.current = false
      setStarting(false)
    }
  }

  if (notes === null && !problem) return <PageNote>Opening notes</PageNote>
  return (
    <div className="notebook-view nb-desk">
      {problem && (
        <p role="alert">
          {problem}{' '}
          <button type="button" onClick={reload}>
            Retry
          </button>
        </p>
      )}
      {open && note ? (
        <>
          <Link className="note-back" href={here} onClick={() => setOrganizing(false)}>
            ← Back to notes
          </Link>
          <header className="nb-header">
            <div>
              <p className="nb-course">
                {courseName(note.course_id)} · {longDate(note.class_date)}
              </p>
              <h1>{noteTitle(note)}</h1>
            </div>
            <div className="note-actions">
              {note.course_id && noteLink(note) && (
                <Link className="btn btn-quiet" href={note.material_id ? `/courses/${note.course_id}/lectures/${note.material_id}` : `/class/${note.lesson_id}`}>
                  Open linked lecture
                </Link>
              )}
              {!organizing && (
                <button type="button" className="btn btn-quiet" onClick={() => setOrganizing(true)}>
                  Organize note
                </button>
              )}
            </div>
          </header>
          {organizing && (
            <OrganizeNote
              key={`details-${note.id}`}
              note={note}
              courses={courses}
              onSaved={(saved) => {
                keep(saved)
                setOrganizing(false)
              }}
              onCancel={() => setOrganizing(false)}
              onConflict={() => {
                setOrganizing(false)
                reload()
              }}
            />
          )}
          <Notebook key={`ink-${note.id}`} user={user} noteId={note.id} title={noteTitle(note)} />
        </>
      ) : open ? (
        <div className="nb-empty">
          <p>This note could not be opened.</p>
          <Link href={here}>Back to notes</Link>
        </div>
      ) : (
        <>
          <header className="nb-header">
            <div>
              <h1>Note taking</h1>
              <p>{lecture ? lectureTitle || 'Notes for this lecture' : course ? courseName(course) : 'Start a note now. Choose its course and lecture whenever you’re ready.'}</p>
            </div>
            <button type="button" className="btn btn-primary" onClick={start} disabled={starting}>
              {starting ? 'Opening…' : '+ New note'}
            </button>
          </header>
          {!course && (
            <label className="note-filter">
              Show
              <select aria-label="Filter notes" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="all">All notes</option>
                <option value="unfiled">Unfiled</option>
                {courses.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.code || c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ul className="note-list" aria-label="Saved notes">
            {shown.map((n) => (
              <li key={n.id}>
                <Link href={noteHref(n.id)} onClick={() => setOrganizing(false)}>
                  <span className="note-icon">
                    <BookIcon size={20} />
                  </span>
                  <span className="note-summary">
                    <strong>{noteTitle(n)}</strong>
                    <small>
                      {courseName(n.course_id)}
                      {n.as_lecture ? ' · Lecture from my notes' : noteLink(n) ? ' · Linked to a lecture' : ''}
                    </small>
                  </span>
                  <time dateTime={n.class_date}>{longDate(n.class_date)}</time>
                  <span aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
          {!shown.length && (
            <p className="nb-empty">
              {lecture ? 'You can start a note for this lecture.' : filter === 'unfiled' ? 'Your unfiled notes will appear here.' : 'Start your first note with + New note.'}
            </p>
          )}
        </>
      )}
    </div>
  )
}

/** The page of notes: every note of the account, or those of one course. */
export function NotesPage({ course }: { course?: number }) {
  const user = useRequiredUser()
  return (
    <AppShell wide>
      {user ? (
        <Suspense fallback={<PageNote>Opening notes</PageNote>}>
          <NotesView key={`${user.id}:${course ?? 'all'}`} user={user.id} course={course} />
        </Suspense>
      ) : (
        <PageNote>Opening notes</PageNote>
      )}
    </AppShell>
  )
}

/** The page of one course's notes, for the course the address names. */
export function CourseNotesPage() {
  return <NotesPage course={Number(useParams<{ id: string }>().id)} />
}
