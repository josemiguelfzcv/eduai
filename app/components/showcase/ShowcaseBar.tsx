'use client'

import './showcase.css'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { IdentityData } from '../../lib/learning-identity/types'
import { openShowcase } from '../../lib/showcase/client'
import { leaveShowcase, SHOWCASE_PREFIX, SHOWCASE_USER } from '../../lib/showcase/mode'
import { IdentitySource } from '../identity/IdentityProvider'

// The strip over every page of the showcase. It is what keeps a made-up student from passing for an account: her
// name, that she is simulated, and the two ways out (start her over, or leave).

/**
 * Forgets what the visitor did as Maya, in this tab and on this device: what the showcase itself keeps (every key of
 * its own starts with the same words), and what the application's pages remember for the student who is signed in,
 * which here is her (those keys carry her id). Nothing else in the browser is touched.
 */
export function resetShowcase() {
  try {
    for (const storage of [window.sessionStorage, window.localStorage])
      for (const key of Object.keys(storage)) if (key.startsWith(SHOWCASE_PREFIX) || key.includes(`.${SHOWCASE_USER.id}.`)) storage.removeItem(key)
  } catch {}
}

export function ShowcaseBar() {
  const [confirming, setConfirming] = useState(false)
  const today = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date())
  return (
    <div className="demo-bar" role="region" aria-label="Demonstration">
      <span>
        <strong>Maya Rivera</strong>
        <span className="demo-divider">/</span>
        Simulated student
        <span className="demo-divider">·</span>
        <Link href="/figure-gallery">3D figure gallery</Link>
        {/* The professor's side of a class activity, and the student's: a demonstration of its own, on its own page. */}
        <span className="demo-divider">·</span>
        <a href="/professors/classroom?view=plan&from=academy">Lyceo Professors</a>
        <span className="demo-divider">·</span>
        <a href="/professors/classroom?view=student&from=academy">Class activities</a>
      </span>
      <span>
        {today}
        <span className="demo-divider">·</span>
        {confirming ? (
          <>
            <button
              type="button"
              onClick={() => {
                // The application is loaded again: the showcase is built once, when it starts.
                resetShowcase()
                window.location.replace('/dashboard')
              }}
            >
              Confirm reset
            </button>
            <span className="demo-divider" aria-hidden="true" />
            <button type="button" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)}>
            Reset demo
          </button>
        )}
        <span className="demo-divider">·</span>
        <button
          type="button"
          onClick={() => {
            leaveShowcase()
            window.location.replace('/')
          }}
        >
          Leave demo
        </button>
      </span>
    </div>
  )
}

/** Pages that only an account can use: adding material sends a file to Lyceo, and the showcase sends nothing. */
const OUTSIDE = ['/materials/new', '/upload']

/** The showcase around the application: the strip, and a plain page in place of the ones Maya's account cannot use. */
export function ShowcaseFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="showcase-frame">
      <ShowcaseBar />
      {children}
    </div>
  )
}

/**
 * A page of the application, or the plain page that stands in for one Maya's account cannot use. The Learning
 * Identity section is given her identity: illustrative, marked as a demonstration on its own pages, and shown as it
 * looks once a result has been seen. It is read again each time the section is opened, so practice done in the
 * demo is in its figures.
 */
export function ShowcasePage({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? '/'
  const inIdentity = path === '/learning-identity' || path.startsWith('/learning-identity/')
  const [identity, setIdentity] = useState<IdentityData | null>(null)
  useEffect(() => {
    if (!inIdentity) return
    let active = true
    void openShowcase().then((showcase) => {
      if (active) setIdentity(showcase.identity())
    })
    return () => {
      active = false
    }
  }, [inIdentity])
  if (isOutsideShowcase(path)) return <OutsideShowcase />
  if (!inIdentity) return <>{children}</>
  // Nothing of the section is drawn before her identity is there: it never shows as an account with no result.
  if (!identity) return null
  return <IdentitySource.Provider value={{ data: identity, revealed: true }}>{children}</IdentitySource.Provider>
}

/** In place of a page the showcase cannot offer. */
export function OutsideShowcase() {
  return (
    <div className="showcase-outside">
      <h1>This is outside Maya’s demonstration</h1>
      <p>Adding slides or notes sends a file to Lyceo, and nothing leaves this browser while the demonstration is on. Her five courses, their lectures, practice, notes and progress are all here to explore.</p>
      <Link className="btn btn-primary no-underline" href="/dashboard">
        Back to My Academy
      </Link>
    </div>
  )
}

export const isOutsideShowcase = (path: string) => OUTSIDE.some((p) => path === p || path.startsWith(`${p}/`))
