import { notFound } from 'next/navigation'
import { ArchetypeDetail } from '@/app/components/identity/Families'
import { IdentityFrame } from '@/app/components/identity/IdentityFrame'
import { ARCHETYPES, FAMILIES, isArchetypeId, isFamilyId } from '@/app/lib/learning-identity/catalog'
import { identityPaths } from '@/app/lib/learning-identity/paths'

export default async function Page({ params }: { params: Promise<{ family: string; archetype: string }> }) {
  const { family, archetype } = await params
  // An archetype is only found under its own family.
  if (!isFamilyId(family) || !isArchetypeId(archetype) || ARCHETYPES[archetype].family !== family) notFound()
  const paths = identityPaths('/learning-identity')
  return (
    <IdentityFrame
      tab="archetype"
      trail={[
        { label: 'My Archetype', href: paths.tab('archetype') },
        { label: 'The Four Families', href: paths.families },
        { label: FAMILIES[family].name, href: paths.family(family) },
        { label: ARCHETYPES[archetype].name },
      ]}
    >
      <ArchetypeDetail archetype={archetype} />
    </IdentityFrame>
  )
}
