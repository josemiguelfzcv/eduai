import { IdentityFrame } from '@/app/components/identity/IdentityFrame'
import { Performance } from '@/app/components/identity/Performance'

export default function Page() {
  return (
    <IdentityFrame tab="performance">
      <Performance />
    </IdentityFrame>
  )
}
