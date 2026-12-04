import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, HttpError, requireUser } from '../../../../lib/server/auth'
import { proposeSkillMap } from '../../../../lib/server/learning'
import { materialPages, requireLearningLoop } from '../../../../lib/server/learning-data'
import { getMaterial, materialView, writeSkillMap } from '../../../../lib/server/material-map'
import { materialMapJob, runMaterialMap } from '../../../../lib/server/material-map-work'
import { markMaterialMapped } from '../../../../lib/server/records'

export const maxDuration = 120

type Context = { params: Promise<{ id: string }> }

/**
 * Finds the ideas in a material and writes its skill map, joined with the skills the course already has. Each quote
 * is checked against the page it cites; what can't be found there is marked inferred. Calling it again after the
 * map is written just returns it.
 */
export async function POST(req: NextRequest, context: Context) {
  try {
    const { user, db } = await requireUser(req)
    requireLearningLoop(user)
    const id = Number((await context.params).id)
    if (!Number.isSafeInteger(id)) throw new HttpError(404, 'That material does not exist.')
    const material = await getMaterial(db, id, user.id)
    if (material.status === 'mapped') return NextResponse.json(await materialView(db, id, user.id))
    if (material.status !== 'extracted') throw new HttpError(409, 'Lyceo hasn’t read this material yet.')
    if (material.academy_course_id === null) throw new HttpError(409, 'Put this material in a course first.')

    const [{ data: course, error: courseError }, { data: existing, error }] = await Promise.all([
      db.from('academy_courses').select('name').eq('id', material.academy_course_id).eq('user_id', user.id).maybeSingle(),
      db
        .from('skills')
        .select('id, name, objective')
        .eq('academy_course_id', material.academy_course_id)
        .eq('user_id', user.id)
        .eq('status', 'active')
        .order('created_at').order('id'),
    ])
    if (courseError) throw courseError
    if (error) throw error
    const pages = await materialPages(db, id)
    const input = materialMapJob(material, {
      title: material.title,
      courseName: course?.name ?? 'Course',
      pages,
      existing: existing ?? [],
      graded: material.policy === 'graded',
      userId: user.id,
    })
    const view = await runMaterialMap(input, {
      read: () => getMaterial(db, id, user.id),
      propose: (request, signal) => proposeSkillMap({ ...request, signal }),
      write: (frozenMaterial, ideas) => writeSkillMap(db, frozenMaterial, ideas),
      markMapped: () => markMaterialMapped(user.id, id),
      view: () => materialView(db, id, user.id),
    })
    return NextResponse.json(view)
  } catch (err) {
    return errorResponse(err, 'Could not map this material. Try again.')
  }
}
