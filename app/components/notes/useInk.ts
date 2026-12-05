'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { isInkEntry, newId, type InkEntry, type InkMark } from '../../lib/notes'
import { ApiError, getJSON, postJSON } from '../../lib/supabase'

// A note's handwriting, kept in step with the account. What the student writes is on the page at once and is put
// in this device's storage before anything is sent, so a stroke survives a closed tab, a dead connection or a
// server that is down: it is sent again until the server has it, and only then forgotten here. The server keeps
// each entry once whatever the number of times it arrives. What other devices wrote is asked for when the page
// comes back into view and every few seconds while it is open.

/** How often an open note asks whether another device has written to it. */
const REFRESH_MS = 12000

type Answer = { unchanged?: boolean; entries: InkEntry[]; lastPage: number; storage: 'account' | 'device' }

export function useInk(userId: string, noteId: string, page: number) {
  const url = `/api/notes/${noteId}/ink`
  // Entries written here and not yet known to be kept by the server, each under its own key.
  const prefix = `lyceo.notebook.pending.${userId}.note.${noteId}.`
  const pending = useRef(new Map<string, InkEntry>())
  const [entries, setEntries] = useState<InkEntry[]>([])
  const [lastPage, setLastPage] = useState(1)
  const [status, setStatus] = useState('Opening notebook…')
  const [ready, setReady] = useState(false)
  // How many entries of each page the server had the last time it was asked: it answers "unchanged" to the same count.
  const known = useRef(new Map<number, number>())

  const merge = useCallback((incoming: InkEntry[]) => {
    if (!incoming.length) return
    setEntries((have) => {
      const ids = new Set(have.map((e) => e.id))
      const fresh = incoming.filter((e) => !ids.has(e.id))
      return fresh.length ? [...have, ...fresh] : have
    })
    setLastPage((last) => incoming.reduce((max, e) => Math.max(max, e.page), last))
  }, [])

  /** Keeps what was just done on a page: shown at once, stored here, and sent. */
  const add = useCallback(
    (mark: InkMark, onPage: number) => {
      const entry: InkEntry = { id: newId(), page: onPage, time: Date.now(), mark }
      pending.current.set(entry.id, entry)
      let stored = true
      try {
        localStorage.setItem(prefix + entry.id, JSON.stringify(entry))
      } catch {
        stored = false
      }
      merge([entry])
      setStatus(stored ? 'Saving…' : 'Saving · keep this tab open')
      window.dispatchEvent(new CustomEvent('lyceo-notebook-write', { detail: prefix }))
    },
    [merge, prefix],
  )

  useEffect(() => {
    let open = true
    let sending = false
    let refresh = true
    let again = false
    let saved = 'Saved to your account'

    /** What this device still holds for the note, from this tab or another. */
    function recover() {
      try {
        for (const key of Object.keys(localStorage).filter((k) => k.startsWith(prefix))) {
          const raw = localStorage.getItem(key)
          if (!raw) continue
          const entry: unknown = JSON.parse(raw)
          if (isInkEntry(entry)) pending.current.set(entry.id, entry)
        }
      } catch {}
      merge([...pending.current.values()])
    }

    /** Sends what is pending, then (when asked to) reads the page as the server has it. One run at a time. */
    async function sync(andRefresh: boolean) {
      if (!open) return
      again = true
      refresh ||= andRefresh
      if (sending) return
      sending = true
      try {
        while (open && again) {
          again = false
          let unsent = false
          for (const entry of [...pending.current.values()]) {
            if (!open) return
            try {
              await postJSON(url, entry)
            } catch (err) {
              unsent = true
              // An entry the server refuses does not hold back the ones written after it; a server that cannot be
              // asked ends the round, and everything waits on this device for the next one.
              if (err instanceof ApiError && [400, 404, 413, 422].includes(err.status)) continue
              break
            }
            pending.current.delete(entry.id)
            try {
              localStorage.removeItem(prefix + entry.id)
            } catch {}
          }
          if (!open) return
          if (refresh) {
            refresh = false
            const had = known.current.get(page)
            const answer = await getJSON<Answer>(`${url}?page=${page}${had === undefined ? '' : `&known=${had}`}`)
            if (!open) return
            if (!answer.unchanged) {
              merge(answer.entries)
              known.current.set(page, answer.entries.length)
            }
            setLastPage((last) => Math.max(last, answer.lastPage))
            setReady(true)
            saved = answer.storage === 'account' ? 'Saved to your account' : 'Saved in this browser'
          }
          // What could not be sent is still on the page, and the page was still read: only the status says it waits.
          if (unsent) throw new Error('unsent')
          if (!pending.current.size) setStatus(saved)
        }
      } catch {
        if (!open) return
        let held = true
        try {
          held = [...pending.current.keys()].every((id) => localStorage.getItem(prefix + id))
        } catch {
          held = false
        }
        setStatus(pending.current.size ? (held ? 'Saved on this device · waiting to sync' : 'Not saved · keep this page open') : 'Could not refresh · retrying')
      } finally {
        sending = false
      }
    }

    const wake = () => {
      if (document.hidden) return
      recover()
      void sync(true)
    }
    const written = (e: Event) => {
      if ((e as CustomEvent<string>).detail === prefix) void sync(false)
    }
    const stored = (e: StorageEvent) => {
      if (e.key?.startsWith(prefix)) wake()
    }
    wake()
    const timer = window.setInterval(wake, REFRESH_MS)
    window.addEventListener('online', wake)
    window.addEventListener('focus', wake)
    window.addEventListener('storage', stored)
    window.addEventListener('lyceo-notebook-write', written)
    document.addEventListener('visibilitychange', wake)
    return () => {
      open = false
      clearInterval(timer)
      window.removeEventListener('online', wake)
      window.removeEventListener('focus', wake)
      window.removeEventListener('storage', stored)
      window.removeEventListener('lyceo-notebook-write', written)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [prefix, url, page, merge])

  return { entries, lastPage, status, ready, add }
}
