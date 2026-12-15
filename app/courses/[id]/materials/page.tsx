'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { AddLink, LearnPage, PageNote, Paper } from '../../../components/learn/LearnPage'
import { MaterialRows } from '../../../components/learn/MaterialRows'
import { useCourseWorkspace } from '../../../components/shell/academy'
import { materialGroups, materialTypes } from '../../../lib/material-types'

/** Everything the student added to the course, by kind, with what Lyceo found in each. */
export default function MaterialsPage() {
  const courseId = Number(useParams<{ id: string }>().id)
  const workspace = useCourseWorkspace()
  const detail = workspace?.detail ?? null
  if (!workspace) return <PageNote>This part of Lyceo isn’t available here yet.</PageNote>
  const all = detail?.lectures ?? []
  const waiting = (detail?.materials ?? []).filter((m) => m.status === 'pending' || m.status === 'failed')

  return (
    <LearnPage
      detail={detail}
      title="Materials"
      description="Files saved to this course, grouped by type."
      actions={<AddLink href={`/materials/new?course=${courseId}`}>Add material</AddLink>}
    >
      {!detail ? (
        <Paper>
          <p className="text-ink-soft">Opening the course</p>
        </Paper>
      ) : (
        <>
          {materialGroups.map((group) => {
            const items = all.filter((m) => materialTypes[m.role].group === group)
            if (!items.length && group !== 'Lectures') return null
            return (
              <Paper key={group} title={group}>
                <MaterialRows
                  items={items}
                  courseId={courseId}
                  numbered={group === 'Lectures'}
                  order={all.map((m) => m.id)}
                  onChanged={workspace.reload}
                  empty="No lectures yet."
                />
              </Paper>
            )
          })}
          {waiting.length > 0 && (
            <Paper title="Not ready">
              <ul className="divide-y divide-[#efe5d5]">
                {waiting.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                    <Link href={`/materials/${m.id}`} className="font-display text-[1.05rem] text-[#1d1c19]">
                      {m.title}
                    </Link>
                    <span className="text-[0.84rem] text-ink-soft">
                      {m.status === 'failed' ? (m.failure ?? 'Couldn’t be read') : 'Still uploading'}
                    </span>
                  </li>
                ))}
              </ul>
            </Paper>
          )}
        </>
      )}
    </LearnPage>
  )
}
