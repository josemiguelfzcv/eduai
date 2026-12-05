'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { ARCHETYPES, FAMILIES, type Archetype, type Family } from '../../lib/learning-identity/catalog'
import type { PeriodId } from '../../lib/learning-identity/metrics'
import { identityPaths, type IdentityPaths } from '../../lib/learning-identity/paths'
import type { IdentityData, IdentityPhase } from '../../lib/learning-identity/types'

// What the Learning Identity pages share while the section is open: the student's data, where the section is mounted,
// the period the figures cover, and how far the reveal has gone.
//
// One rule holds the whole section together. Until the student has been shown their result, nothing on any page may
// give it away: no name in a hero, no "YOU" on a card, no "Your family" on a family. So the pages never read the
// assignment. They read `mine`, which is null until the reveal is over. Only the reveal itself reads what is coming.
//
// Nothing here is written anywhere. Whether the student has seen their result is told to whoever mounted the section
// (onRevealed), which is where it would be kept.

type Identity = {
  data: IdentityData
  paths: IdentityPaths
  phase: IdentityPhase
  /** The student's archetype and family, once they have been shown them. Null before: nothing personal is drawn. */
  mine: { archetype: Archetype; family: Family } | null
  /** What a reveal is about to show. For the reveal alone. */
  awaiting: { archetype: Archetype; family: Family } | null
  period: PeriodId
  setPeriod: (period: PeriodId) => void
  /** The student asked to see their result: ready → revealing. */
  reveal: () => void
  /** The reveal is over, or was skipped: the result is shown. */
  finish: () => void
  /** The reveal shown again to someone who has already seen it. It changes nothing. */
  replaying: boolean
  replay: () => void
  endReplay: () => void
  /** Motion is kept to a fade, whatever the device says. For looking at that state. */
  calm: boolean
}

const IdentityContext = createContext<Identity | null>(null)

/**
 * An identity given from outside the section, with whether its result has been seen. Only the showcase gives one
 * (components/showcase): its simulated student's, written by hand and marked as a demonstration. Where one is given
 * the section shows it, whatever the page that mounted the section passed; everywhere else there is none, and a
 * signed-in student's pages are given exactly what their own mount gives them.
 */
export const IdentitySource = createContext<{ data: IdentityData; revealed: boolean } | null>(null)

export function useIdentity(): Identity {
  const value = useContext(IdentityContext)
  if (!value) throw new Error('Learning Identity pages need an IdentityProvider around them.')
  return value
}

export function IdentityProvider({
  data: own,
  base,
  revealed: ownRevealed = false,
  onRevealed,
  calm = false,
  period: startPeriod = '7d',
  children,
}: {
  data: IdentityData
  /** Where the section is mounted: '/dev/identity' in the gallery. */
  base: string
  /** The student has already been shown their result. */
  revealed?: boolean
  onRevealed?: () => void
  calm?: boolean
  /** The period the figures cover when the section opens. */
  period?: PeriodId
  children: React.ReactNode
}) {
  const given = useContext(IdentitySource)
  const data = given?.data ?? own
  const [seen, setSeen] = useState(given?.revealed ?? ownRevealed)
  const [revealing, setRevealing] = useState(false)
  const [replaying, setReplaying] = useState(false)
  const [period, setPeriod] = useState<PeriodId>(startPeriod)
  const paths = useMemo(() => identityPaths(base), [base])

  const assigned = data.status === 'available' && data.assignment ? ARCHETYPES[data.assignment.archetype] : null
  const result = useMemo(() => (assigned ? { archetype: assigned, family: FAMILIES[assigned.family] } : null), [assigned])
  const phase: IdentityPhase = !result ? 'forming' : seen ? 'revealed' : revealing ? 'revealing' : 'ready'

  const reveal = useCallback(() => setRevealing(true), [])
  const finish = useCallback(() => {
    setRevealing(false)
    setSeen(true)
    onRevealed?.()
  }, [onRevealed])
  const replay = useCallback(() => setReplaying(true), [])
  const endReplay = useCallback(() => setReplaying(false), [])

  const value = useMemo<Identity>(
    () => ({
      data,
      paths,
      phase,
      mine: phase === 'revealed' ? result : null,
      awaiting: phase === 'ready' || phase === 'revealing' || replaying ? result : null,
      period,
      setPeriod,
      reveal,
      finish,
      replaying,
      replay,
      endReplay,
      calm,
    }),
    [data, paths, phase, result, period, reveal, finish, replaying, replay, endReplay, calm],
  )
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>
}
