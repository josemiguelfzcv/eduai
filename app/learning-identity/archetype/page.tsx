import { IdentityFrame } from '@/app/components/identity/IdentityFrame'
import { MyArchetype } from '@/app/components/identity/MyArchetype'

export default function Page() {
  return (
    <IdentityFrame tab="archetype">
      <MyArchetype />
    </IdentityFrame>
  )
}
