'use client'

import { useParams, useRouter } from 'next/navigation'
import { useMemo } from 'react'
import { KnowledgeMapList } from '../../../components/knowledge/KnowledgeMapList'
import { TreeOfKnowledge, type TreeActions } from '../../../components/knowledge/TreeOfKnowledge'
import { PageNote } from '../../../components/learn/LearnPage'
import { useAcademy, useCourseWorkspace } from '../../../components/shell/academy'
import { lectureHref } from '../../../components/shell/Sidebar'
import { startQuickCheck, useFeatures } from '../../../components/study/client'
import { browserStore, snapshotKey } from '../../../lib/knowledge-tree/snapshot'

/**
 * The course's Knowledge Map. Where LYCEO_KNOWLEDGE_TREE is on, it opens as the Tree of Knowledge (with the list a
 * click away); everywhere else it is the list it has always been.
 */
export default function KnowledgeMapPage() {
  const features = useFeatures()
  if (features?.knowledgeTree) return <TreeOfKnowledgePage />
  return <KnowledgeMapList />
}

function TreeOfKnowledgePage() {
  const courseId = Number(useParams<{ id: string }>().id)
  const router = useRouter()
  const workspace = useCourseWorkspace()
  const user = useAcademy()?.user ?? null
  const lectures = workspace?.detail?.lectures
  const memory = useMemo(() => (user ? { store: browserStore(), key: snapshotKey(user.id, courseId) } : null), [user, courseId])
  const actions = useMemo<TreeActions>(
    () => ({
      openLecture: (id) => {
        const m = lectures?.find((l) => l.id === id)
        router.push(m ? lectureHref(courseId, m) : `/courses/${courseId}/lectures/${id}`)
      },
      quickCheck: async (o) => {
        router.push(`/sessions/${await startQuickCheck({ courseId, ...o })}`)
      },
      addMaterialHref: `/courses/${courseId}/materials`,
    }),
    [lectures, router, courseId],
  )
  if (!workspace) return <PageNote>This part of Lyceo isn’t available here yet.</PageNote>
  return (
    <TreeOfKnowledge
      key={courseId}
      detail={workspace.detail}
      problem={workspace.problem}
      onRetry={workspace.reload}
      actions={actions}
      memory={memory}
    />
  )
}
