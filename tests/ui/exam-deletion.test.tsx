import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DatedDeadline } from '../../app/lib/academy'

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'

const exam: DatedDeadline = {
  id: 42,
  courseId: 4,
  title: 'Final — trial with two lectures',
  kind: 'exam',
  dueOn: '2026-12-15',
  topics: null,
  completedAt: null,
  daysLeft: 0,
  courseName: 'Responsible AI',
}
const nothing = () => {}

test('exam deletion identifies the selected exam and explains the irreversible scope before confirmation', async () => {
  const { DeleteExamDialogView } = await import('../../app/components/exams/DeleteExamDialog')
  const html = renderToStaticMarkup(
    <DeleteExamDialogView exam={exam} busy={false} problem={null} onCancel={nothing} onDelete={nothing} />,
  )
  const titleId = html.match(/aria-labelledby="([^"]+)"/)?.[1]
  const descriptionId = html.match(/aria-describedby="([^"]+)"/)?.[1]
  assert.ok(titleId && descriptionId)
  assert.ok(html.includes(`<h2 id="${titleId}">Delete “${exam.title}”?</h2>`))
  assert.ok(html.includes(`<div id="${descriptionId}">`))
  assert.match(html, /Responsible AI/)
  assert.match(html, /Dec 15, 2026/)
  assert.match(html, /preparation, saved answers and mock results/)
  assert.match(html, /Learning evidence from this exam will be removed from your progress/)
  assert.match(html, /course lectures, materials and other study history stay available/)
  assert.match(html, /can’t be undone/)
  assert.match(html, />Cancel<\/button>/)
  assert.match(html, />Delete exam<\/button>/)
})

test('pending deletion disables every action and exposes busy state to assistive technology', async () => {
  const { DeleteExamDialogView } = await import('../../app/components/exams/DeleteExamDialog')
  const html = renderToStaticMarkup(
    <DeleteExamDialogView exam={exam} busy problem={null} onCancel={nothing} onDelete={nothing} />,
  )
  assert.match(html, /<dialog[^>]*aria-busy="true"/)
  const buttons = html.match(/<button\b[^>]*>/g) ?? []
  assert.equal(buttons.length, 3)
  assert.ok(buttons.every((button) => /disabled=""/.test(button)))
  assert.match(html, /Deleting…/)
})

test('a failed deletion stays on the selected exam with an accessible error and a retry action', async () => {
  const { DeleteExamDialogView } = await import('../../app/components/exams/DeleteExamDialog')
  const html = renderToStaticMarkup(
    <DeleteExamDialogView exam={exam} busy={false} problem="Connection interrupted. Try again."
      onCancel={nothing} onDelete={nothing} />,
  )
  assert.match(html, /<p role="alert">Connection interrupted\. Try again\.<\/p>/)
  assert.ok(html.includes(exam.title))
  assert.match(html, />Delete exam<\/button>/)
  assert.doesNotMatch(html, /disabled=""|Nothing was deleted|Exam deleted/)
})
