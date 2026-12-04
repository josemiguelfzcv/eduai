'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { ArchetypeId, FamilyId } from '../../lib/learning-identity/catalog'
import { ARCHETYPES } from '../../lib/learning-identity/catalog'
import { FAMILY_TINT } from '../../lib/learning-identity/emblems'
import { monthDay, weekdayOf } from '../../lib/learning-identity/metrics'
import type { Example } from '../../lib/learning-identity/types'
import { ArrowLeftIcon, ChevronRightIcon, CloseIcon } from '../learn/icons'
import { FamilyEmblem, InfoIcon } from './glyphs'

// Small pieces the Learning Identity pages share.

const QUERY = '(prefers-reduced-motion: reduce)'
const subscribeToMotion = (notify: () => void) => {
  const media = window.matchMedia(QUERY)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}

/** Whether motion should be kept to a fade: the device asks for it, or the page was told to. */
export function useReducedMotion(force = false) {
  const asked = useSyncExternalStore(subscribeToMotion, () => window.matchMedia(QUERY).matches, () => false)
  return force || asked
}

/**
 * Whether a set of pictures is ready to be drawn: fetched and decoded, so that a sequence that shows them never
 * waits on one halfway. 'failed' when any of them can't be had; what to draw then is the caller's business.
 */
export function useDecoded(sources: readonly string[]): 'loading' | 'ready' | 'failed' {
  const key = sources.join('\n')
  const [state, setState] = useState<{ key: string; status: 'ready' | 'failed' } | null>(null)
  useEffect(() => {
    let live = true
    Promise.all(
      key.split('\n').map(
        (src) =>
          new Promise<void>((resolve, reject) => {
            const img = new Image()
            img.onload = () => (img.decode ? img.decode().then(resolve, resolve) : resolve())
            img.onerror = () => reject(new Error(src))
            img.src = src
          }),
      ),
    ).then(
      () => live && setState({ key, status: 'ready' }),
      () => live && setState({ key, status: 'failed' }),
    )
    return () => {
      live = false
    }
  }, [key])
  return state?.key === key ? state.status : 'loading'
}

/** 'Tue, Nov 24'. */
export const dayLabel = (day: string) => `${weekdayOf(day)}, ${monthDay(day)}`

/** A small label that says something is illustrative, with what that means on hover and to a screen reader. */
export function Note({ children, title, tone = 'light' }: { children: React.ReactNode; title: string; /** `pale` is the light label the design sets on a dark stage. */ tone?: 'light' | 'pale' }) {
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border leading-[1.35] ${
        tone === 'pale'
          ? 'border-transparent bg-[#e4dfd0]/[0.93] px-3.5 py-[5px] text-[0.82rem] font-medium text-[#23241f] shadow-[0_2px_6px_-3px_rgba(0,0,0,0.5)]'
          : 'border-[#e6d6ba] bg-[#fdf4e8] px-2.5 py-[3px] text-[0.76rem] font-medium text-[#4b4a43]'
      }`}
    >
      {children}
      <InfoIcon size={13} />
      <span className="sr-only">: {title}</span>
    </span>
  )
}

export const ILLUSTRATIVE = 'An example written for this demonstration. It is not a result about any student.'
export const DEMO_DATA = 'Made-up figures for this demonstration. Nothing here was measured.'

/**
 * "You", on the student's own archetype, wherever it is shown: ivory on gold, as the designs draw it, on a gold
 * deeper than theirs. On the designs' gold its small letters read at about 2.7 to 1; on this one, approved for
 * that reason, at 4.6 to 1, past the 4.5 that text of this size asks for.
 */
export const YOU_MARK = 'rounded-full bg-[#946c1b] px-3.5 py-[1px] text-[0.74rem] font-bold uppercase tracking-[0.16em] text-[#fffaf0]'

/**
 * A dialog over the page. The browser's own dialog keeps focus inside it, closes on Escape and draws above
 * everything else. Opened once when it is drawn; whoever draws it stops drawing it when it reports a close.
 */
export function Dialog({ label, onClose, width = 560, calm = false, children }: { label: string; onClose: () => void; width?: number; /** Motion kept to a fade inside it. */ calm?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement | null>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      data-calm={calm ? '' : undefined}
      onClose={onClose}
      onClick={(e) => {
        // A click on the dimmed page around it closes it.
        if (e.target === e.currentTarget) e.currentTarget.close()
      }}
      style={{ width: `min(${width}px, calc(100vw - 40px))` }}
      className="li-dialog m-auto max-h-[calc(100dvh-40px)] max-w-none overflow-y-auto overscroll-contain rounded-[20px] border border-[#e6dccb] bg-[#fdf4e8] p-0 text-ink shadow-[0_30px_80px_-24px_rgba(20,35,22,0.6)]"
    >
      <div className="relative px-7 pb-7 pt-6">
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Close"
          className="absolute right-4 top-4 grid size-9 place-items-center rounded-full text-[#4b4a43] transition-colors hover:bg-[#f1e7d6] hover:text-[#1d1c19]"
        >
          <CloseIcon size={18} />
        </button>
        {children}
      </div>
    </dialog>
  )
}

export type Crumb = { label: string; href?: string }

/** Where a page reached from My Archetype sits, with the way back. The last crumb is the page itself. */
export function Crumbs({ trail }: { trail: Crumb[] }) {
  const back = [...trail].reverse().find((c) => c.href)
  return (
    <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-2 text-[0.98rem] text-[#3a3f38]">
      {back?.href && (
        <Link
          href={back.href}
          aria-label={`Back to ${back.label}`}
          className="-ml-1.5 mr-1 grid size-8 place-items-center rounded-full text-[#1f4a2c] transition-colors hover:bg-[#efe6d4]"
        >
          <ArrowLeftIcon size={18} />
        </Link>
      )}
      <ol className="m-0 flex list-none flex-wrap items-center gap-2 p-0">
        {trail.map((crumb, i) => (
          <li key={crumb.label} className="flex items-center gap-2">
            {i > 0 && <ChevronRightIcon size={14} className="text-[#8a8376]" />}
            {crumb.href ? (
              <Link href={crumb.href} className="font-display text-[1.02rem] text-[#1f4a2c] no-underline hover:underline hover:underline-offset-4">
                {crumb.label}
              </Link>
            ) : (
              <span aria-current="page" className="font-display text-[1.02rem] font-medium text-[#1d1c19]">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** A family's emblem in its own colour, on a round ground. */
export function EmblemDisc({ family, size = 48, tone = 'soft' }: { family: FamilyId; size?: number; tone?: 'soft' | 'deep' }) {
  const tint = FAMILY_TINT[family]
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full"
      style={{
        width: size,
        height: size,
        background: tone === 'deep' ? 'rgba(255,255,255,0.07)' : tint.soft,
        color: tone === 'deep' ? tint.onDeep : tint.ink,
        boxShadow: tone === 'deep' ? `inset 0 0 0 1px ${tint.onDeep}55` : `inset 0 0 0 1px ${tint.ink}33`,
      }}
    >
      <FamilyEmblem family={family} size={Math.round(size * 0.56)} weight={1.5} />
    </span>
  )
}

export { Medal } from './Medal'

/** A person of the circle: initials on a ground of their family's colour. Never a photograph. */
export function Avatar({ name, archetype, size = 46 }: { name: string; archetype: ArchetypeId; size?: number }) {
  const tint = FAMILY_TINT[ARCHETYPES[archetype].family]
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 2)
    .toUpperCase()
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full font-display font-semibold"
      style={{ width: size, height: size, background: tint.soft, color: tint.ink, fontSize: size * 0.36, boxShadow: `inset 0 0 0 1px ${tint.ink}40` }}
    >
      {initials}
    </span>
  )
}

/**
 * A card of the profile, as the approved design draws them: an emblem, a serif title, a line under it. The same paper,
 * border and shadow as Lyceo's other cards, set a little tighter so the profile reads at a glance.
 */
export function Panel({
  icon,
  title,
  subtitle,
  action,
  children,
  className = '',
  level = 2,
  size = 'lg',
}: {
  icon?: React.ReactNode
  title: string
  subtitle?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  level?: 2 | 3
  /** How large its heading is: as on My Archetype (`lg`), or as on a family's page, whose columns are narrower (`md`). */
  size?: 'lg' | 'md'
}) {
  const id = useId()
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col rounded-[16px] border border-[#ecdcc3] bg-[#fdf4e8] px-[22px] pb-4 pt-[16px] shadow-[0_6px_20px_-12px_rgba(120,80,25,0.34)] ${className}`}>
      <header className="flex items-start gap-3">
        {icon && (
          <span className="mt-[1px] shrink-0" aria-hidden="true">
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <Heading id={id} className={`font-display font-bold leading-[1.12] tracking-[-0.012em] text-[#1a1916] ${size === 'lg' ? 'text-[clamp(1.42rem,2.14cqw,1.8rem)]' : 'text-[clamp(1.3rem,1.86cqw,1.56rem)]'}`}>
            {title}
          </Heading>
          {subtitle && <p className="m-0 mt-1 text-[0.875rem] leading-[1.35] text-[#3f3e38]">{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className="mt-2.5 min-h-0 flex-1">{children}</div>
    </section>
  )
}

/** Where an example comes from: its course, its day and the part of Lyceo it was seen in. */
export function ExampleBlock({ example, synthetic }: { example: Example; synthetic: boolean }) {
  return (
    <figure className="m-0 rounded-[12px] border border-[#ead9bd] bg-[#faefdc] px-4 py-3">
      <blockquote className="m-0 text-[0.96rem] leading-[1.5] text-[#2b2a26]">{example.text}</blockquote>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.82rem] text-[#5b5a52]">
        <span>{example.course}</span>
        <span aria-hidden="true">·</span>
        <span>{dayLabel(example.day)}</span>
        <span aria-hidden="true">·</span>
        <span>{example.source}</span>
        {synthetic && (
          <span className="ml-auto rounded-full bg-[#f1e7d6] px-2 py-[1px] text-[0.74rem] font-medium text-[#6b4a12]">Synthetic example</span>
        )}
      </figcaption>
    </figure>
  )
}
