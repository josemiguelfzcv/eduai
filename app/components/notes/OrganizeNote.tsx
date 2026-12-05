'use client'

import { useEffect, useState } from 'react'
import type { AcademyCourse, CourseDetail } from '../../lib/academy'
import { noteLink, type Note } from '../../lib/notes'
import { ApiError, getJSON, patchJSON } from '../../lib/supabase'

/**
 * A note's details: its topic, the day of the class, its course, and how it is filed there. A note with no course
 * is unfiled. In a course it is either class notes (which may go with one of the course's lectures) or a lecture of
 * its own, listed with the course's lectures. Filing a note moves its file: its pages go with it.
 */
export function OrganizeNote({
  note,
  courses,
  onSaved,
  onCancel,
  onConflict,
}: {
  note: Note
  courses: AcademyCourse[]
  onSaved: (saved: Note) => void
  onCancel: () => void
  /** The note was changed somewhere else since these details were opened: they are to be read again. */
  onConflict: () => void
}) {
  const [draft, setDraft] = useState(note)
  const [detail, setDetail] = useState<CourseDetail | null>(null)
  const [lecturesProblem, setLecturesProblem] = useState('')
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState(false)
  const courseId = draft.course_id

  useEffect(() => {
    if (!courseId) return
    let active = true
    getJSON<CourseDetail>(`/api/academy/courses/${courseId}`).then(
      (answer) => {
        if (active) setDetail(answer)
      },
      () => {
        if (active) setLecturesProblem('Could not load the lectures. You can still file a standalone note.')
      },
    )
    return () => {
      active = false
    }
  }, [courseId])

  const course = detail?.course.id === courseId ? detail : null
  const lectures = [
    ...(course?.lectures ?? []).filter((m) => m.role === 'lecture').map((m) => ({ id: `m-${m.id}`, title: m.title })),
    ...(course?.lessons ?? []).filter((l) => l.kind === 'lesson').map((l) => ({ id: `l-${l.id}`, title: l.title })),
  ]
  const linked = noteLink(draft)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setProblem('')
    try {
      onSaved(await patchJSON<Note>('/api/notes', draft))
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Could not save details.')
      setConflict(err instanceof ApiError && err.status === 409)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="note-details" onSubmit={save} aria-label="Organize note">
      <h2>Organize note</h2>
      <div className="note-fields">
        <label>
          Topic
          <input autoFocus maxLength={160} value={draft.topic} placeholder="e.g. Conditional probability" onChange={(e) => setDraft({ ...draft, topic: e.target.value })} />
        </label>
        <label>
          Class date
          <input type="date" required value={draft.class_date} onChange={(e) => setDraft({ ...draft, class_date: e.target.value })} />
        </label>
        <label>
          Course
          <select
            aria-label="Course"
            value={courseId ?? ''}
            onChange={(e) => {
              setLecturesProblem('')
              // A note that changes course leaves the lecture it went with: that lecture belongs to the course it left.
              setDraft({ ...draft, course_id: Number(e.target.value) || null, as_lecture: false, material_id: null, lesson_id: null })
            }}
          >
            <option value="">Unfiled</option>
            {courses.map((c) => (
              <option value={c.id} key={c.id}>
                {c.code ? `${c.code} · ` : ''}
                {c.name}
              </option>
            ))}
            {courseId && !courses.some((c) => c.id === courseId) && <option value={courseId}>Current course</option>}
          </select>
        </label>
        {courseId && (
          <label>
            File as
            <select
              aria-label="File as"
              value={draft.as_lecture ? 'lecture' : 'notes'}
              onChange={(e) => setDraft({ ...draft, as_lecture: e.target.value === 'lecture', material_id: null, lesson_id: null })}
            >
              <option value="notes">Class notes</option>
              <option value="lecture">A lecture from my notes</option>
            </select>
          </label>
        )}
        {courseId && !draft.as_lecture && (
          <label className="note-field-wide">
            Linked lecture (optional)
            <select
              aria-label="Linked lecture"
              value={linked}
              onChange={(e) => {
                const [kind, id] = e.target.value.split('-')
                setDraft({ ...draft, material_id: kind === 'm' ? Number(id) : null, lesson_id: kind === 'l' ? Number(id) : null })
              }}
            >
              <option value="">No linked lecture</option>
              {linked && !lectures.some((l) => l.id === linked) && <option value={linked}>Current linked lecture</option>}
              {lectures.map((l) => (
                <option value={l.id} key={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {courseId && draft.as_lecture && <p>This note will open directly from the course’s Lectures list.</p>}
      {courseId && !draft.as_lecture && lecturesProblem && <p role="status">{lecturesProblem}</p>}
      {problem && (
        <p role="alert">
          {problem}{' '}
          {conflict && (
            <button type="button" onClick={onConflict}>
              Reload details
            </button>
          )}
        </p>
      )}
      <div className="note-actions">
        <button className="btn btn-primary" disabled={saving || conflict}>
          {saving ? 'Saving…' : 'Save details'}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
