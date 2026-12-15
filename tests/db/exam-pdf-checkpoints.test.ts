import test from 'node:test'
import { strict as assert } from 'node:assert'
import { PdfReadInProgress, readWithCheckpoints, type PdfBatch } from '../../app/lib/server/exam-pdf-checkpoints'
import { closeTrustedDb } from '../../app/lib/server/trusted-db'
import { as, createTestDb, errorCode, makeUser, skipReason } from './harness'

test('exam PDF reading survives reconnection, resumes at gaps and shares only suitable completed pages', { skip: skipReason }, async () => {
  const db = await createTestDb()
  const originalUrl = process.env.LYCEO_SERVER_DATABASE_URL
  process.env.LYCEO_SERVER_DATABASE_URL = db.serverUrl
  try {
    const student = await makeUser(db, 'reader@example.test')
    const other = await makeUser(db, 'other-reader@example.test')
    const [course] = await db.admin`insert into public.academy_courses(user_id,name) values (${student},'Responsible AI') returning id`
    const [exam] = await db.admin`insert into public.deadlines(user_id,course_id,title,kind,due_on)
      values (${student},${course.id},'Midterm','exam',current_date) returning id`
    const file = { examId: Number(exam.id), digest: 'a'.repeat(64) }
    const source = { materialId: 15 }
    await db.admin`insert into public.materials(id,user_id,academy_course_id,kind,title,storage_key,status)
      overriding system value values (15,${student},${course.id},'pdf','Slides',${'materials/' + student + '/15'},'uploaded')`
    const fromMaterial = (page: number, read: (p: number) => Promise<PdfBatch>, strict = false, all = false) =>
      readWithCheckpoints(student, course.id, source, strict ? 'review_problems' : 'lecture', page, !all, read)
    const cachedOnly = async (): Promise<never> => { throw new Error('Unexpected PDF read') }
    const pageText = (page: number): PdfBatch => ({ text: 'Page ' + page, totalPages: 3, nextPage: page < 3 ? page + 1 : null })

    const attempted: number[] = []
    await assert.rejects(fromMaterial(1, async page => {
      attempted.push(page)
      if (page === 2) throw new Error('Interrupted')
      return pageText(page)
    }, false, true), /Interrupted/)
    assert.deepEqual(attempted, [1, 2])
    await closeTrustedDb()
    await fromMaterial(3, async page => pageText(page))
    assert.equal((await fromMaterial(1, cachedOnly)).nextPage, 2)
    const resumed: number[] = []
    const result = await fromMaterial(1, async page => {
      resumed.push(page)
      return { ...pageText(page), nativeOnlyPages: [2] }
    }, false, true)
    assert.deepEqual(resumed, [2])
    assert.deepEqual(result, { text: 'Page 1\n\nPage 2\n\nPage 3', totalPages: 3, nextPage: null, nativeOnlyPages: [2] })
    assert.equal((await fromMaterial(1, cachedOnly, true)).nextPage, 2)
    await assert.rejects(fromMaterial(2, async () => { throw new Error('Still illegible') }, true), /Still illegible/)
    assert.deepEqual(await fromMaterial(1, cachedOnly), result)
    await fromMaterial(2, async page => ({ ...pageText(page), text: '$x^2$' }), true)
    assert.equal((await fromMaterial(1, cachedOnly, true)).text, 'Page 1\n\n$x^2$\n\nPage 3')

    const call = (digest: string, read: (page: number) => Promise<PdfBatch>, owner = student) =>
      readWithCheckpoints(owner, course.id, { ...file, digest }, 'review_problems', 1, true, read)
    let started!: () => void
    const reading = new Promise<void>(resolve => { started = resolve })
    let finish!: (value: PdfBatch) => void
    const answer = new Promise<PdfBatch>(resolve => { finish = resolve })
    const first = call(file.digest, async () => { started(); return answer })
    await reading
    try {
      await assert.rejects(call(file.digest, cachedOnly), PdfReadInProgress)
    } finally {
      finish({ text: 'Original', nextPage: null, totalPages: 1 })
      await first
    }
    assert.equal((await call(file.digest, cachedOnly)).text, 'Original')
    assert.equal((await call('b'.repeat(64), async () => ({ text: 'Replacement', nextPage: null, totalPages: 1 }))).text, 'Replacement')
    await assert.rejects(call(file.digest, cachedOnly, other), { status: 404 })
    await assert.rejects(readWithCheckpoints(other, course.id, source, 'lecture', 1, true, cachedOnly), { status: 404 })
    assert.equal(await errorCode(() => as(db, { role: 'authenticated', sub: student }, tx => tx`select * from private.exam_pdf_checkpoints`)), '42501')
    assert.equal(await errorCode(() => db.server`select * from private.exam_pdf_checkpoints`), '42501')
    await db.admin`delete from public.deadlines where id=${exam.id}`
    assert.equal((await db.admin`select * from private.exam_pdf_checkpoints where exam_id is not null`).length, 0)
    assert.equal((await fromMaterial(1, cachedOnly)).totalPages, 3)
    await db.admin`delete from public.materials where id=15`
    assert.equal((await db.admin`select * from private.exam_pdf_checkpoints`).length, 0)
  } finally {
    await closeTrustedDb()
    if (originalUrl === undefined) delete process.env.LYCEO_SERVER_DATABASE_URL
    else process.env.LYCEO_SERVER_DATABASE_URL = originalUrl
    await db.close()
  }
})
