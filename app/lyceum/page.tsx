'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase, postJSON } from '../lib/supabase'
import { browserJournal, type Entry, type Journal } from './progress'
import { Lyceum } from './workspace'

function accountJournal(owner: string): Journal {
  return {
    mode: 'account',
    async load() {
      const { data, error } = await supabase
        .from('lyceum_learning_events')
        .select('course,lesson,kind,day')
        .eq('user_id', owner)
      if (error) throw error
      return (data ?? []) as Entry[]
    },
    async record(entry) {
      const eventKey = [entry.course, entry.kind, entry.lesson, entry.kind === 'review' ? entry.day : ''].join('/')
      const { error } = await supabase
        .from('lyceum_learning_events')
        .upsert(
          { user_id: owner, event_key: eventKey, ...entry },
          { onConflict: 'user_id,event_key', ignoreDuplicates: true },
        )
      if (error) throw error
    },
    async ask(course, lesson, turns, recentChoice, review) {
      return (await postJSON<{ answer: string }>('/api/lyceum/tutor', { course, lesson, turns, recentChoice, review }))
        .answer
    },
  }
}
export default function LyceumPage() {
  const [owner, setOwner] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setOwner(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  const journal = useMemo(() => (owner ? accountJournal(owner) : browserJournal('guest')), [owner])
  if (owner === undefined) return <p role="status">Opening The Lyceum…</p>
  return <Lyceum key={owner ?? 'guest'} journal={journal} />
}
