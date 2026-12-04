import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { devGalleryOpen } from '../../lib/server/dev-gallery'
import { TreeGallery } from './Gallery'

export const metadata: Metadata = {
  title: 'Tree of Knowledge (development) · Lyceo',
  robots: { index: false, follow: false },
}

/**
 * The Tree of Knowledge's development gallery, on SYNTHETIC courses only. Decided when the page is asked for, never
 * when the app is built, so a build promoted to production answers 404 here, like the figures gallery.
 */
export default async function Page() {
  await connection()
  if (!devGalleryOpen()) notFound()
  return <TreeGallery />
}
