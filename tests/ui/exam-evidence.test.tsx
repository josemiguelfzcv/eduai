import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ExamProps } from '../../app/components/exams/ExamUI'
import { initialPractice, type Evidence } from '../../app/lib/exam-practice'
import type { MockResult } from '../../app/lib/exam-mock'
import type { CourseDetail } from '../../app/lib/academy'

const nothing = () => {}
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
const state = () => initialPractice('Final', {
  skills: [{
    topic: 'Probability', name: 'Apply a probability rule', source: 'Course source',
    context: 'CONCEPT_HELP_MUST_NOT_LEAK', quote: 'SOURCE_CLUE_MUST_NOT_LEAK',
  }],
  profile: 'Show the reasoning', basis: 'lecture', sources: ['Course source'],
})
const evidence: Evidence = {
  kind: 'response', questionId: 'answer-1', skill: 0, phase: 'topic', level: 'exam',
  prompt: 'Explain your calculation.', answer: 'My calculation', assisted: false,
  verdict: 'unclear', feedback: 'Please clarify the answer.', at: '2026-12-14',
}
function props(e: Evidence): ExamProps {
  return {
    state: { ...state(), approved: true, history: [e] }, run: async () => null, busy: '',
    exam: {
      id: 1, courseId: 1, title: 'Final', kind: 'exam', dueOn: '2026-12-15',
      topics: null, completedAt: null, daysLeft: 1, courseName: 'Responsible AI',
    },
  }
}

test('clarification feedback does not automatically teach the answer before an independent resubmission', async () => {
  const { Focus } = await import('../../app/components/exams/Focus')
  const html = renderToStaticMarkup(
    <Focus {...props(evidence)} home={nothing} checkpoint={nothing} review={nothing} url="/exam" version={1} />,
  )
  assert.match(html, /Awaiting clarification/)
  assert.match(html, /Clarify answer/)
  assert.doesNotMatch(html, /CONCEPT_HELP_MUST_NOT_LEAK|SOURCE_CLUE_MUST_NOT_LEAK|Key takeaways|Review concept/)
})

test('viewing a worked solution is presented as learning, without an incorrect-answer label', async () => {
  const { Focus } = await import('../../app/components/exams/Focus')
  const html = renderToStaticMarkup(
    <Focus
      {...props({ ...evidence, kind: 'solution_view', assisted: true, answer: undefined, correction: 'Worked steps' })}
      home={nothing} checkpoint={nothing} review={nothing} url="/exam" version={1}
    />,
  )
  assert.match(html, /Worked example/)
  assert.match(html, /Worked steps/)
  assert.doesNotMatch(html, /Needs another look|Awaiting clarification/)
})

test('mock results distinguish unanswered items from assessed knowledge gaps', async () => {
  const { Results } = await import('../../app/components/exams/MockExam')
  const omitted = { ...evidence, kind: 'omission' as const, mockId: 'mock', answer: '', verdict: 'incorrect' as const }
  const result: MockResult = {
    id: 'mock', source: 'Mock exam', started: 1, submitted: 10, deadline: null, before: 0, after: 0, graded: 1,
    items: [{ id: 'answer-1', skill: 0, prompt: evidence.prompt, points: 10, answer: '', marked: false }],
    grades: [omitted],
  }
  const html = renderToStaticMarkup(
    <Results {...props(omitted)} result={result} home={nothing} practice={nothing} resume={nothing} />,
  )
  assert.match(html, /unanswered items scored zero/)
  assert.match(html, /Not assessed this time/)
  assert.doesNotMatch(html, /Revisit assessed errors|Practice weak areas/)
})

test('a partial Knowledge Tree link leaves the full exam readiness visible', async () => {
  const { Overview } = await import('../../app/components/exams/Overview')
  const configured = props({ ...evidence, verdict: 'correct' })
  configured.state.history.push({ ...evidence, verdict: 'correct', phase: 'cumulative', prompt: 'A fresh question' })
  configured.state.blueprint.knowledgeSync = {
    linkedSkills: 0, totalSkills: 1, status: 'partial', policyVersion: 'exam-learning-v1',
  }
  const html = renderToStaticMarkup(
    <Overview {...configured} back={nothing} edit={nothing} review={nothing} resume={nothing}
      mock={nothing} results={nothing} checkpoint={nothing} />,
  )
  assert.match(html, />100%<\/b>/)
  assert.match(html, /not yet linked to your course Knowledge Tree/)
  assert.match(html, /Exam Readiness still includes every skill/)
})

test('sampling stays visible beside 100% readiness and where the student confirms materials', async () => {
  const { Overview } = await import('../../app/components/exams/Overview')
  const { ExamSources } = await import('../../app/components/exams/ExamSources')
  const configured = props({ ...evidence, verdict: 'correct' })
  configured.state.history.push({ ...evidence, verdict: 'correct', phase: 'cumulative', prompt: 'A fresh question' })
  configured.state.blueprint.sourceProcessing = {
    policyVersion: 'text-sampling-v1',
    sources: [{
      title: 'Course source', mode: 'sampled', suppliedCharacters: 22000, usedCharacters: 17990,
      limitCharacters: 18000, sampledBeforeBuild: false,
    }],
  }
  const overview = renderToStaticMarkup(
    <Overview {...configured} back={nothing} edit={nothing} review={nothing} resume={nothing}
      mock={nothing} results={nothing} checkpoint={nothing} />,
  )
  const confirmation = renderToStaticMarkup(
    <ExamSources examId={1} detail={{ materials: [], lessons: [] } as unknown as CourseDetail}
      previous={configured.state.blueprint} back={nothing} busy={false} replaces={false} submit={nothing} />,
  )
  assert.match(overview, />100%<\/b>/)
  for (const html of [overview, confirmation]) {
    assert.match(html, /This plan uses text excerpts from 1 of 1 materials/)
    assert.match(html, /not whether every topic was extracted/)
    assert.match(html, /<div class="ex-note"><p>This plan uses text excerpts/)
    assert.ok(html.indexOf('This plan uses text excerpts') < html.indexOf('<summary>Text used for this plan</summary>'))
  }
  assert.match(confirmation, /Create preparation/)
})

test('legacy reading coverage is explicitly unknown, without hiding readiness', async () => {
  const { Overview } = await import('../../app/components/exams/Overview')
  const { SourceProcessingNotice } = await import('../../app/components/exams/ExamUI')
  const configured = props({ ...evidence, verdict: 'correct' })
  configured.state.history.push({ ...evidence, verdict: 'correct', phase: 'cumulative', prompt: 'A fresh question' })
  const overview = renderToStaticMarkup(
    <Overview {...configured} back={nothing} edit={nothing} review={nothing} resume={nothing}
      mock={nothing} results={nothing} checkpoint={nothing} />,
  )
  assert.match(overview, />100%<\/b>/)
  assert.match(overview, /does not record whether its materials were sampled/)
  const starting = renderToStaticMarkup(<SourceProcessingNotice preparing />)
  assert.match(starting, /Long materials may be sampled/)
})
