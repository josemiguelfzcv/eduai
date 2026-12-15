'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AppShell, LoadingNote, useRequiredUser } from '../../components/AppShell'
import { DeleteLecture } from '../../components/learn/DeleteLecture'
import { useAcademy } from '../../components/shell/academy'
import { startQuickCheck } from '../../components/study/client'
import { materialTypes } from '../../lib/material-types'
import type { SavedMaterial } from '../../lib/views'
import { apiFetch, getJSON, postJSON, supabase } from '../../lib/supabase'

export default function MaterialPage() {
  const id = Number(useParams<{ id: string }>().id)
  return <SavedFile key={id} id={id} />
}

function SavedFile({ id }: { id: number }) {
  const user = useRequiredUser()
  const router = useRouter()
  const academy = useAcademy()
  const [material, setMaterial] = useState<SavedMaterial | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'practice' | 'download' | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!user) return
    let active = true
    getJSON<SavedMaterial>(`/api/materials/${id}?summary=1`).then(
      (m) => {
        if (active) setMaterial(m)
      },
      (e: Error) => {
        if (active) setError(e.message)
      },
    )
    return () => {
      active = false
    }
  }, [id, user])

  const practice = async () => {
    if (!material?.courseId || busy) return
    setBusy('practice')
    setError('')
    try {
      if (material.status === 'extracted') {
        await postJSON(`/api/materials/${id}/map`, {})
        setMaterial({ ...material, status: 'mapped' })
      }
      const sessionId = await startQuickCheck({ courseId: material.courseId, materialId: id })
      router.push(`/sessions/${sessionId}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the Quick Check.')
      setBusy(null)
    }
  }

  const download = async () => {
    if (!material || busy) return
    setBusy('download')
    setError('')
    try {
      const { data } = await supabase.auth.getSession()
      const session = data.session
      if (!session) throw new Error('Sign in to download your PDF.')
      const response = await apiFetch(`/api/materials/${id}/file`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Could not download the PDF.')
      const url = URL.createObjectURL(await response.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = material.title.replace(/\.pdf$/i, '') + '.pdf'
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not download the PDF.')
    } finally {
      setBusy(null)
    }
  }

  const courseId = material?.courseId
  const group = material?.role === 'lecture' ? 'lectures' : material?.role === 'assignment' ? 'assignments' : 'materials'
  const back = courseId ? `/courses/${courseId}${academy ? '/' + group : ''}` : '/dashboard'
  const ready = material?.status === 'mapped' || material?.status === 'extracted'
  const metadata = material && [
    material.courseName,
    materialTypes[material.role].label,
    material.kind.toUpperCase(),
    material.pageCount ? `${material.pageCount} ${material.pageCount === 1 ? 'page' : 'pages'}` : null,
  ].filter(Boolean).join(' · ')

  const leaveAfterDelete = async () => {
    if (courseId) await academy?.loadCourse(courseId, true)
    router.replace(back)
  }

  return (
    <AppShell>
      {material ? (
        <div className="max-w-2xl">
          <p className="text-sm text-ink-soft">{metadata}</p>
          <h1 className="mt-2 text-[clamp(1.9rem,3.6vw,2.6rem)]">{material.title}</h1>
          {material.status === 'failed' ? (
            <p role="alert" className="mt-5 text-terracotta">{material.failure ?? 'Lyceo couldn’t read this file.'}</p>
          ) : material.status === 'pending' ? (
            <p className="mt-5 text-ink-soft">This upload hasn’t finished.</p>
          ) : (
            <p className="mt-3 text-ink-soft">{courseId ? 'Saved to your course.' : 'Saved to My Academy.'}</p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {material.hasOriginalPdf && (
              <button type="button" className="btn btn-primary" disabled={!!busy} onClick={download}>
                {busy === 'download' ? 'Downloading…' : 'Download PDF'}
              </button>
            )}
            {ready && courseId && (
              <>
                <Link className="btn btn-quiet" href={`/courses/${courseId}/${group === 'assignments' ? 'assignments' : 'lectures'}/${id}`}>
                  {material.hasLesson ? 'Open lesson' : 'Create lesson'}
                </Link>
                <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={practice}>
                  {busy === 'practice' ? 'Preparing questions…' : 'Quick Check'}
                </button>
              </>
            )}
            {(material.status === 'failed' || material.status === 'pending') && (
              <Link className="btn btn-quiet" href={`/materials/new${courseId ? '?course=' + courseId : ''}`}>Upload a file</Link>
            )}
          </div>
          <div className="mt-10 flex flex-wrap items-baseline gap-5 text-sm">
            <Link className="text-ink-soft underline" href={back}>{courseId ? 'Back to course' : 'My Academy'}</Link>
            {!deleting && <button type="button" className="text-ink-soft underline" onClick={() => setDeleting(true)}>Delete material</button>}
          </div>
          {deleting && (
            <div className="mt-4">
              <DeleteLecture
                materialId={id}
                noun="material"
                onCancel={() => setDeleting(false)}
                onDeleted={leaveAfterDelete}
              />
            </div>
          )}
        </div>
      ) : !error ? <LoadingNote>Opening the material</LoadingNote> : null}
      {error && <p role="alert" className="mt-4 text-terracotta">{error}</p>}
    </AppShell>
  )
}
