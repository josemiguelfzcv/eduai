'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { enterShowcase } from '../../lib/showcase/mode'

/** Turns the showcase on for this tab and opens My Academy as the simulated student. */
export function EnterShowcase() {
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    // The whole application is loaded again: it decides whose pages it shows when it starts.
    if (enterShowcase()) window.location.replace('/dashboard')
    else queueMicrotask(() => setRefused(true))
  }, [])
  return (
    <main className="mx-auto max-w-xl px-6 pt-[18vh] text-ink">
      <h1 className="text-[2rem]">Maya Rivera · a simulated student</h1>
      {refused ? (
        <p className="mt-4 text-ink-soft">
          This browser will not let the demonstration keep its place (its storage is off). <Link href="/">Back to Lyceo</Link>
        </p>
      ) : (
        <p className="mt-4 text-ink-soft">Opening her academy…</p>
      )}
    </main>
  )
}
