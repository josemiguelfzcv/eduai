'use client'

import { useEffect, useRef, useState } from 'react'
import { MaterialTypeSelect } from '../learn/MaterialTypeSelect'
import { assessmentGroup, isMaterialRole, materialTypes, type MaterialRole } from '../../lib/material-types'
import { examSourceLimit, sampleText, type ExamBlueprint } from '../../lib/exam-practice'
import type { CourseDetail } from '../../lib/academy'
import { apiFetch, supabase } from '../../lib/supabase'
import { SourceProcessingNotice } from './ExamUI'

export type ExamSource =
  | { kind: 'material' | 'lesson'; id: number; role: MaterialRole }
  | { kind: 'file'; title: string; text: string; role: MaterialRole; nativeOnlyPages?: number[] }

type Attachment = Extract<ExamSource, { kind: 'file' }> | { kind: 'pdf'; file: File; title: string; role: MaterialRole }
export type ReadProgress = {
  nextPage: number | null
  totalPages?: number
  chunks: string[]
  role: MaterialRole
  nativeOnlyPages: number[]
}

export async function readExamSource(
  examId: number,
  progress: { current: Map<File | number, ReadProgress> },
  setReading: (s: string) => void,
  key: File | number,
  name: string,
  role: MaterialRole,
  signal: AbortSignal,
) {
  const previous = progress.current.get(key)
  const saved: ReadProgress =
    previous?.role === role ? previous : { nextPage: 1, chunks: [], nativeOnlyPages: [], role }
  progress.current.set(key, saved)
  while (saved.nextPage !== null) {
    signal.throwIfAborted()
    setReading(saved.totalPages ? `${name} · ${saved.nextPage - 1} of ${saved.totalPages} pages ready` : name)
    const body = new FormData()
    if (typeof key === 'number') {
      body.set('materialId', String(key))
    } else body.set('file', key)
    body.set('role', role)
    body.set('examId', String(examId))
    body.set('startPage', String(saved.nextPage))
    const { data } = await supabase.auth.getSession()
    const res = await apiFetch('/api/exam-practice/read-pdf', {
      method: 'POST',
      body,
      signal,
      headers: data.session ? { Authorization: 'Bearer ' + data.session.access_token } : {},
    })
    const result = await res.json().catch(() => null)
    if (res.status === 202 && result?.pending) {
      setReading(`${name} · waiting for page ${saved.nextPage} in another request`)
      await new Promise((resolve) => setTimeout(resolve, 2000))
      continue
    }
    if (!res.ok || typeof result?.text !== 'string')
      throw new Error(result?.error || `Could not read “${name}” from page ${saved.nextPage}. Try again.`)
    saved.chunks.push(result.text)
    if (result.nativeOnlyPages) saved.nativeOnlyPages.push(...result.nativeOnlyPages)
    saved.nextPage = result.nextPage ?? null
    saved.totalPages = result.totalPages
  }
  const text = saved.chunks.join('\n\n').trim()
  if (!text) {
    progress.current.delete(key)
    throw new Error(`“${name}” contains no readable text or formulas. Check the scan and try again.`)
  }
  return { text, nativeOnlyPages: saved.nativeOnlyPages }
}

export function ExamSources({
  examId,
  detail,
  previous,
  back,
  busy,
  replaces,
  submit,
}: {
  previous?: ExamBlueprint
  back: () => void
  examId: number
  detail: CourseDetail
  busy: boolean
  replaces: boolean
  submit: (
    sources: ExamSource[],
    hours: number | null,
    options: Pick<ExamBlueprint, 'instructions' | 'sequence'>,
  ) => void
}) {
  const documents = (detail.lectures ?? detail.materials ?? []).map((m) => ({
    ...m,
    role: 'role' in m && isMaterialRole(m.role) ? m.role : ('other' as const),
    kind: 'material' as const,
    key: 'm' + m.id,
  }))
  const lessons = detail.lessons
    .filter((l) => l.parts > 0 && l.kind === 'lesson')
    .map((l) => ({ ...l, role: 'lecture' as const, kind: 'lesson' as const, key: 'l' + l.id }))
  const materials = [...documents, ...lessons]
  const [selected, setSelected] = useState<Record<string, MaterialRole>>(() =>
    Object.fromEntries(
      materials
        .filter((m) => (previous ? previous.sources.includes(m.title) : m.role === 'lecture'))
        .map((m) => {
          const role = previous?.roles?.[previous.sources.indexOf(m.title)]
          return [m.key, isMaterialRole(role) ? role : m.role]
        }),
    ),
  )
  const [files, setFiles] = useState<Attachment[]>([])
  const [role, setRole] = useState<MaterialRole>('lecture')
  const [query, search] = useState('')
  const [instructions, write] = useState(previous?.instructions ?? '')
  const [sequence, choose] = useState(previous?.sequence ?? 'adaptive')
  const [hours, setHours] = useState(String(previous?.availableHours ?? ''))
  const lectures = materials.filter((m) => m.role === 'lecture')
  const shown = lectures.filter((m) => m.title.toLowerCase().includes(query.toLowerCase()))
  const extra = materials.filter((m) => m.role !== 'lecture')
  const invalidHours = hours !== '' && (!(Number(hours) > 0) || Number(hours) > 10000)
  const [paste, setPaste] = useState('')
  const [title, setTitle] = useState('')
  const [reading, setReading] = useState('')
  const [error, setError] = useState('')
  const [replace, setReplace] = useState(false)
  const active = useRef<AbortController | null>(null)
  const progress = useRef(new Map<File | number, ReadProgress>())
  useEffect(() => () => active.current?.abort(), [])
  const sources = [
    ...materials.flatMap((m) =>
      selected[m.key] ? [{ kind: m.kind, id: m.id, title: m.title, role: selected[m.key] }] : [],
    ),
    ...files,
  ]

  function addFiles(list: File[]) {
    setError('')
    const oversized = list.find((file) => file.size > 4200000)
    if (oversized) setError(oversized.name + ' exceeds 4.2 MB. Upload it through Course Materials.')
    const pdfs = list
      .filter((file) => file.size <= 4200000)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .map((file) => ({ kind: 'pdf' as const, file, title: file.name.slice(0, 180), role }))
    setFiles((previous) => [
      ...previous,
      ...pdfs.filter(
        (p) =>
          !previous.some(
            (f) =>
              f.kind === 'pdf' &&
              p.file.name === f.file.name &&
              p.file.size === f.file.size &&
              p.file.lastModified === f.file.lastModified,
          ),
      ),
    ])
  }

  async function build() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setError('')
    try {
      const prepared: ExamSource[] = []
      const limit = examSourceLimit(sources.length)
      for (const source of sources) {
        if (source.kind === 'lesson') {
          prepared.push({ kind: 'lesson', id: source.id, role: source.role })
          continue
        }
        const { text, nativeOnlyPages } =
          source.kind === 'file'
            ? source
            : await readExamSource(
                examId,
                progress,
                setReading,
                source.kind === 'pdf' ? source.file : source.id,
                source.title,
                source.role,
                controller.signal,
              )
        prepared.push({
          kind: 'file',
          title: source.title.slice(0, 180),
          role: source.role,
          text:
            assessmentGroup(source.role) === 'Practice exams and quizzes' && text.length <= 100000
              ? text
              : sampleText(text, limit),
          ...(nativeOnlyPages?.length ? { nativeOnlyPages } : {}),
        })
      }
      if (new Blob([JSON.stringify(prepared)]).size > 4200000)
        throw new Error('These files are too large together. Include fewer complete practice exams.')
      if (!controller.signal.aborted) submit(prepared, hours ? Number(hours) : null, { instructions, sequence })
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not read the exam materials.')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setReading('')
    }
  }

  function item(m: (typeof materials)[number]) {
    return (
      <div key={m.key} className="ex-source" data-selected={!!selected[m.key]}>
        <label>
          <input
            type="checkbox"
            checked={!!selected[m.key]}
            onChange={(e) => {
              const next = { ...selected }
              if (e.target.checked) next[m.key] = m.role
              else delete next[m.key]
              setSelected(next)
            }}
          />
          {m.title}
        </label>
        {selected[m.key] ? (
          <MaterialTypeSelect
            label={'Role for ' + m.title}
            value={selected[m.key]}
            onChange={(r) => setSelected({ ...selected, [m.key]: r })}
          />
        ) : (
          <small>{materialTypes[m.role].label}</small>
        )}
      </div>
    )
  }
  return (
    <fieldset disabled={busy || !!reading}>
      <p>Choose what this exam covers and which materials Lyceo should use.</p>
      {!!lectures.length && (
        <>
          <h3>Lectures covered</h3>
          <div className="ex-row">
            <input
              className="grow"
              type="search"
              aria-label="Search lectures"
              placeholder="Search lectures…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <label>
              <input
                type="checkbox"
                checked={lectures.every((m) => !!selected[m.key])}
                onChange={(e) => {
                  const next = { ...selected }
                  for (const m of lectures)
                    if (e.target.checked) next[m.key] ??= m.role
                    else delete next[m.key]
                  setSelected(next)
                }}
              />{' '}
              Select all lectures
            </label>
          </div>
          <div className="ex-grid two ex-lectures">{shown.map(item)}</div>
        </>
      )}
      <h3>Additional materials</h3>
      {extra.length > 0 && <div className="ex-grid two ex-lectures">{extra.map(item)}</div>}
      <div className="ex-row">
        <MaterialTypeSelect className="field ex-role" label="Role for new files" value={role} onChange={setRole} />
        <label className="btn btn-quiet cursor-pointer">
          ＋ Add PDFs
          <input
            type="file"
            className="sr-only ex-hidden"
            multiple
            accept="application/pdf,.pdf"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? [])
              e.target.value = ''
              addFiles(list)
            }}
          />
        </label>
      </div>
      {reading && (
        <p role="status" className="ex-note">
          Preparing {reading}…
        </p>
      )}
      {files.length > 0 && (
        <ol className="space-y-2">
          {files.map((f, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="flex-1">
                {i + 1}. {f.title}
              </span>
              <MaterialTypeSelect
                className="field !w-auto"
                label={'Role for ' + f.title}
                value={f.role}
                onChange={(r) => setFiles(files.map((s, j) => (j === i ? { ...s, role: r } : s)))}
              />
              {i > 0 && (
                <button
                  type="button"
                  aria-label={'Move up ' + f.title}
                  className="underline"
                  onClick={() => {
                    const a = files.slice()
                    ;[a[i - 1], a[i]] = [a[i], a[i - 1]]
                    setFiles(a)
                  }}
                >
                  Move up
                </button>
              )}
              <button
                type="button"
                aria-label={'Remove ' + f.title}
                className="underline"
                onClick={() => {
                  if (f.kind === 'pdf') progress.current.delete(f.file)
                  setFiles(files.filter((_, j) => i !== j))
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ol>
      )}
      <details>
        <summary className="cursor-pointer text-sm">Paste source text</summary>
        <div className="mt-2 space-y-2">
          <input
            aria-label="Source title"
            placeholder="Source title"
            className="field"
            value={title}
            maxLength={180}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            aria-label="Source text"
            placeholder="Paste lecture or practice exam text"
            className="field"
            value={paste}
            maxLength={100000}
            onChange={(e) => setPaste(e.target.value)}
          />
          <button
            className="btn btn-quiet"
            disabled={!title.trim() || paste.trim().length < 25}
            onClick={() => {
              setFiles([...files, { kind: 'file', role, title: title.trim(), text: paste.trim() }])
              setPaste('')
              setTitle('')
            }}
          >
            Add source
          </button>
        </div>
      </details>
      <label>
        Additional instructions (optional)
        <textarea
          maxLength={2000}
          rows={2}
          placeholder="Excluded topics, special instructions or exam notes…"
          value={instructions}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="ex-grid two">
        <label>
          Practice order
          <select value={sequence} onChange={(e) => choose(e.target.value === 'lecture' ? 'lecture' : 'adaptive')}>
            <option value="adaptive">Adaptive</option>
            <option value="lecture">Lecture order</option>
          </select>
        </label>
        <label>
          Study hours available (optional)
          <input
            type="number"
            min="0.1"
            max="10000"
            step="any"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </label>
      </div>
      {replaces && (
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />I understand that
          creating a new plan replaces this exam’s practice and mock history. Reattach any files previously added here.
        </label>
      )}
      {error && (
        <p role="alert" className="text-terracotta">
          {error}
        </p>
      )}
      {sources.length > 48 && <p role="alert">Choose up to 48 sources for one exam.</p>}
      {(reading || busy) && (
        <div role="status" className="ex-processing">
          <div className="ex-spin" />
          <div>
            <h3>{reading ? 'Reading your materials' : 'Building your preparation'}</h3>
            <p>{reading || 'Identifying topics, checking supporting passages and analyzing the assessment style…'}</p>
          </div>
        </div>
      )}
      <SourceProcessingNotice blueprint={previous} preparing />
      <footer>
        <button onClick={back}>← Back</button>
        <button
          className="primary"
          disabled={invalidHours || !sources.length || sources.length > 48 || !!paste.trim() || (replaces && !replace)}
          onClick={() => void build()}
        >
          {busy ? 'Analyzing materials…' : 'Create preparation →'}
        </button>
      </footer>
      <p className="text-xs text-ink-soft">
        Lyceo saves each batch of pages as it finishes. Future builds reuse saved pages. Long documents are sampled
        across their length.
      </p>
    </fieldset>
  )
}
