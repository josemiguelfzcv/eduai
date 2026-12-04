import type { Metadata } from 'next'
import { LearningIdentity } from './LearningIdentity'

export const metadata: Metadata = {
  title: 'Learning Identity · Lyceo',
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <LearningIdentity>{children}</LearningIdentity>
}
