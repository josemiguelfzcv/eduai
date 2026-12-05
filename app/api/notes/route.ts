import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, requireUser } from '../../lib/server/auth'
import { createNote, listNotes, updateNote } from '../../lib/server/notes'

/** The student's notes. ?course=<id>: a course's; with &lectures=1, only those the course lists as lectures. */
export async function GET(req: NextRequest) {
  try {
    const { user, db } = await requireUser(req)
    const query = new URL(req.url).searchParams
    const course = Number(query.get('course'))
    return NextResponse.json({ notes: await listNotes(db, user.id, { courseId: Number.isInteger(course) && course > 0 ? course : null, lectures: query.get('lectures') === '1' }) })
  } catch (err) {
    return errorResponse(err, 'Could not open notes.')
  }
}

/** Starts a note, with the id its device chose. Repeating the request returns the same note. */
export async function POST(req: NextRequest) {
  try {
    const { user, db } = await requireUser(req)
    return NextResponse.json(await createNote(db, user.id, await req.json().catch(() => null)))
  } catch (err) {
    return errorResponse(err, 'Could not start a note.')
  }
}

/** Saves a note's details over the version the device read: 409 when the note was saved elsewhere since. */
export async function PATCH(req: NextRequest) {
  try {
    const { user, db } = await requireUser(req)
    return NextResponse.json(await updateNote(db, user.id, await req.json().catch(() => null)))
  } catch (err) {
    return errorResponse(err, 'Could not save details.')
  }
}
