'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { ChevronDownIcon } from '../learn/icons'
import { LyceoMark } from '../LyceoMark'
import { SignInButton, useSignedIn } from '../SignInButton'

// The landing's navigation, laid out like the approved cover: the logo at the left, then Product, The Lyceum,
// Resources and About with Log in after them, all of it over the sky (the pergola and its flowers take the right of
// the picture). The lettering is the design's too: the name and the menu in the display face, Log in as an outline.
// Sizes follow the cover's own scale (its 1668-wide picture fitted to the window, see Hero). Over the cover it sits on
// the scene; once the page scrolls it settles on a band of ivory.
//
// Log in does not sign anyone in by itself: it opens the ways in, because there are three of them. A student signs
// in with Google; a professor and a company each have their workspace's own way in. (The cover's first button still
// takes a student straight to Google.)

const v = (px: number) =>
  `min(${((px / 1668) * 100).toFixed(3)}vw, ${((px / 941) * 100).toFixed(3)}svh, ${(px * 1.2).toFixed(1)}px)`

/** Where a professor and a company go in: each workspace's own entry page, which is a preview and says so. */
export const WORKSPACE_LOGINS = [
  { href: '/professors/login', title: 'Professors', note: 'Lyceo Professors preview' },
  { href: '/business/login', title: 'Business', note: 'Lyceo Business preview' },
] as const

/** The sheet a menu of the bar drops: Product's and Log in's are the same paper. */
const SHEET =
  'overflow-hidden rounded-2xl border border-[#e6dac6] bg-[#fbf6ee] p-2 font-sans text-[15px] font-medium shadow-xl [font-variation-settings:normal]'
const CHOICE = 'block rounded-xl px-4 py-3 text-[#1f241f] no-underline hover:bg-[#efe3cf]/70'

export function SiteNav() {
  const [scrolled, setScrolled] = useState(false)
  // One menu at a time: opening one closes the other.
  const [open, setOpen] = useState<'product' | 'login' | null>(null)
  const productRef = useRef<HTMLDivElement>(null)
  const loginRef = useRef<HTMLDivElement>(null)
  const signedIn = useSignedIn()

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 40)
    const frame = requestAnimationFrame(update)
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const box = (open === 'product' ? productRef : loginRef).current
    // Pressing anywhere else closes it, and so does the keyboard going on to something else.
    const outside = (e: MouseEvent | FocusEvent) => !box?.contains(e.target as Node) && setOpen(null)
    const keys = (e: KeyboardEvent) => {
      const inside = !!box?.contains(document.activeElement)
      if (e.key === 'Escape') {
        setOpen(null)
        // The keyboard goes back to what opened the menu, not off the page with it.
        if (inside) box?.querySelector<HTMLElement>('[aria-haspopup]')?.focus()
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && inside) {
        const choices = [...(box?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
        if (!choices.length) return
        e.preventDefault()
        const at = choices.indexOf(document.activeElement as HTMLElement)
        const to = e.key === 'ArrowDown' ? (at + 1) % choices.length : (at <= 0 ? choices.length : at) - 1
        choices[to].focus()
      }
    }
    window.addEventListener('mousedown', outside)
    window.addEventListener('focusin', outside)
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('mousedown', outside)
      window.removeEventListener('focusin', outside)
      window.removeEventListener('keydown', keys)
    }
  }, [open])

  const link = 'rounded-md text-[#283223] no-underline transition-colors hover:text-[#1d2f1a]'
  const pill =
    "inline-flex items-center justify-center whitespace-nowrap rounded-full border-[1.5px] border-[#1d2f1a]/75 bg-transparent font-display text-[#1d2a1d] transition-colors [font-variation-settings:'opsz'_24] hover:bg-[#fffaf2]/70"
  const pillSize = {
    minWidth: scrolled ? 100 : v(110),
    height: scrolled ? 40 : v(44),
    padding: `0 ${scrolled ? '22px' : v(24)}`,
    fontSize: `max(15px, ${v(18.5)})`,
  }
  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-[height,background-color,box-shadow] duration-300 ${
        scrolled ? 'bg-[#f8f2e8]/92 shadow-[0_8px_30px_-22px_rgba(40,30,10,0.55)] backdrop-blur-md' : ''
      }`}
      style={{ height: scrolled ? 68 : v(262) }}
    >
      <a
        href="#main"
        className="sr-only rounded-md bg-ivory px-3 py-2 text-ink focus:not-sr-only focus:absolute focus:left-4 focus:top-3"
      >
        Skip to content
      </a>

      {/* The logo: the mark and the name, centered on the bar. */}
      <a
        href="#top"
        aria-label="Lyceo, back to the top"
        className="absolute top-1/2 flex -translate-y-1/2 items-center rounded-lg text-[#1e321d] no-underline"
        style={{ left: v(190), gap: scrolled ? 10 : v(14) }}
      >
        <LyceoMark height={0} className="shrink-0" style={{ height: scrolled ? 32 : v(44) }} />
        <span
          className="font-display font-[540] leading-none tracking-[-0.012em] [font-variation-settings:'opsz'_36]"
          style={{ fontSize: scrolled ? 28 : v(39.5) }}
        >
          Lyceo
        </span>
      </a>

      {/* The menu and, after it, Log in. On a phone, where the menu runs off the screen, Log in comes first. */}
      <div className="absolute top-1/2 flex -translate-y-1/2 items-center" style={{ left: v(544), gap: v(70) }}>
        <nav
          aria-label="Lyceo"
          className="flex items-center font-display [font-variation-settings:'opsz'_24]"
          style={{ gap: v(54), fontSize: `max(15px, ${v(18.5)})` }}
        >
          <div className="relative" ref={productRef}>
            <button
              type="button"
              onClick={() => setOpen((at) => (at === 'product' ? null : 'product'))}
              aria-expanded={open === 'product'}
              aria-haspopup="menu"
              className={`inline-flex items-center gap-[0.35em] ${link}`}
            >
              Product <ChevronDownIcon size={16} />
            </button>
            {open === 'product' && (
              <div role="menu" aria-label="Product" className={`absolute left-1/2 top-[2.2em] w-72 -translate-x-1/2 ${SHEET}`}>
                <MenuLink
                  href="#academy"
                  title="My Academy"
                  note="Your courses, progress and next steps"
                  onPick={() => setOpen(null)}
                />
                <MenuLink
                  href="#learning"
                  title="The learning experience"
                  note="Lessons from your lectures, with Ask Lyceo"
                  onPick={() => setOpen(null)}
                />
                <MenuLink
                  href="/professors/login"
                  title="Lyceo Professors"
                  note="Plan courses and review class learning"
                  onPick={() => setOpen(null)}
                />
                <MenuLink
                  href="/business/login"
                  title="Lyceo Business"
                  note="Onboard employees and develop team skills"
                  onPick={() => setOpen(null)}
                />
              </div>
            )}
          </div>
          <a href="#lyceum" className={link}>
            The Lyceum
          </a>
          <a href="#resources" className={link}>
            Resources
          </a>
          <a href="#about" className={link}>
            About
          </a>
        </nav>
        {/* Log in: pressed, it opens the ways in. A visitor who already has a session finds My Academy here instead. */}
        <div className="relative shrink-0 max-sm:order-first" ref={loginRef}>
          {signedIn ? (
            <Link href="/dashboard" className={`${pill} no-underline`} style={pillSize}>
              My Academy
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setOpen((at) => (at === 'login' ? null : 'login'))}
              aria-expanded={open === 'login'}
              aria-haspopup="menu"
              className={pill}
              style={pillSize}
            >
              Log in
            </button>
          )}
          {open === 'login' && !signedIn && <LogInWays onPick={() => setOpen(null)} />}
        </div>
      </div>
    </header>
  )
}

/**
 * What Log in opens: who is coming in. A student signs in with Google, as everywhere on the site. A professor and a
 * company each go to their workspace's own way in. It drops under Log in, as wide as the window leaves it on a phone.
 */
export function LogInWays({ onPick }: { onPick: () => void }) {
  return (
    <div
      role="menu"
      aria-label="Log in"
      className={`absolute right-0 top-[calc(100%+10px)] max-sm:left-0 max-sm:right-auto ${SHEET}`}
      style={{ width: `min(18rem, calc(100vw - ${v(544)} - 16px))` }}
    >
      <SignInButton
        role="menuitem"
        icon="none"
        label={<Words title="Students" note="Sign in with Google" />}
        signedInLabel={<Words title="Students" note="Open My Academy" />}
        className={`${CHOICE} w-full text-left disabled:opacity-60`}
      />
      {WORKSPACE_LOGINS.map((way) => (
        <MenuLink key={way.href} href={way.href} title={way.title} note={way.note} onPick={onPick} />
      ))}
    </div>
  )
}

function MenuLink({ href, title, note, onPick }: { href: string; title: string; note: string; onPick: () => void }) {
  return (
    <a role="menuitem" href={href} onClick={onPick} className={CHOICE}>
      <Words title={title} note={note} />
    </a>
  )
}

function Words({ title, note }: { title: string; note: string }) {
  return (
    <>
      <span className="block font-display text-[1.08rem] font-semibold">{title}</span>
      <span className="block text-[0.86rem] text-ink-soft">{note}</span>
    </>
  )
}
