import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { ArchetypeDetail } from '../../../../../../components/identity/Families'
import { IdentityFrame } from '../../../../../../components/identity/IdentityFrame'
import { ARCHETYPES, FAMILIES, isArchetypeId, isFamilyId } from '../../../../../../lib/learning-identity/catalog'
import { identityPaths } from '../../../../../../lib/learning-identity/paths'
import { devGalleryOpen } from '../../../../../../lib/server/dev-gallery'
import { IDENTITY_DEMO_BASE, IDENTITY_DEMO_TITLE } from '../../../../base'

// A page of the Learning Identity demonstration (see layout.tsx). Decided when it is asked for, never when the app is
// built, so a build promoted to production answers 404 here, like the other development galleries.

export const metadata: Metadata = {
  title: IDENTITY_DEMO_TITLE,
  robots: { index: false, follow: false },
}

export default async function Page({ params }: { params: Promise<{ family: string; archetype: string }> }) {
  await connection()
  if (!devGalleryOpen()) notFound()
  const { family, archetype } = await params
  // An archetype is only found under its own family.
  if (!isFamilyId(family) || !isArchetypeId(archetype) || ARCHETYPES[archetype].family !== family) notFound()
  const paths = identityPaths(IDENTITY_DEMO_BASE)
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
