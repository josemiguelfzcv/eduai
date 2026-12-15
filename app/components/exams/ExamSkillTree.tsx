'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useCourseWorkspace } from '../shell/academy'
import { getJSON } from '../../lib/supabase'
import type { ExamTreeSkill } from '../../lib/exam-practice'

function ExamBranch({ id }: { id: number }) {
  const [state, setState] = useState<{ skills?: ExamTreeSkill[]; error?: string }>({})
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    getJSON<{ skills: ExamTreeSkill[] }>(`/api/exam-practice/${id}?view=tree`).then(
      (data) => {
        if (active) setState(data)
      },
      (e) => {
        if (active) setState({ error: e instanceof Error ? e.message : 'Could not load exam skills.' })
      },
    )
    return () => {
      active = false
    }
  }, [id, retry])
  if (state.error)
    return (
      <p role="alert">
        {state.error}{' '}
        <button className="underline" onClick={() => setRetry((r) => r + 1)}>
          Retry
        </button>
      </p>
    )
  if (!state.skills) return <p role="status">Loading exam skills…</p>
  if (!state.skills.length)
    return (
      <p>
        Open your preparation to check the exam scope and progress.{' '}
        <Link className="underline" href={`/exam-readiness?exam=${id}`}>
          Open Exam Readiness
        </Link>
      </p>
    )
  const topics = new Map<string, ExamTreeSkill[]>()
  for (const skill of state.skills) {
    const list = topics.get(skill.topic) ?? []
    list.push(skill)
    topics.set(skill.topic, list)
  }
  return (
    <ul className="mt-3 space-y-3">
      {Array.from(topics, ([topic, skills]) => (
        <li key={topic}>
          <strong>{topic}</strong>
          <ul className="ml-1 mt-1 space-y-1 border-l border-line pl-3">
            {skills.map((s) => (
              <li key={s.name}>
                {s.name} · <span className="text-ink-soft">{s.status}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}

export function ExamSkillTree() {
  const workspace = useCourseWorkspace()
  const exams = workspace?.detail?.deadlines.filter((d) => d.kind === 'exam' || d.kind === 'quiz') ?? []
  const linked = Number(useSearchParams().get('exam'))
  const [selected, setSelected] = useState<number | null>(null)
  const [open, setOpen] = useState(linked > 0)
  const exam =
    exams.find((d) => d.id === (selected ?? linked)) ?? exams.find((d) => !d.completedAt && d.daysLeft >= 0) ?? exams[0]
  if (!exam) return null
  return (
    <details
      id="exam-skills"
      open={open}
      className="mx-7 mb-8 rounded-xl border border-line bg-panel p-4 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-medium">Exam skills by topic</summary>
      {open && (
        <div className="mt-3">
          <select
            aria-label="Exam skills for"
            className="field"
            value={exam.id}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {exams.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          <ExamBranch key={exam.id} id={exam.id} />
        </div>
      )}
    </details>
  )
}
