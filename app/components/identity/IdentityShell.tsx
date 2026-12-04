'use client'

import { SidebarFoot } from '../shell/Sidebar'
import { SIDEBAR_TEMPLE } from './art'

// The development gallery reproduces the sidebar artwork from the original mockup.

export function IdentityShellArt({ children }: { children: React.ReactNode }) {
  return <SidebarFoot value={SIDEBAR_TEMPLE}>{children}</SidebarFoot>
}
