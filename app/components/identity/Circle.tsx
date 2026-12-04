'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ARCHETYPES, FAMILIES, familyOf, type FamilyId } from '../../lib/learning-identity/catalog'
import type { CircleMember } from '../../lib/learning-identity/types'
import { PlusIcon } from '../learn/icons'
import { PeopleIcon } from './glyphs'
import { useIdentity } from './IdentityProvider'
import { Avatar, Dialog } from './parts'

// Your circle: the people a student learns alongside, and the family and archetype of each. Only the idea is here.
// Lyceo connects nobody yet: there is no list of classmates to load, no invitation to send and no profile to open.
// What is shown is a made-up circle, labelled as one, and the "+" says what is planned without pretending to do it.

const ILLUSTRATIVE_CIRCLE = 'These people are made up for this demonstration. Lyceo loads nobody’s profile.'

function CircleDialog({ members, onClose, connect }: { members: CircleMember[]; onClose: () => void; connect: boolean }) {
  const { paths } = useIdentity()
  return (
    <Dialog label="Your circle" onClose={onClose} width={520}>
      <h2 className="pr-8 font-display text-[1.7rem] font-semibold leading-[1.15] text-[#1d1c19]">{connect ? 'Adding people is not available yet' : 'Your circle'}</h2>
      <p className="mt-2 text-[0.98rem] leading-[1.5] text-[#4b4a43]">
        {connect
          ? 'Lyceo plans to let you connect with classmates and see the families and archetypes of the people you study with. It cannot do that today: no invitation was sent, and nothing was shared.'
          : 'The people you learn alongside, and how each of them learns.'}
      </p>
      <p className="mt-3 rounded-[10px] bg-[#f6e8c6] px-3 py-2 text-[0.9rem] leading-[1.45] text-[#5b3f0a]">{ILLUSTRATIVE_CIRCLE}</p>
      {!connect && (
        <ul className="m-0 mt-4 list-none divide-y divide-[#ecdcc3] p-0">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-3.5 py-2.5">
              <Avatar name={m.name} archetype={m.archetype} />
              <p className="m-0 min-w-0 flex-1">
                <span className="block font-display text-[1.1rem] font-semibold leading-[1.2] text-[#1d1c19]">{m.name}</span>
                <span className="block text-[0.9rem] text-[#4b4a43]">
                  {ARCHETYPES[m.archetype].name} · {familyOf(m.archetype).name}
                </span>
              </p>
              <Link href={paths.archetype(m.archetype)} className="shrink-0 text-[0.92rem] font-medium text-[#1f4a2c] underline underline-offset-4">
                About {ARCHETYPES[m.archetype].name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}

const ROUND =
  'grid size-[46px] shrink-0 place-items-center rounded-full border border-[#cfc2a8] bg-[#fffdf8] text-[#1f4a2c] transition-colors hover:bg-[#f3ead8]'

/** The gallery's small card: the circle in a line, and the way to see it. */
export function CircleCard() {
  const { data } = useIdentity()
  const [open, setOpen] = useState<'list' | 'connect' | null>(null)
  if (data.mode !== 'demo') return null
  const members = data.circle
  return (
    <aside aria-label="Your circle" className="flex items-center gap-4 rounded-[16px] border border-[#ecdcc3] bg-[#fdf4e8]/95 px-5 py-2.5 shadow-[0_6px_20px_-12px_rgba(120,80,25,0.34)]">
      <span className="text-[#7e6224]" aria-hidden="true">
        <PeopleIcon size={34} weight={1.3} />
      </span>
      <div className="min-w-0 max-w-[13.5rem]">
        <p className="m-0 font-display text-[1.24rem] font-semibold leading-[1.15] text-[#1d1c19]">Your circle</p>
        <p className="m-0 mt-0.5 text-[0.9rem] leading-[1.35] text-[#4b4a43]">See the families and archetypes of your learning circle.</p>
      </div>
      <span aria-hidden="true" className="h-12 w-px shrink-0 bg-[#e3d8c4]" />
      <div className="text-center">
        <div className="flex items-center justify-center">
          <button type="button" onClick={() => setOpen('list')} aria-label={`View your circle: ${members.length} people, illustrative`} className="flex items-center rounded-full">
            {members.slice(0, 2).map((m, i) => (
              <span key={m.id} className={i ? '-ml-2.5' : ''}>
                <Avatar name={m.name} archetype={m.archetype} />
              </span>
            ))}
          </button>
          <button type="button" onClick={() => setOpen('connect')} aria-label="Add someone to your circle" className={`-ml-1.5 ${ROUND}`}>
            <PlusIcon size={20} />
          </button>
        </div>
        <p className="m-0 mt-1 text-[0.76rem] italic text-[#5b5a52]">Illustrative example</p>
      </div>
      {open && <CircleDialog members={members} connect={open === 'connect'} onClose={() => setOpen(null)} />}
    </aside>
  )
}

/** A family's page: the people of the circle who are in that family. */
export function CircleRow({ family }: { family: FamilyId }) {
  const { data, paths } = useIdentity()
  const [open, setOpen] = useState<'list' | 'connect' | null>(null)
  if (data.mode !== 'demo') return null
  const members = data.circle.filter((m) => ARCHETYPES[m.archetype].family === family)
  return (
    <section aria-label="Your circle" className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[18px] border border-[#ecdcc3] bg-[#fdf4e8] px-6 py-3 shadow-[0_6px_20px_-12px_rgba(120,80,25,0.34)]">
      <div className="flex items-center gap-3.5">
        <span className="hidden text-[#7e6224] @[78rem]:block" aria-hidden="true">
          <PeopleIcon size={34} weight={1.3} />
        </span>
        <div>
          <h2 className="font-display text-[1.42rem] font-semibold leading-[1.15] text-[#1d1c19]">Your circle</h2>
          <p className="m-0 mt-0.5 font-display text-[1rem] italic text-[#4b4a43]">Friends in the {FAMILIES[family].name.replace(/^The /, '')} family</p>
        </div>
      </div>
      {/* The people on one line, as the design draws them; what they are, and what can be done, on a quiet line under them. */}
      <div className="min-w-0 flex-1 border-l border-[#e3d8c4] pl-5">
        {members.length ? (
          <ul className="m-0 flex list-none flex-wrap items-center gap-x-3.5 gap-y-2 p-0">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2 border-l border-[#e3d8c4] pl-3.5 first:border-l-0 first:pl-0">
                <Avatar name={m.name} archetype={m.archetype} size={40} />
                <p className="m-0">
                  <span className="block font-display text-[1.04rem] font-semibold leading-[1.2] text-[#1d1c19]">{m.name}</span>
                  <Link href={paths.archetype(m.archetype)} className="block font-display text-[0.95rem] italic leading-[1.25] text-[#4b4a43] underline decoration-[#cbbfa9] underline-offset-[3px] hover:text-[#1f4a2c]">
                    {ARCHETYPES[m.archetype].name}
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-[0.96rem] text-[#4b4a43]">Nobody in your circle is in this family.</p>
        )}
        <p className="m-0 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8rem] text-[#5b5a52]">
          <span className="italic" title={ILLUSTRATIVE_CIRCLE}>
            Illustrative example
          </span>
          <button type="button" onClick={() => setOpen('list')} className="font-medium text-[#1f4a2c] underline underline-offset-[3px]">
            View your circle
          </button>
          <button
            type="button"
            onClick={() => setOpen('connect')}
            aria-label="Add someone to your circle"
            className="grid size-[24px] place-items-center rounded-full border border-[#cbbfa9] bg-[#fffdf8] text-[#1f4a2c] transition-colors hover:bg-[#f1e9d8]"
          >
            <PlusIcon size={14} />
          </button>
        </p>
      </div>
      {open && <CircleDialog members={data.circle} connect={open === 'connect'} onClose={() => setOpen(null)} />}
    </section>
  )
}
