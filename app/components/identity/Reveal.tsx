'use client'

import { useEffect, useRef, useState } from 'react'
import { HALL_STATUE, IDENTITY_ART } from './art'
import { FamilyEmblem } from './glyphs'
import { useIdentity } from './IdentityProvider'
import { Dialog, Medal, useDecoded, useReducedMotion } from './parts'

// The reveal: a few seconds in which the student's family and then their archetype appear, started by the student
// and never by the page. It shows a result that already exists; it does not look for one, and it does not cycle
// through the others on its way. The room is one fixed picture: only the figure appears in it.
//
// It can be skipped at any moment, and seen again afterwards. Seeing it again changes nothing.

/** When each part appears, in ms from the start, and when the reveal is over. */
export const REVEAL = { family: 60, figure: 1150, name: 2500, end: 3700 } as const
/** With motion reduced there is nothing to wait for: the result is simply shown, and held this long. */
export const REVEAL_CALM_END = 1800

type Step = 'idle' | 'family' | 'figure' | 'name'

function Stage({ replay }: { replay: boolean }) {
  const { awaiting, phase, reveal, finish, endReplay, calm, data } = useIdentity()
  const reduced = useReducedMotion(calm)
  const hasStatue = awaiting?.archetype.id === 'architect'
  // The room and the figure are fetched and decoded before anything starts, so the sequence never waits halfway.
  const pictures = useDecoded(hasStatue ? [IDENTITY_ART.hall, IDENTITY_ART.architect] : [IDENTITY_ART.hall])
  const playing = replay || phase === 'revealing'
  const [step, setStep] = useState<Step>('idle')
  const skipRef = useRef<HTMLButtonElement | null>(null)
  const done = replay ? endReplay : finish

  useEffect(() => {
    if (!playing || pictures === 'loading') return
    const at = (ms: number, next: Step) => window.setTimeout(() => setStep(next), ms)
    const timers = reduced
      ? [at(0, 'name'), window.setTimeout(done, REVEAL_CALM_END)]
      : [at(REVEAL.family, 'family'), at(REVEAL.figure, 'figure'), at(REVEAL.name, 'name'), window.setTimeout(done, REVEAL.end + (replay ? 900 : 0))]
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [playing, pictures, reduced, done, replay])

  // The button that started it is gone: the way out takes the focus.
  useEffect(() => {
    if (playing) skipRef.current?.focus()
  }, [playing])

  if (!awaiting) return null
  const { archetype, family } = awaiting
  const shown = playing ? step : 'idle'
  const said = shown === 'name' ? `Your learning archetype is ${archetype.name}, of ${family.name}.` : shown === 'family' || shown === 'figure' ? `Your family is ${family.name}.` : ''

  return (
    <section className="li-stage" data-step={shown} data-pictures={pictures} aria-label="The reveal of your learning identity">
      {pictures === 'failed' ? (
        // The room can't be drawn: the plain stage, and the family's emblem and the archetype's medal on it.
        <div className="li-plain">
          {playing && (
            <div className="li-appear" data-on={shown === 'figure' || shown === 'name' ? '' : undefined}>
              <Medal archetype={archetype.id} size={170} />
            </div>
          )}
        </div>
      ) : (
        <div className="li-hall">
          <div className="li-hall-plate">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="li-hall-room" src={IDENTITY_ART.hall} alt="" />
            {!playing ? null : hasStatue ? (
              // Drawn only once the student has asked: until then the room holds nothing that says who they are.
              <>
                <span className="li-hall-shade" aria-hidden="true" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="li-hall-statue"
                  src={IDENTITY_ART.architect}
                  alt=""
                  style={{ left: `${HALL_STATUE.left * 100}%`, top: `${HALL_STATUE.top * 100}%`, width: `${HALL_STATUE.width * 100}%` }}
                />
              </>
            ) : (
              <div className="li-appear absolute left-1/2 top-[36%] -translate-x-1/2" data-on={shown === 'figure' || shown === 'name' ? '' : undefined}>
                <Medal archetype={archetype.id} size={150} />
              </div>
            )}
          </div>
        </div>
      )}

      <div className="li-caption">
        <p className="sr-only" role="status">
          {said}
        </p>
        {shown === 'idle' ? (
          <>
            <div className="min-w-0">
              <p className="li-kicker">Your learning identity</p>
              <h2 className="mt-1 font-display text-[2rem] font-semibold leading-[1.1] text-ivory">Your identity is ready.</h2>
              <p className="mt-1 max-w-[34rem] text-[0.98rem] leading-[1.45] text-ivory/85">
                Lyceo has seen enough of how you learn to show you an archetype. Nothing is revealed until you ask.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={reveal}
                disabled={pictures === 'loading'}
                aria-busy={pictures === 'loading'}
                data-action="reveal"
                className="li-gold inline-flex h-[48px] items-center rounded-[11px] px-8 font-display text-[1.16rem] font-medium disabled:opacity-60"
              >
                {pictures === 'loading' ? 'Preparing…' : 'Reveal my archetype'}
              </button>
              <button
                type="button"
                onClick={finish}
                data-action="skip"
                className="inline-flex h-[48px] items-center rounded-[11px] border border-ivory/35 px-6 font-display text-[1.08rem] text-ivory transition-colors hover:bg-ivory/[0.08]"
              >
                Skip to my profile
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-x-8 gap-y-2" aria-hidden="true">
              <div className="li-appear flex items-center gap-3.5" data-on="">
                <span className="text-[#e3c675]">
                  <FamilyEmblem family={family.id} size={46} weight={1.35} />
                </span>
                <p className="m-0">
                  <span className="block font-display text-[1.34rem] uppercase leading-[1.15] tracking-[0.2em] text-[#e9cf86]">{family.name}</span>
                  <span className="mt-1 block text-[0.72rem] font-medium uppercase tracking-[0.26em] text-[#e3c675]/90">Your family</span>
                </p>
              </div>
              <div className="li-appear" data-on={shown === 'name' ? '' : undefined}>
                <p className="m-0 font-display text-[2.7rem] font-semibold leading-[1.05] tracking-[-0.012em] text-ivory">{archetype.name}</p>
                <p className="m-0 mt-0.5 font-display text-[1.16rem] italic text-ivory/90">“{family.quote}”</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {data.mode === 'demo' && <span className="text-[0.8rem] text-ivory/70">Illustrative profile</span>}
              <button
                ref={skipRef}
                type="button"
                onClick={done}
                data-action="skip"
                className="inline-flex h-[42px] items-center rounded-[11px] border border-ivory/35 px-5 font-display text-[1.04rem] text-ivory transition-colors hover:bg-ivory/[0.08]"
              >
                {replay ? 'Close' : 'Skip'}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

/** The reveal where My Archetype's profile will be: waiting to be started, then playing. */
export function Reveal() {
  return <Stage replay={false} />
}

/** The reveal again, over the page, for someone who has already seen their result. */
export function ReplayDialog() {
  const { endReplay, calm } = useIdentity()
  return (
    <Dialog label="Your reveal, again" onClose={endReplay} width={1080} calm={calm}>
      <h2 className="mb-4 pr-8 font-display text-[1.5rem] font-semibold leading-[1.15] text-[#1d1c19]">Your reveal, again</h2>
      <Stage replay />
    </Dialog>
  )
}
