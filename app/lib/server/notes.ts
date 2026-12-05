import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { cleanInkEntry, isInkEntry, isNoteDetails, isNoteId, isPage, type InkEntry, type InkMark, type Note } from '../notes'
import { HttpError } from './auth'

// Note taking, on the server. Every query runs as the student (row-level security: their own notes only), and
// nothing is kept that lib/notes.ts has not checked. The tables come with supabase/migrations/0011_notes.sql.

/** Said while the database has no notes tables yet: the rest of Lyceo works without them. */
export const NOTES_SETUP_MESSAGE = 'Note taking isn’t set up on this database yet (migration 0011).'

const COLUMNS = 'id, version, topic, class_date, course_id, material_id, lesson_id, as_lecture'

type DbError = { code?: string; message?: string } | null
type Row = { id: string; version: number; topic: string; class_date: string; course_id: number | null; material_id: number | null; lesson_id: number | null; as_lecture: boolean }

const missing = (error: DbError) => !!error && (['42P01', 'PGRST205'].includes(error.code ?? '') || /schema cache/i.test(error.message ?? ''))

/** A query's rows, or its error as the student should hear it. */
function rows<T>(result: { data: T | null; error: DbError }): T {
  if (result.error) {
    if (missing(result.error)) throw new HttpError(503, NOTES_SETUP_MESSAGE)
    throw result.error
  }
  return result.data as T
}

/**
 * A row as the note it is. A note whose course was deleted is unfiled: it goes with no lecture and stands in no
 * list, whatever its row still says (the database keeps the note and only clears the course).
 */
const toNote = (r: Row): Note => {
  const filed = r.course_id !== null
  return { id: r.id, version: r.version, topic: r.topic, class_date: r.class_date, course_id: r.course_id, material_id: filed ? r.material_id : null, lesson_id: filed ? r.lesson_id : null, as_lecture: filed && r.as_lecture }
}

/** The student's notes: all of them, a course's, or only those a course lists as lectures. */
export async function listNotes(db: SupabaseClient, userId: string, o: { courseId?: number | null; lectures?: boolean } = {}): Promise<Note[]> {
  let query = db.from('notes').select(COLUMNS).eq('user_id', userId)
  if (o.courseId) query = query.eq('course_id', o.courseId)
  if (o.lectures) query = query.eq('as_lecture', true)
  return rows<Row[]>(await query.order('class_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000)).map(toNote)
}

/**
 * The details a device sent, checked: a note's own rules (lib/notes.ts), and that what it is filed under is the
 * student's: the course, and a lecture or lesson of that course.
 */
async function checked(db: SupabaseClient, userId: string, body: unknown) {
  if (!body || typeof body !== 'object' || !isNoteId((body as { id?: unknown }).id) || !isNoteDetails(body)) throw new HttpError(400, 'Invalid note details.')
  const details = body
  if (details.course_id) {
    const course = rows(await db.from('academy_courses').select('id').eq('id', details.course_id).eq('user_id', userId).maybeSingle())
    if (!course) throw new HttpError(400, 'Choose a course in My Academy.')
  }
  if (details.material_id) {
    const lecture = rows(await db.from('materials').select('id').eq('id', details.material_id).eq('user_id', userId).eq('academy_course_id', details.course_id).maybeSingle())
    if (!lecture) throw new HttpError(400, 'Choose a lecture from this course.')
  }
  if (details.lesson_id) {
    const lesson = rows(await db.from('courses').select('id').eq('id', details.lesson_id).eq('user_id', userId).eq('academy_course_id', details.course_id).maybeSingle())
    if (!lesson) throw new HttpError(400, 'Choose a lesson from this course.')
  }
  return {
    id: details.id.toLowerCase(),
    /** The version the device read, where it sent one. */
    version: typeof details.version === 'number' ? details.version : null,
    file: {
      topic: details.topic.trim(),
      class_date: details.class_date,
      course_id: details.course_id,
      material_id: details.material_id,
      lesson_id: details.lesson_id,
      as_lecture: details.as_lecture,
    },
  }
}

async function ownNote(db: SupabaseClient, userId: string, id: string): Promise<Note | null> {
  const row = rows<Row | null>(await db.from('notes').select(COLUMNS).eq('id', id).eq('user_id', userId).maybeSingle())
  return row ? toNote(row) : null
}

/** Starts a note. A note of that id that is already the student's is returned as it is: a repeated request starts nothing twice. */
export async function createNote(db: SupabaseClient, userId: string, body: unknown): Promise<Note> {
  const { id, file } = await checked(db, userId, body)
  const existing = await ownNote(db, userId, id)
  if (existing) return existing
  const made = await db.from('notes').insert({ id, ...file, user_id: userId }).select(COLUMNS).single()
  if (made.error?.code === '23505') {
    // Made between the look and the insert (the same request, twice at once), or the id is taken.
    const now = await ownNote(db, userId, id)
    if (now) return now
    throw new HttpError(409, 'This note could not be started. Try again.')
  }
  return toNote(rows<Row>(made))
}

/** Saves a note's details over the version the device read. A note saved elsewhere since then is not overwritten. */
export async function updateNote(db: SupabaseClient, userId: string, body: unknown): Promise<Note> {
  const { id, version, file } = await checked(db, userId, body)
  if (version === null || !Number.isInteger(version)) throw new HttpError(400, 'Invalid note details.')
  const saved = rows<Row | null>(
    await db
      .from('notes')
      .update({ ...file, version: version + 1, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .eq('version', version)
      .select(COLUMNS)
      .maybeSingle(),
  )
  if (saved) return toNote(saved)
  if (await ownNote(db, userId, id)) throw new HttpError(409, 'This note changed. Reopen its details and try again.')
  throw new HttpError(404, 'Note not found.')
}

type InkRow = { id: string; page: number; written_at: number; mark: InkMark }
/** How many entries are read at a time: Supabase answers with at most this many rows. */
const BATCH = 1000
/** The most entries one page is read to. A page of dense handwriting has a few hundred. */
const PAGE_LIMIT = 20000

/**
 * A page of a note's handwriting, in the order it was kept, and the note's last page. `known`: how many entries of
 * the page the device already has; when the page still has that many, it is told so instead of being sent them
 * again (entries are only ever added, so the same count is the same page).
 */
export async function readInk(db: SupabaseClient, userId: string, noteId: string, page: number, known: number | null) {
  if (!isNoteId(noteId) || !(await ownNote(db, userId, noteId))) throw new HttpError(404, 'Note not found.')
  if (!isPage(page)) throw new HttpError(400, 'Invalid notebook page.')
  const last = rows<{ page: number }[]>(await db.from('note_ink').select('page').eq('note_id', noteId).order('page', { ascending: false }).limit(1))
  const lastPage = last[0]?.page ?? 1
  if (known !== null) {
    const counted = await db.from('note_ink').select('id', { count: 'exact', head: true }).eq('note_id', noteId).eq('page', page)
    rows(counted)
    if (counted.count === known) return { unchanged: true as const, entries: [], lastPage, storage: 'account' as const }
  }
  const entries: InkEntry[] = []
  for (let from = 0; from < PAGE_LIMIT; from += BATCH) {
    const batch = rows<InkRow[]>(
      await db
        .from('note_ink')
        .select('id, page, written_at, mark')
        .eq('note_id', noteId)
        .eq('page', page)
        .order('created_at')
        .order('id')
        .range(from, from + BATCH - 1),
    )
    for (const row of batch) entries.push({ id: row.id, page: row.page, time: Number(row.written_at), mark: row.mark })
    if (batch.length < BATCH) break
  }
  return { entries, lastPage, storage: 'account' as const }
}

/** Keeps one entry of handwriting. An entry that is already kept stays as it is: sending it again is not an error. */
export async function addInk(db: SupabaseClient, userId: string, noteId: string, body: unknown) {
  if (!isNoteId(noteId) || !(await ownNote(db, userId, noteId))) throw new HttpError(404, 'Note not found.')
  if (!isInkEntry(body)) throw new HttpError(400, 'Invalid stroke.')
  const entry = cleanInkEntry(body)
  const kept = await db.from('note_ink').insert({ id: entry.id, note_id: noteId.toLowerCase(), user_id: userId, page: entry.page, written_at: entry.time, mark: entry.mark })
  if (kept.error && kept.error.code !== '23505') rows(kept)
  return { ok: true as const }
}
