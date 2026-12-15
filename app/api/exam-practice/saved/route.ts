import { errorResponse, requireUser } from '../../../lib/server/auth'
import { savedExamPlans } from '../../../lib/server/exam-store'

export async function GET(req: Request) {
  try {
    const result = await savedExamPlans(await requireUser(req))
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    return errorResponse(e, 'Could not look up your saved exam plans.')
  }
}
