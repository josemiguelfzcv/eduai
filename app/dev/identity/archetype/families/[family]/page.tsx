import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { FamilyDetail } from '../../../../../components/identity/Families'
import { IdentityFrame } from '../../../../../components/identity/IdentityFrame'
import { FAMILIES, isFamilyId } from '../../../../../lib/learning-identity/catalog'
import { identityPaths } from '../../../../../lib/learning-identity/paths'
import { devGalleryOpen } from '../../../../../lib/server/dev-gallery'
import { IDENTITY_DEMO_BASE, IDENTITY_DEMO_TITLE } from '../../../base'

// A page of the Learning Identity demonstration (see layout.tsx). Decided when it is asked for, never when the app is
// built, so a build promoted to production answers 404 here, like the other development galleries.

export const metadata: Metadata = {
  title: IDENTITY_DEMO_TITLE,
  robots: { index: false, follow: false },
}

export default async function Page({ params }: { params: Promise<{ family: string }> }) {
  await connection()
  if (!devGalleryOpen()) notFound()
  const { family } = await params
  if (!isFamilyId(family)) notFound()
  const paths = identityPaths(IDENTITY_DEMO_BASE)
  return (
    <IdentityFrame tab="archetype" trail={[{ label: 'My Archetype', href: paths.tab('archetype') }, { label: 'The Four Families', href: paths.families }, { label: FAMILIES[family].name }]}>
      <FamilyDetail family={family} />
    </IdentityFrame>
  )
}
