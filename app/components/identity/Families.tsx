'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import { ARCHETYPES, archetypesOf, FAMILIES, FAMILY_ORDER, type Archetype, type ArchetypeId, type Family, type FamilyId } from '../../lib/learning-identity/catalog'
import { FAMILY_TINT } from '../../lib/learning-identity/emblems'
import { ArrowRightIcon, ChartIcon } from '../learn/icons'
import { LaurelMark } from '../learn/LaurelMark'
import { FAMILY_PORTRAITS, IDENTITY_ART } from './art'
import { BuilderElevation, BuilderPlate, hasBuilderPlate, useBuildersFit } from './Builders'
import { CircleCard, CircleRow } from './Circle'
import { ArchetypeGlyph, BulbIcon, CheckIcon, FamilyEmblem, RingIcon, SprigIcon } from './glyphs'
import { FamilyHero } from './Hero'
import { Closing } from './IdentityFrame'
import { useIdentity } from './IdentityProvider'
import { Dialog, Medal, Panel, YOU_MARK } from './parts'

// The pages reached from My Archetype: the four families, one family, one archetype. They are a catalogue to walk
// through. Opening any of them changes nothing about the student, and before the reveal none of them says which
// family or archetype is theirs.

/**
 * The picture side of a family's card: the family's portrait where it has one, the Architect's statue before the
 * colonnade for The Builders, and the family's emblem if a picture cannot be loaded.
 */
function FamilyArt({ family }: { family: Family }) {
  const tint = FAMILY_TINT[family.id]
  const [failed, setFailed] = useState(false)
  const portrait = failed ? undefined : FAMILY_PORTRAITS[family.id]
  const statue = family.id === 'builders' && !failed
  return (
    <div
      aria-hidden="true"
      className="relative w-[38%] min-w-[150px] shrink-0 overflow-hidden"
      style={{ background: `radial-gradient(120% 90% at 30% 20%, ${tint.soft}, #f3e9d6 55%, ${tint.ink}33)` }}
    >
      {portrait ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={portrait}
          alt=""
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
          // Each portrait is framed on its figure's head and shoulders; the runner stands a little right of centre.
          style={{ objectPosition: family.id === 'sprinters' ? '57% 30%' : '50% 30%' }}
          onError={() => setFailed(true)}
        />
      ) : statue ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={IDENTITY_ART.colonnade} alt="" className="absolute inset-0 h-full w-full object-cover opacity-90" style={{ objectPosition: '10% 35%' }} />
          <BuilderElevation />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={IDENTITY_ART.architect}
            alt=""
            onError={() => setFailed(true)}
            className="absolute left-1/2 top-[4%] h-[205%] w-auto max-w-none -translate-x-1/2 drop-shadow-[0_12px_14px_rgba(60,40,10,0.35)]"
          />
        </>
      ) : (
        <>
          <span className="absolute -bottom-10 -right-10 opacity-[0.13]" style={{ color: tint.ink }}>
            <FamilyEmblem family={family.id} size={230} weight={0.8} />
          </span>
          <span className="absolute inset-0 grid place-items-center">
            <span
              className="grid size-[122px] place-items-center rounded-full bg-[#fffaf0]/90 shadow-[0_10px_22px_-14px_rgba(60,40,10,0.7)]"
              style={{ color: tint.ink, boxShadow: `inset 0 0 0 1px ${tint.ink}44, 0 10px 22px -14px rgba(60,40,10,0.7)` }}
            >
              <FamilyEmblem family={family.id} size={70} weight={1.2} />
            </span>
          </span>
        </>
      )}
    </div>
  )
}

function FamilyTile({ family, mine }: { family: Family; mine: boolean }) {
  const { paths } = useIdentity()
  const tint = FAMILY_TINT[family.id]
  const id = useId()
  return (
    <article aria-labelledby={id} data-family={family.id} className="relative flex min-h-[214px] overflow-hidden rounded-[18px] border border-[#ecdcc3] bg-[#fdf4e8] shadow-[0_6px_20px_-12px_rgba(95,65,25,0.3)]">
      <FamilyArt family={family} />
      <div className="flex min-w-0 flex-1 flex-col px-6 pb-3 pt-3.5">
        <div className="flex items-start gap-3">
          <span style={{ color: tint.ink }} aria-hidden="true" className="mt-0.5">
            <FamilyEmblem family={family.id} size={34} weight={1.4} />
          </span>
          <h3 id={id} className="min-w-0 flex-1 font-display text-[1.72rem] font-bold leading-[1.1] tracking-[-0.012em]" style={{ color: family.id === 'builders' ? '#1d1c19' : tint.ink }}>
            {family.name}
          </h3>
        </div>
        <p className="m-0 mt-0.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-display text-[1.1rem] italic leading-[1.3]" style={{ color: tint.ink }}>
          {family.themes.slice(0, 2).join(' · ')}
          {mine && <span className="rounded-full bg-[#c9a548] px-3 py-[2px] text-[0.9rem] not-italic text-[#2a2311]">Your family</span>}
        </p>
        <p className="m-0 mt-1 text-[0.96rem] leading-[1.4] text-[#2b2a26]">{family.summary}</p>
        <ul className="m-0 mt-1.5 list-none space-y-[3px] border-t border-[#ecdcc3] p-0 pt-1.5">
          {archetypesOf(family.id).map((a) => (
            <li key={a.id} className="flex">
              <Link href={paths.archetype(a.id)} className="group inline-flex items-center gap-3.5 rounded-md font-display text-[1.06rem] font-medium leading-[1.3] text-[#1d1c19] no-underline hover:underline hover:underline-offset-4">
                <span style={{ color: tint.ink }}>
                  <ArchetypeGlyph archetype={a.id} size={21} />
                </span>
                {a.name}
              </Link>
            </li>
          ))}
        </ul>
        <p className="m-0 mt-auto flex pt-1.5">
          <Link href={paths.family(family.id)} aria-label={`Explore ${family.name}`} className="inline-flex items-center gap-2.5 font-display text-[1.06rem] leading-[1.3] underline decoration-1 underline-offset-[5px]" style={{ color: tint.ink }}>
            Explore family <ArrowRightIcon size={18} />
          </Link>
        </p>
      </div>
    </article>
  )
}

/** The four families, two by two. */
export function FamiliesGallery() {
  const { mine } = useIdentity()
  return (
    <div data-view="families">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h2 className="font-display text-[clamp(2.1rem,3.4cqw,2.9rem)] font-semibold leading-[1.06] tracking-[-0.012em] text-[#1d1c19]">Find your intellectual community</h2>
          <p className="mt-0.5 font-display text-[1.3rem] italic text-[#33382f]">Four families. Twelve ways to grow.</p>
        </div>
        <CircleCard />
      </div>
      <div className="mt-3.5 grid grid-cols-1 gap-3.5 @4xl:grid-cols-2">
        {FAMILY_ORDER.map((id) => (
          <FamilyTile key={id} family={FAMILIES[id]} mine={mine?.family.id === id} />
        ))}
      </div>
      <Closing />
    </div>
  )
}

function HowArchetypesWork({ onClose }: { onClose: () => void }) {
  return (
    <Dialog label="How archetypes work" onClose={onClose} width={560}>
      <h2 className="pr-8 font-display text-[1.7rem] font-semibold leading-[1.15] text-[#1d1c19]">How archetypes work</h2>
      <div className="mt-2 space-y-2.5 text-[0.98rem] leading-[1.5] text-[#4b4a43]">
        <p className="m-0">An archetype describes how you tend to go about learning, as it shows in what you do in Lyceo: the questions you ask, how you practice, what you do after a mistake.</p>
        <p className="m-0">There are four families, and three archetypes in each. They are ways of learning, not levels: none is better than another.</p>
        <p className="m-0">It is not a test of personality or of intelligence, it is not a diagnosis, and it never changes what Lyceo records about what you know.</p>
        <p className="m-0">It can change. As you keep learning, Lyceo may come to describe you differently.</p>
      </div>
    </Dialog>
  )
}

function ArchetypeTile({ archetype, you }: { archetype: Archetype; you: boolean }) {
  const { paths } = useIdentity()
  const tint = FAMILY_TINT[archetype.family]
  const plate = hasBuilderPlate(archetype.id)
  return (
    <li className="min-w-0">
      <Link
        href={paths.archetype(archetype.id)}
        aria-label={you ? `${archetype.name}, your archetype` : archetype.name}
        data-archetype={archetype.id}
        // A Builder's tile stands still under the pointer: its plate is the picture, and nothing on it moves.
        className={`${plate ? 'li-builder-tile' : 'transition-shadow hover:shadow-[0_10px_22px_-14px_rgba(95,65,25,0.5)]'} flex h-full flex-col overflow-hidden rounded-[16px] border-2 no-underline ${
          you
            ? 'border-[#dcaa4b] bg-[linear-gradient(180deg,#feefd4,#fde7c2)] shadow-[0_10px_20px_-12px_rgba(185,125,20,0.85)]'
            : 'border-[#f0e0c6] bg-[#fdf3e6] shadow-[0_5px_12px_-9px_rgba(120,80,25,0.45)]'
        }`}
      >
        {plate ? (
          <BuilderPlate id={archetype.id as 'architect' | 'climber' | 'engineer'} />
        ) : (
          <span className="grid h-[132px] place-items-center" style={{ background: `radial-gradient(110% 100% at 50% 0%, ${tint.soft}, #f3e9d6)` }}>
            <Medal archetype={archetype.id} size={96} />
          </span>
        )}
        <span className="flex flex-1 flex-col px-5 pb-4 pt-3">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display text-[1.42rem] font-semibold leading-[1.15] text-[#1d1c19]">{archetype.name}</span>
            {you && <span className={YOU_MARK}>You</span>}
          </span>
          <span className="mt-1.5 text-[0.96rem] leading-[1.42] text-[#33382f]">{you ? archetype.yours : archetype.line}</span>
        </span>
      </Link>
    </li>
  )
}

/** One family: what it is about, and its three archetypes. */
export function FamilyDetail({ family: familyId }: { family: FamilyId }) {
  const { mine } = useIdentity()
  const family = FAMILIES[familyId]
  const yours = mine?.family.id === familyId
  const [how, setHow] = useState(false)
  const name = family.name.replace(/^The /, '')
  const fit = useBuildersFit(familyId)
  return (
    <div ref={fit} data-view="family" data-family={familyId}>
      <FamilyHero family={family} mine={yours} lead={familyId === 'builders' ? ARCHETYPES.architect : null} />
      <div className="mt-3.5 grid grid-cols-1 gap-3.5 @5xl:grid-cols-[minmax(0,0.92fr)_minmax(0,2fr)]">
        <div className="li-family-notes grid content-start gap-3.5">
          <Panel size="md" icon={<SprigIcon size={38} className="-ml-1 -mt-1 text-[#b68a2f]" />} title={`The ${name}’ Philosophy`}>
            <p className="m-0 text-[0.98rem] leading-[1.45] text-[#2b2a26]">{family.philosophy}</p>
          </Panel>
          <Panel size="md" icon={<ChartIcon size={30} className="text-[#a87f2e]" />} title={yours ? 'Your strengths in this family' : 'Strengths in this family'}>
            <ul className="m-0 list-none space-y-[7px] p-0">
              {family.strengths.map((s) => (
                <li key={s} className="flex items-start gap-3.5 text-[0.98rem] leading-[1.4] text-[#2b2a26]">
                  <span aria-hidden="true" className="mt-[1px] shrink-0 text-[#1c4a2b]">
                    <CheckIcon size={21} weight={2.9} />
                  </span>
                  {s}
                </li>
              ))}
            </ul>
            <p className="m-0 mt-2 text-[0.82rem] text-[#5b5a52]">What this family is known for, not observed in you.</p>
          </Panel>
          <Panel size="md" icon={<BulbIcon size={28} />} title={yours ? 'Your learning approach' : 'The learning approach'} className="!bg-[#f3f1e1]">
            <p className="m-0 text-[0.98rem] leading-[1.45] text-[#2b2a26]">{family.approach}</p>
          </Panel>
        </div>
        <div className="li-family-archetypes grid content-start gap-3.5">
          <Panel size="md"
            icon={<LaurelMark size={38} className="-ml-0.5 text-[#b8963f]" />}
            title="The Three Archetypes"
            subtitle={`${family.name} has three ways of learning. Each one is its own, and all three share what the family is about.`}
            action={
              <button type="button" onClick={() => setHow(true)} className="mt-1 shrink-0 text-[0.94rem] font-medium text-[#1f4a2c] underline underline-offset-4" data-action="how">
                How archetypes work
              </button>
            }
          >
            <ul className="m-0 grid list-none grid-cols-1 gap-3.5 p-0 @2xl:grid-cols-3">
              {archetypesOf(familyId).map((a) => (
                <ArchetypeTile key={a.id} archetype={a} you={mine?.archetype.id === a.id} />
              ))}
            </ul>
          </Panel>
          <CircleRow family={familyId} />
        </div>
      </div>
      <Closing />
      {how && <HowArchetypesWork onClose={() => setHow(false)} />}
    </div>
  )
}

/** One archetype, wherever it was opened from. */
export function ArchetypeDetail({ archetype: archetypeId }: { archetype: ArchetypeId }) {
  const { mine, paths } = useIdentity()
  const archetype = ARCHETYPES[archetypeId]
  const family = FAMILIES[archetype.family]
  const tint = FAMILY_TINT[family.id]
  const you = mine?.archetype.id === archetypeId
  const id = useId()
  const [failed, setFailed] = useState(false)
  const statue = archetypeId === 'architect' && !failed
  return (
    <div data-view="archetype" data-archetype={archetypeId}>
      <section aria-labelledby={id} className="relative flex min-h-[230px] overflow-hidden rounded-[20px] border border-[#e6dccb] bg-[#fdf4e8] shadow-[0_6px_20px_-12px_rgba(95,65,25,0.3)]">
        <div aria-hidden="true" className="relative w-[30%] min-w-[190px] shrink-0 overflow-hidden" style={{ background: `radial-gradient(120% 100% at 40% 10%, ${tint.soft}, #f1e6d1 60%, ${tint.ink}30)` }}>
          {statue ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={IDENTITY_ART.colonnade} alt="" className="absolute inset-0 h-full w-full object-cover opacity-90" style={{ objectPosition: '10% 35%' }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={IDENTITY_ART.architect} alt="" onError={() => setFailed(true)} className="absolute left-1/2 top-[4%] h-[215%] w-auto max-w-none -translate-x-1/2 drop-shadow-[0_12px_14px_rgba(60,40,10,0.35)]" />
            </>
          ) : (
            <span className="absolute inset-0 grid place-items-center">
              <Medal archetype={archetypeId} size={150} />
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center px-8 py-6">
          <p className="m-0 flex flex-wrap items-center gap-3">
            <Link href={paths.family(family.id)} className="inline-flex items-center gap-2.5 font-display text-[1.02rem] uppercase tracking-[0.18em] no-underline hover:underline hover:underline-offset-4" style={{ color: tint.ink }}>
              <FamilyEmblem family={family.id} size={24} weight={1.5} />
              {family.name}
            </Link>
            {you && <span className={YOU_MARK}>You</span>}
          </p>
          <h2 id={id} className="mt-1 font-display text-[clamp(2.4rem,4.2cqw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.012em] text-[#1d1c19]">
            {archetype.name}
          </h2>
          <p className="mt-2 max-w-[38rem] font-display text-[1.3rem] italic leading-[1.3] text-[#33382f]">{you ? archetype.yours : archetype.line}</p>
          <p className="mt-2 max-w-[42rem] text-[1rem] leading-[1.5] text-[#2b2a26]">{archetype.description}</p>
          {you && (
            <p className="mt-3">
              <Link href={paths.tab('archetype')} className="inline-flex items-center gap-2 font-display text-[1.06rem] text-[#1f4a2c] underline underline-offset-[5px]">
                Back to your profile <ArrowRightIcon size={18} />
              </Link>
            </p>
          )}
        </div>
      </section>

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 @4xl:grid-cols-3">
        <Panel size="md" icon={<LaurelMark size={36} className="-ml-0.5 text-[#b8963f]" />} title="Often seen doing" subtitle="Habits that tend to go with this archetype.">
          <ul className="m-0 list-none space-y-[7px] p-0">
            {archetype.tendencies.map((t) => (
              <li key={t} className="flex items-start gap-3.5 text-[0.98rem] leading-[1.4] text-[#2b2a26]">
                <span aria-hidden="true" className="mt-[1px] shrink-0 text-[#1c4a2b]">
                  <CheckIcon size={21} weight={2.9} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel size="md" icon={<BulbIcon size={28} />} title="Things to try" subtitle="Strategies that can widen how it learns.">
          <ul className="m-0 list-none space-y-[7px] p-0">
            {archetype.strategies.map((t) => (
              <li key={t} className="flex items-start gap-3.5 text-[0.98rem] leading-[1.4] text-[#2b2a26]">
                <span aria-hidden="true" className="mt-[1px] shrink-0 text-[#b08a3e]">
                  <RingIcon size={22} weight={2.4} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel size="md" icon={<span style={{ color: tint.ink }}><FamilyEmblem family={family.id} size={30} weight={1.4} /></span>} title={`Also in ${family.name}`}>
          <ul className="m-0 list-none space-y-2 p-0">
            {archetypesOf(family.id)
              .filter((a) => a.id !== archetypeId)
              .map((a) => (
                <li key={a.id}>
                  <Link href={paths.archetype(a.id)} className="flex items-center gap-3.5 rounded-[12px] border border-[#ecdcc3] bg-[#fffdf8] px-3 py-2 no-underline transition-colors hover:bg-[#f8f0e0]">
                    <Medal archetype={a.id} size={48} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-2.5 font-display text-[1.1rem] font-semibold leading-[1.2] text-[#1d1c19]">
                        {a.name}
                        {mine?.archetype.id === a.id && <span className={YOU_MARK}>You</span>}
                      </span>
                      <span className="block text-[0.88rem] leading-[1.35] text-[#4b4a43]">{a.line}</span>
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
          <p className="m-0 mt-3">
            <Link href={paths.family(family.id)} className="inline-flex items-center gap-2 font-display text-[1.04rem] underline underline-offset-[5px]" style={{ color: tint.ink }}>
              Explore {family.name} <ArrowRightIcon size={18} />
            </Link>
          </p>
        </Panel>
      </div>
      <p className="m-0 mt-3 text-[0.84rem] text-[#5b5a52]">A description of a way of learning, the same for everyone who reads it. It says nothing about you unless it is marked as yours.</p>
      <Closing />
    </div>
  )
}
