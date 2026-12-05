'use client'

import './notes.css'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { noteTitle, type Note } from '../../lib/notes'
import { getJSON } from '../../lib/supabase'

/**
 * In a course's list of lectures: the notes the student filed as lectures of their own, newest first. A course whose
 * professor shared nothing still has its lectures this way. Nothing is shown where there are none.
 */
export function LecturesFromNotes({ course }: { course: number }) {
  const [notes, setNotes] = useState<Note[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    const load = () =>
      getJSON<{ notes: Note[] }>(`/api/notes?course=${course}&lectures=1`).then(
        ({ notes: list }) => {
          if (!active) return
          setNotes(list)
          setFailed(false)
        },
        () => {
          if (active) setFailed(true)
        },
      )
    void load()
    window.addEventListener('focus', load)
    return () => {
      active = false
      window.removeEventListener('focus', load)
    }
  }, [course])

  if (failed)
    return (
      <p>
        <Link href={`/courses/${course}/notes`}>Open your course notes</Link>
      </p>
    )
  if (!notes.length) return null
  return (
    <section className="note-course-lectures">
      <h2>Lectures from my notes</h2>
      <ul>
        {[...notes]
          .sort((a, b) => b.class_date.localeCompare(a.class_date))
          .map((n) => (
            <li key={n.id}>
              <Link href={`/courses/${course}/notes?note=${n.id}`}>{noteTitle(n)}</Link>
              <time dateTime={n.class_date}>{new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${n.class_date}T12:00:00`))}</time>
            </li>
          ))}
      </ul>
    </section>
  )
}
