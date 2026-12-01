import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { devGalleryOpen } from '../../lib/server/dev-gallery'
import { ReadingGallery } from './Gallery'

export const metadata: Metadata = {
  title: 'Learning Workspace preview (development) · Lyceo',
  robots: { index: false, follow: false },
}

/**
 * The development preview of the Learning Workspace: lessons written by hand, drawn by the page a lecture's lesson
 * is read on. Like the figures gallery it is decided when the page is asked for, never when the app is built, so in
 * production it answers 404, like any page that doesn't exist.
 */
export default async function Page() {
  await connection()
  if (!devGalleryOpen()) notFound()
  return <ReadingGallery />
}
