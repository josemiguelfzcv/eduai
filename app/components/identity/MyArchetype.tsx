'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { archetypesOf, type Archetype, type Family } from '../../lib/learning-identity/catalog'
import type { ObservedPattern, PatternGlyph } from '../../lib/learning-identity/types'
import { ArrowRightIcon, ChevronDownIcon, CompassIcon, LayersIcon, NetworkIcon, PlayCircleIcon, RepeatIcon, TargetIcon } from '../learn/icons'
import { EvolutionDialog } from './Evolution'
import { BlocksIcon, CheckIcon, FamilyEmblem, GrowthIcon, RingIcon, SprigIcon } from './glyphs'
import { FormingHero, ProfileHero } from './Hero'
import { Closing } from './IdentityFrame'
import { useIdentity } from './IdentityProvider'
import { ExampleBlock, Medal, Panel } from './parts'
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

const QUIET =
  'inline-flex items-center gap-3 font-display text-[1.14rem] font-semibold text-[#1c4a2b] underline decoration-[#8fa884] decoration-[1.5px] underline-offset-[5px] hover:text-[#12331d] [&>svg]:text-[#a87f2e]'

/** A pattern Lyceo observed, which opens onto the example it rests on. */
function Pattern({ pattern, synthetic }: { pattern: ObservedPattern; synthetic: boolean }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const Icon = PATTERN_ICON[pattern.glyph]
  return (
    <li className="border-t border-[#ecdcc3] first:border-t-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className="group relative flex w-full items-center gap-[clamp(11px,1.1cqw,15px)] rounded-[10px] py-[10px] text-left">
        <span
          aria-hidden="true"
          className="grid size-[clamp(52px,5.05cqw,68px)] shrink-0 place-items-center rounded-[12px] bg-[linear-gradient(160deg,#fcedcd,#f6dfb3)] text-[#a67a26] shadow-[0_7px_13px_-9px_rgba(140,95,25,0.6),inset_0_0_0_1px_rgba(190,150,70,0.2)]"
        >
          <Icon size={34} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block pr-5 font-display text-[clamp(1.04rem,1.42cqw,1.2rem)] font-bold leading-[1.18] tracking-[-0.008em] text-[#1a1916]">{pattern.title}</span>
          <span className="mt-0.5 block text-[clamp(0.84rem,1.05cqw,0.88rem)] leading-[1.38] text-[#34332d]">{pattern.summary}</span>
        </span>
        <ChevronDownIcon size={15} className={`absolute right-0 top-3 text-[#a59a86] transition-transform group-hover:text-[#1f4a2c] motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        <span className="sr-only">{open ? 'Hide the example' : 'Show the example'}</span>
      </button>
      <div id={id} role="region" aria-label={`An example: ${pattern.title}`} hidden={!open} className="pb-3 pl-[clamp(64px,6.3cqw,85px)]">
        <ExampleBlock example={pattern.example} synthetic={synthetic} />
      </div>
    </li>
  )
}

function Lines({ items, mark, tone }: { items: string[]; mark: React.ReactNode; /** The colour of the mark. */ tone: string }) {
  return (
    <ul className="m-0 list-none space-y-[8px] p-0">
      {items.map((text) => (
        <li key={text} className="flex items-start gap-3 text-[clamp(0.86rem,1.08cqw,0.9rem)] leading-[1.42] text-[#26251f]">
          <span aria-hidden="true" className="mt-[1px] shrink-0" style={{ color: tone }}>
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
    <section aria-labelledby={id} className="flex min-w-0 flex-col overflow-hidden rounded-[16px] border border-[#e4d0a8] bg-[#fdf4e8] shadow-[0_6px_20px_-12px_rgba(120,80,25,0.34)] @3xl:col-span-2 @5xl:col-span-1">
      <header className="flex items-center gap-4 bg-[linear-gradient(165deg,#1d4a2b,#143c21)] px-[24px] py-[11px] text-ivory">
        <span className="text-[#e6c06a]" aria-hidden="true">
          <FamilyEmblem family={family.id} solid size={34} weight={1.4} />
        </span>
        <h2 id={id} className="font-display text-[clamp(1.4rem,2.1cqw,1.78rem)] font-bold leading-[1.15] tracking-[-0.012em] text-ivory">
          Your family: {family.name}
        </h2>
      </header>
      <div className="flex flex-1 flex-col px-[20px] pb-[18px] pt-3.5">
        <p className="m-0 mx-auto max-w-[23.5rem] text-center font-display text-[clamp(0.96rem,1.28cqw,1.08rem)] italic leading-[1.3] text-[#2c2f28] [text-wrap:balance]">{family.community}</p>
        <ul className="m-0 mt-3.5 grid list-none grid-cols-3 gap-3 p-0">
          {archetypesOf(family.id).map((a) => {
            const you = a.id === archetype.id
            return (
              <li key={a.id} className="min-w-0">
                <Link
                  href={paths.archetype(a.id)}
                  aria-label={you ? `${a.name}, your archetype` : a.name}
                  className={`flex h-full min-h-[clamp(146px,12.3cqw,166px)] flex-col items-center rounded-[14px] border-2 px-0.5 pb-2 pt-1.5 text-center no-underline transition-colors ${
                    you
                      ? 'border-[#dcaa4b] bg-[linear-gradient(180deg,#feeac2,#fbdca6)] shadow-[0_10px_20px_-12px_rgba(185,125,20,0.85)]'
                      : 'border-[#f0e0c6] bg-[#f9edde] shadow-[0_5px_12px_-9px_rgba(120,80,25,0.45)] hover:bg-[#f6e5cd]'
                  }`}
                >
                  <Medal archetype={a.id} size={104} fluid />
                  <span className="-mt-0.5 font-display text-[clamp(0.92rem,1.36cqw,1.15rem)] font-bold leading-[1.15] text-[#1a1916]">{a.name}</span>
                  {you && <span className="mt-1 rounded-full bg-[#c5953a] px-3.5 py-[1px] text-[0.74rem] font-bold uppercase tracking-[0.16em] text-[#fffaf0]">You</span>}
                </Link>
              </li>
            )
          })}
        </ul>
        <span aria-hidden="true" className="block h-3 shrink-0" />
        <Link
          href={paths.families}
          className="mt-auto inline-flex h-[42px] shrink-0 items-center justify-center gap-2.5 rounded-[11px] border-2 border-[#1f5a34] font-display text-[1.12rem] font-semibold text-[#17432a] no-underline transition-colors hover:bg-[#eef0dc]"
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
      <div className="mt-6 grid grid-cols-1 gap-[18px] @3xl:grid-cols-2 @5xl:grid-cols-[1.1fr_1fr_1.2fr]">
        <Panel icon={<SprigIcon size={44} className="-ml-1 -mt-1 text-[#b68a2f]" />} title="Why this is you" subtitle="Patterns Lyceo has observed in your learning.">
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
        <div className="grid grid-rows-[auto_1fr] gap-[18px]">
          <Panel icon={<SprigIcon size={40} className="-ml-1 -mt-0.5 text-[#1f5a34]" />} title="Your strengths">
            <Lines items={data.strengths} mark={<CheckIcon size={21} weight={2.9} />} tone="#1c4a2b" />
          </Panel>
          <Panel icon={<GrowthIcon size={36} weight={2.3} className="-mt-0.5 text-[#a87f2e]" />} title="Growth opportunities">
            <Lines items={data.growth} mark={<RingIcon size={22} weight={2.4} />} tone="#b08a3e" />
          </Panel>
        </div>
        <FamilyCard archetype={archetype} family={family} />
      </div>
      <Closing>
        <button type="button" onClick={() => setEvolution(true)} className={QUIET} data-action="evolution">
          <GrowthIcon size={26} weight={2} /> Identity evolution
        </button>
        <span aria-hidden="true" className="h-7 w-px bg-[#c9a961]" />
        <button type="button" onClick={replay} className={QUIET} data-action="replay">
          <PlayCircleIcon size={26} /> Replay reveal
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

/**
 * No result yet. It is said on the profile's own stage, where the figure will one day stand: the colonnade, and
 * words. No figure, no threshold, nothing to count down. The room of the reveal is not shown here: it is the
 * reveal's alone.
 */
function Forming() {
  const [evolution, setEvolution] = useState(false)
  return (
    <div data-profile="forming">
      <FormingHero />
      <div className="mt-6 grid grid-cols-1 gap-[18px] @3xl:grid-cols-3">
        {WATCHED.map((w) => (
          <div key={w.title} className="rounded-[16px] border border-[#ecdcc3] bg-[#fdf4e8] px-6 py-4 shadow-[0_6px_20px_-12px_rgba(120,80,25,0.34)]">
            <h3 className="font-display text-[1.3rem] font-bold leading-[1.2] text-[#1a1916]">{w.title}</h3>
            <p className="m-0 mt-1 text-[0.95rem] leading-[1.45] text-[#34332d]">{w.text}</p>
          </div>
        ))}
      </div>
      <Closing>
        <button type="button" onClick={() => setEvolution(true)} className={QUIET} data-action="evolution">
          <GrowthIcon size={26} weight={2} /> Identity evolution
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
