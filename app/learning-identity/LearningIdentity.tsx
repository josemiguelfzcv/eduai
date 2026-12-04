'use client'

import { AppShell, useRequiredUser } from '../components/AppShell'
import { IdentityProvider } from '../components/identity/IdentityProvider'
import { useShell } from '../components/shell/Shell'
import type { IdentityData } from '../lib/learning-identity/types'

// The catalogue is available before an assignment exists. Personal evidence is supplied only by an identity source.
const unassigned: IdentityData = {
  mode: 'live', status: 'forming', assignment: null, activity: null,
  patterns: [], strengths: [], growth: [], insights: [], evolution: [], circle: [],
}

export function LearningIdentity({ children }: { children: React.ReactNode }) {
  const user = useRequiredUser()
  const shell = useShell()
  if (!user) return null
  return (
    <IdentityProvider key={user.id} base="/learning-identity" data={unassigned}>
      {shell ? children : <AppShell wide><div className="pt-14">{children}</div></AppShell>}
    </IdentityProvider>
  )
}
