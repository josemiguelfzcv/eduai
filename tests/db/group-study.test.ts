import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, test } from 'node:test'
import { createTestDb, makeUser, skipReason, type TestDb } from './harness'

describe('Group Study rooms', { skip: skipReason }, () => {
  let db: TestDb
  let host: string, friend: string, outsider: string
  before(async () => {
    db = await createTestDb()
    host = await makeUser(db, 'host@example.test')
    friend = await makeUser(db, 'friend@example.test')
    outsider = await makeUser(db, 'other@example.test')
  })
  after(async () => { await db?.close() })
  async function open(mode: 'relay' | 'table') {
    const id = randomUUID()
    await db.server`select private.open_study_room(${host},${id},${mode},'Solve a new problem','Host')`
    return id
  }
  async function read(id: string, sub: string) {
    const [r] = await db.server`select private.read_study_room(${sub},${id}) as room`
    return r.room
  }
  async function join(id: string) {
    const { invitation } = await read(id, host)
    await db.server`select private.join_study_room(${friend},${invitation}, 'Friend')`
    return invitation
  }
  const write = (id: string, sub: string, last: number, text: string, key = randomUUID(), pass = false) =>
    db.server`select private.write_study_move(${sub},${id},${key},${last},${text},${pass})`
  test('a private relay rotates seats, accepts a retry once and closes to new writers', async () => {
    const id = await open('relay')
    const token = await join(id)
    assert.equal(await read(id, outsider), null)
    assert.equal((await read(id, friend)).invitation, null)
    assert.equal((await db.server`select * from private.my_study_rooms(${outsider})`).length, 0)
    await assert.rejects(write(id, outsider, 0, 'outside'))
    await assert.rejects(write(id, friend, 0, 'not my turn'))
    const key = randomUUID()
    await Promise.all([write(id, host, 0, 'Define the event', key), write(id, host, 0, 'Define the event', key)])
    const r = await read(id, friend)
    assert.equal(r.moves.length, 1)
    assert.equal(r.nextSeat, r.mySeat)
    await assert.rejects(write(id, friend, 0, 'based on stale turn'))
    await write(id, friend, r.moves[0].id, 'Count the outcomes')
    assert.equal((await read(id, host)).moves.length, 2)
    await assert.rejects(db.server`select private.close_study_room(${friend},${id})`)
    await db.server`select private.close_study_room(${host},${id})`
    await assert.rejects(write(id, host, 0, 'after close'))
    await assert.rejects(db.server`select private.join_study_room(${outsider},${token},'Late')`)
  })
  test('friends can write simultaneously at an open table', async () => {
    const id = await open('table')
    await join(id)
    await Promise.all([write(id, host, 0, 'Question'), write(id, friend, 0, 'Worked example')])
    assert.equal((await read(id, friend)).moves.length, 2)
    await assert.rejects(write(id, friend, 0, '', randomUUID(), true))
  })
})
