'use client'

import Link from 'next/link'
import { PERIODS, changeInCount, changeInShare, duration, percent, rhythm, summarize, windowLabel } from '../../lib/learning-identity/metrics'
import { EmptyNote } from '../academy/board'
import { ArrowRightIcon, CalendarIcon, ClockIcon, LayersIcon, SearchIcon, SparkleIcon, TargetIcon } from '../learn/icons'
import { LaurelMark } from '../learn/LaurelMark'
import { RhythmChart } from './charts'
import { SummaryHero } from './Hero'
import { Closing } from './IdentityFrame'
import { useIdentity } from './IdentityProvider'
import { DEMO_DATA, Note, Panel } from './parts'

// The Overview: who the student is in a sentence (or where their identity stands), four figures for the period, how
// their study was spread over it, and one thing Lyceo has noticed. The figures all come from the same record
// (lib/learning-identity/metrics.ts), so they agree with Performance, and choosing another period changes them and
// nothing else.

function Figure({ icon, label, value, note, change, title }: { icon: React.ReactNode; label: string; value: string; note: string; change?: 'up' | 'down' | null; title: string }) {
  return (
    <div title={title} data-figure={label} className="flex min-w-0 items-start gap-4 rounded-[18px] border border-[#ecdcc3] bg-[#fdf4e8] px-5 pb-3 pt-3.5 shadow-[0_6px_20px_-12px_rgba(120,80,25,0.34)]">
      <span className="mt-1 shrink-0 text-[#1f4a2c]" aria-hidden="true">
        {icon}
      </span>
      <p className="m-0 min-w-0">
        <span className="block font-display text-[1.12rem] leading-[1.2] text-[#1d1c19]">{label}</span>
        <span className="block font-display text-[2.2rem] font-semibold leading-[1.06] tracking-[-0.012em] text-[#1c3a26]">{value}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[0.86rem] leading-[1.3] text-[#4b4a43]">
          {change && <span aria-hidden="true">{change === 'up' ? '↑' : '↓'}</span>}
          {note}
        </span>
      </p>
    </div>
  )
}

const direction = (n: number | null) => (n === null || n === 0 ? null : n > 0 ? 'up' : 'down')

export function Overview() {
  const { data, period, paths, phase } = useIdentity()
  const record = data.activity
  const demo = data.mode === 'demo'
  const insight = data.insights[0]
  const s = record ? summarize(record, period) : null
  const before = PERIODS.find((p) => p.id === period)?.previous ?? null
  const from = before ? ` from ${before}` : ''
  return (
    <div data-view="overview" data-phase={phase}>
      <SummaryHero />

      <div className="mb-1.5 mt-2 flex min-h-[26px] flex-wrap items-center justify-end gap-3">
        {s && <p className="m-0 text-[0.86rem] text-[#4b4a43]">{windowLabel(s.window)}</p>}
        {demo && <Note title={DEMO_DATA}>Demo data</Note>}
      </div>

      {s ? (
        <div className="grid grid-cols-2 gap-3.5 @4xl:grid-cols-4">
          <Figure
            icon={<ClockIcon size={34} />}
            label="Study time"
            value={duration(s.study.minutes)}
            note={s.study.change === null ? (before ? 'nothing to compare with' : 'across the whole term') : `${changeInShare(s.study.change)}${from}`}
            change={direction(s.study.change)}
            title="Active study time: minutes spent reading on, answering or asking. Not time with a tab open."
          />
          <Figure
            icon={<CalendarIcon size={34} />}
            label="Active days"
            value={`${s.active.days}/${s.active.of}`}
            note={s.active.change === null ? 'across the whole term' : `${changeInCount(s.active.change, 'days', 'day')}${from}`}
            change={direction(s.active.change)}
            title="Days with at least ten minutes of active study, or at least one practice question answered."
          />
          <Figure
            icon={<TargetIcon size={34} />}
            label="Practice accuracy"
            value={s.accuracy.value === null ? '—' : percent(s.accuracy.value)}
            note={s.accuracy.value === null ? 'no practice in this period' : s.accuracy.change === null ? `${s.accuracy.right} of ${s.accuracy.questions} first answers` : `${changeInCount(s.accuracy.change, 'pp')}${from}`}
            change={direction(s.accuracy.change)}
            title="First answers that were right, out of first answers. A second answer to the same question does not count."
          />
          <Figure
            icon={<LayersIcon size={34} />}
            label="Skills confirmed"
            value={String(s.confirmed.total)}
            note={s.confirmed.gained ? `+${s.confirmed.gained} in this period` : 'none in this period'}
            change={s.confirmed.gained ? 'up' : null}
            title="Skills in Confirmed at the end of the period, as Lyceo’s mastery policy decides it."
          />
        </div>
      ) : (
        <Panel title="Your figures">
          <EmptyNote>{demo ? 'There is no study to count yet. The figures appear with your first lesson or practice.' : 'Learning Identity metrics are not connected yet.'}</EmptyNote>
        </Panel>
      )}

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 @4xl:grid-cols-[1.08fr_1fr]">
        <Panel title="Your learning rhythm" subtitle="Active study time in Lyceo">
          {record && s && s.study.minutes > 0 ? <RhythmChart bars={rhythm(record, period)} /> : <EmptyNote>{!record && !demo ? 'Study time is not available here yet.' : 'No study in this period.'}</EmptyNote>}
        </Panel>

        <Panel icon={<LaurelMark size={38} className="-ml-0.5 -mt-0.5 text-[#b8963f]" />} title="What Lyceo knows about you">
          {insight ? (
            <div className="flex h-full flex-col">
              <div className="flex items-start gap-4 rounded-[14px] border border-[#ead9bd] bg-[#faefdc] px-4 py-3.5">
                <span className="mt-0.5 shrink-0 text-[#7e6224]" aria-hidden="true">
                  <SearchIcon size={24} />
                </span>
                <p className="m-0">
                  <span className="block text-[0.74rem] font-medium uppercase tracking-[0.2em] text-[#4b4a43]">Evidence</span>
                  <span className="mt-1 block font-display text-[1.22rem] font-semibold leading-[1.22] text-[#1d1c19]">{insight.observed}</span>
                </p>
              </div>
              <div className="mt-3 flex items-start gap-4 rounded-[14px] border border-[#ead9bd] bg-[#faefdc] px-4 py-3.5">
                <span className="mt-0.5 shrink-0 text-[#7e6224]" aria-hidden="true">
                  <SparkleIcon size={24} />
                </span>
                <p className="m-0">
                  <span className="flex flex-wrap items-center gap-2 text-[0.74rem] font-medium uppercase tracking-[0.2em] text-[#4b4a43]">
                    {insight.action.kind === 'teaching' ? 'Suggested teaching response' : 'Suggested next step'}
                    <span className="rounded-full bg-[#ece4d5] px-2 py-[1px] text-[0.7rem] normal-case tracking-normal text-[#4b4a43]">A suggestion, not applied</span>
                  </span>
                  <span className="mt-1 block font-display text-[1.22rem] font-semibold leading-[1.22] text-[#1d1c19]">{insight.action.text}</span>
                </p>
              </div>
              <p className="m-0 mt-auto pt-3.5">
                <Link href={paths.tab('insights')} className="inline-flex items-center gap-2.5 font-display text-[1.12rem] text-[#1f4a2c] underline decoration-[#9db08f] underline-offset-[5px]">
                  View learning insights <ArrowRightIcon size={19} />
                </Link>
              </p>
            </div>
          ) : (
            <>
              <EmptyNote>Lyceo is still getting to know how you learn. What it notices will appear here, each with the example it rests on.</EmptyNote>
              <p className="m-0 pt-1.5">
                <Link href={paths.tab('insights')} className="inline-flex items-center gap-2.5 font-display text-[1.12rem] text-[#1f4a2c] underline decoration-[#9db08f] underline-offset-[5px]">
                  View learning insights <ArrowRightIcon size={19} />
                </Link>
              </p>
            </>
          )}
        </Panel>
      </div>
      <Closing />
    </div>
  )
}
