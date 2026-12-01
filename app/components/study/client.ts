'use client'

import { useEffect, useState } from 'react'
import { clockBody } from '../../lib/clock'
import { askFeatures, type Features, type FeaturesAnswer } from '../../lib/features'
import { getJSON, postJSON, supabase } from '../../lib/supabase'

/** Starts a Quick Check (or a Guided Review) and returns its id. Writing it takes 15 to 40 seconds. */
export async function startQuickCheck(opts: {
  courseId: number
  skillIds?: number[]
  materialId?: number
  mode?: 'quick_check' | 'guided_review'
}) {
  const { sessionId } = await postJSON<{ sessionId: number }>('/api/sessions', { ...opts, ...clockBody() })
  return sessionId
}

let features: Promise<FeaturesAnswer> | null = null
// Once known, pages opened later in the visit read it straight away.
let known: Features | null = null

/**
 * Which parts of Lyceo this deployment runs. Null until known. When the server refuses the session this device holds,
 * the answer says so (`signedOut`) rather than passing for a deployment without the learning environment.
 */
export function useFeatures() {
  const [value, setValue] = useState<FeaturesAnswer | null>(known)
  useEffect(() => {
    let active = true
    if (!features)
      features = askFeatures({
        ask: () => getJSON<Features>('/api/features'),
        holdsSession: async () => !!(await supabase.auth.getSession()).data.session,
        wait: (ms) => new Promise((done) => setTimeout(done, ms)),
      }).then(({ answer, settled }) => {
        // Only what the server answered is kept for the visit: anything else is asked for again.
        if (settled) known = answer
        else features = null
        return answer
      })
    features.then((f) => active && setValue(f))
    return () => {
      active = false
    }
  }, [])
  return value
}
