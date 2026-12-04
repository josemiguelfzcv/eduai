'use client'

import { SidebarFoot } from '../shell/Sidebar'
import { SIDEBAR_TEMPLE } from './art'

// What Learning Identity asks of the app's shell. The shell is shared and stays whole: its sidebar, its courses, its
// search, notifications and account. The section's approved designs add one thing to it, the temple at the foot of
// the sidebar, so whatever mounts the section wraps the shell in this.

export function IdentityShellArt({ children }: { children: React.ReactNode }) {
  return <SidebarFoot value={SIDEBAR_TEMPLE}>{children}</SidebarFoot>
}
