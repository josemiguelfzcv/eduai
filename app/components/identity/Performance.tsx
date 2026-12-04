'use client'

import { useState } from 'react'
import { byTopic, percent, periodWindow, practice, skillsConfirmed, weeklyPractice, windowLabel } from '../../lib/learning-identity/metrics'
import { Bar, EmptyNote, Stat, StatStrip } from '../academy/board'
import { CheckCircleIcon, ClipboardIcon, LayersIcon, TargetIcon } from '../learn/icons'
import { AccuracyTrend } from './charts'
import { Closing } from './IdentityFrame'
import { useIdentity } from './IdentityProvider'
import { DEMO_DATA, Note, Panel } from './parts'

// Performance: how practice went, by topic and over time. A proposed layout: the tab is part of the approved design,
// the detail below it was not drawn. It reads the same record as the Overview and counts the same way, and it says
// nothing about the archetype: results and ways of learning are two different things here.

export function Performance() {
  const { data, period } = useIdentity()
  const record = data.activity
  const [course, setCourse] = useState<string | null>(null)
  if (!record)
    return (
      <div data-view="performance">
        <Panel title="Performance">
          <EmptyNote>{data.mode === 'demo' ? 'There is no practice to show yet. This page fills in once you have answered your first Quick Check.' : 'Practice results are not connected to Learning Identity yet.'}</EmptyNote>
        </Panel>
        <Closing />
      </div>
    )
  const window = periodWindow(record, period)
  const now = practice(record, window, course)
  const confirmed = skillsConfirmed(record, window, course)
  const topics = byTopic(record, window, course)
  const code = new Map(record.courses.map((c) => [c.id, c.code]))
  const pill = (active: boolean) =>
    `rounded-[10px] px-3.5 py-1.5 text-[0.95rem] font-medium transition-colors ${active ? 'bg-[#1f5a34] text-ivory' : 'text-[#2b2a26] hover:bg-[#efe6d4]'}`
  return (
    <div data-view="performance">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Course" className="inline-flex flex-wrap gap-1 rounded-[13px] border border-[#e6dccb] bg-[#fdf9f2] p-1">
          <button type="button" aria-pressed={course === null} onClick={() => setCourse(null)} className={pill(course === null)}>
            All courses
          </button>
          {record.courses.map((c) => (
            <button key={c.id} type="button" aria-pressed={course === c.id} onClick={() => setCourse(c.id)} className={pill(course === c.id)} title={c.name}>
              {c.code}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="m-0 text-[0.86rem] text-[#4b4a43]">{windowLabel(window)}</p>
          {data.mode === 'demo' && <Note title={DEMO_DATA}>Demo data</Note>}
        </div>
      </div>

      <StatStrip>
        <Stat
          icon={<TargetIcon size={28} />}
          value={now.accuracy === null ? '—' : percent(now.accuracy)}
          label={now.accuracy === null ? 'Practice accuracy' : `Accuracy · ${now.right} of ${now.questions}`}
          title="First answers that were right, out of first answers."
        />
        <Stat icon={<ClipboardIcon size={28} />} value={now.questions} label="Questions answered" title="Questions answered for the first time in this period." />
        <Stat icon={<CheckCircleIcon size={28} />} value={now.sittings} label={now.sittings === 1 ? 'Practice sitting' : 'Practice sittings'} title="Times you sat down to practice a topic." />
        <Stat
          icon={<LayersIcon size={28} />}
          value={confirmed.total}
          label={confirmed.gained ? `Skills confirmed · +${confirmed.gained}` : 'Skills confirmed'}
          title="Skills in Confirmed at the end of the period, as Lyceo’s mastery policy decides it."
        />
      </StatStrip>

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 @4xl:grid-cols-2">
        <Panel title="Accuracy by topic" subtitle="First answers that were right, in this period">
          {topics.length ? (
            <ul className="m-0 list-none space-y-3.5 p-0">
              {topics.map((t) => (
                <li key={`${t.courseId}/${t.topic}`} data-topic={t.topic}>
                  <p className="m-0 flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      <span className="font-display text-[1.1rem] font-semibold text-[#1d1c19]">{t.topic}</span>
                      <span className="ml-2 text-[0.84rem] text-[#5b5a52]">{code.get(t.courseId)}</span>
                    </span>
                    <span className="shrink-0 text-[0.92rem] tabular-nums text-[#2b2a26]">
                      <span className="font-semibold">{percent(t.accuracy ?? 0)}</span> · {t.right} of {t.questions}
                    </span>
                  </p>
                  <Bar value={t.accuracy ?? 0} className="mt-1.5" />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote>No practice in this period. Nothing to show is not a score of zero.</EmptyNote>
          )}
        </Panel>
        <Panel title="Accuracy over time" subtitle="Week by week, across the term">
          <AccuracyTrend points={weeklyPractice(record, course)} />
        </Panel>
      </div>

      <details className="mt-3.5 rounded-[18px] border border-[#ecdcc3] bg-[#fdf4e8] px-6 py-4 shadow-[0_6px_20px_-12px_rgba(120,80,25,0.34)]">
        <summary className="cursor-pointer font-display text-[1.14rem] font-semibold text-[#1d1c19]">How these figures are counted</summary>
        <dl className="m-0 mt-3 grid grid-cols-1 gap-x-8 gap-y-2.5 text-[0.94rem] leading-[1.45] text-[#2b2a26] @3xl:grid-cols-2">
          <div>
            <dt className="font-semibold">Practice accuracy</dt>
            <dd className="m-0 text-[#4b4a43]">First answers that were right, out of first answers. Answering the same question again is practice and counts toward neither.</dd>
          </div>
          <div>
            <dt className="font-semibold">Skills confirmed</dt>
            <dd className="m-0 text-[#4b4a43]">Skills Lyceo’s mastery policy holds as Confirmed at the end of the period. This page decides nothing about mastery.</dd>
          </div>
          <div>
            <dt className="font-semibold">A period</dt>
            <dd className="m-0 text-[#4b4a43]">Counted back from the last day of the record. Changing it changes these figures and nothing else.</dd>
          </div>
          <div>
            <dt className="font-semibold">Results and identity</dt>
            <dd className="m-0 text-[#4b4a43]">These are results. Your archetype describes how you go about learning, and is not a grade or a measure of what you know.</dd>
          </div>
        </dl>
      </details>
      <Closing />
    </div>
  )
}
