'use client'

import Link from 'next/link'
import { Suspense, useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAcademy } from '../components/shell/academy'
import { ExamPractice } from '../components/exams/ExamPractice'
import { DeleteExamDialog } from '../components/exams/DeleteExamDialog'
import { Icon, Ring, Laurel, courseIcon, Details, day, type Settings } from '../components/exams/ExamUI'
import { datedDeadlines, type Deadline, type DatedDeadline } from '../lib/academy'
import { getJSON } from '../lib/supabase'
import type { SavedExam } from '../lib/exam-readiness'
import '../components/exams/exam.css'

export default function ExamReadinessPage() {
  return (
    <div className="ex">
      <Suspense fallback={<p role="status">Loading exams…</p>}>
        <Workspace />
      </Suspense>
    </div>
  )
}
function Workspace() {
  const academy = useAcademy()
  const linked = useSearchParams().get('exam')
  const [adding, add] = useState(false)
  const [refresh, reload] = useState(0)
  const [lookup, set] = useState<{ owner: string; plans: SavedExam[]; deadlines?: Deadline[]; error?: string } | null>(
    null,
  )
  const [created, create] = useState<{ id: number; settings: Settings }>()
  const [deleting, confirmDelete] = useState<{ owner: string; exam: DatedDeadline } | null>(null)
  const [deleted, rememberDeleted] = useState<{ owner: string; ids: number[]; title: string } | null>(null)
  const [filter, select] = useState('All Exams')
  const [query, search] = useState('')
  const { user, snapshot, loadSnapshot, loadCourse, snapshotProblem } = academy ?? {}
  const owner = user?.id
  useEffect(() => {
    if (owner) void loadSnapshot?.(true)
  }, [owner, loadSnapshot])
  useEffect(() => {
    if (!owner) return
    let active = true
    getJSON<{ plans: SavedExam[]; deadlines?: Deadline[] }>('/api/exam-practice/saved')
      .then(({ plans, deadlines }) => {
        if (!Array.isArray(plans)) throw new Error('Invalid plans')
        if (active) set({ owner, plans, deadlines })
      })
      .catch(() => {
        if (active) set({ owner, plans: [], error: 'Couldn’t load saved plans.' })
      })
    return () => {
      active = false
    }
  }, [owner, refresh])
  const saved = lookup?.owner === owner ? lookup : null
  // Older in-flight lookups must not bring a successfully deleted exam back into this workspace.
  const deletedIds = new Set(deleted && deleted.owner === owner ? deleted.ids : [])
  const plans = new Map(saved?.plans.filter((p) => !deletedIds.has(p.id)).map((p) => [p.id, p]))
  const all = new Map<number, DatedDeadline>()
  for (const d of datedDeadlines(
    saved?.deadlines ?? saved?.plans ?? [],
    snapshot?.courses ?? [],
    snapshot?.today ?? '',
  ))
    if (!deletedIds.has(d.id)) all.set(d.id, d)
  for (const d of snapshot?.deadlines ?? [])
    if (['exam', 'quiz'].includes(d.kind) && !deletedIds.has(d.id)) all.set(d.id, d)
  const exam = all.get(Number(linked))
  const course = exam?.courseId
  useEffect(() => {
    if (owner && course) void loadCourse?.(course, true)
  }, [owner, course, loadCourse])
  function open(id?: number) {
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('exam', String(id))
    else url.searchParams.delete('exam')
    window.history.pushState(null, '', url)
    add(false)
    if (!id) {
      reload((n) => n + 1)
      create(undefined)
    }
  }
  const selectedForDeletion = deleting && deleting.owner === owner ? deleting.exam : null
  const deletionDialog = selectedForDeletion && owner ? (
    <DeleteExamDialog
      key={owner + '-' + selectedForDeletion.id}
      exam={selectedForDeletion}
      onCancel={() => confirmDelete(null)}
      onDeleted={() => {
        const removed = selectedForDeletion
        rememberDeleted((previous) => ({
          owner,
          ids: [...(previous?.owner === owner ? previous.ids : []), removed.id],
          title: removed.title,
        }))
        confirmDelete(null)
        set((previous) => previous?.owner === owner ? {
          ...previous,
          plans: previous.plans.filter((p) => p.id !== removed.id),
          deadlines: previous.deadlines?.filter((d) => d.id !== removed.id),
        } : previous)
        open()
        // Refresh both the exam list and course evidence after its exam-derived sessions are removed.
        void loadSnapshot?.(true)
        void loadCourse?.(removed.courseId, true)
        requestAnimationFrame(() => document.getElementById('exam-readiness-heading')?.focus())
      }}
    />
  ) : null
  if (!academy) return <Link href="/dashboard">Open My Academy</Link>
  if (snapshotProblem)
    return (
      <div className="ex-page" role="alert">
        {snapshotProblem.message}
        <button onClick={() => loadSnapshot?.(true)}>Retry</button>
      </div>
    )
  if (!snapshot || !saved)
    return (
      <div className="ex-page" role="status">
        Loading exams…
      </div>
    )
  if (adding)
    return (
      <Details
        courses={snapshot.courses}
        back={() => add(false)}
        save={(id, settings) => {
          create({ id, settings })
          open(id)
          reload((n) => n + 1)
          void loadSnapshot?.(true)
        }}
      />
    )
  if (linked) {
    if (!exam)
      return (
        <div className="ex-page">
          <p>{created?.id === Number(linked) ? 'Opening exam…' : 'This exam is unavailable.'}</p>
          <button onClick={() => open()}>My Exams</button>
        </div>
      )
    const detail = academy.details[exam.courseId],
      problem = academy.problems[exam.courseId]
    if (!detail || problem)
      return (
        <div className="ex-page">
          <p role="status">{problem || 'Loading course materials…'}</p>
          {problem && <button onClick={() => loadCourse?.(exam.courseId, true)}>Retry</button>}
          <button onClick={() => open()}>My Exams</button>
        </div>
      )
    return (
      <>
        <ExamPractice
          key={owner + '-' + exam.id}
          exam={exam}
          detail={detail}
          back={() => open()}
          onDelete={owner ? () => confirmDelete({ owner, exam }) : undefined}
          initial={created?.id === exam.id ? created.settings : undefined}
          refresh={() => {
            reload((n) => n + 1)
            void loadSnapshot?.(true)
          }}
        />
        {deletionDialog}
      </>
    )
  }
  const groups = ['In Preparation', 'Upcoming', 'Past']
  const visible = Array.from(all.values()).filter((d) =>
    (d.title + ' ' + d.courseName + ' ' + (snapshot.courses.find((c) => c.id === d.courseId)?.code ?? ''))
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  const group = (d: DatedDeadline) =>
    d.completedAt || d.daysLeft < 0 ? 'Past' : plans.has(d.id) ? groups[0] : groups[1]
  const insights = filter === 'Progress & Insights'
  return (
    <div className="ex-page ex-split">
      <aside>
        <Laurel />
        <h2>Exam Readiness</h2>
        {['My Exams', 'Progress & Insights', 'Past Exams'].map((t, i) => (
          <button
            key={t}
            className="ex-side"
            aria-pressed={i === 0 ? !insights && filter !== 'Past' : i === 1 ? insights : filter === 'Past'}
            onClick={() => {
              select(['All Exams', 'Progress & Insights', 'Past'][i])
              search('')
            }}
          >
            <Icon name={(['calendar', 'chart', 'layers'] as const)[i]} />
            {t}
          </button>
        ))}
      </aside>
      <section>
        <header>
          <div>
            <h1 id="exam-readiness-heading" tabIndex={-1}>{insights ? filter : 'My Exams'}</h1>
            <p>
              {insights
                ? 'Independent mastery and attempts across your exams.'
                : 'Prepare, track your progress and review past exams.'}
            </p>
          </div>
          {snapshot.courses.length ? (
            <button className="primary" onClick={() => add(true)}>
              ＋ Add exam
            </button>
          ) : (
            <Link href="/dashboard">Add a course</Link>
          )}
        </header>
        {deleted && deleted.owner === owner && <p role="status">“{deleted.title}” was deleted.</p>}
        {saved.error && (
          <p role="alert">
            {saved.error} <button onClick={() => reload((n) => n + 1)}>Retry lookup</button>
          </p>
        )}
        <div className="ex-row filters">
          {!insights &&
            ['All Exams', ...groups].map((t) => (
              <button key={t} aria-pressed={filter === t} onClick={() => select(t)}>
                {t}
              </button>
            ))}
          <label className="ex-search">
            <Icon name="search" />
            <input
              type="search"
              aria-label="Search exams or courses"
              placeholder="Search exams, courses…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        </div>
        {(insights ? [filter] : groups.filter((t) => filter === 'All Exams' || filter === t)).map((t) => {
          const exams = visible
            .filter((d) => (insights ? plans.has(d.id) : group(d) === t))
            .sort((a, b) => (t === 'Past' ? -1 : 1) * a.dueOn.localeCompare(b.dueOn))
          if (!exams.length && filter === 'All Exams' && visible.length) return null
          if (!exams.length && filter === 'All Exams' && t !== groups[0]) return null
          return (
            <div key={t} className="ex-group">
              <h3>
                <Icon name={t === 'Past' ? 'layers' : t === 'Upcoming' ? 'calendar' : 'target'} />
                {t} ({exams.length})
              </h3>
              {!exams.length && <p className="ex-note">{query ? 'No matching exams.' : 'No exams here yet.'}</p>}
              {exams.map((d) => {
                const p = plans.get(d.id)
                const code = snapshot.courses.find((c) => c.id === d.courseId)?.code
                return (
                  <article className="ex-entry" key={d.id}>
                    <span className="ex-tile">
                      <Icon name={d.completedAt ? 'check' : courseIcon(d.courseName, code)} size={30} />
                    </span>
                    <div className="grow">
                      <small>
                        {d.courseName} {code && '(' + code + ')'}
                      </small>
                      <h3>{d.title}</h3>
                      <small>
                        <Icon name="calendar" size={14} />
                        {day(d.dueOn)}{' '}
                        {p && insights ? ' · ' + p.attempts + ' graded attempts · ' + p.skills + ' skills' : ''}
                      </small>
                    </div>
                    {p ? (
                      <Ring small value={p.readiness ?? 0} />
                    ) : (
                      <small className="ex-status">
                        {d.completedAt ? 'Completed' : t === 'Past' ? 'Past exam' : 'Not started'}
                      </small>
                    )}
                    <div className="ex-entry-actions">
                      <button className={p && t !== 'Past' ? 'primary' : ''} onClick={() => open(d.id)}>
                        {p?.mock
                          ? 'Resume mock'
                          : !p
                            ? t === 'Past'
                              ? 'Review materials'
                              : 'Prepare for exam'
                            : t === 'Past'
                              ? 'Review results'
                              : 'Continue preparation'}{' '}
                        →
                      </button>
                      <button
                        type="button"
                        className="ex-delete-trigger"
                        title="Delete exam"
                        aria-label={`Delete ${d.title}`}
                        aria-haspopup="dialog"
                        disabled={!owner}
                        onClick={() => owner && confirmDelete({ owner, exam: d })}
                      >
                        <Icon name="trash" size={18} />
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )
        })}
      </section>
      {deletionDialog}
    </div>
  )
}
