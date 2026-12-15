'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { DatedDeadline } from '../../lib/academy'
import { deleteJSON } from '../../lib/supabase'
import { day } from './ExamUI'

type Props = {
  exam: DatedDeadline
  onCancel: () => void
  onDeleted: () => void
}

export function DeleteExamDialog({ exam, onCancel, onDeleted }: Props) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const pending = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  async function remove() {
    // The ref also blocks a second click before React renders the disabled buttons.
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setProblem(null)
    try {
      await deleteJSON(`/api/exam-practice/${exam.id}`)
    } catch (error) {
      pending.current = false
      if (mounted.current) {
        setBusy(false)
        setProblem(error instanceof Error ? error.message : 'Could not delete this exam. Please try again.')
      }
      return
    }
    if (mounted.current) onDeleted()
  }

  return (
    <DeleteExamDialogView
      exam={exam}
      busy={busy}
      problem={problem}
      onDelete={() => void remove()}
      onCancel={() => { if (!pending.current) onCancel() }}
    />
  )
}

export function DeleteExamDialogView({
  exam,
  busy,
  problem,
  onDelete,
  onCancel,
}: {
  exam: DatedDeadline
  busy: boolean
  problem: string | null
  onDelete: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    cancel.current?.focus()
    return () => { if (dialog.open) dialog.close() }
  }, [])

  return (
    <dialog
      ref={ref}
      className="ex-modal ex-delete-confirm"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-modal="true"
      aria-busy={busy}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onCancel()
      }}
    >
      <button type="button" className="ex-close" aria-label="Cancel deletion" disabled={busy} onClick={onCancel}>
        ×
      </button>
      <h2 id={titleId}>Delete “{exam.title}”?</h2>
      <p className="ex-delete-meta">{exam.courseName} · {day(exam.dueOn)}</p>
      <div id={descriptionId}>
        <p>
          This permanently deletes this exam, its preparation, saved answers and mock results. Learning evidence
          from this exam will be removed from your progress.
        </p>
        <p>Your course lectures, materials and other study history stay available. This can’t be undone.</p>
      </div>
      {problem && <p role="alert">{problem}</p>}
      <footer className="ex-row">
        <button ref={cancel} type="button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="button" className="ex-delete-danger" disabled={busy} onClick={onDelete}>
          {busy ? 'Deleting…' : 'Delete exam'}
        </button>
      </footer>
    </dialog>
  )
}
