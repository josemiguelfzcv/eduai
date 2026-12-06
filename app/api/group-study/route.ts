import { NextResponse } from 'next/server'
import { requireUser, errorResponse } from '../../lib/server/auth'
import { learningLoopEnabled } from '../../lib/server/learning-data'
import { groupStudyEnabled, studyRequest } from '../../lib/server/group-study'

export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req)
    if (!groupStudyEnabled() || !learningLoopEnabled(user)) return NextResponse.json({ error: 'Group Study is unavailable.' }, { status: 404 })
    const result = await studyRequest(user.id, await req.json().catch(() => null))
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    return errorResponse(error, 'Could not update the study session.')
  }
}
