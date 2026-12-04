import { notFound } from 'next/navigation'
import { FamilyDetail } from '@/app/components/identity/Families'
import { IdentityFrame } from '@/app/components/identity/IdentityFrame'
import { FAMILIES, isFamilyId } from '@/app/lib/learning-identity/catalog'
import { identityPaths } from '@/app/lib/learning-identity/paths'

export default async function Page({ params }: { params: Promise<{ family: string }> }) {
  const { family } = await params
  if (!isFamilyId(family)) notFound()
  const paths = identityPaths('/learning-identity')
  return (
    <IdentityFrame tab="archetype" trail={[{ label: 'My Archetype', href: paths.tab('archetype') }, { label: 'The Four Families', href: paths.families }, { label: FAMILIES[family].name }]}>
      <FamilyDetail family={family} />
    </IdentityFrame>
  )
}
