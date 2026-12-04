'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDownIcon } from '../learn/icons'
import { LyceoMark } from '../LyceoMark'
import { SignInButton } from '../SignInButton'

// The landing's navigation, laid out like the approved cover: the logo at the left, then Product, The Lyceum,
// Resources and About with Log in after them, all of it over the sky (the pergola and its flowers take the right of
// the picture). The lettering is the design's too: the name and the menu in the display face, Log in as an outline.
// Sizes follow the cover's own scale (its 1668-wide picture fitted to the window, see Hero). Over the cover it sits on
// the scene; once the page scrolls it settles on a band of ivory.

const v = (px: number) =>
  `min(${((px / 1668) * 100).toFixed(3)}vw, ${((px / 941) * 100).toFixed(3)}svh, ${(px * 1.2).toFixed(1)}px)`

export function SiteNav() {
  const [scrolled, setScrolled] = useState(false)
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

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
    if (!menu) return
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false)
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', escape)
    }
  }, [menu])

  const link = 'rounded-md text-[#283223] no-underline transition-colors hover:text-[#1d2f1a]'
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
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenu((value) => !value)}
              aria-expanded={menu}
              aria-haspopup="menu"
              className={`inline-flex items-center gap-[0.35em] ${link}`}
            >
              Product <ChevronDownIcon size={16} />
            </button>
            {menu && (
              <div
                role="menu"
                className="absolute left-1/2 top-[2.2em] w-72 -translate-x-1/2 overflow-hidden rounded-2xl border border-[#e6dac6] bg-[#fbf6ee] p-2 font-sans text-[15px] font-medium shadow-xl [font-variation-settings:normal]"
              >
                <MenuLink
                  href="#academy"
                  title="My Academy"
                  note="Your courses, progress and next steps"
                  onPick={() => setMenu(false)}
                />
                <MenuLink
                  href="#learning"
                  title="The learning experience"
                  note="Lessons from your lectures, with Ask Lyceo"
                  onPick={() => setMenu(false)}
                />
                <MenuLink
                  href="/professors/login"
                  title="Lyceo Professors"
                  note="Plan courses and review class learning"
                  onPick={() => setMenu(false)}
                />
                <MenuLink
                  href="/business/login"
                  title="Lyceo Business"
                  note="Onboard employees and develop team skills"
                  onPick={() => setMenu(false)}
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
        <SignInButton
          label="Log in"
          signedInLabel="My Academy"
          icon="none"
          className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border-[1.5px] border-[#1d2f1a]/75 bg-transparent font-display text-[#1d2a1d] transition-colors [font-variation-settings:'opsz'_24] hover:bg-[#fffaf2]/70 max-sm:order-first"
          style={{
            minWidth: scrolled ? 100 : v(110),
            height: scrolled ? 40 : v(44),
            padding: `0 ${scrolled ? '22px' : v(24)}`,
            fontSize: `max(15px, ${v(18.5)})`,
          }}
        />
      </div>
    </header>
  )
}

function MenuLink({ href, title, note, onPick }: { href: string; title: string; note: string; onPick: () => void }) {
  return (
    <a
      role="menuitem"
      href={href}
      onClick={onPick}
      className="block rounded-xl px-4 py-3 text-[#1f241f] no-underline hover:bg-[#efe3cf]/70"
    >
      <span className="block font-display text-[1.08rem] font-semibold">{title}</span>
      <span className="block text-[0.86rem] text-ink-soft">{note}</span>
    </a>
  )
}
