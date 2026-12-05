// The showcase (app/lib/showcase): a simulated student's whole account, answered in the browser. These tests hold it
// to what it is for: the application's own pages can run on it, nothing in it is taken for a real record, and
// nothing it does reaches anywhere but the visitor's own browser.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readLab } from '../app/lib/figures/labs'
import { readFigure } from '../app/lib/figures/registry'
import { isInkEntry, isNoteDetails, visibleInk, type InkEntry, type Note } from '../app/lib/notes'
import { showcaseFetch } from '../app/lib/showcase/client'
import { COURSES, LECTURES } from '../app/lib/showcase/courses'
import { SHOWCASE_OFFERED, SHOWCASE_PREFIX, SHOWCASE_USER, enterShowcase, showcaseOn } from '../app/lib/showcase/mode'
import { SHOWCASE_STATE_KEY, ShowcaseError, createShowcase, type Store } from '../app/lib/showcase/server'

const memory = (m = new Map<string, string>()): Store & { map: Map<string, string> } => ({
  map: m,
  getItem: (k) => m.get(k) ?? null,
  setItem: (k, v) => void m.set(k, v),
  removeItem: (k) => void m.delete(k),
  keys: () => [...m.keys()],
})
const DAY = '2026-12-05'
const open = (tab = memory(), device = memory(), day = DAY) => ({ tab, device, showcase: createShowcase(day, tab, device) })
type Loose = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const get = (s: ReturnType<typeof createShowcase>, url: string) => s.answer('GET', url) as Loose
const refusal = (fn: () => unknown) => {
  try {
    fn()
  } catch (err) {
    assert.ok(err instanceof ShowcaseError, String(err))
    return `${err.status}: ${err.message}`
  }
  return 'answered'
}
const LECTURE_IDS = [1, 2, 3, 4, 5].flatMap((c) => [1, 2, 3].map((n) => c * 100 + n))
const NOTE = '2d9a1c3e-6b7f-4a10-9c2d-0f1e2a3b4c5d'
const file = (fields: Partial<Note> = {}) => ({ id: NOTE, topic: '', class_date: DAY, course_id: null, material_id: null, lesson_id: null, as_lecture: false, ...fields })
const stroke = (id: string, page = 1): InkEntry => ({ id, page, time: 1796000000500, mark: { kind: 'ink', ink: 'forest', points: [[10, 20, 50], [30, 40, 60]] } })

describe('the showcase’s switch', () => {
  test('is offered on a developer’s machine, and is never on where there is no browser', () => {
    assert.equal(SHOWCASE_OFFERED, true)
    assert.equal(showcaseOn(), false)
    assert.equal(enterShowcase(), false)
  })

  test('the student is plainly not a person: an id no account has and an address no mail reaches', () => {
    assert.equal(SHOWCASE_USER.id, 'synthetic-maya-rivera')
    assert.match(SHOWCASE_USER.email, /@example\.invalid$/)
    assert.doesNotMatch(SHOWCASE_USER.id, /^[0-9a-f]{8}-[0-9a-f]{4}-/)
  })
})

describe('the simulated student', () => {
  const { showcase } = open()

  test('has five courses, each with three lectures, an assignment and a reading', () => {
    const { courses } = get(showcase, '/api/academy/courses')
    assert.deepEqual(courses.map((c: Loose) => c.code), ['HIST 214', 'PHYS 141', 'MATH 241', 'ARTH 206', 'CSCI 136'])
    for (const course of courses) {
      const detail = get(showcase, `/api/academy/courses/${course.id}`)
      assert.deepEqual(detail.lectures.map((l: Loose) => l.role), ['lecture', 'lecture', 'lecture', 'assignment', 'reading'])
      assert.equal(detail.ideas.length, 6)
      assert.equal(detail.deadlines.length, 2)
      assert.equal(detail.course.name, course.name)
    }
    assert.equal(COURSES.length, 5)
    assert.deepEqual(Object.keys(LECTURES).map(Number), LECTURE_IDS)
  })

  test('is the same student every time on the same day: her answers, digested', () => {
    // Every answer a page asks for when it opens. On 5 December 2026 these were compared, value for value, with the
    // answers of the demonstration the founder approved; the digest holds them there. (One answer has one thing
    // more than the demonstration's: /api/features says Group Study is shown.)
    const asked = ['/api/features', '/api/calendar', '/api/academy', '/api/academy/courses', '/api/notes', '/api/sessions/8000']
      .concat([1, 2, 3, 4, 5].map((c) => `/api/academy/courses/${c}`))
      .concat([1, 2, 3, 4, 5].flatMap((c) => [1, 2, 3, 4, 5].map((n) => `/api/lectures/${c * 100 + n}`)))
      .concat([1, 2, 3, 4, 5].flatMap((c) => [1, 4, 5].map((n) => `/api/materials/${c * 100 + n}`)))
    const digest = createHash('sha256')
    for (const url of asked) digest.update(`${url}\n${JSON.stringify(get(showcase, url))}\n`)
    assert.equal(digest.digest('hex'), 'e74b64570b5edb027af255f17b0c8a08a55cff0fd9f057825b60d1288c8528f3')
    assert.deepEqual(open().showcase.answer('GET', '/api/academy'), showcase.answer('GET', '/api/academy'))
  })

  test('moves with the calendar: opened on another day, her dates are that day’s', () => {
    const later = open(memory(), memory(), '2027-03-10').showcase
    const academy = later.answer('GET', '/api/academy') as Loose
    assert.equal(academy.today, '2027-03-10')
    assert.deepEqual(academy.deadlines.map((d: Loose) => [d.daysLeft, d.dueOn]).slice(0, 2), [[2, '2027-03-12'], [4, '2027-03-14']])
    assert.equal((get(later, '/api/lectures/203').lecture.openedAt as string).slice(0, 10), '2027-03-10')
  })

  test('every figure in her lessons is one the application can draw', () => {
    let figures = 0
    const kinds = new Set<string>()
    for (const id of LECTURE_IDS) {
      const { lesson } = get(showcase, `/api/lectures/${id}`)
      const opening = [...(lesson.sections.s1 as string).matchAll(/:::figure\n([\s\S]*?)\n:::/g)]
      assert.equal(opening.length, 1, `lecture ${id} opens with one figure`)
      for (const text of Object.values(lesson.sections) as string[]) {
        const blocks = [...text.matchAll(/:::figure\n([\s\S]*?)\n:::/g)]
        assert.ok(blocks.length <= 2)
        for (const [, raw] of blocks) {
          const lab = readLab(raw)
          if (lab) kinds.add(`lab:${lab.id}`)
          else {
            const read = readFigure(raw)
            assert.ok(read.ok, `lecture ${id}: ${read.ok ? '' : read.message}`)
            kinds.add(read.spec.type)
          }
          figures++
        }
      }
    }
    assert.equal(figures, 21)
    assert.deepEqual([...kinds].sort(), ['atlas_3d', 'bst_search', 'gradient_field', 'lab:commuter-table', 'lab:planet-orbit', 'lab:smooth-track', 'lab:three-world-drop', 'normal_distribution'])
  })

  test('her learning identity says it is a demonstration', () => {
    const identity = showcase.identity()
    assert.equal(identity.mode, 'demo')
    assert.equal(identity.assignment?.archetype, 'architect')
    assert.equal(identity.patterns.length, 3)
    assert.match(JSON.stringify(identity.evolution), /illustrative profile/)
  })
})

describe('practice in the showcase', () => {
  test('a Quick Check: started, hinted, answered, finished, and in her record', () => {
    const { showcase } = open()
    const before = get(showcase, '/api/academy/courses/2')
    const { sessionId } = showcase.answer('POST', '/api/sessions', { courseId: 2 }) as Loose
    assert.equal(sessionId, 8001)
    let view = get(showcase, '/api/sessions/8001')
    assert.deepEqual([view.questions, view.answered, view.current, view.hintsLeft, view.summary], [2, 0, 'q1', 1, null])
    // The skill that needs practice comes first; every question is one of the course's own.
    assert.equal(view.skillNames[view.steps[0].item.skill_id], before.ideas.find((i: Loose) => i.state === 'needs_practice').name)
    showcase.answer('POST', '/api/sessions/8001/hint', { itemId: 'q1' })
    view = get(showcase, '/api/sessions/8001')
    assert.equal(view.hints.length, 1)
    assert.equal(view.hintsLeft, 0)
    const first = showcase.answer('POST', '/api/sessions/8001/answer', { itemId: 'q1', answer: 'B', activeSeconds: 40 }) as Loose
    assert.equal(first.verdict, 'correct')
    assert.equal(first.view.steps[0].answers[0].mode, 'assisted')
    // An answer is given once: sending another changes nothing.
    showcase.answer('POST', '/api/sessions/8001/answer', { itemId: 'q1', answer: 'A', activeSeconds: 41 })
    const second = showcase.answer('POST', '/api/sessions/8001/answer', { itemId: 'q2', answer: 'A', activeSeconds: 90 }) as Loose
    assert.equal(second.view.steps[0].answers.length, 1)
    assert.equal(second.view.steps[1].answers[0].mode, 'independent')
    const { summary } = showcase.answer('POST', '/api/sessions/8001/finish', { activeSeconds: 100 }) as Loose
    assert.equal(summary.finished, true)
    assert.equal(summary.withHelp.length, 1)
    assert.equal(summary.onYourOwn.length + summary.toPractice.length, 1)
    assert.equal(summary.minutes, 2)
    const after = get(showcase, '/api/academy/courses/2')
    assert.equal(after.course.conceptsChecked, before.course.conceptsChecked + 2)
    assert.equal(get(showcase, '/api/academy').sinceLastTime.sessionId, 8001)
    // Finishing twice records it once.
    showcase.answer('POST', '/api/sessions/8001/finish', { activeSeconds: 100 })
    assert.equal(get(showcase, '/api/academy/courses/2').course.conceptsChecked, after.course.conceptsChecked)
  })

  test('one answer never confirms a skill, and never takes a confirmation away', () => {
    for (const letter of ['A', 'B', 'C']) {
      const { showcase } = open()
      const ideas = () => get(showcase, '/api/academy/courses/1').ideas as Loose[]
      const before = ideas()
      const { sessionId } = showcase.answer('POST', '/api/sessions', { courseId: 1, skillIds: before.map((i) => i.id) }) as Loose
      const verdicts = new Map<number, string>()
      for (const step of get(showcase, `/api/sessions/${sessionId}`).steps as Loose[])
        verdicts.set(step.item.skill_id, (showcase.answer('POST', `/api/sessions/${sessionId}/answer`, { itemId: step.item.id, answer: letter }) as Loose).verdict)
      showcase.answer('POST', `/api/sessions/${sessionId}/finish`, {})
      assert.equal(verdicts.size, 6)
      for (const was of before) {
        const now = ideas().find((i) => i.id === was.id)!
        // What was confirmed (or due for review) stays so, right or wrong; anything else is learning or needs practice.
        if (was.confirmedOn) assert.deepEqual([now.state, now.confirmedOn], [was.state, was.confirmedOn], `${was.name}, answered ${letter}`)
        else assert.equal(now.state, verdicts.get(was.id) === 'correct' ? 'learning' : 'needs_practice', `${was.name}, answered ${letter}`)
        assert.equal(now.tree.evidence.answers, was.tree.evidence.answers + 1)
      }
      assert.equal(ideas().filter((i) => i.state === 'confirmed').length, before.filter((i) => i.state === 'confirmed').length)
    }
  })

  test('paused practice is not recorded; practice outside her courses is refused', () => {
    const { showcase } = open()
    const before = get(showcase, '/api/academy').learner.answers
    const { sessionId } = showcase.answer('POST', '/api/sessions', { courseId: 3, materialId: 301 }) as Loose
    showcase.answer('POST', `/api/sessions/${sessionId}/answer`, { itemId: 'q1', answer: 'A' })
    assert.equal((showcase.answer('POST', `/api/sessions/${sessionId}/finish`, { pause: true }) as Loose).summary.finished, false)
    assert.equal(get(showcase, '/api/academy').learner.answers, before)
    assert.equal(refusal(() => showcase.answer('POST', '/api/sessions', { courseId: 3, skillIds: [1, 2] })), '400: Choose a topic from this course.')
    assert.equal(refusal(() => showcase.answer('POST', '/api/sessions', { courseId: 42 })), '400: Choose a demo course.')
    assert.equal(refusal(() => showcase.answer('GET', '/api/sessions/9999')), '404: This practice is not part of Maya’s record.')
  })
})

describe('her exams, lectures and notes', () => {
  test('an exam is added, its topics changed, marked done and removed', () => {
    const { showcase } = open()
    const { deadline } = showcase.answer('POST', '/api/academy/deadlines', { courseId: 4, title: 'Studio critique', kind: 'exam', dueOn: '2026-12-20', topics: 'Occlusion' }) as Loose
    assert.equal(deadline.id, 101)
    let academy = get(showcase, '/api/academy')
    assert.deepEqual(academy.deadlines.find((d: Loose) => d.id === 101), { ...deadline, courseName: 'Looking at Renaissance Art', daysLeft: 15 })
    showcase.answer('PATCH', '/api/academy/deadlines/101', { topics: 'Occlusion\nLight direction', dueOn: '2026-12-06' })
    academy = get(showcase, '/api/academy')
    assert.equal(academy.deadlines[0].id, 101)
    assert.equal(academy.deadlines[0].topics, 'Occlusion\nLight direction')
    showcase.answer('PATCH', '/api/academy/deadlines/101', { completed: true })
    assert.equal(get(showcase, '/api/academy').deadlines.some((d: Loose) => d.id === 101), false)
    // A course keeps what was done; My Academy lists what is still ahead.
    assert.equal(get(showcase, '/api/academy/courses/4').deadlines.find((d: Loose) => d.id === 101).completedAt, DAY)
    showcase.answer('DELETE', '/api/academy/deadlines/21')
    assert.equal(get(showcase, '/api/academy/courses/2').course.nextDeadline.id, 22)
    assert.equal(refusal(() => showcase.answer('POST', '/api/academy/deadlines', { courseId: 77, title: 'x', kind: 'exam', dueOn: DAY })), '400: Choose a demo course.')
  })

  test('a lecture keeps where she is, and Ask Lyceo answers from the lecture with no model', () => {
    const { showcase } = open()
    showcase.answer('PUT', '/api/lectures/302/progress', { completed: ['s1', 's2', 's3'], currentSection: 's3' })
    showcase.answer('PATCH', '/api/lectures/302/depth', { depth: 'deep' })
    const lecture = get(showcase, '/api/lectures/302')
    assert.deepEqual([lecture.lesson.completed.length, lecture.lesson.currentSection, lecture.depth], [3, 's3', 'deep'])
    assert.equal(get(showcase, '/api/academy/courses/3').lectures.find((l: Loose) => l.id === 302).completed, 3)
    const { content } = showcase.answer('POST', '/api/lectures/302/ask', { message: 'Why?', context: { sectionId: 's1' } }) as Loose
    assert.match(content, /^From Maya’s practice notes: /)
    const messages = get(showcase, '/api/lectures/302').messages
    assert.deepEqual(messages.slice(-2).map((m: Loose) => [m.role, m.content]), [['student', 'Why?'], ['lyceo', content]])
    showcase.answer('DELETE', '/api/lectures/302/messages')
    assert.deepEqual(get(showcase, '/api/lectures/302').messages, [])
  })

  test('she has seven notes with their handwriting, one of them a lecture of its own', () => {
    const { showcase } = open()
    const { notes } = get(showcase, '/api/notes')
    assert.equal(notes.length, 7)
    assert.ok(notes.every((n: Note) => isNoteDetails(n)))
    assert.deepEqual(get(showcase, '/api/notes?course=3&lectures=1').notes.map((n: Note) => [n.topic, n.class_date, n.as_lecture]), [['Conditional probability', '2026-11-15', true]])
    for (const note of notes as Note[]) {
      const page = get(showcase, `/api/notes/${note.id}/ink?page=1`)
      assert.equal(page.storage, 'device')
      assert.equal(page.lastPage, 1)
      assert.ok(page.entries.length > 150, `${note.topic}: ${page.entries.length} strokes`)
      assert.ok(page.entries.every(isInkEntry))
      assert.equal(visibleInk(page.entries, 1).length, page.entries.length)
      // Asked again by a page that has them all: told so, and not sent them again.
      assert.deepEqual(get(showcase, `/api/notes/${note.id}/ink?page=1&known=${page.entries.length}`), { unchanged: true, entries: [], lastPage: 1, storage: 'device' })
    }
  })

  test('a note the visitor writes is kept on the device, filed where it can be, and saved over only in turn', () => {
    const { showcase, device } = open()
    const started = showcase.answer('POST', '/api/notes', file()) as Note
    assert.equal(started.version, 1)
    assert.deepEqual(showcase.answer('POST', '/api/notes', file({ topic: 'A retry' })), started)
    const filed = showcase.answer('PATCH', '/api/notes', file({ version: 1, topic: ' Stacks ', course_id: 5, as_lecture: true })) as Note
    assert.deepEqual([filed.version, filed.topic, filed.course_id, filed.as_lecture], [2, 'Stacks', 5, true])
    assert.equal(refusal(() => showcase.answer('PATCH', '/api/notes', file({ version: 1, topic: 'Stale' }))), '409: This note changed. Reopen its details and try again.')
    assert.equal(refusal(() => showcase.answer('PATCH', '/api/notes', file({ version: 2, course_id: 77 }))), '400: Choose a course in My Academy.')
    assert.equal(refusal(() => showcase.answer('PATCH', '/api/notes', file({ version: 2, course_id: 5, material_id: 301 }))), '400: Choose a lecture from this course.')
    assert.equal(refusal(() => showcase.answer('PATCH', '/api/notes', file({ version: 2, as_lecture: true }))), '400: Invalid note details.')
    assert.equal(refusal(() => showcase.answer('PATCH', '/api/notes', file({ id: '7e1f0a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b', version: 1 }))), '404: Note not found.')
    const a = stroke('00000000-0000-4000-8000-0000000000a1')
    assert.deepEqual(showcase.answer('POST', `/api/notes/${NOTE}/ink`, a), { ok: true })
    showcase.answer('POST', `/api/notes/${NOTE}/ink`, { ...a, mark: { kind: 'page' } })
    showcase.answer('POST', `/api/notes/${NOTE}/ink`, { id: '00000000-0000-4000-8000-0000000000a2', page: 3, time: 1, mark: { kind: 'page' } })
    assert.deepEqual(get(showcase, `/api/notes/${NOTE}/ink?page=1`), { entries: [a], lastPage: 3, storage: 'device' })
    assert.equal(refusal(() => showcase.answer('POST', `/api/notes/${NOTE}/ink`, { ...a, id: 'x' })), '400: Invalid stroke.')
    assert.equal(refusal(() => showcase.answer('GET', `/api/notes/${NOTE}/ink?page=0`)), '400: Invalid notebook page.')
    assert.equal(refusal(() => showcase.answer('GET', '/api/notes/00000000-0000-4000-8000-00000000dead/ink')), '404: Note not found.')
    assert.ok(device.keys().length === 3 && device.keys().every((k) => k.startsWith(SHOWCASE_PREFIX)))
    // Moving the note keeps its pages.
    showcase.answer('PATCH', '/api/notes', file({ version: 2, topic: 'Stacks', course_id: 3, material_id: 301 }))
    assert.deepEqual(get(showcase, `/api/notes/${NOTE}/ink?page=1`).entries, [a])
    // Something else under the showcase's names on the device, which is not a note, is not taken for one.
    device.setItem(`${SHOWCASE_PREFIX}note-file.junk`, '{"id":"x"}')
    device.setItem(`${SHOWCASE_PREFIX}note-ink.${NOTE}.junk`, 'not json')
    assert.equal(get(showcase, '/api/notes').notes.length, 8)
    assert.equal(get(showcase, `/api/notes/${NOTE}/ink?page=1`).entries.length, 1)
  })
})

describe('what the showcase keeps, and what it does not do', () => {
  test('what a visitor did is kept for the tab under one name, and is there when the showcase is opened again', () => {
    const tab = memory()
    const device = memory()
    const first = createShowcase(DAY, tab, device)
    assert.deepEqual(tab.keys(), [])
    first.answer('POST', '/api/sessions', { courseId: 3 })
    first.answer('POST', '/api/sessions/8001/answer', { itemId: 'q1', answer: 'A' })
    first.answer('POST', '/api/sessions/8001/finish', {})
    first.answer('PUT', '/api/lectures/101/progress', { completed: ['s1'], currentSection: 's2' })
    first.answer('PATCH', '/api/academy/deadlines/31', { completed: true })
    first.saveProfile({ career: 'Mathematics', learning_style: 'verbal' })
    first.saveProfile({})
    assert.deepEqual(tab.keys(), [SHOWCASE_STATE_KEY])
    assert.deepEqual(device.keys(), [])
    const again = createShowcase(DAY, tab, device)
    for (const url of ['/api/academy', '/api/academy/courses/3', '/api/lectures/101', '/api/sessions/8001']) assert.deepEqual(again.answer('GET', url), first.answer('GET', url), url)
    assert.deepEqual(again.profile(), { career: 'Mathematics', learning_style: 'verbal' })
    // Storage that cannot be read, or holds something else, is a fresh start and not a failure.
    assert.deepEqual(createShowcase(DAY, memory(new Map([[SHOWCASE_STATE_KEY, 'not json']])), memory()).answer('GET', '/api/academy'), open().showcase.answer('GET', '/api/academy'))
  })

  test('an answer is a copy: nothing a page does to one changes her', () => {
    const { showcase } = open()
    const academy = get(showcase, '/api/academy')
    academy.courses.length = 0
    academy.learner.answers = -1
    get(showcase, '/api/lectures/101').lesson.sections.s1 = ''
    assert.equal(get(showcase, '/api/academy').courses.length, 5)
    assert.ok(get(showcase, '/api/academy').learner.answers > 0)
    assert.ok(get(showcase, '/api/lectures/101').lesson.sections.s1.length > 500)
  })

  test('what her account cannot do is refused in a sentence, as the routes would refuse it', () => {
    const { showcase } = open()
    const outside = '400: This action is outside Maya’s offline demonstration. You can explore courses, lessons, exam practice and all progress reports.'
    for (const [method, url] of [
      ['POST', '/api/materials'],
      ['POST', '/api/lectures/101/lesson'],
      ['POST', '/api/calendar/connect'],
      ['POST', '/api/account/delete'],
      ['GET', '/api/review'],
      ['GET', '/api/learner'],
      ['POST', '/api/synthesize'],
      ['PUT', '/api/academy/courses/1/order'],
      ['GET', '/api/materials/999'],
      ['GET', '/api/lectures/999'],
      ['GET', '/api/anything/else'],
    ])
      assert.equal(refusal(() => showcase.answer(method, url, {})), outside, `${method} ${url}`)
    assert.equal(refusal(() => showcase.answer('GET', '/api/academy/courses/42')), '404: Course not found.')
    assert.deepEqual(get(showcase, '/api/calendar'), { configured: false, connected: false, expired: false, email: null, canSeeBusy: false, canWrite: false, lastSyncedAt: null })
    assert.deepEqual(get(showcase, '/api/features'), { learningLoop: true, knowledgeTree: true, knowledgeTreeCinematic: true, accountDeletion: false, groupStudy: true })
  })

  test('in a browser it answers as fetch would, and asks nothing of the network', async () => {
    const tab = memory()
    const device = memory()
    const storage = (store: Store & { map: Map<string, string> }) => new Proxy(store, { ownKeys: () => [...store.map.keys()], getOwnPropertyDescriptor: (_t, k) => (store.map.has(String(k)) ? { enumerable: true, configurable: true, value: 1 } : undefined) })
    const realFetch = globalThis.fetch
    let network = 0
    globalThis.fetch = (() => {
      network++
      throw new Error('the showcase reached for the network')
    }) as typeof fetch
    Object.assign(globalThis, { window: { sessionStorage: storage(tab), localStorage: storage(device) } })
    try {
      const academy = await showcaseFetch('/api/academy?today=2026-12-05&tz=UTC')
      assert.deepEqual([academy.status, academy.headers.get('content-type')], [200, 'application/json'])
      assert.equal(((await academy.json()) as Loose).courses.length, 5)
      const started = await showcaseFetch('/api/sessions', { method: 'POST', body: JSON.stringify({ courseId: 2 }) })
      assert.deepEqual(await started.json(), { sessionId: 8001 })
      const refused = await showcaseFetch('/api/materials', { method: 'POST', body: '{}' })
      assert.equal(refused.status, 400)
      assert.match(((await refused.json()) as Loose).error, /outside Maya’s offline demonstration/)
      const missing = await showcaseFetch('/api/sessions/9999')
      assert.deepEqual([missing.status, await missing.json()], [404, { error: 'This practice is not part of Maya’s record.' }])
      const broken = await showcaseFetch('/api/notes', { method: 'POST', body: '{not json' })
      assert.equal(broken.status, 400)
      assert.equal(network, 0)
      assert.deepEqual([...tab.map.keys()], [SHOWCASE_STATE_KEY])
    } finally {
      globalThis.fetch = realFetch
      Reflect.deleteProperty(globalThis, 'window')
    }
  })
})
