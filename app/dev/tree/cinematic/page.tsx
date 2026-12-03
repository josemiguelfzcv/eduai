import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { devGalleryOpen } from '../../../lib/server/dev-gallery'
import { CinematicGallery } from './Gallery'

export const metadata: Metadata = {
  title: 'Tree of Knowledge on the approved picture (development) · Lyceo',
  robots: { index: false, follow: false },
}

/**
 * A development prototype: the Tree of Knowledge on the approved picture of the Lyceum olive, inside the app's own
 * shell, on SYNTHETIC courses only. Decided when the page is asked for, never when the app is built, so a build
 * promoted to production answers 404 here, like the other galleries.
 */
export default async function Page() {
  await connection()
  if (!devGalleryOpen()) notFound()
  return <CinematicGallery />
}
