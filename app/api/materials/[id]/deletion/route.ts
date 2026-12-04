import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, HttpError, requireUser } from '../../../../lib/server/auth'
import { deletionImpact } from '../../../../lib/server/material-delete'

type Context = { params: Promise<{ id: string }> }

/**
 * What deleting a material would take with it (its lesson, its Ask Lyceo messages, and the ideas only it taught), so
 * the student can decide before anything is deleted. Reads only.
 */
export async function GET(req: NextRequest, context: Context) {
  try {
    const { user, db } = await requireUser(req)
    const id = Number((await context.params).id)
    if (!Number.isSafeInteger(id)) throw new HttpError(404, 'That material does not exist.')
    return NextResponse.json(await deletionImpact(db, user.id, id))
  } catch (err) {
    return errorResponse(err, 'Could not check what deleting this would remove.')
  }
}
