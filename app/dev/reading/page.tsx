import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { devGalleryOpen } from '../../lib/server/dev-gallery'
import { ReadingGallery } from './Gallery'

export const metadata: Metadata = {
  title: 'Reading styles (development) · Lyceo',
  robots: { index: false, follow: false },
}

/**
 * The development gallery of reading styles: three hand-written lessons, as lessons look today and in three other
 * ways. Like the figures gallery it is decided when the page is asked for, never when the app is built, so in
 * production it answers 404, like any page that doesn't exist.
 */
export default async function Page() {
  await connection()
  if (!devGalleryOpen()) notFound()
  return <ReadingGallery />
}
