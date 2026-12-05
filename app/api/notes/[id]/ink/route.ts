import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, requireUser } from '../../../../lib/server/auth'
import { addInk, readInk } from '../../../../lib/server/notes'

type Context = { params: Promise<{ id: string }> }

/** A page of a note's handwriting (?page=N). With &known=K, "unchanged" when the page still has K entries. */
export async function GET(req: NextRequest, context: Context) {
  try {
    const { user, db } = await requireUser(req)
    const { id } = await context.params
    const query = new URL(req.url).searchParams
    const known = query.get('known')
    const count = known === null ? null : Number(known)
    return NextResponse.json(await readInk(db, user.id, id, Number(query.get('page') ?? 1), count !== null && Number.isInteger(count) && count >= 0 ? count : null))
  } catch (err) {
    return errorResponse(err, 'Could not open the notebook.')
  }
}

/** Keeps one entry of handwriting: a stroke, the erasing of one, or a new page. Sending it twice keeps it once. */
export async function POST(req: NextRequest, context: Context) {
  try {
    const { user, db } = await requireUser(req)
    const { id } = await context.params
    return NextResponse.json(await addInk(db, user.id, id, await req.json().catch(() => null)))
  } catch (err) {
    return errorResponse(err, 'Could not save the stroke.')
  }
}
