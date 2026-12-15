'use client'
import { readExamSource, type ReadProgress } from './ExamSources'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { DatedDeadline } from '../../lib/academy'
import { score, type MockItem, type MockPaper, type MockResult } from '../../lib/exam-mock'
import { assessedResponse, evidenceKind, examEvidenceLabel, ratio, topicProgress } from '../../lib/exam-practice'
import { postJSON } from '../../lib/supabase'
import { MathText } from '../MathText'
import { Editor, Formatted } from './Focus'
import { Bar, clock, Icon, Modal, Laurel, type ExamProps, type Run } from './ExamUI'

export function MockSetup({
  state,
  exam,
  run,
  close,
  busy,
  problem,
}: ExamProps & { close: () => void; problem: ReactNode }) {
  const [source, pick] = useState('')
  const [upload, attach] = useState<File>()
  const [reading, status] = useState('')
  const [issue, warn] = useState('')
  const cache = useRef(new Map<File | number, ReadProgress>())
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  async function begin() {
    if (active.current || busy) return
    const controller = new AbortController()
    active.current = controller
    warn('')
    try {
      let temporary
      if (source === 'upload') {
        if (!upload || upload.size > 4200000) throw new Error('Select a practice PDF up to 4.2 MB.')
        const { text } = await readExamSource(
          exam.id,
          cache,
          status,
          upload,
          upload.name,
          'practice',
          controller.signal,
        )
        if (text.length > 100000) throw new Error('Choose a practice exam under 100,000 characters.')
        temporary = { title: upload.name.slice(0, 180), text }
      }
      if (
        !controller.signal.aborted &&
        (await run('mock-start', {
          length,
          minutes: limit ? Number(limit) : null,
          upload: temporary,
          original: source && !temporary ? Number(source) : undefined,
          skills: custom ? topics.filter((t) => selected.includes(t.name)).flatMap((t) => t.ids) : undefined,
        }))
      )
        close()
    } catch (e) {
      if (!controller.signal.aborted) warn(e instanceof Error ? e.message : 'Could not read this exam.')
    } finally {
      active.current = null
      if (!controller.signal.aborted) status('')
    }
  }
  const [custom, scope] = useState(false)
  const [selected, choose] = useState<string[]>([])
  const [limit, time] = useState(String(state.blueprint.duration ?? 90))
  const [length, size] = useState('aligned')
  const topics = topicProgress(state)
  const originals = state.blueprint.originals ?? []
  return (
    <Modal title="Take a Mock Exam" close={() => !busy && close()}>
      <div className="ex-center">
        <Icon name="cap" size={42} />
        <h1>Take a Mock Exam</h1>
        <p>
          {exam.courseName} · {exam.title}
        </p>
      </div>
      <fieldset disabled={!!busy || !!reading}>
        <h3>Exam source</h3>
        <label className="ex-option">
          <input type="radio" name="source" checked={!source} onChange={() => pick('')} />
          Generate a new exam
        </label>
        <label className="ex-option">
          <input
            type="radio"
            name="source"
            checked={!!source}
            onChange={() => pick(originals.length ? '0' : 'upload')}
          />
          Use an original practice exam
        </label>
        {source && (
          <>
            <select aria-label="Practice exam" value={source} onChange={(e) => pick(e.target.value)}>
              {originals.map((title, i) => (
                <option value={i} key={i}>
                  {title}
                </option>
              ))}
              <option value="upload">Attach a practice PDF…</option>
            </select>
            {source === 'upload' && (
              <label>
                Practice exam · up to 4.2 MB
                <input type="file" accept="application/pdf,.pdf" onChange={(e) => attach(e.target.files?.[0])} />
              </label>
            )}
            <small>
              Questions use the original transcription. Select a paper with up to 30 questions and no required diagrams
              missing from the text.
            </small>
          </>
        )}
        {reading && <p role="status">{reading}</p>}
        {issue && <p role="alert">{issue}</p>}
        <h3>Exam scope</h3>
        <div className="ex-grid two">
          <label className="ex-option">
            <input type="radio" name="scope" checked={!custom} onChange={() => scope(false)} />
            {source ? 'Entire practice paper' : 'Full exam coverage'}
          </label>
          <label className="ex-option">
            <input type="radio" name="scope" checked={custom} onChange={() => scope(true)} />
            Custom topic selection
          </label>
        </div>
        {custom && (
          <div className="ex-scroll">
            {topics.map((t) => (
              <label className="ex-option" key={t.name}>
                <input
                  type="checkbox"
                  checked={selected.includes(t.name)}
                  onChange={(e) =>
                    choose(e.target.checked ? [...selected, t.name] : selected.filter((n) => n !== t.name))
                  }
                />
                {t.name}
              </label>
            ))}
          </div>
        )}
        <div className="ex-grid two">
          <label>
            Time limit
            <select value={limit} onChange={(e) => time(e.target.value)}>
              {[...new Set([30, 60, 90, 120, state.blueprint.duration ?? 90])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n} minutes
                  </option>
                ))}
              <option value="">No time limit</option>
            </select>
          </label>
          <label>
            Exam length
            <select disabled={!!source} value={source ? 'aligned' : length} onChange={(e) => size(e.target.value)}>
              <option value="aligned">{source ? 'Original length' : 'Professor-aligned'}</option>
              <option value="short">Short</option>
              <option value="extended">Extended</option>
            </select>
          </label>
        </div>
        <div className="ex-note">
          No hints, assistance or feedback until you submit. When time runs out, Lyceo grades your last saved answers.
        </div>
        {problem}
        <footer>
          <button onClick={close}>Cancel</button>
          <button
            className="primary"
            disabled={(custom && !selected.length) || (source === 'upload' && !upload)}
            onClick={begin}
          >
            {busy ? 'Preparing your paper…' : 'Begin Mock Exam →'}
          </button>
        </footer>
      </fieldset>
    </Modal>
  )
}

type Draft = Pick<MockItem, 'id' | 'answer' | 'marked'>

function scheduleMockMutation(
  action: string,
  paperId: string,
  changes: Draft[],
  run: Run,
  pendingSince: { current: number | null },
) {
  const requestedAt = Date.now()
  pendingSince.current ??= requestedAt
  // Continuous typing still checkpoints at least once every two seconds when the network is idle.
  const delay = action === 'mock-save' ? Math.min(300, Math.max(0, pendingSince.current + 2000 - requestedAt)) : 0
  const timer = setTimeout(() => void run(action, { id: paperId, changes }), delay)
  return () => clearTimeout(timer)
}

export function MockDesk({
  exam,
  paper,
  serverTime,
  run,
  busy,
  error,
  reload,
  url,
  version,
}: {
  exam: DatedDeadline
  paper: MockPaper
  serverTime?: number
  run: Run
  busy: string
  error: string
  reload: () => void
  url: string
  version: number
}) {
  const [index, jump] = useState(0)
  const [drafts, set] = useState<Partial<Record<string, Draft>>>({})
  const [dialog, open] = useState('')
  const [offset] = useState(() => (serverTime ?? Date.now()) - Date.now())
  const [now, tick] = useState(() => Date.now() + offset)
  const [photoBusy, reading] = useState(false)
  const items = paper.items.map((q) => ({ ...q, ...drafts[q.id] }))
  const changes = items.flatMap(({ id, answer, marked }, i) =>
    answer !== paper.items[i].answer || marked !== paper.items[i].marked ? [{ id, answer, marked }] : [],
  )
  const dirty = !!changes.length
  const pendingSince = useRef<number | null>(null)
  const item = items[index]
  const ended = paper.deadline !== null && now >= paper.deadline
  const time = paper.deadline === null ? 'Untimed' : clock(Math.ceil((paper.deadline - now) / 1000))
  const answered = items.filter((q) => q.answer.trim()).length
  const marked = items.filter((q) => q.marked).length
  const submit = () => run('mock-submit', { id: paper.id, changes })
  useEffect(() => {
    if (!paper.deadline || paper.submitted) return
    const timer = setInterval(() => tick(Date.now() + offset), 500)
    return () => clearInterval(timer)
  }, [offset, paper.deadline, paper.submitted])
  useEffect(() => {
    if (!dirty || paper.submitted) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, paper.submitted])
  // Schedule one mutation for the current server revision. Clean up on every edit.
  useEffect(() => {
    if (!dirty || busy) pendingSince.current = null
    if (busy || error || (photoBusy && !ended)) return
    const action = paper.submitted ? 'mock-grade' : ended ? 'mock-submit' : dirty ? 'mock-save' : null
    if (!action) return
    return scheduleMockMutation(action, paper.id, changes, run, pendingSince)
  }, [busy, error, photoBusy, ended, paper, dirty, drafts, run, changes])
  function change(update: Partial<Draft>) {
    set((prev) => ({
      ...prev,
      [item.id]: { ...(prev[item.id] ?? { id: item.id, answer: item.answer, marked: item.marked }), ...update },
    }))
  }
  const problem = error && (
    <div role="alert">
      {error}{' '}
      <button
        onClick={() => {
          open('')
          reload()
        }}
      >
        Retry from saved progress
      </button>
    </div>
  )
  if (paper.submitted || ended)
    return (
      <div className="ex-page ex-center">
        <Laurel seal size={54} />
        <h1>{paper.submitted ? 'Grading your exam' : 'Time is up'}</h1>
        <p>
          {paper.graded} of {items.length} questions graded. Your submitted answers are locked.
        </p>
        <Bar n={ratio(paper.graded, items.length)} />
        {problem}
      </div>
    )
  return (
    <section className="ex-page ex-mock">
      <header>
        <div>
          <div className="ex-kicker">Mock examination</div>
          <h1>{exam.courseName}</h1>
          <small>
            {paper.source} · {items.length} questions
          </small>
        </div>
        <div className="grow">
          <small>
            {answered} of {items.length} answered
          </small>
          <Bar n={ratio(answered, items.length)} />
        </div>
        <button onClick={() => open('map')} disabled={photoBusy}>
          <Icon name="layers" />
          Question map
        </button>
        <strong className="ex-time">
          <Icon name="time" />
          {time}
        </strong>
      </header>
      <header>
        <h2>
          Question {index + 1} of {items.length}
        </h2>
        <b>{item.points} points</b>
      </header>
      <div className="ex-card">
        <MathText text={item.prompt} />
      </div>
      <Editor
        key={item.id}
        rich
        text={item.answer}
        disabled={photoBusy || busy === 'mock-submit'}
        change={(answer) => change({ answer })}
        photo={async (image) => {
          if (busy) throw new Error('Wait for autosave, then attach your photo.')
          reading(true)
          try {
            return (await postJSON<{ text: string }>(url, { version, action: 'mock-photo', id: paper.id, image })).text
          } finally {
            reading(false)
          }
        }}
      />
      <div className="ex-row">
        <small className="grow" role="status">
          {error ? 'Save interrupted' : busy || dirty ? 'Saving…' : '✓ Autosaved'}
        </small>
        <button className="link" onClick={() => open('submit')} disabled={photoBusy}>
          Submit exam
        </button>
      </div>
      {problem}
      <footer>
        <button disabled={!index || photoBusy} onClick={() => jump(index - 1)}>
          ← Previous
        </button>
        <button disabled={photoBusy} aria-pressed={item.marked} onClick={() => change({ marked: !item.marked })}>
          <Icon name="bookmark" />
          {item.marked ? 'Marked for review' : 'Mark for review'}
        </button>
        <button
          className="primary"
          disabled={photoBusy}
          onClick={() => (index + 1 < items.length ? jump(index + 1) : open('submit'))}
        >
          {index + 1 < items.length ? 'Next question →' : 'Submit exam →'}
        </button>
      </footer>
      {dialog === 'map' && (
        <Modal title="Question map" close={() => open('')}>
          <h2>Question map</h2>
          <p>
            {answered} answered · {items.length - answered} unanswered · {marked} marked
          </p>
          <div className="ex-row">
            {items.map((q, i) => (
              <button
                key={q.id}
                aria-current={index === i ? 'step' : undefined}
                aria-pressed={!!q.answer.trim()}
                onClick={() => {
                  jump(i)
                  open('')
                }}
              >
                {i + 1}
                {q.answer.trim() ? ' ✓' : ''}
                {q.marked ? ' ⚑' : ''}
              </button>
            ))}
          </div>
          <footer>
            <button onClick={() => open('')}>Return to exam</button>
            <button className="primary" onClick={() => open('submit')}>
              Submit exam
            </button>
          </footer>
        </Modal>
      )}
      {dialog === 'submit' && (
        <Modal title="Submit Mock Exam?" close={() => open('')}>
          <div className="ex-center">
            <Laurel size={46} />
            <h1>Submit Mock Exam?</h1>
            <p>Submit your answers for grading?</p>
          </div>
          <div className="ex-grid three ex-confirm">
            {[answered + ' / ' + items.length, marked, time].map((t, i) => (
              <div className="ex-card" key={i}>
                <Icon name={(['check', 'bookmark', 'time'] as const)[i]} />
                <b>{t}</b>
                <small>{['Answered', 'Marked', 'Time remaining'][i]}</small>
              </div>
            ))}
          </div>
          {answered < items.length && (
            <p className="ex-note">
              You still have {items.length - answered} unanswered questions. They will receive zero points.
            </p>
          )}
          {problem}
          <footer>
            <button onClick={() => open('')}>Return to exam</button>
            <button disabled={!!busy || !!error} className="primary" onClick={submit}>
              Submit exam
            </button>
          </footer>
        </Modal>
      )}
    </section>
  )
}

export function Results({
  state,
  result,
  home,
  practice,
  resume,
  exam,
}: ExamProps & { result: MockResult; home: () => void; practice: (ids: number[]) => void; resume: () => void }) {
  const [index, jump] = useState<number | null>(null)
  const { items, grades } = result
  const total = score(items, grades)
  const topics = topicProgress(state).flatMap((t) => {
    const indices = items.flatMap((q, i) => (t.ids.includes(q.skill) ? [i] : []))
    return indices.length ? [{ ...t, ...score(items, grades, indices) }] : []
  })
  const gaps = [
    ...new Set(grades.filter((e) => assessedResponse(e) && e.verdict !== 'correct').map((e) => e.skill)),
  ]
  const unassessed = [...new Set(grades.filter((e) => !assessedResponse(e)).map((e) => e.skill))].filter(
    (skill) => !gaps.includes(skill),
  )
  const reviewSkills = [...gaps, ...unassessed]
  const omitted = grades.filter((e) => evidenceKind(e) === 'omission').length
  const repeated = grades.filter((e) => e.repeated).length
  if (index !== null) {
    const item = items[index],
      grade = grades[index],
      points = score(items, grades, [index])
    return (
      <section className="ex-page ex-answer">
        <header>
          <h2>
            Question {index + 1} of {items.length}
          </h2>
          <b>
            {state.blueprint.skills[item.skill].topic} ·{' '}
            {points.pending ? 'Awaiting clarification' : points.earned + ' / ' + points.total + ' points'}
          </b>
        </header>
        <div className="ex-card">
          <h3>Exam question</h3>
          <MathText text={item.prompt} />
        </div>
        <div className="ex-card">
          <h3>Your answer</h3>
          <Formatted text={item.answer || 'Unanswered'} />
        </div>
        <div className="ex-feedback" data-verdict={evidenceKind(grade) === 'omission' ? 'unclear' : grade.verdict}>
          <h2>
            <Laurel size={39} /> Lyceo Feedback · {examEvidenceLabel(grade)}
          </h2>
          <MathText text={grade.feedback} />
          {grade.repeated && (
            <p>This familiar question contributes to your mock score, without adding fresh evidence of mastery.</p>
          )}
          {grade.criteria?.length && (
            <div className="ex-grid two">
              {[true, false].map((met) => (
                <div className="ex-card" key={String(met)}>
                  <h3>{met ? 'What you did well' : 'What to improve'}</h3>
                  {grade
                    .criteria!.filter((c) => c.met === met)
                    .map((c, i) => (
                      <MathText text={c.point} key={i} />
                    ))}
                  {!grade.criteria!.some((c) => c.met === met) && (
                    <p>{met ? 'No criteria met yet.' : 'All required criteria met.'}</p>
                  )}
                </div>
              ))}
            </div>
          )}
          {!points.pending && (
            <>
              <h3>
                <Icon name="book" />
                Reference explanation
              </h3>
              <MathText text={grade.correction ?? state.blueprint.skills[item.skill].context} />
            </>
          )}
        </div>
        <div className="ex-row">
          {grades.map((g, i) => (
            <button aria-pressed={i === index} key={i} onClick={() => jump(i)}>
              {i + 1}{' '}
              {evidenceKind(g) === 'omission' ? '—' : g.verdict === 'correct' ? '✓' : g.verdict === 'incorrect' ? '×' : '◐'}
            </button>
          ))}
        </div>
        <footer>
          <button disabled={!index} onClick={() => jump(index - 1)}>
            ← Previous
          </button>
          <button onClick={() => jump(null)}>Return to results</button>
          <button className="primary" disabled={index === items.length - 1} onClick={() => jump(index + 1)}>
            Next question →
          </button>
        </footer>
      </section>
    )
  }
  return (
    <section className="ex-page ex-results">
      <div className="ex-kicker">Mock examination</div>
      <h1>Mock Exam Results</h1>
      <p>
        {exam.courseName} · {exam.title} · {result.source}
      </p>
      <div className="ex-row ex-card ex-score">
        <div className="ex-result">
          {total.percent === null ? (
            'Unscored'
          ) : (
            <>
              <Laurel wide size={194} />
              <b>
                {total.percent}
                <span>/100</span>
              </b>
            </>
          )}
        </div>
        <div className="grow">
          <h2>
            {total.earned} of {total.total} points
          </h2>
          {total.pending > 0 && <p>Provisional score · {total.pending} inconclusive answers excluded.</p>}
          {omitted > 0 && <p>{omitted} unanswered items scored zero; they leave earlier knowledge evidence unchanged.</p>}
          {repeated > 0 && (
            <p>{repeated} familiar questions count toward this score, without adding fresh readiness evidence.</p>
          )}
          <div className="ex-row">
            <small>
              <Icon name="time" size={16} />
              Time used · {clock((result.submitted - result.started) / 1000)}
            </small>
            <small>
              <Icon name="chart" size={16} />
              Readiness before · {result.before}%
            </small>
            <small>
              <Icon name="target" size={16} />
              Readiness after · {result.after}%
            </small>
          </div>
        </div>
      </div>
      <div className="ex-grid bottom">
        <div className="ex-card">
          <h2>Performance by topic</h2>
          {topics.map((t) => (
            <div key={t.name} className="ex-topic">
              <span>{t.name}</span>
              <Bar n={t.percent ?? 0} />
              <b>{t.percent === null ? '—' : t.percent + '%'}</b>
            </div>
          ))}
        </div>
        <div className="ex-card">
          <h2>What to review next</h2>
          {reviewSkills.length ? (
            <ul>
              {reviewSkills.map((i) => (
                <li key={i}>
                  <Icon name="book" />
                  {state.blueprint.skills[i].name} ·{' '}
                  {gaps.includes(i) ? 'Revisit assessed errors' : 'Not assessed this time'}
                </li>
              ))}
            </ul>
          ) : (
            <p>Every assessed answer was correct. Your overview shows which exam-scope criteria are demonstrated.</p>
          )}
        </div>
      </div>
      <footer>
        <button onClick={home}>← Return to overview</button>
        {!!reviewSkills.length && (
          <button onClick={() => (state.current ? resume() : practice(reviewSkills))}>
            {state.current ? 'Resume open question' : 'Practice review topics'}
          </button>
        )}
        <button className="primary" onClick={() => jump(0)}>
          Review answers →
        </button>
      </footer>
    </section>
  )
}
