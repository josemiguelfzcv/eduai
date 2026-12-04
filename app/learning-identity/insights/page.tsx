import { IdentityFrame } from '@/app/components/identity/IdentityFrame'
import { Insights } from '@/app/components/identity/Insights'

export default function Page() {
  return (
    <IdentityFrame tab="insights">
      <Insights />
    </IdentityFrame>
  )
}
