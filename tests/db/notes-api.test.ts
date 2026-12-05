// The notes server module (app/lib/server/notes.ts) against a real database with row-level security: what the API
// routes do, as two devices of one student and as another student. PostgREST is stood in for by a small client that
// runs the same queries as the API role (below); the tables and policies are the migration's own.
// Run with: TEST_DATABASE_URL=postgres://postgres:<password>@127.0.0.1:54329/postgres npm run test:db
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { visibleInk, type InkEntry, type InkMark, type Note } from '../../app/lib/notes'
import { HttpError } from '../../app/lib/server/auth'
import { addInk, createNote, listNotes, readInk, updateNote } from '../../app/lib/server/notes'
import { as, createTestDb, makeUser, skipReason, type TestDb } from './harness'

type Result = { data: unknown; error: { code?: string; message?: string } | null; count?: number | null }

/**
 * A student's client: the part of supabase-js the notes module uses, run as `authenticated` with the student's
 * claims, one transaction a query, as PostgREST would.
 */
function clientFor(db: TestDb, sub: string): SupabaseClient {
  const name = (s: string) => {
    if (!/^[a-z_]+$/.test(s)) throw new Error(`not a column: ${s}`)
    return s
  }
  const from = (table: string) => {
    let op: 'select' | 'insert' | 'update' = 'select'
    let columns = '*'
    let returning: string | null = null
    const filters: [string, unknown][] = []
    const orders: string[] = []
    let limit: number | null = null
    let offset = 0
    let row: Record<string, unknown> = {}
    let counting = false
    let head = false
    const cols = (list: string) => (list === '*' ? '*' : list.split(',').map((c) => name(c.trim())).join(', '))
    const q: Record<string, unknown> = {}
    q.select = (list = '*', o?: { count?: string; head?: boolean }) => {
      if (op === 'select') {
        columns = list
        counting = !!o?.count
        head = !!o?.head
      } else returning = list
      return q
    }
    q.eq = (k: string, v: unknown) => (filters.push([name(k), v]), q)
    q.order = (k: string, o?: { ascending?: boolean }) => (orders.push(`${name(k)} ${o?.ascending === false ? 'desc' : 'asc'}`), q)
    q.limit = (n: number) => ((limit = n), q)
    q.range = (a: number, b: number) => ((offset = a), (limit = b - a + 1), q)
    q.insert = (r: Record<string, unknown>) => ((op = 'insert'), (row = r), q)
    q.update = (r: Record<string, unknown>) => ((op = 'update'), (row = r), q)
    const run = async (): Promise<Result> => {
      const params: unknown[] = []
      const p = (v: unknown) => `$${params.push(v)}`
      const where = filters.length ? ` where ${filters.map(([k, v]) => (v === null ? `${k} is null` : `${k} = ${p(v)}`)).join(' and ')}` : ''
      let sql: string
      if (op === 'insert') sql = `insert into public.${name(table)} (${Object.keys(row).map(name).join(', ')}) values (${Object.values(row).map(p).join(', ')})${returning ? ` returning ${cols(returning)}` : ''}`
      else if (op === 'update') {
        const set = Object.entries(row).map(([k, v]) => `${name(k)} = ${p(v)}`).join(', ')
        sql = `update public.${name(table)} set ${set}${where}${returning ? ` returning ${cols(returning)}` : ''}`
      } else if (head) sql = `select count(*)::int as n from public.${name(table)}${where}`
      else sql = `select ${cols(columns)} from public.${name(table)}${where}${orders.length ? ` order by ${orders.join(', ')}` : ''}${limit !== null ? ` limit ${limit} offset ${offset}` : ''}`
      try {
        const out = await as(db, { role: 'authenticated', sub }, (tx) => tx.unsafe(sql, params as never[]))
        if (head) return { data: null, error: null, count: Number((out[0] as unknown as { n: number }).n) }
        return { data: [...out].map(asJson), error: null, count: counting ? out.length : null }
      } catch (err) {
        return { data: null, error: { code: (err as { code?: string }).code, message: (err as Error).message } }
      }
    }
    const one = async () => {
      const r = await run()
      return r.error ? r : { data: (r.data as unknown[])[0] ?? null, error: null }
    }
    q.maybeSingle = one
    q.single = one
    q.then = (resolve: (v: Result) => unknown, reject: (e: unknown) => unknown) => run().then(resolve, reject)
    return q
  }
  return { from } as unknown as SupabaseClient
}

/** A row as PostgREST sends it: a date as its day, a whole number as a number. */
function asJson(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row))
    out[key] = value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === 'string' && /^\d+$/.test(value) && key !== 'topic' ? Number(value) : value
  return out
}

const status = async (fn: () => Promise<unknown>) => {
  try {
    await fn()
    return 200
  } catch (err) {
    if (err instanceof HttpError) return err.status
    throw err
  }
}
const stroke = (x = 100): InkMark => ({ kind: 'ink', ink: 'forest', points: [[x, 120, 50], [x + 40, 160, 62]] })
const entry = (page: number, mark: InkMark, time = Date.now()): InkEntry => ({ id: randomUUID(), page, time, mark })
const details = (fields: Partial<Note> = {}) => ({ id: randomUUID(), topic: '', class_date: '2026-11-15', course_id: null, material_id: null, lesson_id: null, as_lecture: false, ...fields })

let db: TestDb
let maya: string
let other: string
let ipad: SupabaseClient
let laptop: SupabaseClient
let stranger: SupabaseClient
let probability: number
let mechanics: number
let lecture: number

describe('note taking, as the API runs it', { skip: skipReason }, () => {
  before(async () => {
    db = await createTestDb()
    maya = await makeUser(db, 'student@example.com')
    other = await makeUser(db, 'other@example.com')
    // Two devices of the same student, and another student.
    ipad = clientFor(db, maya)
    laptop = clientFor(db, maya)
    stranger = clientFor(db, other)
    const student = { role: 'authenticated' as const, sub: maya }
    ;[{ id: probability }] = await as(db, student, (tx) => tx`insert into public.academy_courses (name, code) values ('Probability and Inference', 'MATH 241') returning id`)
    ;[{ id: mechanics }] = await as(db, student, (tx) => tx`insert into public.academy_courses (name, code) values ('Mechanics and Motion', 'PHYS 141') returning id`)
    ;[{ id: lecture }] = await as(db, student, (tx) => tx`insert into public.materials (kind, title, academy_course_id) values ('pdf', 'Reading motion graphs', ${mechanics}) returning id`)
    probability = Number(probability)
    mechanics = Number(mechanics)
    lecture = Number(lecture)
  })
  after(async () => db?.close())

  test('the acceptance case: notes taken on the 15th in a course with nothing in it, filed as a lecture, opened from another device', async () => {
    // On the iPad: a blank page, no topic, no course.
    const started = await createNote(ipad, maya, details())
    assert.deepEqual({ ...started, id: null }, { id: null, version: 1, topic: '', class_date: '2026-11-15', course_id: null, material_id: null, lesson_id: null, as_lecture: false })
    const written = [entry(1, stroke(100), 1000), entry(1, stroke(200), 2000), entry(2, { kind: 'page' }, 3000), entry(2, stroke(300), 4000)]
    for (const e of written) assert.deepEqual(await addInk(ipad, maya, started.id, e), { ok: true })
    // Then: its topic, the course (which has no lecture at all), and filed as a lecture of its own.
    const filed = await updateNote(ipad, maya, { ...started, topic: 'Conditional probability', course_id: probability, as_lecture: true })
    assert.deepEqual([filed.version, filed.course_id, filed.as_lecture, filed.topic], [2, probability, true, 'Conditional probability'])

    // On the laptop, later: it is in the course's lectures, and its pages are as they were written.
    const lectures = await listNotes(laptop, maya, { courseId: probability, lectures: true })
    assert.deepEqual(lectures.map((n) => [n.id, n.topic, n.class_date]), [[started.id, 'Conditional probability', '2026-11-15']])
    const first = await readInk(laptop, maya, started.id, 1, null)
    assert.deepEqual([first.lastPage, first.storage, first.entries.length], [2, 'account', 2])
    assert.deepEqual(first.entries, written.slice(0, 2))
    const second = await readInk(laptop, maya, started.id, 2, null)
    assert.deepEqual(second.entries, written.slice(2))
    assert.equal(visibleInk(second.entries, 2).length, 1)
  })

  test('two devices open on the same page: each sees what the other writes, and nothing is sent twice', async () => {
    const note = await createNote(ipad, maya, details({ topic: 'Shared page' }))
    const a = entry(1, stroke(100), 1000)
    await addInk(ipad, maya, note.id, a)
    const onLaptop = await readInk(laptop, maya, note.id, 1, null)
    assert.deepEqual(onLaptop.entries, [a])
    // Nothing new: the laptop is told so, and is not sent the page again.
    assert.deepEqual(await readInk(laptop, maya, note.id, 1, 1), { unchanged: true, entries: [], lastPage: 1, storage: 'account' })
    // The laptop writes; the iPad, which has one entry, is sent the page.
    const b = entry(1, stroke(300), 2000)
    await addInk(laptop, maya, note.id, b)
    const onIpad = await readInk(ipad, maya, note.id, 1, 1)
    assert.deepEqual(onIpad.entries, [a, b])
    // A device that lost the answer sends the same entry again: it is kept once.
    await addInk(ipad, maya, note.id, a)
    await addInk(laptop, maya, note.id, b)
    assert.equal((await readInk(ipad, maya, note.id, 1, null)).entries.length, 2)
    // Erasing on one device is seen on the other, and the stroke itself is still kept.
    await addInk(laptop, maya, note.id, entry(1, { kind: 'erase', target: a.id }, 3000))
    const after = await readInk(ipad, maya, note.id, 1, 2)
    assert.equal(after.entries.length, 3)
    assert.deepEqual(visibleInk(after.entries, 1).map((s) => s.id), [b.id])
  })

  test('starting the same note twice starts it once', async () => {
    const sent = details({ topic: 'Once' })
    const first = await createNote(ipad, maya, sent)
    const again = await createNote(ipad, maya, { ...sent, topic: 'A retry with other words' })
    assert.deepEqual(again, first)
    assert.equal((await listNotes(ipad, maya)).filter((n) => n.id === sent.id).length, 1)
    // The same request from both devices at once.
    const both = details()
    const [x, y] = await Promise.all([createNote(ipad, maya, both), createNote(laptop, maya, both)])
    assert.deepEqual(x, y)
  })

  test('two devices saving a note’s details: the second is told the note changed, and overwrites nothing', async () => {
    const note = await createNote(ipad, maya, details({ topic: 'Draft' }))
    const saved = await updateNote(ipad, maya, { ...note, topic: 'From the iPad' })
    assert.equal(saved.version, 2)
    assert.equal(await status(() => updateNote(laptop, maya, { ...note, topic: 'From the laptop' })), 409)
    const [now] = (await listNotes(laptop, maya)).filter((n) => n.id === note.id)
    assert.deepEqual([now.topic, now.version], ['From the iPad', 2])
    // With the note read again, the laptop's save goes through.
    assert.equal((await updateNote(laptop, maya, { ...now, topic: 'From the laptop' })).version, 3)
  })

  test('moving a note between a lecture, a course’s lectures and no course keeps its pages', async () => {
    const note = await createNote(ipad, maya, details({ topic: 'Motion graphs', course_id: mechanics, material_id: lecture }))
    for (const e of [entry(1, stroke(), 1), entry(1, stroke(200), 2), entry(2, { kind: 'page' }, 3), entry(3, stroke(), 4)]) await addInk(ipad, maya, note.id, e)
    const pages = async () => Promise.all([1, 2, 3].map(async (page) => (await readInk(laptop, maya, note.id, page, null)).entries.map((e) => e.id)))
    const before = await pages()
    assert.deepEqual(before.map((p) => p.length), [2, 1, 1])
    let moved = await updateNote(ipad, maya, { ...note, material_id: null, as_lecture: true })
    moved = await updateNote(ipad, maya, { ...moved, course_id: probability })
    moved = await updateNote(ipad, maya, { ...moved, course_id: null, as_lecture: false })
    assert.deepEqual([moved.version, moved.course_id, moved.as_lecture], [4, null, false])
    assert.deepEqual(await pages(), before)
    assert.equal((await readInk(laptop, maya, note.id, 1, null)).lastPage, 3)
  })

  test('a note is filed only where it can be, and the student is told why not', async () => {
    const note = await createNote(ipad, maya, details())
    const refused = async (fields: Partial<Note>) => {
      try {
        await updateNote(ipad, maya, { ...note, ...fields })
        return null
      } catch (err) {
        return err instanceof HttpError ? `${err.status}: ${err.message}` : String(err)
      }
    }
    const [{ id: theirs }] = await as(db, { role: 'authenticated', sub: other }, (tx) => tx`insert into public.academy_courses (name) values ('Not hers') returning id`)
    assert.equal(await refused({ course_id: Number(theirs) }), '400: Choose a course in My Academy.')
    assert.equal(await refused({ course_id: probability, material_id: lecture }), '400: Choose a lecture from this course.')
    assert.equal(await refused({ course_id: probability, lesson_id: 987654 }), '400: Choose a lesson from this course.')
    for (const bad of [{ as_lecture: true }, { material_id: lecture }, { course_id: mechanics, material_id: lecture, as_lecture: true }, { topic: 'x'.repeat(161) }, { class_date: '2026-02-30' }, { class_date: 'tomorrow' }])
      assert.equal(await refused(bad as Partial<Note>), '400: Invalid note details.', JSON.stringify(bad))
    assert.equal(await status(() => createNote(ipad, maya, { ...details(), id: 'not-an-id' })), 400)
    assert.equal(await status(() => createNote(ipad, maya, null)), 400)
    // Nothing of that was kept.
    const [now] = (await listNotes(ipad, maya)).filter((n) => n.id === note.id)
    assert.deepEqual(now, note)
  })

  test('another student reaches none of it: not the notes, not a page, not a way to write on one', async () => {
    const note = await createNote(ipad, maya, details({ topic: 'Private' }))
    await addInk(ipad, maya, note.id, entry(1, stroke(), 1))
    assert.deepEqual(await listNotes(stranger, other), [])
    assert.equal(await status(() => readInk(stranger, other, note.id, 1, null)), 404)
    assert.equal(await status(() => addInk(stranger, other, note.id, entry(1, stroke(), 2))), 404)
    assert.equal(await status(() => updateNote(stranger, other, { ...note, topic: 'Taken' })), 404)
    // Asking in the owner's name from another session changes nothing: the database answers for the session.
    assert.deepEqual(await listNotes(stranger, maya), [])
    assert.equal(await status(() => readInk(stranger, maya, note.id, 1, null)), 404)
    // A note of the same id cannot be started by someone else either.
    assert.equal(await status(() => createNote(stranger, other, { ...details(), id: note.id })), 409)
    assert.equal((await readInk(ipad, maya, note.id, 1, null)).entries.length, 1)
  })

  test('nothing is kept that is not an entry of handwriting', async () => {
    const note = await createNote(ipad, maya, details())
    const good = entry(1, stroke(), 1)
    for (const bad of [
      null,
      {},
      { ...good, id: 'x' },
      { ...good, page: 0 },
      { ...good, page: 10000 },
      { ...good, time: -1 },
      { ...good, mark: { kind: 'ink', ink: 'red', points: [[1, 1, 1]] } },
      { ...good, mark: { kind: 'ink', ink: 'forest', points: [] } },
      { ...good, mark: { kind: 'ink', ink: 'forest', points: [[1001, 1, 1]] } },
      { ...good, mark: { kind: 'ink', ink: 'forest', points: [[1, 1, 1, 1]] } },
      { ...good, mark: { kind: 'ink', ink: 'forest', points: [[1.5, 1, 1]] } },
      { ...good, mark: { kind: 'erase', target: 'that one' } },
      { ...good, mark: { kind: 'script', code: 'alert(1)' } },
    ])
      assert.equal(await status(() => addInk(ipad, maya, note.id, bad)), 400, JSON.stringify(bad)?.slice(0, 80))
    assert.equal(await status(() => readInk(ipad, maya, note.id, 0, null)), 400)
    assert.equal(await status(() => readInk(ipad, maya, 'not-an-id', 1, null)), 404)
    assert.deepEqual((await readInk(ipad, maya, note.id, 1, null)).entries, [])
    // What is kept is the entry and nothing that came with it.
    await addInk(ipad, maya, note.id, { ...good, mark: { ...good.mark, note: 'extra' }, extra: true })
    assert.deepEqual((await readInk(ipad, maya, note.id, 1, null)).entries, [good])
  })

  test('a note whose course is deleted is unfiled, with its pages', async () => {
    const [{ id: gone }] = await as(db, { role: 'authenticated', sub: maya }, (tx) => tx`insert into public.academy_courses (name) values ('A course that goes away') returning id`)
    const note = await createNote(ipad, maya, details({ topic: 'Kept', course_id: Number(gone), as_lecture: true }))
    await addInk(ipad, maya, note.id, entry(1, stroke(), 1))
    await as(db, { role: 'authenticated', sub: maya }, (tx) => tx`delete from public.academy_courses where id = ${gone}`)
    const [now] = (await listNotes(laptop, maya)).filter((n) => n.id === note.id)
    assert.deepEqual([now.course_id, now.as_lecture, now.material_id, now.topic], [null, false, null, 'Kept'])
    assert.equal((await readInk(laptop, maya, note.id, 1, null)).entries.length, 1)
    // It can be filed again from there.
    const refiled = await updateNote(laptop, maya, { ...now, course_id: probability, as_lecture: true })
    assert.deepEqual([refiled.course_id, refiled.as_lecture], [probability, true])
  })

  test('a page with more entries than one answer holds is read whole', async () => {
    const note = await createNote(ipad, maya, details())
    await db.admin`
      insert into public.note_ink (id, note_id, user_id, page, written_at, mark)
      select gen_random_uuid(), ${note.id}, ${maya}, 1, g, '{"kind":"page"}'::jsonb from generate_series(1, 1203) g`
    const read = await readInk(laptop, maya, note.id, 1, null)
    assert.equal(read.entries.length, 1203)
    assert.equal(new Set(read.entries.map((e) => e.id)).size, 1203)
  })
})

describe('note taking where the migration has not run', { skip: skipReason }, () => {
  let old: TestDb
  before(async () => {
    old = await createTestDb({ before: '0011_notes.sql' })
  })
  after(async () => old?.close())

  test('says it is not set up yet, as a 503, and breaks nothing else', async () => {
    const student = await makeUser(old, 'early@example.com')
    const client = clientFor(old, student)
    for (const call of [() => listNotes(client, student), () => createNote(client, student, details()), () => readInk(client, student, randomUUID(), 1, null), () => addInk(client, student, randomUUID(), entry(1, stroke(), 1))]) {
      try {
        await call()
        assert.fail('it answered')
      } catch (err) {
        assert.ok(err instanceof HttpError, String(err))
        assert.deepEqual([err.status, err.message], [503, 'Note taking isn’t set up on this database yet (migration 0011).'])
      }
    }
    const [{ n }] = await as(old, { role: 'authenticated', sub: student }, (tx) => tx`select count(*)::int as n from public.academy_courses`)
    assert.equal(n, 0)
  })
})
