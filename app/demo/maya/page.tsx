import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SHOWCASE_OFFERED } from '../../lib/showcase/mode'
import { EnterShowcase } from './EnterShowcase'

export const metadata: Metadata = {
  title: 'Maya Rivera · a simulated student · Lyceo',
  robots: { index: false, follow: false },
}

/**
 * The way into the showcase: Lyceo's own pages for a simulated student with five courses, with no account and no
 * request to Lyceo's servers. It exists where the build offers it (lib/showcase/mode.ts): on a developer's machine.
 * In a production build this page answers 404.
 */
export default function Page() {
  if (!SHOWCASE_OFFERED) notFound()
  return <EnterShowcase />
}
