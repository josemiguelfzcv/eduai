'use client'

import { ARCHETYPES, familyOf } from '../../lib/learning-identity/catalog'
import { longDay } from '../../lib/learning-identity/metrics'
import { useIdentity } from './IdentityProvider'
import { Dialog, Medal } from './parts'

// Identity evolution: the moments at which the identity became what it is. A list of dated snapshots, read as they
// are given. Nothing is computed here: no score, no confidence, and the period chosen above has no say in it.

export function EvolutionDialog({ onClose }: { onClose: () => void }) {
  const { data, phase } = useIdentity()
  // Before the reveal, the timeline stops short of saying what the result is.
  const shown = data.evolution.filter((s) => phase === 'revealed' || !s.archetype)
  return (
    <Dialog label="Identity evolution" onClose={onClose} width={600}>
      <h2 className="pr-8 font-display text-[1.7rem] font-semibold leading-[1.15] text-[#1d1c19]">Identity evolution</h2>
      <p className="mt-2 text-[0.98rem] leading-[1.5] text-[#4b4a43]">
        Your identity can change as Lyceo observes more of how you learn. This is when it took each shape. Changing the period shown on the page does not change it.
      </p>
      {data.mode === 'demo' && (
        <p className="mt-3 rounded-[10px] bg-[#f6e8c6] px-3 py-2 text-[0.9rem] leading-[1.45] text-[#5b3f0a]">Synthetic timeline, written for this demonstration.</p>
      )}
      {shown.length ? (
        <ol className="m-0 mt-5 list-none p-0">
          {shown.map((s, i) => (
            <li key={s.day} className="relative flex gap-4 pb-5 last:pb-0">
              {i < shown.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[21px] top-[46px] w-px bg-[#d9cdb9]" />}
              {s.archetype ? (
                <Medal archetype={s.archetype} size={44} />
              ) : (
                <span aria-hidden="true" className="grid size-[44px] shrink-0 place-items-center rounded-full border border-dashed border-[#b9aa92] bg-[#f6efe1]">
                  <span className="size-2 rounded-full bg-[#b9aa92]" />
                </span>
              )}
              <div className="min-w-0 pt-0.5">
                <p className="m-0 text-[0.82rem] font-medium uppercase tracking-[0.12em] text-[#6b4a12]">{longDay(s.day)}</p>
                <p className="m-0 mt-0.5 font-display text-[1.2rem] font-semibold leading-[1.2] text-[#1d1c19]">
                  {s.title}
                  {s.archetype && <span className="font-normal text-[#4b4a43]">, of {familyOf(s.archetype).name}</span>}
                </p>
                <p className="m-0 mt-0.5 text-[0.95rem] leading-[1.45] text-[#4b4a43]">{s.note}</p>
                {s.archetype && <span className="sr-only">Archetype shown from this day: {ARCHETYPES[s.archetype].name}.</span>}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-5 text-[0.98rem] leading-[1.5] text-[#4b4a43]">Nothing to show yet. The timeline begins when Lyceo starts observing how you learn.</p>
      )}
    </Dialog>
  )
}
