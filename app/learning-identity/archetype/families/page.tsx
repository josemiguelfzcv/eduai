import { FamiliesGallery } from '@/app/components/identity/Families'
import { IdentityFrame } from '@/app/components/identity/IdentityFrame'
import { identityPaths } from '@/app/lib/learning-identity/paths'

export default function Page() {
  const paths = identityPaths('/learning-identity')
  return (
    <IdentityFrame tab="archetype" trail={[{ label: 'My Archetype', href: paths.tab('archetype') }, { label: 'The Four Families' }]}>
      <FamiliesGallery />
    </IdentityFrame>
  )
}
