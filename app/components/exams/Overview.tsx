'use client'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { MathText } from '../MathText'
import {
  examMetrics,
  assessedResponse,
  examEvidenceLabel,
  readinessCriteria,
  topicProgress,
  skillProof,
  roundAttempts,
  roundProgress,
  previewRound,
  practiceNavigation,
  roundTitle,
  phaseNames,
  ratio,
  type Round,
  type PracticeState,
} from '../../lib/exam-practice'
import { score } from '../../lib/exam-mock'
import { day, Ring, Icon, Bar, Modal, Laurel, SourceProcessingNotice, type ExamProps } from './ExamUI'

type Browse = (tab?: string, name?: string) => void
type Practice = (ids: number[], mode?: Round['phase']) => void
const pct = (n: number, d: number) => (d ? ratio(n, d) + '%' : '—')
const count = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's')
function byRound(state: PracticeState) {
  const groups = new Map<string, number[]>()
  let previous = ''
  let first = 0
  state.history.forEach((e, i) => {
    const topic = e.phase === 'topic' ? state.blueprint.skills[e.skill].topic : ''
    const name = e.phase + topic
    if (!e.mockId && name !== previous) {
      first = i
      previous = name
    }
    const key = e.mockId ?? String(e.roundStart ?? first)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(i)
  })
  return [...groups.values()].reverse()
}
export function Overview({
  state,
  exam,
  back,
  edit,
  review,
  resume,
  mock,
  results,
  checkpoint,
  onDelete,
}: ExamProps & {
  back: () => void
  edit: () => void
  review: Browse
  resume: () => void
  mock: () => void
  results: () => void
  checkpoint: () => void
  onDelete?: () => void
}) {
  const topics = topicProgress(state)
  const m = examMetrics(state)
  const { next, first, continuing, label } = practiceNavigation(state)
  const { last, number, total } = roundProgress(state)
  const graded = m.attempts > 0
  const touched = topics.filter((t) => t.attempted).length
  const topicRoundsDone = topics.every((t) => t.complete)
  const latest = state.results?.at(-1)
  const lastScore = latest ? score(latest.items, latest.grades).percent : null
  const [info, open] = useState('')
  const [expanded, setExpanded] = useState(false)
  const selected = topics.filter((t) => t.ids.some((id) => next?.skills.includes(id)))
  const topic = selected.length === 1 ? selected[0] : undefined
  const scope = topic ? topic.name : (selected.length === topics.length ? 'All ' : '') + count(selected.length, 'topic')
  const phase = next?.phase ?? 'mock'
  const title = next
    ? phase === 'cumulative'
      ? 'Cumulative practice'
      : roundTitle(state, next)
    : 'All scope criteria demonstrated'
  const stages = [
    {
      key: 'topic',
      name: 'Topic rounds',
      intro: 'Practice each topic',
      icon: 'trophy',
      done: topicRoundsDone,
      tab: 'All Topics',
    },
    {
      key: 'reinforcement',
      name: 'Reinforcement',
      intro: 'Revisit missed skills',
      icon: 'repeat',
      done: topicRoundsDone && topics.every((t) => !t.gaps.length),
      tab: 'Mistakes & Review',
    },
    {
      key: 'cumulative',
      name: 'Cumulative practice',
      intro: 'Mix topics in one round',
      icon: 'layers',
      done: m.readiness === 100,
      tab: 'Full Plan',
    },
    { key: 'mock', name: 'Mock exam', intro: 'Take a mock exam', icon: 'cap', done: !!latest },
  ] as const

  let kicker = 'Exam practice'
  let description = 'Test yourself under exam conditions.'
  if (continuing) {
    kicker = state.current?.clarification
      ? 'Clarify your answer'
      : state.current?.retry
        ? 'Retry your question'
        : 'Continue your round'
    description = 'Question ' + number + ' of ' + total
    if (!state.current) description += ' · Feedback'
    if (scope !== title) description += ' · ' + scope
  } else if (next) {
    kicker = first ? 'Start here' : 'Up next'
    if (phase === 'topic' && topic) kicker += ' · Topic ' + (topics.indexOf(topic) + 1) + ' of ' + topics.length
    else if (phase === 'reinforcement') kicker += ' · Reinforcement'
    description = 'Get feedback after each question.'
  }

  const stats = [
    [
      'Independent accuracy',
      pct(m.independentCorrect, m.independentAttempts),
      'target',
      'Correct answers divided by assessed responses without hints, worked solutions, guidance or outside help. Clarifying an inconclusive answer without help remains independent. This measures answer performance, not coverage of the exam.',
    ],
    [
      'Topic coverage',
      touched + ' / ' + topics.length,
      'layers',
      'Topics with at least one graded attempt, including assisted answers.',
    ],
    [
      'Assistance rate',
      pct(m.assisted, m.attempts),
      'bulb',
      'Share of assessed responses using a hint, a retry after feedback, guidance or outside help. Viewing a solution alone is a learning action, not a graded answer.',
    ],
    [
      'Exam-level practice',
      pct(m.examLevel, m.attempts),
      'chart',
      'Share of assessed responses at the exam difficulty inferred from your selected materials. Foundation questions support learning and cannot confirm exam-level demonstration.',
    ],
  ] as const
  return (
    <section className="ex-page ex-overview" data-graded={graded}>
      <header>
        <div>
          <button className="link" onClick={back}>
            ← My Exams
          </button>
          <h1>{exam.courseName}</h1>
          <small>
            <Icon name="calendar" size={16} />
            {exam.title} · {day(exam.dueOn)}
          </small>
        </div>
        <div className="ex-row">
          <button onClick={edit} aria-label="Exam settings">
            <Icon name="settings" size={18} />
            <span>Exam settings</span>
          </button>
          <button onClick={() => open('Exam options')} aria-label="Exam options" aria-haspopup="dialog">
            <Icon name="more" />
          </button>
        </div>
      </header>
      <div className="ex-priority">
        <div className="ex-measure">
          <Ring value={m.readiness} label="Exam Readiness" />
          <button className="link" aria-haspopup="dialog" onClick={() => open('Exam Readiness')}>
            {graded ? (
              <>
                <Icon name="info" size={16} />
                How is this measured?
              </>
            ) : (
              m.mastered + ' of ' + count(m.total, 'skill') + ' demonstrated'
            )}
          </button>
        </div>
        <div className="ex-action">
          <div className="ex-kicker">
            <Icon name="book" size={24} />
            {kicker}
          </div>
          <h2>{title}</h2>
          <p>{description}</p>
          <button className="ex-start" onClick={next ? resume : mock}>
            {next ? label : 'Take a mock exam'} <span aria-hidden="true">→</span>
          </button>
          <button className="link" onClick={() => review('Key Concepts', topic?.name)}>
            {!continuing && topic ? 'Study this topic first' : 'Review key concepts'}
          </button>
        </div>
      </div>
      <SourceProcessingNotice blueprint={state.blueprint} />
      {graded && (
        <div className="ex-metrics">
          {stats.map(([label, value, icon]) => (
            <button className="link" key={label} aria-haspopup="dialog" onClick={() => open(label)}>
              <Icon name={icon} size={27} />
              <span>
                <b>{value}</b>
                {label}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="ex-roadmap">
        <section>
          <h2>{graded ? 'Evidence by topic' : 'Exam topics'}</h2>
          {!graded && (
            <small>
              {count(topics.length, 'topic')} · {count(m.total, 'skill')}
            </small>
          )}
          <div className="ex-topics">
            {(expanded ? topics : topics.slice(0, 3)).map((t, i) => {
              const upFirst = !graded && topic === t
              const mastered = t.percent === 100
              return (
                <button
                  key={t.name}
                  className="link ex-subject"
                  data-current={upFirst}
                  onClick={() => review('All Topics', t.name)}
                >
                  <span className="ex-marker" data-done={mastered} aria-hidden="true">
                    {!graded ? i + 1 : mastered && <Icon name="tick" size={17} />}
                  </span>
                  <span>{t.name}</span>
                  {graded ? (
                    <>
                      <span>{t.percent}%</span>
                      <Bar n={t.percent} />
                    </>
                  ) : (
                    <>
                      {upFirst && <span className="ex-badge">{first ? 'Up first' : 'Current'}</span>}
                      <span aria-hidden="true">›</span>
                    </>
                  )}
                </button>
              )
            })}
          </div>
          <div className="ex-topic-links">
            <button className="link" onClick={() => review()}>
              <Icon name="book" size={18} />
              Review your knowledge →
            </button>
            {topics.length > 3 && (
              <button className="link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Show fewer topics ↑' : 'Show all ' + topics.length + ' topics ↓'}
              </button>
            )}
          </div>
        </section>
        <section>
          <h2>{graded ? 'Preparation journey' : 'How you’ll prepare'}</h2>
          <div className="ex-steps">
            {stages.map((stage) => {
              const active = stage.key === phase && !(stage.key === 'mock' && latest)
              const done = stage.done && !active
              return (
                <button
                  className="link ex-step"
                  key={stage.key}
                  data-current={active && graded}
                  aria-current={active ? 'step' : undefined}
                  aria-label={stage.key === 'mock' ? 'Take a mock exam' : undefined}
                  onClick={() => (stage.key === 'mock' ? mock() : active ? resume() : review(stage.tab))}
                >
                  <span className="ex-marker" data-done={done || active} aria-hidden="true">
                    <Icon name={done ? 'tick' : stage.icon} size={18} />
                  </span>
                  <span>{graded ? stage.name : stage.intro}</span>
                  {active && graded && <span className="ex-badge">{continuing ? 'In progress' : 'Up next'}</span>}
                  {done && <span className="ex-hidden">Completed</span>}
                </button>
              )
            })}
          </div>
          <button className="link" onClick={() => review('Full Plan')}>
            View full plan →
          </button>
        </section>
      </div>
      {info && (
        <Modal title={info} close={() => open('')}>
          <h2>{info}</h2>
          {info === 'Exam options' ? (
            <>
              <div className="ex-options">
                {latest && (
                  <button className="link" onClick={results}>
                    View last results · {lastScore === null ? 'Needs review' : lastScore + '%'}
                  </button>
                )}
                {!state.current && last && next !== state.round && (
                  <button className="link" onClick={checkpoint}>
                    View last checkpoint
                  </button>
                )}
                <button className="link" onClick={() => review('Past Rounds')}>
                  Past rounds
                </button>
                <button
                  className="link"
                  onClick={() => {
                    open('')
                    mock()
                  }}
                >
                  Take a mock exam
                </button>
                <Link href={'/courses/' + exam.courseId + '/knowledge-tree?exam=' + exam.id + '#exam-skills'}>
                  View Knowledge Tree →
                </Link>
                {onDelete && (
                  <button
                    type="button"
                    className="link ex-delete-option"
                    aria-haspopup="dialog"
                    onClick={() => {
                      open('')
                      onDelete()
                    }}
                  >
                    <Icon name="trash" size={17} /> Delete exam
                  </button>
                )}
              </div>
              <details>
                <summary>
                  Exam scope & professor’s assessment style · {count(state.blueprint.sources.length, 'source')}
                </summary>
                <p>{state.blueprint.profile}</p>
                <small>
                  {state.blueprint.basis === 'lecture'
                    ? 'Inferred from lectures'
                    : 'Inferred from selected course materials'}{' '}
                  · Practice cannot predict your real exam.
                </small>
                <p>{state.blueprint.sources.join(' · ')}</p>
                <p>{state.blueprint.instructions}</p>
              </details>
            </>
          ) : info === 'Exam Readiness' ? (
            <>
              <p>
                {m.mastered} of {count(m.total, 'skill')} demonstrated across the confirmed exam scope.
              </p>
              <p>
                Each skill needs {readinessCriteria.distinctQuestions} different correct, independent exam-level answers,
                including a fresh question in cumulative practice or a mock exam. A graded independent error can identify
                a skill to revisit. Help, worked solutions, omissions and inconclusive grades preserve earlier evidence.
                Repeating a solved question does not add a new demonstration.
              </p>
              <p>
                A 100% result means the criteria for the confirmed scope are fulfilled; it does not establish that
                every topic was extracted from your materials. This percentage is not a predicted exam score. Difficulty is inferred
                from your course materials. Demonstrating a skill in one session does not establish lasting retention;
                that needs a later independent check.
              </p>
            </>
          ) : (
            <p>{stats.find((s) => s[0] === info)?.[3]}</p>
          )}
        </Modal>
      )}
      {!!state.blueprint.omittedSkills && (
        <p className="ex-note">
          {state.blueprint.omittedSkills} proposed skills lacked supporting evidence. Review the full plan against your
          syllabus.
        </p>
      )}
      {state.blueprint.knowledgeSync?.status === 'partial' && (
        <p className="ex-note">
          Some exam skills are not yet linked to your course Knowledge Tree. Exam Readiness still includes every skill
          in this exam.
        </p>
      )}
      {state.blueprint.readingNotes?.map((n, i) => (
        <p className="ex-note" key={i}>
          Text only · {n.title} · pages {n.pages.join(', ')}. Check diagrams and symbols.
        </p>
      ))}
    </section>
  )
}

export function Preview({
  state,
  exam,
  round,
  close,
  start,
  busy,
  problem,
}: ExamProps & { round: Round; close: () => void; start: () => void; problem: ReactNode }) {
  const topics = topicProgress(state)
  const done = topics.filter((t) => t.complete).length
  return (
    <Modal title="Before You Begin" close={() => !busy && close()}>
      <div className="ex-banner" aria-hidden="true">
        <Laurel seal size={48} />
      </div>
      <div className="ex-center">
        <h1>Before You Begin</h1>
        <div className="ex-course">
          <small>
            <Icon name="book" size={16} />
            {exam.courseName}
          </small>
          <small>
            <Icon name="cap" size={18} />
            {exam.title}
          </small>
        </div>
        <div className="ex-kicker">{phaseNames[round.phase]}</div>
        <h2>{roundTitle(state, round)}</h2>
        <small>
          <Icon name="time" />
          About {round.skills.length * 3}–{round.skills.length * 5} min ·{' '}
          {state.blueprint.sequence === 'lecture' && round.phase === 'topic' ? 'Lecture order' : 'Adaptive sequence'}
        </small>
      </div>
      <div className="ex-card">
        <h3>
          <Icon name="target" size={23} />
          What you’ll practice
        </h3>
        <ul>
          {round.skills.map((i) => (
            <li key={i}>{state.blueprint.skills[i].name}</li>
          ))}
        </ul>
        <details>
          <summary>Review topic scope</summary>
          {round.skills.map((i) => (
            <p key={i}>
              {state.blueprint.skills[i].source} · {state.blueprint.skills[i].name}
            </p>
          ))}
        </details>
      </div>
      <small>
        {done} of {topics.length} topic rounds completed
      </small>
      <Bar n={ratio(done, topics.length)} />
      {problem}
      <footer>
        <button disabled={!!busy} onClick={close}>
          Go back
        </button>
        <button disabled={!!busy} className="primary" onClick={start}>
          {busy ? 'Preparing question…' : 'Begin session →'}
        </button>
      </footer>
    </Modal>
  )
}

export function Review({
  state,
  exam,
  run,
  busy,
  home,
  practice,
  resume,
  review,
  topic,
  tab,
  results,
}: ExamProps & {
  home: () => void
  practice: Practice
  resume: () => void
  review: Browse
  topic: string
  tab: string
  results: (i: number) => void
}) {
  const topics = topicProgress(state)
  const {
    history,
    blueprint: { skills },
  } = state
  const rounds = byRound(state)
  const [recent, remember] = useState<string[]>([])
  const visit = (name: string) => remember((previous) => [name, ...previous.filter((n) => n !== name)].slice(0, 4))
  const all = skills.map((_, i) => i)
  const gaps = all.filter((i) => history.some((e) => e.skill === i) && !skillProof(history, i).count)
  const attempts = (ids: number[]) =>
    ids.map((i) => {
      const e = history[i]
      return (
        <details key={i}>
          <summary>
            {skills[e.skill].name} · {examEvidenceLabel(e)}
            {e.clarification ? ' · clarified answer' : e.retry ? ' · practice retry' : e.assisted ? ' · assisted' : ''}
            {e.repeated ? ' · familiar question' : ''}
            {e.marked ? ' · saved' : ''}
          </summary>
          <MathText text={e.prompt} />
          <h3>Your answer</h3>
          <MathText text={e.answer || 'No answer'} />
          <div className="ex-note">
            <MathText text={e.feedback} />
          </div>
          {e.correction && <MathText text={e.correction} />}
          <button disabled={!!busy} onClick={() => run('bookmark', { index: i })}>
            {e.marked ? 'Remove bookmark' : 'Save for review'}
          </button>
        </details>
      )
    })
  const navigation = practiceNavigation(state)
  const mistakes = history
    .flatMap((e, i) =>
      (e.marked || e.verdict !== 'correct' || e.assisted) && (!topic || skills[e.skill].topic === topic) ? [i] : [],
    )
    .reverse()
  return (
    <section className="ex-page ex-library">
      <header>
        <div>
          <button className="link" onClick={home}>
            ← Overview
          </button>
          <h1>Review Your Knowledge</h1>
          <p>
            {exam.courseName} · {exam.title}
          </p>
        </div>
        <button className="primary" onClick={navigation.next ? resume : home}>
          {navigation.label}
        </button>
      </header>
      <div className="ex-review">
        <nav>
          {['All Topics', 'Past Rounds', 'Key Concepts', 'Mistakes & Review', 'Full Plan'].map((t, i) => (
            <button key={t} aria-pressed={t === tab} onClick={() => review(t)}>
              <Icon name={(['layers', 'time', 'book', 'bookmark', 'scroll'] as const)[i]} size={18} />
              {t}
            </button>
          ))}
          {recent.length > 0 && (
            <>
              <h3 className="ex-breakdown">Recently reviewed</h3>
              {recent.map((name) => (
                <button key={name} onClick={() => review('All Topics', name)}>
                  {name}
                </button>
              ))}
            </>
          )}
        </nav>
        <div>
          <h2>{tab}</h2>
          <div className="ex-grid four ex-counts">
            <small>
              <Icon name="layers" />
              {topics.length} topics
            </small>
            <small>
              <Icon name="target" />
              {skills.length} skills
            </small>
            <small>
              <Icon name="time" />
              {rounds.length} rounds
            </small>
            <small>
              <Icon name="bookmark" />
              {history.filter((e) => e.marked).length} saved
            </small>
          </div>
          {state.current && <p className="ex-note">Finish your current question before starting a different round.</p>}
          {tab === 'Mistakes & Review' ? (
            <>
              {gaps.length > 0 && (
                <button disabled={!!state.current} onClick={() => practice(gaps)}>
                  Practice gaps
                </button>
              )}
              {mistakes.length ? attempts(mistakes) : <p>No missed or saved answers yet.</p>}
            </>
          ) : tab === 'Past Rounds' ? (
            <>
              {!rounds.length && <p>No attempts yet.</p>}
              {rounds.map((ids) => {
                const e = history[ids[0]]
                const result = state.results?.findIndex((r) => r.id === e.mockId) ?? -1
                return (
                  <details key={ids[0]}>
                    <summary>
                      {e.mockId ? 'Mock exam' : phaseNames[e.phase]} · {day(e.at)} · {ids.length} activities
                    </summary>
                    {result >= 0 && <button onClick={() => results(result)}>Review results</button>}
                    {attempts(ids)}
                  </details>
                )
              })}
            </>
          ) : (
            <>
              {tab === 'Key Concepts' ? (
                <>
                  {topic && (
                    <button className="link" onClick={() => review('Key Concepts')}>
                      See all concepts
                    </button>
                  )}
                  {topics
                    .filter((t) => !topic || t.name === topic)
                    .map((t) => (
                      <section key={t.name}>
                        <h3>{t.name}</h3>
                        {t.ids.map((i) => (
                          <div className="ex-card" key={i}>
                            <h3>{skills[i].name}</h3>
                            <MathText text={skills[i].context} />
                            <details
                              onToggle={(e) => {
                                if (e.currentTarget.open) visit(t.name)
                              }}
                            >
                              <summary>Source · {skills[i].source}</summary>
                              <MathText text={skills[i].quote} />
                            </details>
                            <button className="link" disabled={!!state.current} onClick={() => practice([i])}>
                              Practice this skill →
                            </button>
                          </div>
                        ))}
                      </section>
                    ))}
                </>
              ) : (
                <>
                  {tab === 'Full Plan' && (
                    <div className="ex-note">
                      Start with each topic. Revisit gaps, then combine topics in cumulative practice. Take a mock exam
                      whenever you’re ready.
                    </div>
                  )}
                  {topics.map((t, i) => (
                    <details
                      onToggle={(e) => {
                        if (e.currentTarget.open) visit(t.name)
                      }}
                      open={topic === t.name}
                      key={tab + t.name}
                    >
                      <summary className="ex-summary">
                        <span>
                          <Icon name={t.percent === 100 ? 'check' : 'book'} />
                          {tab === 'Full Plan' ? 'Topic ' + (i + 1) + ' · ' : ''}
                          {t.name}
                        </span>
                        <Bar n={t.percent} />
                        <small>
                          {t.percent}% demonstrated{' '}
                          {tab === 'Full Plan'
                            ? t.complete
                              ? '· Round complete'
                              : '· ' + t.ids.length + ' skills'
                            : ''}
                        </small>
                      </summary>
                      <div className="ex-row">
                        <button disabled={!!state.current} onClick={() => practice(t.ids, 'topic')}>
                          Practice topic
                        </button>
                        {t.gaps.length > 0 && t.attempted && (
                          <button disabled={!!state.current} onClick={() => practice(t.gaps)}>
                            Target gaps
                          </button>
                        )}
                        <Link href={'/courses/' + exam.courseId + '/lectures'}>Open lectures →</Link>
                      </div>
                      {t.ids.map((i) => (
                        <div key={i} className="ex-card">
                          <h3>{skills[i].name}</h3>
                          <small>
                            {skillProof(history, i).mastered
                              ? 'Demonstrated'
                              : skillProof(history, i).count
                                ? 'Needs cumulative confirmation'
                                : 'Needs independent evidence'}
                          </small>
                          <MathText text={skills[i].context} />
                          <details>
                            <summary>{skills[i].source}</summary>
                            <MathText text={skills[i].quote} />
                          </details>
                        </div>
                      ))}
                      {attempts(history.flatMap((e, i) => (t.ids.includes(e.skill) ? [i] : [])).reverse())}
                    </details>
                  ))}
                  {tab === 'Full Plan' && (
                    <button disabled={!!state.current} onClick={() => practice(all, 'cumulative')}>
                      Start cumulative practice
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}

export function Checkpoint({
  state,
  home,
  review,
  practice,
  next,
}: ExamProps & { home: () => void; review: Browse; practice: Practice; next: () => void }) {
  const {
    round,
    blueprint: { skills },
  } = state
  const rows = roundAttempts(state).filter((e) => assessedResponse(e) && (!e.retry || e.clarification))
  const right = rows.filter((e) => e.verdict === 'correct').length
  const gaps = round.skills.filter((i) => !skillProof(state.history, i).count)
  const [choice, choose] = useState(gaps.length ? 'targeted' : 'next')
  const nextRound = previewRound(state)
  return (
    <section className="ex-page ex-checkpoint">
      <button className="link" onClick={home}>
        ← Overview
      </button>
      <header>
        <div>
          <div className="ex-kicker">{phaseNames[round.phase]} complete</div>
          <h1>{round.phase === 'topic' ? 'Topic Checkpoint' : 'Round Summary'}</h1>
          <h2>{roundTitle(state, round)}</h2>
        </div>
        <Laurel seal size={62} />
      </header>
      <div className="ex-grid bottom">
        <div>
          <div className="ex-row ex-card ex-accuracy">
            <Ring label="Accuracy" value={rows.length ? ratio(right, rows.length) : null} />
            <div>
              <h2>
                {right} of {rows.length} correct
              </h2>
              <p>
                {round.skills.filter((i) => skillProof(state.history, i).mastered).length} demonstrated ·{' '}
                {
                  round.skills.filter((i) => {
                    const p = skillProof(state.history, i)
                    return p.count && !p.mastered
                  }).length
                }{' '}
                to confirm · {gaps.length} pending evidence
              </p>
              <small>Assessed responses, excluding retries after feedback</small>
            </div>
          </div>
          <h3 className="ex-breakdown">Skill breakdown</h3>
          {round.skills.map((i) => {
            const proof = skillProof(state.history, i)
            return (
              <div className="ex-line" key={i}>
                <b>{skills[i].name}</b>
                <span>
                  {proof.mastered ? '✓ Demonstrated' : proof.count ? 'Confirm in mixed practice' : 'Pending independent evidence'}
                </span>
              </div>
            )
          })}
          {gaps.length > 0 && (
            <div className="ex-note">Focus next on {gaps.map((i) => skills[i].name).join(' · ')}</div>
          )}
        </div>
        <div className="ex-card">
          <h2>How would you like to continue?</h2>
          {['mixed', 'targeted', 'next'].map((x, i) =>
            x === 'targeted' && !gaps.length ? null : (
              <label key={x} className="ex-option">
                <input type="radio" name="practice" checked={choice === x} onChange={() => choose(x)} />
                <Icon name={(['mixed', 'target', 'layers'] as const)[i]} />
                {
                  [
                    'Mixed practice · all skills in this round',
                    'Targeted practice · gaps only',
                    nextRound ? 'Continue to ' + roundTitle(state, nextRound) : 'Finish and return to overview',
                  ][i]
                }
              </label>
            ),
          )}
          <button
            className="primary"
            onClick={() => (choice === 'next' ? next() : practice(choice === 'targeted' ? gaps : round.skills))}
          >
            Continue →
          </button>
        </div>
      </div>
      <button onClick={() => review('Past Rounds')}>Review past answers</button>
    </section>
  )
}
