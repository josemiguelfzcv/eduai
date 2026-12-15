'use client'

import { useRouter } from 'next/navigation'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { CloseIcon, SearchIcon } from '../learn/icons'
import { materialTypes } from '../../lib/material-types'
import { useAcademy } from './academy'
import { GroupStudyEnabled, useCourseParts } from './course-navigation'
import { assignmentHref, lectureHref } from './Sidebar'

// Search across the student's academy: its places, courses, lectures, assignments, readings and ideas. Everything
// searched is the student's own data, already loaded for the navigation (the rest loads when search opens).

type Entry = { kind: string; label: string; context?: string; aliases?: string; href: string }

const PLACES: Entry[] = [
  { kind: 'Page', label: 'My Academy', href: '/dashboard' },
  { kind: 'Page', label: 'Note taking', href: '/notes' },
  { kind: 'Page', label: 'Study Plan', href: '/study-plan' },
  { kind: 'Page', label: 'Exam Readiness', href: '/exam-readiness' },
  { kind: 'Page', label: 'Global Progress', href: '/progress' },
  { kind: 'Page', label: 'Add material', href: '/materials/new' },
  { kind: 'Page', label: 'The Lyceum', href: '/lyceum' },
  { kind: 'Page', label: 'Learning Archetype', context: 'Learning Identity · My Archetype', href: '/learning-identity/archetype' },
  { kind: 'Page', label: 'Profile', href: '/profile' },
]

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const academy = useAcademy()
  const parts = useCourseParts()
  const group = useContext(GroupStudyEnabled)
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const loadAll = academy?.loadAll

  useEffect(() => {
    loadAll?.()
  }, [loadAll])

  useEffect(() => {
    const dialog = dialogRef.current!
    if (!dialog.open) dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])

  const entries = useMemo(() => {
    const all: Entry[] = group ? [...PLACES, { kind: 'Page', label: 'Group Study', aliases: 'Whiteboard Relay Open Table Guided Session Parallel Challenge', href: '/group-study' }] : [...PLACES]
    for (const course of academy?.courses ?? []) {
      const name = course.code ? `${course.code}, ${course.name}` : course.name
      all.push({ kind: 'Course', label: name, href: `/courses/${course.id}` })
      for (const part of parts) {
        if (!part.path) continue
        all.push({
          kind: 'Course',
          label: `${course.code || course.name} ${part.label}`,
          href: `/courses/${course.id}${part.path}`,
          ...(part.section === 'knowledge-tree' ? { aliases: 'Knowledge Map Tree of Knowledge' } : {}),
        })
      }
      const detail = academy?.details[course.id]
      const materials = detail?.lectures ?? []
      const short = course.code || course.name
      materials
        .filter((m) => m.role === 'lecture')
        .forEach((m, i) =>
          all.push({
            kind: 'Lecture',
            label: `Lecture ${i + 1}: ${m.title}`,
            context: short,
            href: lectureHref(course.id, m),
          }),
        )
      for (const m of materials.filter((m) => m.role === 'assignment'))
        all.push({ kind: 'Assignment', label: m.title, context: short, href: assignmentHref(course.id, m) })
      for (const m of materials.filter((m) => m.role !== 'lecture' && m.role !== 'assignment'))
        all.push({ kind: 'Material', label: m.title, context: short, aliases: materialTypes[m.role].label, href: lectureHref(course.id, m) })
      for (const idea of detail?.ideas ?? [])
        all.push({
          kind: 'Idea',
          label: idea.name,
          context: `${short}, ${idea.label}`,
          href: `/courses/${course.id}/knowledge-tree`,
        })
    }
    return all
  }, [academy?.courses, academy?.details, parts, group])

  const results = useMemo(() => {
    const q = normalize(query.trim())
    if (!q)
      return entries.filter(
        (e) =>
          e.kind === 'Page' ||
          (e.kind === 'Course' && /^\/courses\/\d+$/.test(e.href)),
      )
    const words = q.split(/\s+/)
    return entries.filter((e) => {
      const text = normalize(`${e.label} ${e.context ?? ''} ${e.kind} ${e.aliases ?? ''}`)
      return words.every((w) => text.includes(w))
    })
  }, [entries, query])
  const shown = results.slice(0, 40)
  const active = Math.min(selected, Math.max(0, shown.length - 1))

  const go = (entry: Entry | undefined) => {
    if (!entry) return
    onClose()
    router.push(entry.href)
  }

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <dialog
      ref={dialogRef}
      aria-label="Search Lyceo"
      className="lyceo-search-dialog"
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
        <div className="flex shrink-0 items-center gap-3 border-b border-[#ebdfcd] px-4">
          <span className="text-ink-soft">
            <SearchIcon size={20} />
          </span>
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelected(0)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSelected((i) => Math.min(i + 1, shown.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSelected((i) => Math.max(i - 1, 0))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                go(shown[active])
              } else if (e.key === 'Escape') onClose()
            }}
            placeholder="Search courses, lectures, assignments and ideas"
            aria-label="Search"
            aria-controls="search-results"
            aria-activedescendant={shown.length ? `search-${active}` : undefined}
            className="h-14 flex-1 bg-transparent text-[1rem] outline-none placeholder:text-[#7a776c]"
          />
          <button
            type="button"
            aria-label="Close search"
            onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-soft hover:bg-ink/5"
          >
            <CloseIcon size={20} />
          </button>
        </div>
        <ul id="search-results" ref={listRef} role="listbox" className="max-h-[50vh] overflow-y-auto py-2">
          {shown.length === 0 ? (
            <li className="px-5 py-6 text-center text-[0.92rem] text-ink-soft">Nothing matches “{query}”.</li>
          ) : (
            shown.map((entry, i) => (
              <li
                key={`${entry.href}-${entry.label}`}
                id={`search-${i}`}
                data-index={i}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setSelected(i)}
                onClick={() => go(entry)}
                className={`flex cursor-pointer items-baseline justify-between gap-4 px-5 py-2.5 ${
                  i === active ? 'bg-[#efe3cf]' : ''
                }`}
              >
                <span className="min-w-0 truncate text-[0.95rem] text-[#1d1c19]">{entry.label}</span>
                <span className="shrink-0 text-[0.78rem] text-ink-soft">
                  {entry.context ? `${entry.kind}, ${entry.context}` : entry.kind}
                </span>
              </li>
            ))
          )}
        </ul>
    </dialog>
  )
}
