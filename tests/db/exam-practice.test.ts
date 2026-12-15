import test from 'node:test'
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { as, createTestDb, errorCode, makeUser, skipReason } from './harness'

test(
  'private exam evidence is owner scoped, revisioned and recoverable after a failed request',
  { skip: skipReason },
  async () => {
    const db = await createTestDb()
    try {
      const student = await makeUser(db, 'exam@example.test')
      const other = await makeUser(db, 'other@example.test')
      const [course] =
        await db.admin`insert into public.academy_courses(user_id,name) values(${student},'Responsible AI') returning id`
      const [exam] =
        await db.admin`insert into public.deadlines(user_id,course_id,title,due_on) values(${student},${course.id},'Final',current_date) returning id`
      const a = randomUUID(),
        b = randomUUID()
      const step = (op: string, ver: number, ticket: string | null, user = student) => db.server`
      select * from private.exam_practice_step(${user},${exam.id},${course.id},${op},${ver},${ticket},'{"example":true}'::jsonb)`
      const claims = await Promise.all([step('claim', 0, a), step('claim', 0, b)])
      assert.equal(claims[0].length + claims[1].length, 1)
      const winner = claims[0].length ? a : b
      const loser = winner === a ? b : a
      assert.equal((await step('save', 0, loser)).length, 0)
      await step('release', 0, winner)
      assert.equal((await step('claim', 0, loser)).length, 1)
      assert.equal((await step('save', 0, loser))[0].version, 1)
      assert.equal((await step('read', 0, null))[0].document.example, true)
      assert.equal((await step('read', 0, null, other)).length, 0)
      assert.equal((await step('claim', 1, a, other)).length, 0)
      assert.equal((await step('claim', 0, a)).length, 0)
      assert.equal(
        await errorCode(() =>
          as(db, { role: 'authenticated', sub: student }, (tx) => tx`select * from private.exam_practice`),
        ),
        '42501',
      )
      await db.admin`delete from public.deadlines where id=${exam.id}`
      assert.equal((await db.admin`select * from private.exam_practice`).length, 0)
    } finally {
      await db.close()
    }
  },
)
