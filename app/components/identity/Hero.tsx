'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import { FAMILY_ORDER, type Archetype, type Family } from '../../lib/learning-identity/catalog'
import { FAMILY_TINT } from '../../lib/learning-identity/emblems'
import { ArrowRightIcon, UploadIcon } from '../learn/icons'
import { IDENTITY_ART } from './art'
import { FamilyEmblem } from './glyphs'
import { useIdentity } from './IdentityProvider'
import { EmblemDisc, ILLUSTRATIVE, Medal, Note } from './parts'
import { ShareDialog } from './Share'

// The green stage at the head of a page, with a figure at one end and words at the other. The Architect is the one
// archetype with a sculpture; anything else is shown by its emblem, and so is The Architect if its picture can't be
// loaded.

/** The figure at one end of a stage: the statue where there is one, with the colonnade behind it. */
export function Figure({ archetype, side }: { archetype: Archetype | null; side: 'left' | 'right' }) {
  const [failed, setFailed] = useState(false)
  if (archetype?.id === 'architect' && !failed)
    return (
      <>
        <div className="li-hero-scene" data-side={side} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={IDENTITY_ART.colonnade} alt="" />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="li-hero-statue"
          data-side={side}
          src={IDENTITY_ART.architect}
          alt="Marble statue of The Architect: a young figure seated, a compass in one hand and a scroll in the other."
          decoding="async"
          onError={() => setFailed(true)}
        />
      </>
    )
  if (!archetype) return null
  return (
    <span className="li-hero-emblem" data-side={side}>
      <Medal archetype={archetype.id} size={188} />
    </span>
  )
}

const LINK = 'inline-flex items-center gap-2.5 font-display text-[1.14rem] text-[#edd28c] underline decoration-[#c2a15a] decoration-1 underline-offset-[6px] hover:text-[#f6e3ac]'

/** The Overview's stage: who the student is, in a sentence, or where their identity stands when there is no result to show. */
export function SummaryHero() {
  const { phase, mine, paths, data } = useIdentity()
  const id = useId()
  const demo = data.mode === 'demo'
  return (
    <section className="li-hero" aria-labelledby={id} data-phase={phase} data-stage="summary">
      <span className="li-hero-frame" aria-hidden="true" />
      <div className="relative flex w-[56%] min-w-[340px] flex-col justify-center py-6 pl-[clamp(28px,4.6cqw,64px)] pr-4">
        {mine ? (
          <>
            <p className="li-kicker">Your learning archetype</p>
            <h2 id={id} className="mt-2 font-display text-[clamp(3rem,5.2cqw,4.5rem)] font-semibold leading-[1.02] tracking-[-0.015em] text-ivory">
              {mine.archetype.name}
            </h2>
            <p className="mt-3 max-w-[27rem] font-display text-[clamp(1.2rem,1.9cqw,1.5rem)] italic leading-[1.3] text-ivory/95">{mine.archetype.yours}</p>
            <p className="mt-4">
              <Link href={paths.tab('archetype')} className={LINK}>
                Explore your archetype <ArrowRightIcon size={19} />
              </Link>
            </p>
          </>
        ) : phase === 'forming' ? (
          <>
            <p className="li-kicker">Your learning identity</p>
            <h2 id={id} className="mt-2 font-display text-[clamp(2.4rem,4.2cqw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.012em] text-ivory">
              Your story is taking shape.
            </h2>
            <p className="mt-3 max-w-[30rem] text-[1.04rem] leading-[1.5] text-ivory/90">
              With every question, every challenge and every discovery, Lyceo learns a little more about how you learn. There is no result to show yet.
            </p>
            <p className="mt-4">
              <Link href={paths.families} className={LINK}>
                Explore the four families <ArrowRightIcon size={19} />
              </Link>
            </p>
          </>
        ) : (
          <>
            <p className="li-kicker">Your learning identity</p>
            <h2 id={id} className="mt-2 font-display text-[clamp(2.4rem,4.2cqw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.012em] text-ivory">
              Your identity is ready.
            </h2>
            <p className="mt-3 max-w-[30rem] text-[1.04rem] leading-[1.5] text-ivory/90">
              Lyceo has seen enough of how you learn to show you an archetype. It stays unrevealed until you ask to see it.
            </p>
            <p className="mt-4">
              <Link href={paths.tab('archetype')} className={LINK}>
                Go to the reveal <ArrowRightIcon size={19} />
              </Link>
            </p>
          </>
        )}
      </div>
      {mine ? (
        <Figure archetype={mine.archetype} side="right" />
      ) : (
        // No result is shown: the four families, none of them marked.
        <div className="relative ml-auto mr-[clamp(24px,5cqw,72px)] grid grid-cols-2 place-content-center gap-4" aria-hidden="true">
          {FAMILY_ORDER.map((family) => (
            <EmblemDisc key={family} family={family} size={78} tone="deep" />
          ))}
        </div>
      )}
      {mine && demo && (
        <span className="absolute bottom-[22px] right-[26px]">
          <Note tone="dark" title={ILLUSTRATIVE}>
            Illustrative profile
          </Note>
        </span>
      )}
    </section>
  )
}

/** My Archetype's stage: the figure, the name, the family and its motto, and the two things to do from here. */
export function ProfileHero({ archetype, family, headingRef }: { archetype: Archetype; family: Family; headingRef?: React.Ref<HTMLHeadingElement> }) {
  const { paths, data } = useIdentity()
  const id = useId()
  const [sharing, setSharing] = useState(false)
  const demo = data.mode === 'demo'
  return (
    <section className="li-hero" aria-labelledby={id}>
      <Figure archetype={archetype} side="left" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="li-hero-frond" src={IDENTITY_ART.frond} alt="" aria-hidden="true" />
      <div className="relative ml-[46.5%] flex min-w-0 flex-1 flex-col py-[22px] pr-[clamp(20px,2.4cqw,34px)] @max-4xl:ml-[41%]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <p className="li-kicker">Your learning archetype</p>
          <span aria-hidden="true" className="h-px min-w-6 flex-1 bg-[#c2a15a]/55 @max-4xl:hidden" />
          {demo && (
            <Note tone="dark" title={ILLUSTRATIVE}>
              Illustrative profile
            </Note>
          )}
        </div>
        <h2
          id={id}
          ref={headingRef}
          tabIndex={-1}
          className="mt-1.5 font-display text-[clamp(3rem,5.3cqw,4.6rem)] font-semibold leading-[1.02] tracking-[-0.015em] text-ivory outline-none"
        >
          {archetype.name}
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-x-[clamp(14px,2cqw,26px)] gap-y-2.5">
          <div className="flex items-center gap-3.5">
            <span className="text-[#e3c675]">
              <FamilyEmblem family={family.id} size={48} weight={1.35} />
            </span>
            <p className="m-0">
              <span className="block font-display text-[clamp(1.1rem,1.75cqw,1.4rem)] uppercase leading-[1.15] tracking-[0.2em] text-[#e9cf86]">{family.name}</span>
              <span className="mt-1 block text-[0.72rem] font-medium uppercase tracking-[0.26em] text-[#e3c675]/90">Your family</span>
            </p>
          </div>
          <span aria-hidden="true" className="h-[52px] w-px shrink-0 bg-[#c2a15a]/60 @max-4xl:hidden" />
          <p className="m-0 max-w-[15.5rem] font-display text-[clamp(1.15rem,1.8cqw,1.46rem)] italic leading-[1.22] text-ivory">“{family.quote}”</p>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2.5 pt-4">
          <Link
            href={paths.family(family.id)}
            className="li-gold inline-flex h-[46px] items-center gap-3 rounded-[11px] px-[clamp(22px,3.4cqw,48px)] font-display text-[1.14rem] font-medium no-underline"
          >
            Explore my family <ArrowRightIcon size={20} />
          </Link>
          <button
            type="button"
            onClick={() => setSharing(true)}
            className="inline-flex h-[46px] items-center gap-3 rounded-[11px] border border-[#d6b262] px-[clamp(18px,2.8cqw,40px)] font-display text-[1.12rem] text-ivory transition-colors hover:bg-ivory/[0.08]"
          >
            <UploadIcon size={19} /> Share identity
          </button>
        </div>
      </div>
      {sharing && <ShareDialog archetype={archetype.id} demo={demo} onClose={() => setSharing(false)} />}
    </section>
  )
}

/** A family's stage: its emblem, its name, its motto and its three words. */
export function FamilyHero({ family, mine, lead }: { family: Family; mine: boolean; lead: Archetype | null }) {
  const id = useId()
  const tint = FAMILY_TINT[family.id]
  // The Builders keep Lyceo's own green; the other families' stages take their own colour.
  const stage = family.id === 'builders' ? undefined : ({ '--stage-a': tint.deep, '--stage-b': tint.deep, '--stage-c': '#101c14' } as React.CSSProperties)
  return (
    <section className="li-hero" aria-labelledby={id} style={stage} data-stage="family">
      <div className="relative flex min-w-0 items-center gap-[clamp(18px,2.6cqw,34px)] py-5 pl-[clamp(24px,3.6cqw,50px)] pr-4">
        <span style={{ color: tint.onDeep }}>
          <FamilyEmblem family={family.id} size={108} weight={1.15} />
        </span>
        <span aria-hidden="true" className="h-[124px] w-px shrink-0" style={{ background: `${tint.onDeep}66` }} />
        <div className="min-w-0">
          {mine && <p className="li-kicker">Your family</p>}
          <h2 id={id} className="mt-1 font-display text-[clamp(2.6rem,4.6cqw,3.9rem)] font-semibold leading-[1.04] tracking-[-0.012em] text-ivory">
            {family.name}
          </h2>
          <p className="mt-1.5 font-display text-[clamp(1.2rem,1.9cqw,1.55rem)] italic leading-[1.25] text-ivory/95">“{family.quote}”</p>
          <p className="mt-3 font-display text-[1.16rem] text-ivory/90">{family.themes.join(' · ')}</p>
        </div>
      </div>
      {lead ? (
        <Figure archetype={lead} side="right" />
      ) : (
        <span aria-hidden="true" className="absolute -right-6 top-1/2 -z-10 -translate-y-1/2 opacity-[0.16]" style={{ color: tint.onDeep }}>
          <FamilyEmblem family={family.id} size={330} weight={0.7} />
        </span>
      )}
    </section>
  )
}
