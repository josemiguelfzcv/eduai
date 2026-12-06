import 'server-only'
import { z } from 'zod'
import { HttpError } from './auth'
import { trustedDb, pgCode } from './trusted-db'

const id = z.uuid()
const alias = z.string().trim().min(1).max(60)
const request = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('my_study_rooms') }),
  z.object({ operation: z.literal('open_study_room'), room: id, alias, study_mode: z.enum(['relay','table']), topic: z.string().trim().min(1).max(800) }),
  z.object({ operation: z.literal('join_study_room'), token: id, alias }),
  z.object({ operation: z.literal('read_study_room'), room: id }),
  z.object({ operation: z.literal('write_study_move'), room: id, request_key: id, expected_last: z.number().int().nonnegative(), writing: z.string().max(2000), pass_turn: z.boolean() }),
  z.object({ operation: z.literal('close_study_room'), room: id }),
])

export async function studyRequest(userId: string, input: unknown) {
  try {
    const parsed = request.safeParse(input)
    if (!parsed.success) throw new HttpError(400, 'Check the session details and try again.')
    const sql = trustedDb()
    if (!sql) throw new HttpError(503, 'Group Study is not configured on this server.')
    const v = parsed.data
    let result: unknown
    switch (v.operation) {
      case 'my_study_rooms':
        result = await sql`select * from private.my_study_rooms(${userId})`; break
      case 'open_study_room':
        result = (await sql`select private.open_study_room(${userId},${v.room},${v.study_mode},${v.topic},${v.alias}) as id`)[0].id; break
      case 'join_study_room':
        result = (await sql`select private.join_study_room(${userId},${v.token},${v.alias}) as id`)[0].id; break
      case 'read_study_room':
        result = (await sql`select private.read_study_room(${userId},${v.room}) as room`)[0].room; break
      case 'write_study_move':
        await sql`select private.write_study_move(${userId},${v.room},${v.request_key},${v.expected_last},${v.writing},${v.pass_turn})`
        result = true; break
      case 'close_study_room':
        await sql`select private.close_study_room(${userId},${v.room})`
        result = true
    }
    return result
  } catch (error) {
    if (pgCode(error) === '42883' || pgCode(error) === '42P01') {
      throw new HttpError(503, 'Group sessions need a database update. Ask the site administrator to apply the Group Study migration.')
    }
    if (pgCode(error) === 'P0001' && error instanceof Error) throw new HttpError(409, error.message)
    throw error
  }
}

/** Enable group sessions in the same environments as the study gallery. */
export function groupStudyEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const setting = env.LYCEO_GROUP_STUDY?.trim().toLowerCase()
  if (!setting) return env.NODE_ENV === 'development'
  return ['on', '1', 'true'].includes(setting)
}
