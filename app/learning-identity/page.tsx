import { IdentityFrame } from '@/app/components/identity/IdentityFrame'
import { Overview } from '@/app/components/identity/Overview'

export default function Page() {
  return (
    <IdentityFrame tab="overview">
      <Overview />
    </IdentityFrame>
  )
}
