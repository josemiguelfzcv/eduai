'use client'

import type { User } from '@supabase/supabase-js'
import { useParams } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { AcademyCourse, AcademySnapshot, CourseDetail } from '../../lib/academy'
import { clockQuery } from '../../lib/clock'
import { ApiError, getJSON, supabase } from '../../lib/supabase'
import { useRequiredUser } from '../AppShell'

// The student's academy as the shell knows it: their courses (for the sidebar) and the details of each course opened
// so far (its lectures, assignments, ideas), loaded once and shared by every page. Pages call reload after they
// change something the navigation shows.

type Academy = {
  user: User | null
  courses: AcademyCourse[] | null
  details: Record<number, CourseDetail | undefined>
  /** Why a course's details couldn't be loaded, until a load succeeds. */
  problems: Record<number, string | undefined>
  /** Loads a course's details (once, unless `fresh`). */
  loadCourse: (id: number, fresh?: boolean) => Promise<void>
  /** Loads every course's details, for search and the progress pages. */
  loadAll: () => Promise<void>
  reloadCourses: () => Promise<void>
  /** My Academy as a whole (the plan, the deadlines, each course's summary): loaded when a page first asks. */
  snapshot: AcademySnapshot | null
  snapshotProblem: { setup: boolean; message: string } | null
  loadSnapshot: (fresh?: boolean) => Promise<void>
}

const AcademyContext = createContext<Academy | null>(null)
export const useAcademy = () => useContext(AcademyContext)

export function AcademyProvider({ children }: { children: React.ReactNode }) {
  const user = useRequiredUser()
  const [courses, setCourses] = useState<AcademyCourse[] | null>(null)
  const [details, setDetails] = useState<Record<number, CourseDetail | undefined>>({})
  // Why a course's details couldn't be loaded, for the pages that say so (the Tree of Knowledge).
  const [problems, setProblems] = useState<Record<number, string | undefined>>({})
  const loading = useRef(new Map<number, Promise<void>>())
  const loaded = useRef(new Set<number>())
  const coursesRef = useRef<AcademyCourse[] | null>(null)

  const reloadCourses = useCallback(
    () =>
      getJSON<{ courses: AcademyCourse[] }>('/api/academy/courses').then(
        ({ courses: list }) => {
          coursesRef.current = list
          setCourses(list)
        },
        () => setCourses((c) => c ?? []),
      ),
    [],
  )

  const loadCourse = useCallback((id: number, fresh = false) => {
    if (!fresh && loaded.current.has(id)) return Promise.resolve()
    const pending = loading.current.get(id)
    if (pending && !fresh) return pending
    const request = getJSON<CourseDetail>(`/api/academy/courses/${id}?${clockQuery()}`)
      .then(
        (detail) => {
          if (loading.current.get(id) !== request) return
          loaded.current.add(id)
          setDetails((all) => ({ ...all, [id]: detail }))
          setProblems((all) => (all[id] ? { ...all, [id]: undefined } : all))
        },
        (e: unknown) => {
          if (loading.current.get(id) !== request) return
          // The page shows what went wrong; the navigation keeps what it had.
          setProblems((all) => ({ ...all, [id]: e instanceof Error ? e.message : 'Could not load the course.' }))
        },
      )
      .finally(() => {
        if (loading.current.get(id) === request) loading.current.delete(id)
      })
    loading.current.set(id, request)
    return request
  }, [])

  const [snapshot, setSnapshot] = useState<AcademySnapshot | null>(null)
  const [snapshotProblem, setSnapshotProblem] = useState<Academy['snapshotProblem']>(null)
  const snapshotRequest = useRef<Promise<void> | null>(null)
  const snapshotRevision = useRef(0)
  const registered = useRef(false)
  const userRef = useRef(user)
  useEffect(() => {
    userRef.current = user
  }, [user])
  const loadSnapshot = useCallback((fresh = false) => {
    if (snapshotRequest.current && !fresh) return snapshotRequest.current
    const revision = ++snapshotRevision.current
    const request = (async () => {
      try {
        const me = userRef.current
        // The student's own row, written on their first visit.
        if (me && !registered.current) {
          registered.current = true
          await supabase.from('users').upsert({ id: me.id, email: me.email, name: me.user_metadata?.full_name })
        }
        const next = await getJSON<AcademySnapshot>(`/api/academy?${clockQuery()}`)
        if (revision !== snapshotRevision.current) return
        setSnapshot(next)
        setSnapshotProblem(null)
      } catch (e) {
        if (revision !== snapshotRevision.current) return
        snapshotRequest.current = null
        setSnapshotProblem({
          setup: e instanceof ApiError && e.status === 503,
          message: e instanceof Error ? e.message : 'Could not load My Academy.',
        })
      }
    })()
    snapshotRequest.current = request
    return request
  }, [])

  const loadAll = useCallback(async () => {
    await Promise.all((coursesRef.current ?? []).map((c) => loadCourse(c.id)))
  }, [loadCourse])

  useEffect(() => {
    if (user) reloadCourses()
  }, [user, reloadCourses])

  const value = useMemo(
    () => ({ user, courses, details, problems, loadCourse, loadAll, reloadCourses, snapshot, snapshotProblem, loadSnapshot }),
    [user, courses, details, problems, loadCourse, loadAll, reloadCourses, snapshot, snapshotProblem, loadSnapshot],
  )
  return <AcademyContext.Provider value={value}>{children}</AcademyContext.Provider>
}

const nothing = () => Promise.resolve()

/**
 * The shell around a made-up academy, for the development galleries: the courses and details it is handed, nothing
 * loaded from an account and nobody signed in. Never used on a page a student opens.
 */
export function StaticAcademy({ courses, details, children }: { courses: AcademyCourse[]; details: Record<number, CourseDetail | undefined>; children: React.ReactNode }) {
  const value = useMemo<Academy>(
    () => ({ user: null, courses, details, problems: {}, loadCourse: nothing, loadAll: nothing, reloadCourses: nothing, snapshot: null, snapshotProblem: null, loadSnapshot: nothing }),
    [courses, details],
  )
  return <AcademyContext.Provider value={value}>{children}</AcademyContext.Provider>
}

/**
 * The course of the page being shown (from its /courses/[id] address), loaded through the shared academy. Null
 * outside the learning environment.
 */
export function useCourseWorkspace() {
  const academy = useAcademy()
  const params = useParams<{ id?: string }>()
  const id = Number(params?.id)
  const valid = Number.isSafeInteger(id)
  const loadCourse = academy?.loadCourse
  useEffect(() => {
    if (loadCourse && valid) loadCourse(id)
  }, [loadCourse, id, valid])
  const reload = useCallback(
    () => (loadCourse && valid ? loadCourse(id, true) : Promise.resolve()),
    [loadCourse, id, valid],
  )
  if (!academy || !valid) return null
  return { detail: academy.details[id] ?? null, reload, problem: academy.problems[id] ?? null }
}

/** My Academy's snapshot, shared by the pages that show it (and the bell): loaded on first use. */
export function useSnapshot() {
  const academy = useAcademy()
  const user = academy?.user
  const load = academy?.loadSnapshot
  useEffect(() => {
    if (user && load) load()
  }, [user, load])
  const reload = useCallback(() => (load ? load(true) : Promise.resolve()), [load])
  return { snapshot: academy?.snapshot ?? null, problem: academy?.snapshotProblem ?? null, reload }
}

/** Every course's details (lectures, ideas, deadlines), for the pages that look across courses. */
export function useAllCourses() {
  const academy = useAcademy()
  const courses = academy?.courses
  const loadAll = academy?.loadAll
  useEffect(() => {
    if (courses?.length) loadAll?.()
  }, [courses, loadAll])
  return { courses: courses ?? null, details: academy?.details ?? {} }
}
