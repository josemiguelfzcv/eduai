import { NextRequest, NextResponse } from 'next/server'
import { isMaterialRole, type MaterialRole } from '../../../lib/material-types'
import { isIsoDate, text } from '../../../lib/server/academy'
import { errorResponse, HttpError, requireUser } from '../../../lib/server/auth'
import { deleteMaterialFiles, privateUploadsEnabled } from '../../../lib/server/materials'
import { forgetMaterial } from '../../../lib/server/records'
import { requireLearningLoop } from '../../../lib/server/learning-data'
import { materialView, savedMaterial } from '../../../lib/server/material-map'
import { deletionImpact, ideasChoice, removeIdeas } from '../../../lib/server/material-delete'

type Context = { params: Promise<{ id: string }> }

/** A material with its skill map, as the student reviews it. */
export async function GET(req: NextRequest, context: Context) {
  try {
    const { user, db } = await requireUser(req)
    requireLearningLoop(user)
    const id = Number((await context.params).id)
    if (!Number.isSafeInteger(id)) throw new HttpError(404, 'That material does not exist.')
    if (req.nextUrl.searchParams.get('summary') === '1')
      return NextResponse.json(await savedMaterial(db, id, user.id))
    return NextResponse.json(await materialView(db, id, user.id))
  } catch (err) {
    return errorResponse(err, 'Could not load this material.')
  }
}

/**
 * Changes what a material is in its course: its title, whether it's a lecture, an assignment or a reading, and the
 * day it was given. Marking it an assignment also marks it graded, so Lyceo explains instead of solving it.
 */
export async function PATCH(req: NextRequest, context: Context) {
  try {
    if (!privateUploadsEnabled()) throw new HttpError(404, 'This part of Lyceo is not available yet.')
    const { user, db } = await requireUser(req)
    requireLearningLoop(user)
    const id = Number((await context.params).id)
    if (!Number.isSafeInteger(id)) throw new HttpError(404, 'That material does not exist.')
    const body = await req.json().catch(() => ({}))

    const changes: { title?: string; role?: MaterialRole; lecture_date?: string | null; policy?: 'graded' } =
      {}
    if ('title' in body) changes.title = text(body.title, 'Title', 200, true)!
    if ('role' in body) {
      if (!isMaterialRole(body.role)) throw new HttpError(400, 'Choose a valid material type.')
      changes.role = body.role
      if (body.role === 'assignment') changes.policy = 'graded'
    }
    if ('lectureDate' in body) {
      if (body.lectureDate !== null && !isIsoDate(body.lectureDate)) throw new HttpError(400, 'That date isn’t valid.')
      changes.lecture_date = body.lectureDate
    }
    if (!Object.keys(changes).length) throw new HttpError(400, 'Nothing to change.')

    const { data, error } = await db
      .from('materials')
      .update(changes)
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) throw new HttpError(404, 'That material does not exist.')
    return NextResponse.json({ updated: true })
  } catch (err) {
    return errorResponse(err, 'Could not change the material.')
  }
}

/**
 * Deletes a material: its file first, then (with ?ideas=remove) the ideas only it taught, then the row, which takes
 * its written lesson and Ask Lyceo conversation with it. If a step fails, the row stays so it can be retried.
 * ?ideas=keep (the default) leaves its ideas in the course's progress, as before.
 */
export async function DELETE(req: NextRequest, context: Context) {
  try {
    if (!privateUploadsEnabled()) throw new HttpError(404, 'This part of Lyceo is not available yet.')
    const { user, db } = await requireUser(req)
    const id = Number((await context.params).id)
    if (!Number.isSafeInteger(id)) throw new HttpError(404, 'That material does not exist.')
    const ideas = ideasChoice(req.nextUrl.searchParams.get('ideas'))

    const { data: material, error } = await db
      .from('materials')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (error) throw error
    if (!material) throw new HttpError(404, 'That material does not exist.')

    // Measured before anything goes: which ideas only this material teaches.
    const impact = ideas === 'remove' ? await deletionImpact(db, user.id, id) : null
    await deleteMaterialFiles(user.id, id)
    const removed = impact ? await removeIdeas(db, impact.onlyHere.map((s) => s.id)) : { deleted: 0, hidden: 0 }
    await forgetMaterial(user.id, id)
    return NextResponse.json({ deleted: true, ideas: removed })
  } catch (err) {
    return errorResponse(err, 'Could not delete the material. Nothing was deleted.')
  }
}
