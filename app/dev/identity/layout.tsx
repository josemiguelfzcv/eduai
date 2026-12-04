import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { devGalleryOpen } from '../../lib/server/dev-gallery'
import { IDENTITY_DEMO_BASE, IDENTITY_DEMO_TITLE } from './base'
import { IdentityDemo } from './Demo'

export const metadata: Metadata = {
  title: IDENTITY_DEMO_TITLE,
  robots: { index: false, follow: false },
}

/**
 * The Learning Identity section, shown inside the app's own shell on a SYNTHETIC student. A demonstration of the
 * interface: nothing classifies anyone, no account is read and nothing is written. It opens where the development
 * galleries open (a developer's machine, a preview) and never in production, whatever the Tree of Knowledge's flags
 * say; each page under it decides the same for itself.
 */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await connection()
  if (!devGalleryOpen()) notFound()
  return <IdentityDemo base={IDENTITY_DEMO_BASE}>{children}</IdentityDemo>
}
