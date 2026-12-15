import { NextRequest } from 'next/server'
import { errorResponse, HttpError, requireUser } from '../../../../lib/server/auth'
import { requireLearningLoop } from '../../../../lib/server/learning-data'
import { getMaterial } from '../../../../lib/server/material-map'
import { materialKey, materialStore } from '../../../../lib/server/materials'

/** Download the accepted original through the student's authenticated session. */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { user, db } = await requireUser(req)
    requireLearningLoop(user)
    const id = Number((await context.params).id)
    if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(404, 'That file does not exist.')
    const m = await getMaterial(db, id, user.id)
    const key = materialKey(user.id, id)
    if (m.kind !== 'pdf' || m.storage_key !== key) throw new HttpError(404, 'That file is unavailable.')
    const store = materialStore()
    if (!store) throw new HttpError(503, 'Private storage is unavailable.')
    return new Response(await store.stream(key), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (err) {
    return errorResponse(err, 'Could not download this file.')
  }
}
