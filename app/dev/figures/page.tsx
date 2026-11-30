import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { devGalleryOpen } from '../../lib/server/dev-gallery'
import { FigureGallery } from './Gallery'

export const metadata: Metadata = {
  title: 'Figures (development) · Lyceo',
  robots: { index: false, follow: false },
}

/**
 * The development gallery of figures. It is decided when the page is asked for, never when the app is built, so a
 * build that is later promoted to production closes it: there it answers 404, like any page that doesn't exist.
 */
export default async function Page() {
  await connection()
  if (!devGalleryOpen()) notFound()
  return <FigureGallery />
}
