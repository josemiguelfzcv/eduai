'use client'

import dynamic from 'next/dynamic'
import { useParams, useRouter } from 'next/navigation'
import { useMemo } from 'react'
import { ExamSkillTree } from '../../../components/exams/ExamSkillTree'
import { KnowledgeMapList } from '../../../components/knowledge/KnowledgeMapList'
import { TreeOfKnowledge, type TreeActions } from '../../../components/knowledge/TreeOfKnowledge'
import { PageNote } from '../../../components/learn/LearnPage'
import { useAcademy, useCourseWorkspace } from '../../../components/shell/academy'
import { lectureHref } from '../../../components/shell/Sidebar'
import { startQuickCheck, useFeatures } from '../../../components/study/client'
import { browserStore, snapshotKey } from '../../../lib/knowledge-tree/snapshot'

// The tree on the approved pictures (the cinematic scene). Fetched only where LYCEO_TREE_CINEMATIC is on: a
// deployment without that flag sends none of it to this page, and shows the painted tree exactly as before.
const CinematicScene = dynamic(() => import('../../../components/knowledge/plate/PlateScene').then((m) => m.PlateScene), { ssr: false })
const CinematicBackdrop = dynamic(() => import('../../../components/knowledge/plate/PlateScene').then((m) => m.PlateBackdrop), { ssr: false })

/**
 * The course's Knowledge Tree (the Knowledge Map, as it was called; /knowledge-map still leads here). Where
 * LYCEO_KNOWLEDGE_TREE is on, it opens as the tree (with the list a click away); everywhere else it is the list it
 * has always been, under the same name. LYCEO_TREE_CINEMATIC then decides how that tree is drawn: on the approved
 * pictures, or painted. What it shows is the same either way: the course as the records hold it, by lecture.
 */
export default function KnowledgeTreePage() {
  return <><CourseTree /><ExamSkillTree /></>
}

function CourseTree() {
  const features = useFeatures()
  if (features?.knowledgeTree) return <TreeOfKnowledgePage cinematic={!!features.knowledgeTreeCinematic} />
  return <KnowledgeMapList />
}

function TreeOfKnowledgePage({ cinematic }: { cinematic: boolean }) {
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
      {...(cinematic
        ? { Scene: CinematicScene, backdrop: <CinematicBackdrop />, lede: 'Every lecture takes a limb of the tree. Every skill your answers confirm turns to gold.' }
        : {})}
    />
  )
}
