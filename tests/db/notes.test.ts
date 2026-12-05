// Note taking (supabase/migrations/0011_notes.sql), against a database that behaves like Supabase.
// Run with: TEST_DATABASE_URL=postgres://postgres:<password>@127.0.0.1:54329/postgres npm run test:db
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { as, createTestDb, errorCode, makeUser, skipReason, type TestDb, type Tx } from './harness'

let db: TestDb
let a: string
let b: string
let courseA: number
let courseA2: number
let courseB: number
let lectureA: number
let lectureA2: number
let lessonA: number

const student = (sub: string) => ({ role: 'authenticated' as const, sub })
const visitor = { role: 'anon' as const }
const stroke = { kind: 'ink', ink: 'forest', points: [[100, 120, 50], [140, 160, 62]] }

/** A note of the student's, filed as given. */
async function note(tx: Tx, fields: Record<string, unknown> = {}) {
  const row = { id: randomUUID(), topic: '', class_date: '2026-11-15', course_id: null, material_id: null, lesson_id: null, as_lecture: false, ...fields }
  await tx`insert into public.notes ${tx(row)}`
  return row.id as string
}
const ink = (tx: Tx, noteId: string, page = 1, mark: unknown = stroke, id = randomUUID()) =>
  tx`insert into public.note_ink (id, note_id, page, written_at, mark) values (${id}, ${noteId}, ${page}, ${Date.now()}, ${tx.json(mark as never)})`

describe('note taking', { skip: skipReason }, () => {
  before(async () => {
    db = await createTestDb()
    a = await makeUser(db, 'a@example.com')
    b = await makeUser(db, 'b@example.com')
    ;[{ id: courseA }] = await as(db, student(a), (tx) => tx`insert into public.academy_courses (name, code) values ('Probability and Inference', 'MATH 241') returning id`)
    ;[{ id: courseA2 }] = await as(db, student(a), (tx) => tx`insert into public.academy_courses (name) values ('Mechanics') returning id`)
    ;[{ id: courseB }] = await as(db, student(b), (tx) => tx`insert into public.academy_courses (name) values ('Econ 120') returning id`)
    ;[{ id: lectureA }] = await as(db, student(a), (tx) => tx`insert into public.materials (kind, title, academy_course_id) values ('pdf', 'Lecture 1', ${courseA}) returning id`)
    ;[{ id: lectureA2 }] = await as(db, student(a), (tx) => tx`insert into public.materials (kind, title, academy_course_id) values ('pdf', 'Kinematics', ${courseA2}) returning id`)
    ;[{ id: lessonA }] = await db.admin`insert into public.courses (user_id, title, status, academy_course_id) values (${a}, 'An older lesson', 'ready', ${courseA}) returning id`
  })
  after(async () => db?.close())

  test('a student keeps notes and reads them back; another student and a visitor see none of them', async () => {
    const id = await as(db, student(a), (tx) => note(tx, { topic: 'Conditional probability' }))
    const [mine] = await as(db, student(a), (tx) => tx`select id, user_id, version, topic, class_date::text, as_lecture from public.notes where id = ${id}`)
    assert.deepEqual({ ...mine }, { id, user_id: a, version: 1, topic: 'Conditional probability', class_date: '2026-11-15', as_lecture: false })
    assert.equal((await as(db, student(b), (tx) => tx`select id from public.notes`)).length, 0)
    assert.equal(await errorCode(() => as(db, visitor, (tx) => tx`select id from public.notes`)), '42501')
    assert.equal(await errorCode(() => as(db, visitor, (tx) => note(tx))), '42501')
    // Nobody keeps a note in another student's name, or changes one that is not theirs.
    assert.equal(await errorCode(() => as(db, student(b), (tx) => note(tx, { user_id: a }))), '42501')
    const changed = await as(db, student(b), (tx) => tx`update public.notes set topic = 'taken' where id = ${id} returning id`)
    assert.equal(changed.length, 0)
  })

  test('a note is filed under the student’s own course, lecture or lesson, and the lecture is of that course', async () => {
    await as(db, student(a), async (tx) => {
      await note(tx, { course_id: courseA })
      await note(tx, { course_id: courseA, material_id: lectureA })
      await note(tx, { course_id: courseA, lesson_id: lessonA })
      await note(tx, { course_id: courseA, as_lecture: true })
    })
    // Another student's course, lecture or lesson.
    assert.equal(await errorCode(() => as(db, student(b), (tx) => note(tx, { course_id: courseA }))), '42501')
    assert.equal(await errorCode(() => as(db, student(b), (tx) => note(tx, { course_id: courseB, material_id: lectureA }))), '42501')
    assert.equal(await errorCode(() => as(db, student(b), (tx) => note(tx, { course_id: courseB, lesson_id: lessonA }))), '42501')
    // The student's own lecture, but of another of their courses; and a lecture with no course at all.
    assert.equal(await errorCode(() => as(db, student(a), (tx) => note(tx, { course_id: courseA, material_id: lectureA2 }))), '42501')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => note(tx, { material_id: lectureA }))), '42501')
    // Moving a note into someone else's course is refused the same way.
    const id = await as(db, student(b), (tx) => note(tx, { course_id: courseB }))
    assert.equal(await errorCode(() => as(db, student(b), (tx) => tx`update public.notes set course_id = ${courseA} where id = ${id}`)), '42501')
  })

  test('a note goes with one lecture at most, and a lecture of its own goes with none', async () => {
    assert.equal(await errorCode(() => as(db, student(a), (tx) => note(tx, { course_id: courseA, material_id: lectureA, lesson_id: lessonA }))), '23514')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => note(tx, { course_id: courseA, as_lecture: true, material_id: lectureA }))), '23514')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => note(tx, { topic: 'x'.repeat(161) }))), '23514')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => note(tx, { version: 0 }))), '23514')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => note(tx, { class_date: null }))), '23502')
  })

  test('the same note is not started twice: its id is its device’s, and unique', async () => {
    const id = await as(db, student(a), (tx) => note(tx))
    assert.equal(await errorCode(() => as(db, student(a), (tx) => note(tx, { id }))), '23505')
    assert.equal(await errorCode(() => as(db, student(b), (tx) => note(tx, { id }))), '23505')
  })

  test('handwriting is added and read by its owner only, and only into the owner’s own notes', async () => {
    const id = await as(db, student(a), (tx) => note(tx))
    await as(db, student(a), async (tx) => {
      await ink(tx, id, 1)
      await ink(tx, id, 2, { kind: 'page' })
    })
    const mine = await as(db, student(a), (tx) => tx`select page, mark from public.note_ink where note_id = ${id} order by page`)
    assert.deepEqual(mine.map((r) => [r.page, r.mark.kind]), [[1, 'ink'], [2, 'page']])
    assert.deepEqual(mine[0].mark, stroke)
    assert.equal((await as(db, student(b), (tx) => tx`select id from public.note_ink`)).length, 0)
    assert.equal(await errorCode(() => as(db, visitor, (tx) => tx`select id from public.note_ink`)), '42501')
    // Not into another student's note, and not in another student's name.
    assert.equal(await errorCode(() => as(db, student(b), (tx) => ink(tx, id))), '42501')
    assert.equal(
      await errorCode(() => as(db, student(a), (tx) => tx`insert into public.note_ink (id, note_id, user_id, page, written_at, mark) values (${randomUUID()}, ${id}, ${b}, 1, 1, ${tx.json({ kind: 'page' })})`)),
      '42501',
    )
    assert.equal(await errorCode(() => as(db, visitor, (tx) => ink(tx, id))), '42501')
  })

  test('an entry is kept once, in the shape of an entry, and nothing changes or removes it', async () => {
    const id = await as(db, student(a), (tx) => note(tx))
    const entry = randomUUID()
    await as(db, student(a), (tx) => ink(tx, id, 1, stroke, entry))
    assert.equal(await errorCode(() => as(db, student(a), (tx) => ink(tx, id, 1, stroke, entry))), '23505')
    for (const bad of [{ kind: 'scribble' }, ['ink'], 'ink', {}]) assert.equal(await errorCode(() => as(db, student(a), (tx) => ink(tx, id, 1, bad))), '23514', JSON.stringify(bad))
    assert.equal(await errorCode(() => as(db, student(a), (tx) => ink(tx, id, 0))), '23514')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => ink(tx, id, 10000))), '23514')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => ink(tx, id, 1, { kind: 'ink', ink: 'forest', points: Array.from({ length: 30000 }, () => [1000, 1250, 100]) }))), '23514')
    // The owner has no way to rewrite or erase what was written: erasing is itself an entry.
    assert.equal(await errorCode(() => as(db, student(a), (tx) => tx`update public.note_ink set page = 3 where id = ${entry}`)), '42501')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => tx`delete from public.note_ink where id = ${entry}`)), '42501')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => tx`truncate public.note_ink`)), '42501')
    assert.equal(await errorCode(() => as(db, student(a), (tx) => tx`delete from public.notes where id = ${id}`)), '42501')
  })

  test('moving a note keeps every stroke and every page: only its file changes', async () => {
    const id = await as(db, student(a), (tx) => note(tx))
    await as(db, student(a), async (tx) => {
      for (let i = 0; i < 5; i++) await ink(tx, id, 1)
      await ink(tx, id, 2, { kind: 'page' })
      await ink(tx, id, 2)
    })
    const pages = () => db.admin`select page, count(*)::int as entries from public.note_ink where note_id = ${id} group by page order by page`
    const before = [...(await pages())]
    assert.deepEqual(before.map((r) => [r.page, r.entries]), [[1, 5], [2, 2]])
    // Unfiled, then class notes of a lecture, then a lecture of its own in another course.
    await as(db, student(a), (tx) => tx`update public.notes set course_id = ${courseA}, material_id = ${lectureA}, version = version + 1 where id = ${id}`)
    await as(db, student(a), (tx) => tx`update public.notes set course_id = ${courseA2}, material_id = null, as_lecture = true, topic = 'Kinematics, from my notes', version = version + 1 where id = ${id}`)
    const [moved] = await db.admin`select course_id, material_id, as_lecture, version from public.notes where id = ${id}`
    assert.deepEqual({ ...moved, course_id: String(moved.course_id) }, { course_id: String(courseA2), material_id: null, as_lecture: true, version: 3 })
    assert.deepEqual([...(await pages())], before)
  })

  test('deleting a lecture or a course keeps the note and its handwriting; the note loses that link', async () => {
    const [{ id: course }] = await as(db, student(a), (tx) => tx`insert into public.academy_courses (name) values ('A course to delete') returning id`)
    const [{ id: lecture }] = await as(db, student(a), (tx) => tx`insert into public.materials (kind, title, academy_course_id) values ('pdf', 'A lecture to delete', ${course}) returning id`)
    const linked = await as(db, student(a), (tx) => note(tx, { course_id: course, material_id: lecture }))
    const own = await as(db, student(a), (tx) => note(tx, { course_id: course, as_lecture: true }))
    await as(db, student(a), (tx) => ink(tx, linked))
    await as(db, student(a), (tx) => ink(tx, own))
    // A lecture is deleted by Lyceo's server, never by a student's own query.
    await db.admin`delete from public.materials where id = ${lecture}`
    const [afterLecture] = await db.admin`select course_id, material_id from public.notes where id = ${linked}`
    assert.deepEqual({ course_id: String(afterLecture.course_id), material_id: afterLecture.material_id }, { course_id: String(course), material_id: null })
    await as(db, student(a), (tx) => tx`delete from public.academy_courses where id = ${course}`)
    const left = await db.admin`select id, course_id from public.notes where id in ${db.admin([linked, own])}`
    assert.equal(left.length, 2)
    assert.ok(left.every((r) => r.course_id === null))
    const [{ entries }] = await db.admin`select count(*)::int as entries from public.note_ink where note_id in ${db.admin([linked, own])}`
    assert.equal(entries, 2)
  })

  test('deleting an account removes its notes and their handwriting, and nobody else’s', async () => {
    const c = await makeUser(db, 'c@example.com')
    const mine = await as(db, student(c), (tx) => note(tx))
    await as(db, student(c), (tx) => ink(tx, mine))
    const others = await db.admin`select count(*)::int as n from public.notes where user_id <> ${c}`
    await as(db, student(c), (tx) => tx`select public.delete_my_account()`)
    assert.equal((await db.admin`select id from public.notes where user_id = ${c}`).length, 0)
    assert.equal((await db.admin`select id from public.note_ink where note_id = ${mine}`).length, 0)
    assert.deepEqual([...(await db.admin`select count(*)::int as n from public.notes where user_id <> ${c}`)], [...others])
  })

  test('the migration adds no function and no trigger, and gives Lyceo’s server nothing', async () => {
    const triggers = await db.admin`select tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relname in ('notes', 'note_ink') and not t.tgisinternal`
    assert.deepEqual([...triggers], [])
    const grants = await db.admin`
      select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as can
      from information_schema.role_table_grants
      where table_schema = 'public' and table_name in ('notes', 'note_ink') and grantee in ('anon', 'authenticated', 'lyceo_server', 'service_role')
      group by table_name, grantee order by table_name, grantee`
    assert.deepEqual(
      grants.filter((g) => g.grantee !== 'service_role').map((g) => [g.table_name, g.grantee, g.can]),
      [
        ['note_ink', 'authenticated', 'INSERT,SELECT'],
        ['notes', 'authenticated', 'INSERT,SELECT,UPDATE'],
      ],
    )
    const secured = await db.admin`select relname, relrowsecurity from pg_class where relname in ('notes', 'note_ink') order by relname`
    assert.deepEqual([...secured].map((r) => [r.relname, r.relrowsecurity]), [['note_ink', true], ['notes', true]])
  })
})
