'use client'

import { useEffect, useId, useState } from 'react'
import { deleteJSON, getJSON } from '../../lib/supabase'

// Deleting a lecture (or any material) after seeing what goes with it. The file, its written lesson and the Ask Lyceo
// conversation always go; the ideas only this lecture brought into the course are the student's choice: out of the
// progress tree (the default, for a file put in the wrong course or one that taught nothing), or kept (a corrected
// version of the same lecture is coming). An inline panel, not a modal: it opens where the student asked for it.

export type Impact = {
  material: { id: number; title: string; courseId: number | null }
  sections: number
  messages: number
  onlyHere: { id: number; name: string; answered: boolean }[]
  shared: number
}

type Props = {
  materialId: number
  /** What the student calls it: "lecture", "assignment", "reading" or "material". */
  noun: string
  onDeleted: () => void
  onCancel: () => void
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function DeleteLecture({ materialId, noun, onDeleted, onCancel }: Props) {
  const [impact, setImpact] = useState<Impact | null>(null)
  const [ideas, setIdeas] = useState<'remove' | 'keep'>('remove')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    getJSON<Impact>(`/api/materials/${materialId}/deletion`).then(
      (i) => live && setImpact(i),
      (e) => live && setProblem(e instanceof Error ? e.message : 'Could not check what this would remove.'),
    )
    return () => {
      live = false
    }
  }, [materialId])

  const remove = async () => {
    setBusy(true)
    setProblem(null)
    try {
      await deleteJSON(`/api/materials/${materialId}?ideas=${impact?.onlyHere.length ? ideas : 'keep'}`)
      onDeleted()
    } catch (e) {
      setProblem(e instanceof Error ? e.message : `Could not delete this ${noun}. Nothing was deleted.`)
      setBusy(false)
    }
  }

  return (
    <DeleteLectureView
      noun={noun}
      impact={impact}
      ideas={ideas}
      onIdeas={setIdeas}
      busy={busy}
      problem={problem}
      onDelete={remove}
      onCancel={onCancel}
    />
  )
}

/** The panel itself, drawn from its state. */
export function DeleteLectureView({
  noun,
  impact,
  ideas,
  onIdeas,
  busy,
  problem,
  onDelete,
  onCancel,
}: {
  noun: string
  impact: Impact | null
  ideas: 'remove' | 'keep'
  onIdeas: (choice: 'remove' | 'keep') => void
  busy: boolean
  problem: string | null
  onDelete: () => void
  onCancel: () => void
}) {
  const name = useId()
  const goes = impact
    ? [
        'the file',
        impact.sections ? `its written lesson (${plural(impact.sections, 'section')})` : 'its written lesson',
        impact.messages ? `your Ask Lyceo conversation about it (${plural(impact.messages, 'message')})` : null,
      ].filter(Boolean)
    : []
  const answered = impact?.onlyHere.filter((s) => s.answered).length ?? 0

  return (
    <div role="region" aria-label={`Delete this ${noun}`} className="rounded-[18px] border border-[#e8cdb8] bg-[#fffaf3] px-5 py-5 sm:px-6">
      <h2 className="font-display text-[1.2rem] font-semibold text-[#1d1c19]">
        Delete {impact ? `“${impact.material.title}”` : `this ${noun}`}?
      </h2>
      {!impact && !problem && (
        <p className="mt-2 flex items-center gap-2.5 text-[0.92rem] text-ink-soft">
          <span className="spinner" aria-hidden="true" /> Checking what goes with it
        </p>
      )}
      {impact && (
        <>
          <p className="mt-2 max-w-[44rem] text-[0.94rem] leading-relaxed text-ink-soft">
            This deletes {goes.slice(0, -1).join(', ')}
            {goes.length > 1 ? ' and ' : ''}
            {goes.at(-1)}. It can’t be undone.
          </p>
          {impact.onlyHere.length > 0 && (
            <fieldset className="mt-4">
              <legend className="text-[0.94rem] text-[#1d1c19]">
                {plural(impact.onlyHere.length, 'idea')} in your progress came only from this {noun}:{' '}
                <span className="text-ink-soft">
                  {impact.onlyHere
                    .slice(0, 4)
                    .map((s) => s.name)
                    .join(', ')}
                  {impact.onlyHere.length > 4 ? `, and ${impact.onlyHere.length - 4} more` : ''}.
                </span>
              </legend>
              <div className="mt-3 space-y-2">
                {(
                  [
                    [
                      'remove',
                      'Remove them from your progress',
                      answered
                        ? `For a file in the wrong course, or one that taught nothing. Answers you gave on ${answered === 1 ? 'one of them' : `${answered} of them`} stay in your history but stop counting.`
                        : 'For a file in the wrong course, or one that taught nothing.',
                    ],
                    ['keep', 'Keep them in your progress', 'If you’ll upload a corrected version of the same lecture.'],
                  ] as const
                ).map(([value, label, hint]) => (
                  <label
                    key={value}
                    className={`flex cursor-pointer gap-3 rounded-[12px] border px-4 py-2.5 focus-within:ring-2 focus-within:ring-gold/60 ${
                      ideas === value ? 'border-grove bg-[#f3f1e4]' : 'border-[#e6d9c4] bg-[#fffdf8]'
                    }`}
                  >
                    <input
                      type="radio"
                      name={name}
                      value={value}
                      checked={ideas === value}
                      onChange={() => onIdeas(value)}
                      className="mt-1 accent-[#173a20]"
                    />
                    <span>
                      <span className="block text-[0.94rem] font-medium text-[#1d1c19]">{label}</span>
                      <span className="block text-[0.86rem] leading-snug text-ink-soft">{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {impact.shared > 0 && (
            <p className="mt-3 text-[0.88rem] text-ink-soft">
              {plural(impact.shared, 'idea')} your other materials also teach {impact.shared === 1 ? 'stays' : 'stay'}{' '}
              in your progress either way.
            </p>
          )}
        </>
      )}
      {problem && (
        <p role="alert" className="mt-3 text-terracotta">
          {problem}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onDelete}
          disabled={!impact || busy}
          className="inline-flex items-center gap-2 rounded-full bg-terracotta px-5 py-2.5 text-[0.9rem] font-semibold text-ivory transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {busy ? (
            <>
              <span className="spinner" aria-hidden="true" /> Deleting
            </>
          ) : (
            `Delete this ${noun}`
          )}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className="text-[0.92rem] text-grove underline underline-offset-4">
          Keep it
        </button>
      </div>
    </div>
  )
}
