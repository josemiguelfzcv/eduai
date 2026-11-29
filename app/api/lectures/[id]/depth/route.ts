import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, requireUser } from '../../../../lib/server/auth'
import { requireLearningLoop } from '../../../../lib/server/learning-data'
import { lectureId, setDepth } from '../../../../lib/server/lessons'

type Context = { params: Promise<{ id: string }> }

/**
 * Sets the lecture's technical depth: low, medium or high (anything else is refused). It applies to the sections not
 * written yet and becomes the student's default for new lectures. Nothing is written or rewritten here.
 */
export async function PUT(req: NextRequest, context: Context) {
  try {
    const { user, db } = await requireUser(req)
    requireLearningLoop(user)
    const id = lectureId((await context.params).id)
    const body = await req.json().catch(() => ({}))
    return NextResponse.json({ depth: await setDepth(db, user.id, id, body?.depth) })
  } catch (err) {
    return errorResponse(err, 'Could not save the technical depth. Try again.')
  }
}
