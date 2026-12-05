import type { Metadata } from 'next'
import { GroupStudyPage } from '../components/group/GroupStudy'

export const metadata: Metadata = { title: 'Group Study · Lyceo', robots: { index: false, follow: false } }

export default function Page() {
  return <GroupStudyPage />
}
