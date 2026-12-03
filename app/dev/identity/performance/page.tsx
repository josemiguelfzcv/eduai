import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { IdentityFrame } from '../../../components/identity/IdentityFrame'
import { Performance } from '../../../components/identity/Performance'
import { devGalleryOpen } from '../../../lib/server/dev-gallery'
import { IDENTITY_DEMO_TITLE } from '../base'

// A page of the Learning Identity demonstration (see layout.tsx). Decided when it is asked for, never when the app is
// built, so a build promoted to production answers 404 here, like the other development galleries.

export const metadata: Metadata = {
  title: IDENTITY_DEMO_TITLE,
  robots: { index: false, follow: false },
}

export default async function Page() {
  await connection()
  if (!devGalleryOpen()) notFound()
  return (
    <IdentityFrame tab="performance">
      <Performance />
    </IdentityFrame>
  )
}
