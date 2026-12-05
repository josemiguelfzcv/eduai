import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { GroupStudyPage } from '../../components/group/GroupStudy'
import { GROUP_MODES, isGroupMode } from '../../lib/group-study'

export async function generateMetadata({ params }: { params: Promise<{ mode: string }> }): Promise<Metadata> {
  const { mode } = await params
  return { title: `${isGroupMode(mode) ? GROUP_MODES[mode] : 'Group Study'} · Lyceo`, robots: { index: false, follow: false } }
}

export default async function Page({ params }: { params: Promise<{ mode: string }> }) {
  const { mode } = await params
  if (!isGroupMode(mode)) notFound()
  return <GroupStudyPage mode={mode} />
}
