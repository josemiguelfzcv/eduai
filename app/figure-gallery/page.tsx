import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { FigureLibrary } from '../components/figures/FigureLibrary'
import { devGalleryOpen } from '../lib/server/dev-gallery'

export const metadata: Metadata = {
  title: '3D figure gallery · Lyceo',
  robots: { index: false, follow: false },
}

/**
 * Every figure a lesson can show by name, to open and use: the labs, and the 3D catalog by subject. It opens where
 * the development galleries do (a developer's machine, a preview) and answers 404 in production, decided when the
 * page is asked for.
 */
export default async function Page() {
  await connection()
  if (!devGalleryOpen()) notFound()
  return <FigureLibrary />
}
