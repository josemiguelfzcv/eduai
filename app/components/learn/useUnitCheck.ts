'use client'

import { useCallback, useEffect, useReducer, useRef } from 'react'
import { trackAnswer } from '../../lib/answers-in-flight'
import { clockBody, clockQuery } from '../../lib/clock'
import { getJSON, postJSON } from '../../lib/supabase'
import { CHECK_IDLE, checkReducer, closesOnLeaving, onceAnswered, type CheckState } from '../../lib/unit-check'
import type { SessionView } from '../../lib/views'
import { startUnitCheck } from '../study/client'

// A unit's Quick Check, taken inside the lesson (the learning loop). What it shows and how it moves is decided in
// lib/unit-check.ts; this is only the requests around it. The session is an ordinary Quick Check on the server: the
// same routes start it, grade it and close it.
//
// Three things here are the point of taking it inside the lesson:
//   - nothing is asked of a model after a miss unless the student presses for an explanation (`explain`);
//   - every answer is noted while it is on its way, so the lesson asks for its next unit only once it is kept;
//   - leaving (`settle`) records nothing for what was not answered: the session stays open, to be picked up later.
//
// A session with nothing left to answer is closed, once, by whichever comes first: its last answer (unless that
// answer is a miss the student may still ask to have explained), going on, or leaving the page.

type Answered = { verdict: string; feedback: string | null; uncertain: boolean; clarify: string | null; view: SessionView }

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback)

export function useUnitCheck(o: {
  courseId: number
  materialId: number
  sectionId: string
  /**
   * Called when the lecture should be read again: every question has its answer, or the session was closed or set
   * aside on the server.
   */
  onSettled?: () => void
}) {
  const [state, dispatch] = useReducer(checkReducer, CHECK_IDLE)
  const now = useRef<CheckState>(state)
  useEffect(() => {
    now.current = state
  }, [state])
  // One request at a time: a second click does nothing while the first is on its way.
  const working = useRef(false)
  // When the question on screen was first shown, and the seconds spent on the questions answered so far.
  const shown = useRef<{ itemId: string; at: number } | null>(null)
  const spent = useRef(0)
  const onSettled = useRef(o.onSettled)
  useEffect(() => {
    onSettled.current = o.onSettled
  }, [o.onSettled])

  const current = state.phase === 'open' && !state.result ? (state.view?.current ?? null) : null
  useEffect(() => {
    if (current && shown.current?.itemId !== current) shown.current = { itemId: current, at: Date.now() }
  }, [current])

  const seconds = () => (shown.current ? Math.max(0, Math.round((Date.now() - shown.current.at) / 1000)) : 0)
  const activeSeconds = () => (now.current.view?.session.activeSeconds ?? 0) + spent.current

  // The session is closed on the server once, whoever asks first.
  const closing = useRef(false)
  const close = useCallback((sessionId: number, seconds: number) => {
    if (closing.current) return
    closing.current = true
    dispatch({ type: 'finishing' })
    void postJSON<{ status: string }>(`/api/sessions/${sessionId}/finish`, { pause: false, activeSeconds: seconds, ...clockBody() })
      .then(
        () => dispatch({ type: 'closed' }),
        (e) => {
          // Still open on the server: going on, or leaving, tries again.
          closing.current = false
          dispatch({ type: 'finish-failed', message: message(e, 'Could not close the Quick Check.') })
        },
      )
      .finally(() => onSettled.current?.())
  }, [])

  /** Starts the unit's Quick Check, or opens the one it already has. */
  const start = useCallback(async () => {
    if (working.current || now.current.phase !== 'idle') return
    working.current = true
    dispatch({ type: 'start' })
    try {
      const sessionId = await startUnitCheck({ courseId: o.courseId, materialId: o.materialId, sectionId: o.sectionId })
      const view = await getJSON<SessionView>(`/api/sessions/${sessionId}?${clockQuery()}`)
      spent.current = 0
      dispatch({ type: 'opened', view })
      // Picked up again with nothing left to answer (the tab was closed on its last verdict): it is closed now.
      if (view.session.status === 'active' && !view.current) close(sessionId, view.session.activeSeconds)
    } catch (e) {
      dispatch({ type: 'failed', message: message(e, 'Could not start the Quick Check.') })
    } finally {
      working.current = false
    }
  }, [o.courseId, o.materialId, o.sectionId, close])

  const setDraft = useCallback((itemId: string, text: string) => dispatch({ type: 'draft', itemId, text }), [])

  /** Sends the answer to the question on screen. Its verdict comes back with the worked solution: no model writes anything more. */
  const submit = useCallback(async (dontKnow = false) => {
    const s = now.current
    const view = s.view
    const itemId = view?.current
    if (!view || !itemId || s.phase !== 'open' || s.busy || working.current) return
    const answer = s.drafts[itemId] ?? ''
    if (!dontKnow && !answer.trim()) return
    working.current = true
    dispatch({ type: 'answering' })
    const onQuestion = seconds()
    try {
      // Noted while it is on its way: the lesson asks for its next unit only once this answer is kept.
      const res = await trackAnswer(
        postJSON<Answered>(`/api/sessions/${view.session.id}/answer`, {
          itemId,
          answer: dontKnow ? '' : answer,
          dontKnow,
          activeSeconds: activeSeconds() + onQuestion,
          secondsOnQuestion: onQuestion,
          ...clockBody(),
        }),
      )
      if (!res.clarify) spent.current += onQuestion
      dispatch({ type: 'answered', itemId, dontKnow, verdict: res.verdict, feedback: res.feedback, uncertain: res.uncertain, clarify: res.clarify, view: res.view })
      // Nothing is left to answer: the session is closed, unless this is a miss the student may still ask to have
      // explained. Either way the lecture reads its skills again now.
      const after = res.clarify ? null : onceAnswered(res.view, itemId)
      if (after === 'close') close(res.view.session.id, (res.view.session.activeSeconds ?? 0) + spent.current)
      else if (after === 'keep') onSettled.current?.()
    } catch (e) {
      // Answered already (another tab, a retry that did arrive): show the session as it stands.
      const fresh = await getJSON<SessionView>(`/api/sessions/${view.session.id}?${clockQuery()}`).catch(() => undefined)
      dispatch({ type: 'answer-failed', message: message(e, 'Could not send your answer. Try again.'), view: fresh })
    } finally {
      working.current = false
    }
  }, [close])

  /** On to the next question. */
  const next = useCallback(() => dispatch({ type: 'next' }), [])

  /** The student asks for an explanation of what they just missed, with a new problem. This is the only thing that writes one. */
  const explain = useCallback(async () => {
    const s = now.current
    if (!s.view || !s.result || s.phase !== 'open' || s.busy || working.current) return
    working.current = true
    dispatch({ type: 'explaining' })
    try {
      const res = await postJSON<{ view: SessionView }>(`/api/sessions/${s.view.session.id}/teach`, { itemId: s.result.itemId, ...clockBody() })
      dispatch({ type: 'explained', view: res.view })
    } catch (e) {
      dispatch({ type: 'explain-failed', message: message(e, 'Lyceo couldn’t write the explanation this time.') })
    } finally {
      working.current = false
    }
  }, [])

  /**
   * The student goes on. With nothing left to answer the session is closed, if it isn't already; with questions left
   * it is set aside as it is (open for 48 hours), and nothing is recorded for them. Either way the lesson does not
   * wait for this.
   */
  const settle = useCallback(() => {
    const s = now.current
    if (s.phase !== 'open' || !s.view) return
    if (!s.view.current) return close(s.view.session.id, activeSeconds())
    void postJSON<{ status: string }>(`/api/sessions/${s.view.session.id}/finish`, { pause: true, activeSeconds: activeSeconds(), ...clockBody() })
      .catch(() => {})
      .finally(() => onSettled.current?.())
  }, [close])

  // Leaving the page (another lecture, another part of Lyceo) with every question answered closes the session too:
  // nothing is left to come back to. (My Academy offers a session again only while it has questions left to answer.)
  useEffect(
    () => () => {
      const s = now.current
      if (closing.current || !s.view || !closesOnLeaving(s)) return
      closing.current = true
      void postJSON<{ status: string }>(`/api/sessions/${s.view.session.id}/finish`, { pause: false, activeSeconds: (s.view.session.activeSeconds ?? 0) + spent.current, ...clockBody() })
        .catch(() => {})
        .finally(() => onSettled.current?.())
    },
    [],
  )

  return { state, start, setDraft, submit, next, explain, settle }
}
