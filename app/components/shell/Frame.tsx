'use client'

import { usePathname } from 'next/navigation'
import type { FeaturesAnswer } from '../../lib/features'
import { useFeatures } from '../study/client'
import { IdentityShellArt } from '../identity/IdentityShell'
import { AcademyProvider } from './academy'
import { AcademyShell } from './Shell'
import { CourseTreeEnabled } from './course-navigation'
import { SignedOut } from './SignedOut'

// Every page inside Lyceo opens in the shell, where the learning environment is on (the redesign environment).
// Elsewhere (production) pages render exactly as before, and the public pages (the landing, the demo, privacy)
// never use it.

const INSIDE = ['/dashboard', '/courses', '/study-plan', '/progress', '/lyceum', '/materials', '/sessions', '/profile', '/learning-identity']

export const isInside = (path: string) => INSIDE.some((p) => path === p || path.startsWith(`${p}/`))

export function AppFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? '/'
  if (!isInside(path)) return <>{children}</>
  const frame = <InsideFrame>{children}</InsideFrame>
  return path.startsWith('/learning-identity') ? <IdentityShellArt>{frame}</IdentityShellArt> : frame
}

function InsideFrame({ children }: { children: React.ReactNode }) {
  return <Inside features={useFeatures()}>{children}</Inside>
}

/** What a page inside Lyceo opens in, once it is known which parts of Lyceo run here. Nothing until then. */
export function Inside({ features, children }: { features: FeaturesAnswer | null; children: React.ReactNode }) {
  if (!features) return null
  // The server refuses the session this device holds. No page in here can load, in either look: one page says so.
  if (features.signedOut) return <SignedOut />
  if (!features.learningLoop) return <>{children}</>
  return (
    <AcademyProvider>
      <CourseTreeEnabled.Provider value={!!features.knowledgeTree}>
        <AcademyShell>{children}</AcademyShell>
      </CourseTreeEnabled.Provider>
    </AcademyProvider>
  )
}
