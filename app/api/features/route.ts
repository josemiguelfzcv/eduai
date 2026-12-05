import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, requireUser } from '../../lib/server/auth'
import { groupStudyEnabled } from '../../lib/server/group-study'
import { cinematicTreeEnabled, knowledgeTreeEnabled } from '../../lib/server/knowledge-tree'
import { learningLoopEnabled } from '../../lib/server/learning-data'
import { serverRecordsEnabled } from '../../lib/server/records'

/** Which parts of Lyceo this deployment runs, for a signed-in student's navigation. */
export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUser(req)
    // Account deletion needs the database function from migration 0004 and the server's cleanup of files.
    const learningLoop = learningLoopEnabled(user)
    return NextResponse.json({
      learningLoop,
      accountDeletion: serverRecordsEnabled(),
      // The Tree of Knowledge lives in the learning environment's Knowledge Map; without it there's nothing to grow.
      knowledgeTree: learningLoop && knowledgeTreeEnabled(),
      // How that tree is drawn: on the approved pictures, only where both flags say so.
      knowledgeTreeCinematic: learningLoop && knowledgeTreeEnabled() && cinematicTreeEnabled(),
      // Group Study's preview is a page of the learning environment's shell.
      groupStudy: learningLoop && groupStudyEnabled(),
    })
  } catch (err) {
    return errorResponse(err, 'Could not load the app settings.')
  }
}
