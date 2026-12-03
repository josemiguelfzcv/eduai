'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { archetypesOf, FAMILY_ORDER, type Archetype, type Family } from '../../lib/learning-identity/catalog'
import type { ObservedPattern, PatternGlyph } from '../../lib/learning-identity/types'
import { ArrowRightIcon, ChevronDownIcon, CompassIcon, LayersIcon, NetworkIcon, PlayCircleIcon, RepeatIcon, TargetIcon, TrendIcon } from '../learn/icons'
import { LaurelMark } from '../learn/LaurelMark'
import { IDENTITY_ART } from './art'
import { EvolutionDialog } from './Evolution'
import { BlocksIcon, CheckIcon, FamilyEmblem, RingIcon } from './glyphs'
import { ProfileHero } from './Hero'
import { Closing } from './IdentityFrame'
import { useIdentity } from './IdentityProvider'
import { EmblemDisc, ExampleBlock, Medal, Panel, useDecoded } from './parts'
import { ReplayDialog, Reveal } from './Reveal'

// My Archetype: the student's profile. Before there is a result it says so; once there is one it waits for the
// student to ask (the reveal); after that it is the whole profile, laid out as in the approved design.

const PATTERN_ICON: Record<PatternGlyph, (p: { size?: number }) => React.ReactNode> = {
  layers: LayersIcon,
  network: NetworkIcon,
  blocks: BlocksIcon,
  repeat: RepeatIcon,
  target: TargetIcon,
  compass: CompassIcon,
}

const QUIET = 'inline-flex items-center gap-2.5 font-display text-[1.12rem] text-[#1f4a2c] underline decoration-[#9db08f] decoration-1 underline-offset-[5px] hover:text-[#17361f]'

/** A pattern Lyceo observed, which opens onto the example it rests on. */
function Pattern({ pattern, synthetic }: { pattern: ObservedPattern; synthetic: boolean }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const Icon = PATTERN_ICON[pattern.glyph]
  return (
    <li className="border-t border-[#eee3d2] first:border-t-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className="group relative flex w-full items-center gap-[clamp(10px,1.05cqw,14px)] rounded-[10px] py-2 pr-3.5 text-left">
        <span aria-hidden="true" className="grid size-[clamp(46px,4cqw,54px)] shrink-0 place-items-center rounded-[13px] bg-[#f8eedb] text-[#9a7422] shadow-[inset_0_0_0_1px_rgba(154,116,34,0.16)]">
          <Icon size={28} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[clamp(1.03rem,1.42cqw,1.17rem)] font-semibold leading-[1.2] text-[#1d1c19]">{pattern.title}</span>
          <span className="mt-0.5 block text-[clamp(0.81rem,1.07cqw,0.875rem)] leading-[1.36] text-[#4b4a43]">{pattern.summary}</span>
        </span>
        <ChevronDownIcon size={15} className={`absolute right-0 top-3 text-[#8a8376] transition-transform group-hover:text-[#1f4a2c] motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        <span className="sr-only">{open ? 'Hide the example' : 'Show the example'}</span>
      </button>
      <div id={id} role="region" aria-label={`An example: ${pattern.title}`} hidden={!open} className="pb-3 pl-[68px]">
        <ExampleBlock example={pattern.example} synthetic={synthetic} />
      </div>
    </li>
  )
}

function Lines({ items, mark }: { items: string[]; mark: React.ReactNode }) {
  return (
    <ul className="m-0 list-none space-y-[6px] p-0">
      {items.map((text) => (
        <li key={text} className="flex items-start gap-2.5 text-[clamp(0.83rem,1.1cqw,0.92rem)] leading-[1.42] text-[#2b2a26]">
          <span aria-hidden="true" className="mt-[2px] shrink-0 text-[#1f5a34]">
            {mark}
          </span>
          {text}
        </li>
      ))}
    </ul>
  )
}

/** The student's family and its three archetypes, theirs marked. */
function FamilyCard({ archetype, family }: { archetype: Archetype; family: Family }) {
  const { paths } = useIdentity()
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col overflow-hidden rounded-[18px] border border-[#e3d6bc] bg-[#fdf8f0] shadow-[0_4px_18px_-10px_rgba(95,65,25,0.22)] @3xl:col-span-2 @5xl:col-span-1">
      <header className="flex items-center gap-3.5 bg-[linear-gradient(165deg,#215231,#16401f)] px-[22px] py-[10px] text-ivory">
        <span className="text-[#e3c675]" aria-hidden="true">
          <FamilyEmblem family={family.id} size={32} weight={1.4} />
        </span>
        <h2 id={id} className="font-display text-[clamp(1.3rem,1.9cqw,1.58rem)] font-semibold leading-[1.15] tracking-[-0.008em] text-ivory">
          Your family: {family.name}
        </h2>
      </header>
      <div className="flex flex-1 flex-col px-[18px] pb-4 pt-3">
        <p className="m-0 mx-auto max-w-[24rem] text-center font-display text-[clamp(0.92rem,1.22cqw,1.02rem)] italic leading-[1.32] text-[#33382f]">{family.community}</p>
        <ul className="m-0 mt-3 grid list-none grid-cols-3 gap-2.5 p-0">
          {archetypesOf(family.id).map((a) => {
            const you = a.id === archetype.id
            return (
              <li key={a.id} className="min-w-0">
                <Link
                  href={paths.archetype(a.id)}
                  aria-label={you ? `${a.name}, your archetype` : a.name}
                  className={`flex h-full min-h-[clamp(140px,12.4cqw,166px)] flex-col items-center rounded-[14px] border px-1.5 pb-2.5 pt-3 text-center no-underline transition-colors ${
                    you ? 'border-[#d8b65f] bg-[#f9ecc9] shadow-[0_4px_12px_-8px_rgba(140,100,20,0.6)]' : 'border-[#eadfcd] bg-[#fffdf8] hover:bg-[#f8f0e0]'
                  }`}
                >
                  <Medal archetype={a.id} size={92} fluid />
                  <span className="mt-2 font-display text-[clamp(0.95rem,1.3cqw,1.1rem)] font-semibold leading-[1.15] text-[#1d1c19]">{a.name}</span>
                  {you && <span className="mt-1.5 rounded-full bg-[#c9a548] px-3 py-[1px] text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-[#2a2311]">You</span>}
                </Link>
              </li>
            )
          })}
        </ul>
        <span aria-hidden="true" className="block h-3 shrink-0" />
        <Link
          href={paths.families}
          className="mt-auto inline-flex h-[40px] shrink-0 items-center justify-center gap-2.5 rounded-[11px] border border-[#1f5a34] font-display text-[1.1rem] text-[#17432a] no-underline transition-colors hover:bg-[#edf1e3]"
        >
          Explore all four families <ArrowRightIcon size={19} />
        </Link>
      </div>
    </section>
  )
}

function Profile({ archetype, family, arriving }: { archetype: Archetype; family: Family; arriving: boolean }) {
  const { data, replay, replaying } = useIdentity()
  const [evolution, setEvolution] = useState(false)
  const heading = useRef<HTMLHeadingElement | null>(null)
  const synthetic = data.mode === 'demo'
  // Arriving from the reveal, the name is where a keyboard or a screen reader lands.
  useEffect(() => {
    if (arriving) heading.current?.focus()
  }, [arriving])
  return (
    <div className={arriving ? 'li-arrive' : undefined} data-profile={archetype.id}>
      <ProfileHero archetype={archetype} family={family} headingRef={heading} />
      <div className="mt-3.5 grid grid-cols-1 gap-3.5 @3xl:grid-cols-2 @5xl:grid-cols-[1.08fr_1.04fr_1.2fr]">
        <Panel icon={<LaurelMark size={42} className="-ml-1 -mt-0.5 text-[#b8963f]" />} title="Why this is you" subtitle="Patterns Lyceo has observed in your learning.">
          {data.patterns.length ? (
            <ul className="m-0 list-none p-0">
              {data.patterns.map((p) => (
                <Pattern key={p.id} pattern={p} synthetic={synthetic} />
              ))}
            </ul>
          ) : (
            <p className="m-0 py-2 text-[0.95rem] leading-relaxed text-[#4b4a43]">Lyceo has no pattern to show here yet.</p>
          )}
        </Panel>
        <div className="grid grid-rows-[auto_1fr] gap-3.5">
          <Panel icon={<LaurelMark size={36} className="-ml-0.5 text-[#1f5a34]" />} title="Your strengths">
            <Lines items={data.strengths} mark={<CheckIcon size={19} weight={2} />} />
          </Panel>
          <Panel icon={<span className="text-[#1f5a34]"><TrendIcon size={30} /></span>} title="Growth opportunities">
            <Lines items={data.growth} mark={<RingIcon size={19} weight={1.7} />} />
          </Panel>
        </div>
        <FamilyCard archetype={archetype} family={family} />
      </div>
      <Closing>
        <button type="button" onClick={() => setEvolution(true)} className={QUIET} data-action="evolution">
          <TrendIcon size={24} /> Identity evolution
        </button>
        <span aria-hidden="true" className="h-6 w-px bg-[#c9b98f]" />
        <button type="button" onClick={replay} className={QUIET} data-action="replay">
          <PlayCircleIcon size={24} /> Replay reveal
        </button>
      </Closing>
      {evolution && <EvolutionDialog onClose={() => setEvolution(false)} />}
      {replaying && <ReplayDialog />}
    </div>
  )
}

const WATCHED = [
  { title: 'The questions you ask', text: 'What you ask about, and what you do with the answer.' },
  { title: 'How you practice', text: 'What you try on your own, and what you come back to.' },
  { title: 'What follows a mistake', text: 'What you do next when an answer is not right.' },
]

/** No result yet: the empty hall, and what is said about it. No figure, no threshold, nothing to count down. */
function Forming() {
  const { paths } = useIdentity()
  const room = useDecoded([IDENTITY_ART.hall])
  const [evolution, setEvolution] = useState(false)
  return (
    <div data-profile="forming">
      <section className="li-stage" aria-label="Your learning identity is forming">
        {room === 'failed' ? (
          <div className="li-plain">
            <div className="grid grid-cols-4 gap-5" aria-hidden="true">
              {FAMILY_ORDER.map((f) => (
                <EmblemDisc key={f} family={f} size={84} tone="deep" />
              ))}
            </div>
          </div>
        ) : (
          <div className="li-hall">
            <div className="li-hall-plate">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="li-hall-room" src={IDENTITY_ART.hall} alt="" />
            </div>
          </div>
        )}
        <div className="li-caption">
          <div className="min-w-0">
            <p className="li-kicker">Your learning identity</p>
            <h2 className="mt-1 font-display text-[2rem] font-semibold leading-[1.1] text-ivory">Your story is taking shape.</h2>
            <p className="mt-1 max-w-[40rem] text-[0.98rem] leading-[1.45] text-ivory/85">
              With every question, every challenge and every discovery, Lyceo learns a little more about how you learn. It has not seen enough to show you an archetype, and it will not guess.
            </p>
          </div>
          <Link href={paths.families} className="li-gold inline-flex h-[48px] items-center gap-3 rounded-[11px] px-7 font-display text-[1.14rem] font-medium no-underline">
            Explore the four families <ArrowRightIcon size={20} />
          </Link>
        </div>
      </section>
      <div className="mt-3.5 grid grid-cols-1 gap-3.5 @3xl:grid-cols-3">
        {WATCHED.map((w) => (
          <div key={w.title} className="rounded-[18px] border border-[#eee3d2] bg-[#fdf8f0] px-6 py-4 shadow-[0_4px_18px_-10px_rgba(95,65,25,0.22)]">
            <h3 className="font-display text-[1.2rem] font-semibold leading-[1.2] text-[#1d1c19]">{w.title}</h3>
            <p className="m-0 mt-1 text-[0.95rem] leading-[1.45] text-[#4b4a43]">{w.text}</p>
          </div>
        ))}
      </div>
      <Closing>
        <button type="button" onClick={() => setEvolution(true)} className={QUIET} data-action="evolution">
          <TrendIcon size={24} /> Identity evolution
        </button>
      </Closing>
      {evolution && <EvolutionDialog onClose={() => setEvolution(false)} />}
    </div>
  )
}

export function MyArchetype() {
  const { phase, mine } = useIdentity()
  // Whether this page was showing the reveal a moment ago: the profile then arrives, and takes the focus.
  const [sawReveal, setSawReveal] = useState(false)
  if (phase === 'forming') return <Forming />
  if (!mine)
    return (
      <div data-profile="reveal" onClickCapture={() => setSawReveal(true)}>
        <Reveal />
      </div>
    )
  return <Profile archetype={mine.archetype} family={mine.family} arriving={sawReveal} />
}
