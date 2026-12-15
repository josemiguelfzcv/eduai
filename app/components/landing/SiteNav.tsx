'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { ArrowRightIcon, ChevronDownIcon, CloseIcon } from '../learn/icons'
import { LyceoMark } from '../LyceoMark'
import { SignInButton, useSignedIn } from '../SignInButton'
import './site-nav.css'

// The landing's navigation, laid out like the approved cover: the logo at the left, then Product, The Lyceum,
// Resources and About with Log in after them, all of it over the sky (the pergola and its flowers take the right of
// the picture). The lettering is the design's too: the name and the menu in the display face, Log in as an outline.
// Desktop sizes follow the cover's scale. Phones and iPad Split View get a readable, fixed-height bar and a touch
// menu instead of shrinking those controls with the scene. Once the desktop page scrolls it settles on ivory.
//
// Desktop Log in opens the three workspace choices. A phone's Log in opens the student's entry screen, while
// professor and business previews remain in the touch menu. The cover's first button still starts Google sign-in.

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
  const [mobileOpen, setMobileOpen] = useState(false)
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
    const outside = (e: PointerEvent | FocusEvent) => !box?.contains(e.target as Node) && setOpen(null)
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
    window.addEventListener('pointerdown', outside)
    window.addEventListener('focusin', outside)
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('pointerdown', outside)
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
      className={`site-nav fixed inset-x-0 top-0 z-50 transition-[height,background-color,box-shadow] duration-300 ${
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
        className="site-nav-brand absolute top-1/2 flex -translate-y-1/2 items-center rounded-lg text-[#1e321d] no-underline"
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

      {/* Desktop keeps the approved cover's menu and the three workspace sign-in choices. */}
      <div className="site-nav-desktop absolute top-1/2 flex -translate-y-1/2 items-center" style={{ left: v(544), gap: v(70) }}>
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
                  href="/install"
                  title="Install Lyceo"
                  note="Open Lyceo from your Home Screen"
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
        <div className="relative shrink-0" ref={loginRef}>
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

      <div className="site-nav-mobile-actions">
        <Link href={signedIn ? '/dashboard' : '/sign-in'} className="site-nav-entry">{signedIn ? 'Open Lyceo' : 'Log in'}</Link>
        <button
          type="button"
          className="site-nav-menu-button"
          aria-label="Open navigation"
          aria-controls="site-navigation-mobile"
          aria-expanded={mobileOpen}
          aria-haspopup="dialog"
          onClick={() => { setOpen(null); setMobileOpen(true) }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>
      {mobileOpen && <MobileSiteMenu onClose={() => setMobileOpen(false)} />}
    </header>
  )
}

/** Kept open across rotation: the native dialog contains focus and returns it to the menu button when closed. */
function MobileSiteMenu({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])

  return (
    <dialog
      id="site-navigation-mobile"
      ref={ref}
      aria-labelledby="site-navigation-title"
      className="site-nav-mobile-sheet"
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <div className="site-nav-sheet-heading">
        <h2 id="site-navigation-title">Lyceo</h2>
        <button type="button" autoFocus aria-label="Close navigation" onClick={onClose} className="site-nav-menu-button">
          <CloseIcon size={22} />
        </button>
      </div>
      <div
        className="site-nav-sheet-content"
        onClickCapture={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          const link = (event.target as Element).closest('a[href]')
          if (link && link.getAttribute('target') !== '_blank') onClose()
        }}
      >
        <nav aria-label="Your Lyceo" className="site-nav-sheet-entry">
          <Link href="/dashboard" className="site-nav-sheet-primary">Open My Academy <ArrowRightIcon size={19} /></Link>
          <Link href="/install">Install Lyceo <span>Add it to your Home Screen</span></Link>
        </nav>
        <nav aria-label="Explore Lyceo" className="site-nav-sheet-links">
          <a href="#academy">How Lyceo works</a>
          <a href="#learning">The learning experience</a>
          <a href="#lyceum">The Lyceum</a>
          <a href="#resources">Resources</a>
          <a href="#about">About Lyceo</a>
        </nav>
        <nav aria-label="Other workspaces" className="site-nav-sheet-workspaces">
          <p>Other workspaces</p>
          {WORKSPACE_LOGINS.map((way) => (
            <Link key={way.href} href={way.href}>{way.title} <span>Preview</span></Link>
          ))}
        </nav>
      </div>
    </dialog>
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
