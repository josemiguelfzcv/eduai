'use client'

import Link from 'next/link'
import { useState } from 'react'
import { PERIODS, isPeriodId } from '../../lib/learning-identity/metrics'
import { TABS, type TabId } from '../../lib/learning-identity/paths'
import { CalendarIcon, ChartIcon, ChevronDownIcon, UploadIcon } from '../learn/icons'
import { LaurelMark } from '../learn/LaurelMark'
import { HEADER } from '../shell/Shell'
import { IDENTITY_ART } from './art'
import { BulbIcon, FingerprintIcon } from './glyphs'
import { useIdentity } from './IdentityProvider'
import { Crumbs, type Crumb } from './parts'
import { NothingToShare, ShareDialog } from './Share'
import './identity.css'

// The frame every Learning Identity page is drawn in: the section's name, its four tabs, the period its figures
// cover and the way to share. The four tabs are always these four, in this order. Families and archetypes are pages
// reached from My Archetype: they show a trail back to it, and My Archetype stays lit while they are open.

const TAB_ICON: Record<TabId, React.ReactNode> = {
  overview: <LaurelMark size={24} />,
  archetype: <FingerprintIcon size={23} />,
  performance: <ChartIcon size={23} />,
  insights: <BulbIcon size={23} />,
}

const CONTROL =
  'h-[36px] rounded-[13px] border border-[#e6dccb] bg-[#fdf9f2]/95 text-[#1d1c19] shadow-[0_2px_8px_-5px_rgba(80,55,20,0.4)] transition-colors hover:bg-[#fffdf8]'

export function IdentityFrame({ tab, trail, children }: { tab: TabId; trail?: Crumb[]; children: React.ReactNode }) {
  const { paths, period, setPeriod, mine, data, calm } = useIdentity()
  const [sharing, setSharing] = useState(false)
  // The leaves come in to the right of the tabs, which end some 735px from the section's left edge whatever its
  // width: on a narrow page they thin out instead of sitting behind a label.
  const fade = 'linear-gradient(to right, transparent 720px, #000 1010px), linear-gradient(to bottom, #000 52%, transparent 97%)'
  return (
    <div className="li relative" data-calm={calm ? '' : undefined}>
      {/* Leaves against the sun over the top right corner: the crown of an old olive, from a picture Lyceo already
          had. Only its leaves and light are in the frame; the horizon and the roofs of that picture are not. The
          picture is drawn at one size whatever the page's width, so the same strip of it is in the frame. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 select-none overflow-hidden opacity-[0.94]"
        style={{ top: -HEADER, height: 216, maskImage: fade, WebkitMaskImage: fade, maskComposite: 'intersect', WebkitMaskComposite: 'source-in' }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={IDENTITY_ART.canopy} alt="" className="absolute top-0 block max-w-none -scale-x-100 [filter:saturate(1.08)_brightness(1.06)]" style={{ width: 1766, right: -217 }} />
      </div>

      <div className="li-page relative mx-auto w-full max-w-[1440px] px-6 pb-6" style={{ marginTop: 12 - HEADER }}>
        <header className="border-l-[5px] border-[#c9a04a] pl-[18px]">
          <h1 className="font-display text-[clamp(2rem,2.6vw,2.55rem)] font-bold leading-[1.06] tracking-[-0.014em] text-[#171a15]">Learning Identity</h1>
          <p className="mt-[2px] font-display text-[1.26rem] italic leading-[1.25] text-[#2c2f28]">Discover how you learn, and how far you’ve come.</p>
        </header>

        {/* Where the page is too narrow for both, the period and the share control take a line of their own. */}
        <div className="mt-1.5 flex flex-wrap items-end justify-between gap-x-4 border-b border-[#e3d8c4]">
          <nav aria-label="Learning Identity" className="max-w-full shrink-0 overflow-x-auto [scrollbar-width:none]">
            <ul className="m-0 flex list-none items-stretch p-0">
              {TABS.map((t, i) => {
                const active = t.id === tab
                return (
                  <li key={t.id} className="flex items-center">
                    {i > 0 && <span aria-hidden="true" className="mx-1 h-5 w-px bg-[#d9cdb9] @max-3xl:mx-0.5" />}
                    <Link
                      href={paths.tab(t.id)}
                      aria-current={active ? 'page' : undefined}
                      data-tab={t.id}
                      className={`relative flex items-center gap-2.5 whitespace-nowrap rounded-t-[10px] px-3.5 pb-[10px] pt-1.5 font-display text-[1.16rem] leading-none no-underline transition-colors @max-3xl:px-2.5 ${
                        active ? 'font-semibold text-[#17432a]' : 'text-[#2b2f29] hover:bg-[#f1e8d7]/70 hover:text-[#17432a]'
                      }`}
                    >
                      <span className={active ? 'text-[#1f5a34]' : 'text-[#8a7435]'}>{TAB_ICON[t.id]}</span>
                      {t.label}
                      {active && <span aria-hidden="true" className="absolute inset-x-2.5 -bottom-px h-[3px] rounded-full bg-[#1f5a34]" />}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2.5 pb-2">
            <label className={`relative inline-flex items-center gap-2 pl-3 ${CONTROL}`}>
              <CalendarIcon size={19} />
              <span className="sr-only">Period the figures cover</span>
              <select
                value={period}
                onChange={(e) => isPeriodId(e.target.value) && setPeriod(e.target.value)}
                className="h-full cursor-pointer appearance-none rounded-[13px] bg-transparent py-0 pl-0 pr-9 text-[0.98rem] font-medium outline-offset-2"
              >
                {PERIODS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <ChevronDownIcon size={16} className="pointer-events-none absolute right-3" />
            </label>
            <button type="button" onClick={() => setSharing(true)} aria-label="Share your identity" title="Share your identity" className={`grid w-[36px] place-items-center ${CONTROL}`}>
              <UploadIcon size={20} />
            </button>
          </div>
        </div>

        <div className="mt-3">
          {trail && <Crumbs trail={trail} />}
          {children}
        </div>
      </div>
      {sharing && (mine ? <ShareDialog archetype={mine.archetype.id} demo={data.mode === 'demo'} onClose={() => setSharing(false)} /> : <NothingToShare onClose={() => setSharing(false)} />)}
    </div>
  )
}

/** The line every Learning Identity page ends on. */
export function Closing({ children }: { children?: React.ReactNode }) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-7 gap-y-2">
      {children}
      <span aria-hidden="true" className="h-px min-w-[60px] flex-1 bg-[#c9a961]" />
      <p className="m-0 text-[0.77rem] font-medium uppercase tracking-[0.2em] text-[#2c2f28]">Your learning identity evolves as you continue to learn.</p>
    </div>
  )
}
