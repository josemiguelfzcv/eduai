'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Card, FeatureCard, ModulePage, Tag, useStepStarter, Waiting } from '../components/academy/board'
import { DeadlineForm } from '../components/academy/Deadlines'
import { dueLabel } from '../components/academy/format'
import { TargetIcon } from '../components/learn/icons'
import { useAcademy } from '../components/shell/academy'
import { DEADLINE_KINDS, type DatedDeadline, type IdeaSummary } from '../lib/academy'
import { examTopics, nextPractice, reviewBeforeExam, upcomingExams } from '../lib/exam-readiness'
import { shortDay, STATE_LABEL } from '../lib/mastery'
import { patchJSON } from '../lib/supabase'

const examKinds = DEADLINE_KINDS.filter(k => k.id === 'exam' || k.id === 'quiz')

export default function ExamReadinessPage() {
  const academy = useAcademy()
  const [selected, setSelected] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const { user, snapshot, snapshotProblem, loadSnapshot, loadCourse } = academy ?? {}
  const exams = upcomingExams(snapshot?.deadlines ?? [])
  const exam = exams.find(d => d.id === selected) ?? exams[0]
  const courseId = exam?.courseId

  useEffect(() => {
    if (user && loadSnapshot) void loadSnapshot(true)
  }, [user, loadSnapshot])
  useEffect(() => {
    // A student may have just returned from answering practice questions.
    if (user && courseId && loadCourse) void loadCourse(courseId, true)
  }, [user, courseId, loadCourse])

  if (!academy) return <p className="p-8">Open <Link href="/dashboard">My Academy</Link> to view your exams.</p>

  const detail = courseId ? academy.details[courseId] : null
  const detailProblem = courseId ? academy.problems[courseId] : null
  const addButton = <button type="button" className="btn btn-quiet" onClick={() => setAdding(true)}>Add exam</button>

  return (
    <ModulePage title="Exam Readiness" description="Choose an upcoming exam to see what you can do independently and what to practice next.">
      {snapshotProblem ? (
        <Card title="Couldn’t load your exams">
          <p role="alert">{snapshotProblem.message}</p>
          <button type="button" className="btn btn-quiet mt-3" onClick={() => loadSnapshot?.(true)}>Try again</button>
        </Card>
      ) : !snapshot ? <Card title="Loading exams"><Waiting /></Card> : (
        <div className="space-y-5">
          {adding ? (
            <Card title="Add an upcoming exam">
              <DeadlineForm courses={snapshot.courses} kinds={examKinds} submitLabel="Add exam"
                onCancel={() => setAdding(false)}
                onSaved={id => { setSelected(id); setAdding(false); void loadSnapshot?.(true) }} />
            </Card>
          ) : exams.length ? (
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-0 flex-auto sm:max-w-lg">
                <span className="mb-1 block text-sm font-semibold">Upcoming exam or quiz</span>
                <select className="field" value={exam.id} onChange={e => setSelected(Number(e.target.value))}>
                  {exams.map(d => <option key={d.id} value={d.id}>{d.title} · {d.courseName} · {shortDay(d.dueOn)}</option>)}
                </select>
              </label>
              {addButton}
            </div>
          ) : (
            <Card title={snapshot.courses.length ? 'When is your next exam?' : 'Add your first course'}>
              <p className="mb-4 text-ink-soft">{snapshot.courses.length
                ? 'Add an exam or quiz with its date and the topics your instructor listed.'
                : 'Your exam topics and practice history come from the course you choose.'}</p>
              {snapshot.courses.length ? addButton : <Link className="btn btn-quiet" href="/dashboard">Open My Academy</Link>}
            </Card>
          )}
          {!adding && exam && (
            detailProblem ? <Card title="Couldn’t load course evidence"><p role="alert">{detailProblem}</p>
              <button type="button" className="btn btn-quiet mt-3" onClick={() => loadCourse?.(exam.courseId, true)}>Try again</button>
            </Card> : !detail ? <Card title="Loading course evidence"><Waiting /></Card> : (
              <ExamReview key={exam.id} exam={exam} ideas={detail.ideas ?? []}
                onSaved={async () => { await Promise.all([loadSnapshot?.(true), loadCourse?.(exam.courseId, true)]) }} />
            )
          )}
        </div>
      )}
    </ModulePage>
  )
}

function ExamReview({ exam, ideas, onSaved }: { exam: DatedDeadline; ideas: IdeaSummary[]; onSaved: () => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const starter = useStepStarter()
  const topics = examTopics(exam.topics, ideas)
  const confirmed = topics.filter(t => t.idea?.state === 'confirmed').length
  const unlinked = topics.filter(t => !t.idea).length
  const next = nextPractice(topics)
  const review = reviewBeforeExam(topics, exam.dueOn)
  const practice = (idea: IdeaSummary) => starter.check(String(idea.id), exam.courseId, [idea.id])

  return (
    <>
      <FeatureCard title={exam.title} subtitle={exam.courseName + ' · ' + shortDay(exam.dueOn) + ' · ' + dueLabel(exam).text} icon={<TargetIcon size={23} />}>
        <div className="grid gap-5 p-5 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold">Confirmed topics</h3>
            {topics.length ? <>
              <p className="my-2 font-display text-4xl text-forest">{confirmed} <span className="text-2xl text-ink-soft">of {topics.length}</span></p>
              <p className="text-sm text-ink-soft">Based on independent answers in this course.</p>
            </> : <p className="mt-2 text-ink-soft">Add the exam topics to see your preparation.</p>}
          </div>
          <div>
            <h3 className="text-sm font-semibold">What to practice next</h3>
            {next ? <>
              <p className="mt-1 font-display text-xl">{next.name}</p>
              <p className="my-2 text-sm text-ink-soft">{next.reason}</p>
              <button className="btn btn-primary" type="button" disabled={starter.busy !== null} onClick={() => practice(next)}>
                {starter.busy === String(next.id) ? 'Preparing questions…' : 'Start Quick Check'}
              </button>
            </> : <p className="mt-2 text-ink-soft">{!topics.length ? 'Choose topics from your course to get a focused Quick Check.'
              : unlinked ? 'Match the remaining topics to course concepts to find your next check.'
              : review ? `Review ${review.name} on ${shortDay(review.day)} to refresh it before the exam.`
              : 'You’ve confirmed every listed topic. You can revisit any one below.'}</p>}
          </div>
        </div>
      </FeatureCard>
      {starter.error && <p role="alert" className="text-terracotta">{starter.error}</p>}
      <Card title="Exam topics" action={!editing && <button type="button" className="btn btn-quiet" onClick={() => setEditing(true)}>
        {topics.length ? 'Edit topics' : 'Add topics'}</button>}>
        {editing ? <ScopeForm exam={exam} ideas={ideas} onCancel={() => setEditing(false)}
          onSaved={async () => { await onSaved(); setEditing(false) }} /> : topics.length ? (
          <ul className="divide-y divide-line">
            {topics.map(({ name, idea }) => <li key={name} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-52">
                <p className="font-medium">{name}</p>
                <p className="mt-1 text-sm text-ink-soft">{idea?.reason ?? 'No unique match in this course. Edit the topic to link it to a course concept.'}</p>
                {idea?.state === 'confirmed' && idea.reviewDueOn && idea.reviewDueOn <= exam.dueOn && (
                  <p className="mt-1 text-sm text-forest">Review on {shortDay(idea.reviewDueOn)} before this exam.</p>
                )}
              </div>
              <Tag tone={idea?.state === 'confirmed' ? 'sage' : idea?.state === 'needs_practice' ? 'clay' : 'stone'}>
                {idea ? STATE_LABEL[idea.state] : 'Unmatched'}
              </Tag>
              {idea && <button type="button" disabled={starter.busy !== null} className="btn btn-quiet"
                aria-label={'Practice ' + name} onClick={() => practice(idea)}>Practice</button>}
            </li>)}
          </ul>
        ) : <p className="text-ink-soft">Use the syllabus or your instructor’s review guide to set the scope.</p>}
      </Card>
    </>
  )
}

function ScopeForm({ exam, ideas, onSaved, onCancel }: {
  exam: DatedDeadline; ideas: IdeaSummary[]; onSaved: () => Promise<void>; onCancel: () => void
}) {
  const [scope, setScope] = useState(exam.topics ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const topics = examTopics(scope, ideas)
  const included = new Set(topics.flatMap(t => t.idea ? [t.idea.id] : []))
  const available = ideas.filter(i => !included.has(i.id))
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await patchJSON('/api/academy/deadlines/' + exam.id, { topics: scope.trim() })
      await onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the exam topics.')
      setSaving(false)
    }
  }
  return <form onSubmit={save} className="space-y-4">
    {available.length > 0 && <label className="block"><span className="mb-1 block font-semibold">Add a course concept</span>
      <select className="field" value="" disabled={saving} onChange={e => {
        const idea = available.find(i => i.id === Number(e.target.value))
        if (idea) setScope(s => [s.trimEnd(), idea.name].filter(Boolean).join('\n'))
      }}>
        <option value="">Select a concept</option>
        {available.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
    </label>}
    <label className="block"><span className="mb-1 block font-semibold">Topics on this exam</span>
      <textarea className="field" rows={5} value={scope} disabled={saving} maxLength={500}
        aria-describedby="scope-help" onChange={e => setScope(e.target.value)} />
    </label>
    <p id="scope-help" className="text-sm text-ink-soft">Use one topic per line. You can include topics that don’t have course material yet.</p>
    {scope.length > 500 && <p role="alert">Shorten the topic list to 500 characters before saving.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="btn btn-primary" disabled={saving || scope.length > 500}>{saving ? 'Saving…' : 'Save topics'}</button>
      <button type="button" className="btn btn-quiet" disabled={saving} onClick={onCancel}>Cancel</button>
    </div>
  </form>
}
