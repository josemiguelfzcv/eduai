import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { materialRoles } from '../../app/lib/material-types'
import { as, createTestDb, errorCode, makeUser, skipReason } from './harness'

test('existing course files keep their types and students can save every material type after the upgrade', { skip: skipReason }, async () => {
  const migration = '0019_review_problems.sql'
  const db = await createTestDb({ before: migration })
  try {
    const student = await makeUser(db, 'files@example.test')
    const add = (role: string) => as(db, { role: 'authenticated', sub: student }, (tx) =>
      tx`insert into public.materials (title, kind, role) values ('File', 'pdf', ${role}) returning role`)
    for (const role of materialRoles.filter((r) => r !== 'review_problems')) await add(role)
    assert.equal(await errorCode(() => add('review_problems')), '23514')
    const before = await db.admin`select id, role from public.materials order by id`
    await db.admin.unsafe(readFileSync(new URL('../../supabase/migrations/' + migration, import.meta.url), 'utf8'))
    assert.deepEqual(await db.admin`select id, role from public.materials order by id`, before)
    for (const role of materialRoles) assert.equal((await add(role))[0].role, role)
    const [edited] = await as(db, { role: 'authenticated', sub: student }, (tx) =>
      tx`update public.materials set role = 'review_problems' where id = ${before[0].id} returning role`)
    assert.equal(edited.role, 'review_problems')
    assert.equal(await errorCode(() => add('invalid')), '23514')
  } finally {
    await db.close()
  }
})
