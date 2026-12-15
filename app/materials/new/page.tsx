'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { AppShell, useRequiredUser } from '../../components/AppShell'
import { MaterialTypeSelect } from '../../components/learn/MaterialTypeSelect'
import { isMaterialRole, type MaterialRole } from '../../lib/material-types'
import { useAcademy } from '../../components/shell/academy'
import type { AcademyCourse } from '../../lib/academy'
import { getJSON, postJSON } from '../../lib/supabase'

type Step = 'idle' | 'upload' | 'save'
const MAX_BYTES = 32 * 1024 * 1024
const isPdf = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')

type Started = { materialId: number; upload: { url: string; method: 'PUT'; headers: Record<string, string> } }

/** Sends the file straight to the private bucket, reporting progress. */
function put(upload: Started['upload'], file: File, onProgress: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(upload.method, upload.url)
    for (const [k, v] of Object.entries(upload.headers)) xhr.setRequestHeader(k, v)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress((e.loaded / e.total) * 100)
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error('The upload was refused. Try again in a minute.'))
    xhr.onerror = () => reject(new Error('The upload didn’t finish. Check your connection and try again.'))
    xhr.send(file)
  })
}

/** Add material: a PDF saved privately to its course. */
export default function AddMaterial() {
  useRequiredUser()
  const router = useRouter()
  const academy = useAcademy()
  const saving = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [courses, setCourses] = useState<AcademyCourse[] | null>(null)
  const [courseId, setCourseId] = useState('')
  const [newCourse, setNewCourse] = useState('')
  const [title, setTitle] = useState('')
  const [graded, setGraded] = useState(false)
  const [role, setRole] = useState<MaterialRole>('lecture')
  const [lectureDate, setLectureDate] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [step, setStep] = useState<Step>('idle')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  // Kept across retries, so a failed step resumes instead of uploading again.
  const [attempt, setAttempt] = useState<Started | null>(null)
  const [uploaded, setUploaded] = useState(false)

  useEffect(() => {
    getJSON<{ courses: AcademyCourse[] }>('/api/academy/courses')
      .then(({ courses: list }) => {
        setCourses(list)
        const params = new URLSearchParams(window.location.search)
        const wanted = params.get('course')
        const kind = params.get('role')
        if (isMaterialRole(kind)) setRole(kind)
        if (wanted && list.some((c) => String(c.id) === wanted)) setCourseId(wanted)
        else if (list.length === 1) setCourseId(String(list[0].id))
      })
      .catch(() => setError('Could not load your courses. Refresh the page to try again.'))
  }, [])

  const choose = (f: File | undefined) => {
    if (!f) return
    setError(null)
    if (!isPdf(f)) return setError('Lyceo reads PDFs here. Export your slides or notes as a PDF and try again.')
    if (f.size > MAX_BYTES) return setError('That PDF is over 32 MB. Try exporting it without images.')
    setFile(f)
    setAttempt(null)
    setUploaded(false)
    if (!title) setTitle(f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '))
  }

  const noCourses = courses !== null && courses.length === 0
  const ready = !!file && !!title.trim() && (noCourses ? !!newCourse.trim() : !!courseId)

  const run = async () => {
    if (!file || !ready || saving.current) return
    saving.current = true
    setStep('upload')
    setError(null)
    try {
      let course = Number(courseId)
      if (noCourses) {
        const { course: created } = await postJSON<{ course: AcademyCourse }>('/api/academy/courses', { name: newCourse.trim() })
        course = created.id
        setCourses([created])
        setCourseId(String(course))
        void academy?.reloadCourses()
      }
      let started = attempt
      if (!started) {
        started = await postJSON<Started>('/api/materials', {
          title: title.trim(),
          contentType: 'application/pdf',
          bytes: file.size,
          academyCourseId: course,
          policy: role === 'assignment' || (graded && role !== 'lecture') ? 'graded' : 'study',
          role,
          lectureDate: lectureDate || null,
        })
        setAttempt(started)
      }
      if (!uploaded) {
        setProgress(0)
        await put(started.upload, file, setProgress)
        setUploaded(true)
      }
      setStep('save')
      await postJSON(`/api/materials/${started.materialId}/complete`, {})
      if (academy) {
        await academy.loadCourse(course, true)
        void academy.loadSnapshot(true)
      }
      const section = role === 'lecture' ? 'lectures' : role === 'assignment' ? 'assignments' : 'materials'
      router.replace(academy ? `/courses/${course}/${section}` : `/courses/${course}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.')
      setStep('idle')
      saving.current = false
    }
  }

  const busy = step !== 'idle'
  const locked = busy || !!attempt

  return (
    <AppShell>
      <h1 className="text-[clamp(1.9rem,3.6vw,2.6rem)]">Add material</h1>
      <p className="mt-3 max-w-[60ch] text-ink-soft">
        Save a PDF to your course. You can create a lesson or practice with it later.
      </p>

      <div className="mt-8 max-w-2xl space-y-6">
        {noCourses ? (
          <div>
            <label htmlFor="new-course" className="mb-2 block font-bold">
              Course
            </label>
            <input
              id="new-course"
              className="field"
              placeholder="Statistics 201"
              value={newCourse}
              onChange={(e) => setNewCourse(e.target.value)}
              disabled={locked}
            />
            <p className="mt-1.5 text-[0.88rem] text-ink-soft">Lyceo creates the course with this name.</p>
          </div>
        ) : (
          <div>
            <label htmlFor="course" className="mb-2 block font-bold">
              Course
            </label>
            <select
              id="course"
              className="field"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              disabled={locked || courses === null}
            >
              <option value="">{courses === null ? 'Loading your courses…' : 'Choose a course'}</option>
              {(courses ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="title" className="mb-2 block font-bold">
            Title
          </label>
          <input
            id="title"
            className="field"
            placeholder="e.g. Lecture 14 or Practice midterm"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={locked}
          />
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            if (!busy) choose(e.dataTransfer.files[0])
          }}
          className={`rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-gold ${
            dragging ? 'border-forest bg-forest/5' : 'border-line bg-[#fffdf8]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="sr-only"
            id="file"
            onChange={(e) => choose(e.target.files?.[0])}
            disabled={busy}
          />
          {file ? (
            <>
              <p className="font-display text-[1.25rem] font-semibold">{file.name}</p>
              <p className="mt-1 text-ink-soft">PDF, {(file.size / 1024 / 1024).toFixed(1)} MB</p>
              {!busy && (
                <button
                  type="button"
                  className="mt-3 text-forest underline underline-offset-4"
                  onClick={() => inputRef.current?.click()}
                >
                  Choose a different file
                </button>
              )}
            </>
          ) : (
            <>
              <p className="font-display text-[1.25rem] font-semibold">Drop a PDF here</p>
              <p className="mt-1 text-ink-soft">Up to 32 MB</p>
              <label htmlFor="file" className="btn btn-quiet mt-5 cursor-pointer">
                Choose a PDF
              </label>
            </>
          )}
        </div>

        <div>
          <label htmlFor="material-type" className="mb-2 block font-bold">Material type</label>
          <MaterialTypeSelect id="material-type" className="field" value={role} onChange={setRole} disabled={locked} />
          {role === 'assignment' && (
            <p className="mt-1.5 text-[0.88rem] text-ink-soft">Lyceo creates new problems when you practice with a graded assignment.</p>
          )}
        </div>

        <div>
          <label htmlFor="lecture-date" className="mb-2 block font-bold">
            {role === 'assignment' ? 'Date handed out' : 'Date given'}{' '}
            <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <input
            id="lecture-date"
            type="date"
            className="field max-w-[14rem]"
            value={lectureDate}
            onChange={(e) => setLectureDate(e.target.value)}
            disabled={locked}
          />
        </div>

        {role !== 'assignment' && role !== 'lecture' && (
          <label className="flex items-start gap-3 text-[0.95rem]">
            <input
              type="checkbox"
              className="mt-1 size-4 accent-forest"
              checked={graded}
              onChange={(e) => setGraded(e.target.checked)}
              disabled={locked}
            />
            <span>
              This is graded work
              <span className="block text-[0.88rem] text-ink-soft">
                Lyceo will practice its ideas with problems of its own and never solve its problems.
              </span>
            </span>
          </label>
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-terracotta/40 bg-terracotta/5 px-4 py-3 text-terracotta">
            {error}
          </p>
        )}

        {busy ? (
          <p role="status" className="flex items-center gap-3 py-2 text-ink-soft">
            <span className="spinner" aria-hidden="true" />
            {step === 'upload' ? `Uploading PDF · ${Math.round(progress)}%` : 'Saving to your course…'}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" className="btn btn-primary" onClick={run} disabled={!ready}>
              {attempt ? 'Try again' : role === 'lecture' ? 'Save lecture' : 'Save material'}
            </button>
            <Link href="/dashboard" className="text-ink-soft underline underline-offset-4">
              Cancel
            </Link>
          </div>
        )}
        <p className="text-[0.85rem] text-ink-soft">
          Your file is stored privately. Only you can open it, and deleting it removes it for good.{' '}
          <Link href="/privacy" className="underline underline-offset-4">
            Your data in Lyceo
          </Link>
        </p>
      </div>
    </AppShell>
  )
}
