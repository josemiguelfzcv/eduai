'use client'

import './group.css'
import { notFound, useRouter } from 'next/navigation'
import Script from 'next/script'
import { createElement, useContext, useEffect, useRef, useState } from 'react'
import type { GroupMode } from '../../lib/group-study'
import { showcaseOn } from '../../lib/showcase/mode'
import { AppShell, useRequiredUser } from '../AppShell'
import { PageNote } from '../learn/LearnPage'
import { GroupStudyEnabled } from '../shell/course-navigation'

// Group Study in the application: the gallery of four ways to study together, and a round of each. The rounds are
// the approved demonstration's own (public/widgets/group-study.js): practice with two simulated
// partners. An account is told so above every one of them; in the showcase the strip already says the student and
// everything around her is simulated.

/** The widget's script. It defines two custom elements; this page draws them. */
const WIDGET = '/widgets/group-study.js'

function Round({ mode, student }: { mode: GroupMode | null; /** The student's first name, as a round calls them. */ student: string }) {
  const router = useRouter()
  const host = useRef<HTMLDivElement | null>(null)
  // Known only in the browser: read once the page is there.
  const [simulated, setSimulated] = useState<boolean | null>(null)
  useEffect(() => {
    queueMicrotask(() => setSimulated(showcaseOn()))
  }, [])

  // A link inside a round is one of the application's addresses: it is followed without loading the page again.
  useEffect(() => {
    const here = host.current
    if (!here) return
    const follow = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = e.composedPath().find((el): el is HTMLAnchorElement => el instanceof HTMLAnchorElement)
      const href = link?.getAttribute('href')
      if (!href?.startsWith('/group-study')) return
      e.preventDefault()
      router.push(href)
    }
    here.addEventListener('click', follow)
    return () => here.removeEventListener('click', follow)
  }, [router])

  const element = mode === 'whiteboard-relay' ? 'lyceo-board-relay' : 'lyceo-group-study'
  return (
    <div className="group-study" ref={host}>
      <Script src={WIDGET} strategy="afterInteractive" />
      {simulated === false && (
        <p className="group-preview" role="note">
          <strong>Preview.</strong> {mode ? 'This is a practice round' : 'These are practice rounds'} with two simulated partners, Ana and Luis. Sessions with your classmates are not open yet.
        </p>
      )}
      {/* The widget draws itself when its script has run; `key` gives each way of studying an element of its own. */}
      {createElement(element, { key: mode ?? 'gallery', ...(mode && mode !== 'whiteboard-relay' ? { mode, student } : {}) })}
    </div>
  )
}

/** Group Study's page: the gallery, or one way of studying together. Not found where Group Study is not shown. */
export function GroupStudyPage({ mode = null }: { mode?: GroupMode | null }) {
  const user = useRequiredUser()
  const enabled = useContext(GroupStudyEnabled)
  if (user && !enabled) notFound()
  const name = typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim().split(/\s+/)[0] : ''
  return <AppShell wide>{user ? <Round mode={mode} student={name || 'You'} /> : <PageNote>Opening Group Study</PageNote>}</AppShell>
}
