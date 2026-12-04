// Where each Learning Identity page lives, under whatever address the section is mounted at. The four tabs are the
// section's own places; families and archetypes are reached from My Archetype and sit under it, so the tab stays lit
// while they are open.

import type { ArchetypeId, FamilyId } from './catalog'
import { ARCHETYPES } from './catalog'

export type TabId = 'overview' | 'archetype' | 'performance' | 'insights'

export const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'archetype', label: 'My Archetype' },
  { id: 'performance', label: 'Performance' },
  { id: 'insights', label: 'Learning Insights' },
]

export type IdentityPaths = ReturnType<typeof identityPaths>

export function identityPaths(base: string) {
  const root = base.replace(/\/+$/, '')
  const tab = (id: TabId) => (id === 'overview' ? root || '/' : `${root}/${id}`)
  const families = `${root}/archetype/families`
  const family = (id: FamilyId) => `${families}/${id}`
  return {
    root: root || '/',
    tab,
    families,
    family,
    /** An archetype, under its own family. */
    archetype: (id: ArchetypeId) => `${family(ARCHETYPES[id].family)}/${id}`,
  }
}
