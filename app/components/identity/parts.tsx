'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { ArchetypeId, FamilyId } from '../../lib/learning-identity/catalog'
import { ARCHETYPES } from '../../lib/learning-identity/catalog'
import { FAMILY_TINT } from '../../lib/learning-identity/emblems'
import { monthDay, weekdayOf } from '../../lib/learning-identity/metrics'
import type { Example } from '../../lib/learning-identity/types'
import { ArrowLeftIcon, ChevronRightIcon, CloseIcon } from '../learn/icons'
import { LaurelMark } from '../learn/LaurelMark'
import { ArchetypeGlyph, FamilyEmblem, InfoIcon } from './glyphs'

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
export function Note({ children, title, tone = 'light' }: { children: React.ReactNode; title: string; tone?: 'light' | 'dark' }) {
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[0.76rem] font-medium leading-[1.35] ${
        tone === 'dark' ? 'border-ivory/25 bg-[#0d2414]/55 text-ivory/90 backdrop-blur-[2px]' : 'border-[#e2d6c0] bg-[#fdf8f0] text-[#4b4a43]'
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
      className="li-dialog m-auto max-h-[calc(100dvh-40px)] max-w-none overflow-y-auto overscroll-contain rounded-[20px] border border-[#e6dccb] bg-[#fdf8f0] p-0 text-ink shadow-[0_30px_80px_-24px_rgba(20,35,22,0.6)]"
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

/**
 * An archetype's medal: its glyph inside Lyceo's laurel, on pale stone. Provisional art, the same for all twelve
 * until each has a sculpture of its own.
 */
export function Medal({ archetype, size = 76, fluid = false }: { archetype: ArchetypeId; size?: number; /** It may be drawn smaller where its column is narrow. */ fluid?: boolean }) {
  const tint = FAMILY_TINT[ARCHETYPES[archetype].family]
  return (
    <span
      aria-hidden="true"
      className="li-medal relative grid shrink-0 place-items-center rounded-full"
      data-fluid={fluid ? '' : undefined}
      style={
        {
          '--medal': `${size}px`,
          background: 'radial-gradient(circle at 38% 30%, #fffaf0, #f1e6d1 62%, #e4d5b8)',
          boxShadow: 'inset 0 0 0 1px rgba(160,125,55,0.45), 0 5px 12px -8px rgba(80,55,20,0.55)',
        } as React.CSSProperties
      }
    >
      <LaurelMark size={0} className="absolute text-[#b79a4f]" style={{ top: '9%', width: '90%', height: '90%' }} />
      <span className="relative grid place-items-center" style={{ color: tint.ink, width: '36%', height: '36%', marginTop: '-7%' }}>
        <ArchetypeGlyph archetype={archetype} width="100%" height="100%" weight={1.7} />
      </span>
    </span>
  )
}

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
}: {
  icon?: React.ReactNode
  title: string
  subtitle?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  level?: 2 | 3
}) {
  const id = useId()
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col rounded-[18px] border border-[#eadfcd] bg-[#fdf8f0] px-[22px] pb-3.5 pt-[14px] shadow-[0_4px_18px_-10px_rgba(95,65,25,0.24)] ${className}`}>
      <header className="flex items-start gap-3.5">
        {icon && (
          <span className="mt-[1px] shrink-0" aria-hidden="true">
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <Heading id={id} className="font-display text-[clamp(1.3rem,1.9cqw,1.58rem)] font-semibold leading-[1.15] tracking-[-0.008em] text-[#1d1c19]">
            {title}
          </Heading>
          {subtitle && <p className="m-0 mt-0.5 text-[0.86rem] leading-[1.35] text-[#4b4a43]">{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className="mt-2 min-h-0 flex-1">{children}</div>
    </section>
  )
}

/** Where an example comes from: its course, its day and the part of Lyceo it was seen in. */
export function ExampleBlock({ example, synthetic }: { example: Example; synthetic: boolean }) {
  return (
    <figure className="m-0 rounded-[12px] border border-[#ebe1cf] bg-[#fbf5ea] px-4 py-3">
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
