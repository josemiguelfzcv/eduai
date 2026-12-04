import Link from 'next/link'
import { LyceoMark } from './LyceoMark'

/** Lyceo's logo as a link: the mark and the name. `light` is for dark grounds and photography. */
export function Logo({ href = '/', tone = 'dark' }: { href?: string; tone?: 'dark' | 'light' }) {
  const light = tone === 'light'
  return (
    <Link
      href={href}
      aria-label="Lyceo home"
      className={`inline-flex items-center gap-2.5 rounded-md no-underline ${light ? 'text-ivory' : 'text-ink'}`}
    >
      <LyceoMark height={27} className={light ? '' : 'text-grove'} />
      <span className="font-display text-[1.6rem] font-medium leading-none tracking-[-0.015em]">Lyceo</span>
    </Link>
  )
}
