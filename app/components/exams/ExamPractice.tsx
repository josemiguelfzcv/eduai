'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CourseDetail, DatedDeadline } from '../../lib/academy'
import { ApiError, getJSON, postJSON } from '../../lib/supabase'
import { followingRound, practiceNavigation, type PracticeView, type Round } from '../../lib/exam-practice'
import { ExamSources } from './ExamSources'
import { Details, Setup, SourceProcessingNotice, type Settings, type Run } from './ExamUI'
import { Overview, Review, Preview, Checkpoint } from './Overview'
import { Focus } from './Focus'
import { MockSetup, MockDesk, Results } from './MockExam'

type Screen = 'home' | 'details' | 'scope' | 'focus' | 'checkpoint' | 'review' | 'results'
type ResponseView = PracticeView & { serverTime?: number }
export function ExamPractice({
  exam,
  detail,
  back,
  initial,
  refresh,
  onDelete,
}: {
  exam: DatedDeadline
  detail: CourseDetail
  back: () => void
  initial?: Settings
  refresh: () => void
  onDelete?: () => void
}) {
  const url = '/api/exam-practice/' + exam.id
  const [view, set] = useState<ResponseView | null>(null)
  const [busy, work] = useState('')
  const [error, fail] = useState('')
  const [screen, show] = useState<Screen>(initial ? 'scope' : 'home')
  const [settings, configure] = useState(initial)
  const [preview, plan] = useState<Round | null>(null)
  const [mock, setup] = useState(false)
  const [result, index] = useState(-1)
  const [tab, section] = useState('All Topics')
  const [topic, select] = useState('')
  const lock = useRef(false)
  const load = useCallback(
    () => getJSON<ResponseView>(url)
      .then((data) => {
        if (
          !Number.isSafeInteger(data.version) ||
          (data.state && !data.state.mock && !data.state.blueprint?.skills?.length)
        )
          throw new Error('Couldn’t read this plan.')
        set(data)
        fail('')
      })
      .catch((e: unknown) => {
        fail(e instanceof Error ? e.message : 'Could not load your plan.')
      }),
    [url],
  )
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    document.getElementById('lesson-scroll')?.scrollTo(0, 0)
  }, [screen, view?.state?.current?.id, view?.state?.mock?.id])
  const run: Run = async (action, data = {}) => {
    if (!view || lock.current) return null
    lock.current = true
    work(action)
    fail('')
    try {
      const next = await postJSON<ResponseView>(url, { action, ...data, version: view.version })
      set(next)
      if (action === 'build' || action === 'approve') {
        show('home')
        refresh()
      }
      if (action === 'mock-grade' && !next.state?.mock) {
        index(-1)
        show('results')
      }
      return next
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) await load()
      fail(e instanceof Error ? e.message : 'Could not complete this step. Please retry.')
      return null
    } finally {
      lock.current = false
      work('')
    }
  }
  const state = view?.state
  const problem = error && (
    <div role="alert">
      {error}{' '}
      <button disabled={!!busy} onClick={load}>
        Reload saved state
      </button>
    </div>
  )
  if (!view) return <div className="ex-page">{problem || 'Loading preparation…'}</div>
  if (state?.mock)
    return (
      <MockDesk
        key={state.mock.id}
        exam={exam}
        paper={state.mock}
        serverTime={view.serverTime}
        run={run}
        busy={busy}
        error={error}
        reload={load}
        url={url}
        version={view.version}
      />
    )
  const stale = !!state && state.scope !== (exam.topics ?? '')
  const options = settings ?? {
    duration: state?.blueprint.duration ?? null,
    examType:
      state?.blueprint.examType ??
      (exam.kind === 'quiz'
        ? 'Quiz'
        : /midterm/i.test(exam.title)
          ? 'Midterm'
          : /final/i.test(exam.title)
            ? 'Final exam'
            : 'Exam'),
  }
  if (screen === 'details' || (!state && screen !== 'scope'))
    return (
      <Details
        courses={detail.courses}
        settings={options}
        exam={exam}
        back={() => (state ? show('home') : back())}
        save={(_, s) => {
          configure(s)
          refresh()
          show('scope')
        }}
      />
    )
  if (screen === 'scope' || !state || stale)
    return (
      <Setup step={2}>
        {stale && <p role="alert">The course’s exam topics have changed. Review them before creating a new plan.</p>}
        {exam.topics && <p>Course scope · {exam.topics}</p>}
        <ExamSources
          examId={exam.id}
          detail={detail}
          previous={state?.blueprint}
          busy={!!busy}
          replaces={!!state?.approved}
          back={() => show('details')}
          submit={(sources, hours, config) =>
            void run('build', { sources, hours, replace: !!state, begin: true, settings: { ...options, ...config } })
          }
        />
        {problem}
        <button className="link" disabled={!!busy} onClick={back}>
          Return to My Exams
        </button>
      </Setup>
    )
  if (!state.approved)
    return (
      <section className="ex-page">
        <h1>{exam.courseName}</h1>
        <p>Your previous preparation is ready with {state.blueprint.skills.length} verified skills.</p>
        <SourceProcessingNotice blueprint={state.blueprint} />
        <button
          className="primary"
          disabled={!!busy}
          onClick={() => run('approve', { skills: state.blueprint.skills.map((_, i) => i) })}
        >
          Use saved preparation
        </button>
        <button onClick={() => show('details')}>Exam settings</button>
        {problem}
      </section>
    )
  const props = { state, exam, run, busy }
  const home = () => show('home')
  function review(t = 'All Topics', name = '') {
    section(t)
    select(name)
    show('review')
  }
  function practice(skills: number[], phase: Round['phase'] = 'reinforcement') {
    if (props.state.current) {
      show('focus')
      return
    }
    plan({ skills, phase, start: props.state.history.length })
  }
  const resume = () => {
    const { next, continuing } = practiceNavigation(state)
    if (continuing) show('focus')
    else if (next) plan(next)
    else review()
  }
  async function start(round: Round) {
    if (await run('practice', { skills: round.skills, mode: round.phase })) {
      plan(null)
      show('focus')
    }
  }
  const latest = state.results?.at(result)
  const content =
    screen === 'focus' ? (
      <Focus
        {...props}
        url={url}
        version={view.version}
        home={home}
        checkpoint={() => show('checkpoint')}
        review={review}
      />
    ) : screen === 'checkpoint' ? (
      <Checkpoint
        {...props}
        home={home}
        review={review}
        practice={practice}
        next={() => {
          const r = followingRound(state)
          if (r) plan(r)
          else home()
        }}
      />
    ) : screen === 'review' ? (
      <Review
        {...props}
        tab={tab}
        topic={topic}
        review={review}
        home={home}
        resume={resume}
        practice={practice}
        results={(i) => {
          index(i)
          show('results')
        }}
      />
    ) : screen === 'results' && latest ? (
      <Results {...props} result={latest} home={home} practice={practice} resume={resume} />
    ) : (
      <Overview
        {...props}
        back={back}
        onDelete={onDelete}
        edit={() => show('details')}
        review={review}
        resume={resume}
        mock={() => setup(true)}
        checkpoint={() => show('checkpoint')}
        results={() => {
          index(-1)
          show('results')
        }}
      />
    )
  return (
    <>
      {content}
      {!preview && !mock && problem}
      {preview && (
        <Preview
          {...props}
          round={preview}
          close={() => {
            plan(null)
            fail('')
          }}
          start={() => start(preview)}
          problem={problem}
        />
      )}
      {mock && (
        <MockSetup
          {...props}
          close={() => {
            setup(false)
            fail('')
          }}
          problem={problem}
        />
      )}
    </>
  )
}
