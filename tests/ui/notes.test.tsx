import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { Notebook } from '../../app/components/notes/Notebook'
import { OrganizeNote } from '../../app/components/notes/OrganizeNote'
import { Paper } from '../../app/components/notes/Paper'
import { GLOBAL_PLACES } from '../../app/components/shell/Sidebar'
import type { AcademyCourse } from '../../app/lib/academy'
import type { InkStroke, Note } from '../../app/lib/notes'

// Note taking as the student meets it: where it is in the application, what a note opens as, and the form that files
// one. What a pen does on the page, and two devices on one account, are checked in a browser (docs/student-workspace).

const root = join(import.meta.dirname, '../..')
const readSource = (path: string) => readFileSync(join(root, path), 'utf8')
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const NOTE: Note = { id: '2d9a1c3e-6b7f-4a10-9c2d-0f1e2a3b4c5d', version: 1, topic: '', class_date: '2026-11-15', course_id: null, material_id: null, lesson_id: null, as_lecture: false }
const COURSES = [
  { id: 3, code: 'MATH 241', name: 'Probability and Inference' },
  { id: 9, code: null, name: 'Probability' },
] as AcademyCourse[]
const nothing = () => {}
const form = (note: Note) => renderToStaticMarkup(<OrganizeNote note={note} courses={COURSES} onSaved={nothing} onCancel={nothing} onConflict={nothing} />)
const selected = (html: string, label: string) => {
  const select = html.match(new RegExp(`<select aria-label="${label}"[^>]*>(.*?)</select>`))?.[1]
  return select === undefined ? null : (select.match(/<option value="([^"]*)" selected="">/)?.[1] ?? '')
}

describe('where Note taking is', () => {
  test('in the main panel’s navigation, between Exam Readiness and Global Progress, and lit on a course’s notes too', () => {
    assert.deepEqual(GLOBAL_PLACES.map((p) => p.label), ['My Academy', 'Study Plan', 'Exam Readiness', 'Note taking', 'Global Progress'])
    const place = GLOBAL_PLACES.find((p) => p.label === 'Note taking')!
    assert.equal(place.href, '/notes')
    assert.deepEqual(['/notes', '/courses/3/notes', '/courses/3', '/notes/extra', '/courses/3/lectures'].map(place.match), [true, true, false, false, false])
  })

  test('has a page for the account and one for each course, inside the application’s frame', () => {
    assert.ok(existsSync(join(root, 'app/notes/page.tsx')))
    assert.ok(existsSync(join(root, 'app/courses/[id]/notes/page.tsx')))
    assert.match(readSource('app/components/shell/Frame.tsx'), /const INSIDE = \[[^\]]*'\/notes'/)
    assert.match(readSource('app/components/shell/Search.tsx'), /\{ kind: 'Page', label: 'Note taking', href: '\/notes' \}/)
    assert.match(readSource('app/components/shell/Breadcrumbs.tsx'), /label: 'Note taking'/)
  })

  test('is reached from a course, from a lecture, and from the course’s list of lectures', () => {
    assert.match(readSource('app/courses/[id]/page.tsx'), /href=\{`\/courses\/\$\{course\.id\}\/notes`\}/)
    assert.match(readSource('app/components/learn/LessonView.tsx'), /\/courses\/\$\{courseId\}\/notes\?lecture=m-\$\{view\.lecture\.id\}/)
    assert.match(readSource('app/courses/[id]/lectures/page.tsx'), /<LecturesFromNotes key=\{courseId\} course=\{courseId\} \/>/)
  })
})

describe('a note’s pages', () => {
  test('open to read on a computer, on page 1, with the note’s name on them', () => {
    const html = renderToStaticMarkup(<Notebook user="u" noteId={NOTE.id} title="Conditional probability" />)
    assert.match(html, /<section class="nb-book" aria-label="Conditional probability notebook">/)
    assert.match(html, /<button type="button" aria-pressed="true">Read<\/button><button type="button" aria-pressed="false">Write<\/button>/)
    assert.match(text(html), /Page 1 of 1/)
    // The tools to write with, and the page to add, come with Write.
    assert.doesNotMatch(html, /Eraser|\+ Page|Undo stroke/)
    assert.match(html, /<span role="status">Opening notebook…<\/span>/)
    assert.match(html, /aria-label="Conditional probability · page 1 · 0 ink strokes"/)
  })

  test('are a picture with a name, and a surface that takes the pen only when writing', () => {
    const strokes = [{ id: 'a', page: 1, time: 1, mark: { kind: 'ink', ink: 'forest', points: [[1, 2, 50]] } }] as InkStroke[]
    const reading = renderToStaticMarkup(<Paper strokes={strokes} write={false} ink="forest" tool="pen" commit={nothing} label="Bayes · page 1" />)
    assert.match(reading, /<div class="nb-paper" data-writing="false"><canvas role="img" aria-label="Bayes · page 1 · 1 ink strokes"><\/canvas><canvas aria-label="Handwriting surface"><\/canvas><\/div>/)
    assert.match(renderToStaticMarkup(<Paper strokes={[]} write ink="blue" tool="eraser" commit={nothing} label="x" />), /data-writing="true"/)
    const css = readSource('app/components/notes/notes.css')
    // Writing, a finger must not scroll the page under the pen; reading, it must.
    assert.match(css, /\.nb-paper\[data-writing=['"]?true['"]?\][^{]*\{[^}]*touch-action:\s*none/)
    // A finger writes nothing: the page takes a pen or a mouse.
    assert.match(readSource('app/components/notes/Paper.tsx'), /e\.pointerType === 'touch'/)
  })
})

describe('organizing a note', () => {
  test('an unfiled note is asked for a topic, a date and a course, and nothing about lectures', () => {
    const html = form(NOTE)
    assert.match(html, /<form class="note-details" aria-label="Organize note">/)
    assert.match(html, /<input autofocus="" maxLength="160" placeholder="e\.g\. Conditional probability" value=""\/>/)
    assert.match(html, /<input type="date" required="" value="2026-11-15"\/>/)
    assert.equal(selected(html, 'Course'), '')
    assert.match(html, /<option value="" selected="">Unfiled<\/option><option value="3">MATH 241 · Probability and Inference<\/option><option value="9">Probability<\/option>/)
    assert.equal(selected(html, 'File as'), null)
    assert.equal(selected(html, 'Linked lecture'), null)
  })

  test('in a course it is class notes, which may go with a lecture, or a lecture of its own, which goes with none', () => {
    const plain = form({ ...NOTE, course_id: 3 })
    assert.equal(selected(plain, 'Course'), '3')
    assert.equal(selected(plain, 'File as'), 'notes')
    assert.equal(selected(plain, 'Linked lecture'), '')
    assert.match(plain, /<option value="notes" selected="">Class notes<\/option><option value="lecture">A lecture from my notes<\/option>/)

    const own = form({ ...NOTE, course_id: 9, as_lecture: true })
    assert.equal(selected(own, 'File as'), 'lecture')
    assert.equal(selected(own, 'Linked lecture'), null)
    assert.match(text(own), /This note will open directly from the course’s Lectures list\./)
  })

  test('keeps showing the lecture and the course a note has, before their names are known', () => {
    const linked = form({ ...NOTE, course_id: 3, material_id: 301 })
    assert.equal(selected(linked, 'Linked lecture'), 'm-301')
    assert.match(linked, /<option value="m-301" selected="">Current linked lecture<\/option>/)
    const elsewhere = form({ ...NOTE, course_id: 77, lesson_id: 12 })
    assert.equal(selected(elsewhere, 'Course'), '77')
    assert.match(elsewhere, /<option value="77" selected="">Current course<\/option>/)
    assert.equal(selected(elsewhere, 'Linked lecture'), 'l-12')
  })
})
