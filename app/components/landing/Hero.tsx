import { HERO_SCENE } from '../../lib/art'
import { SignInButton } from '../SignInButton'
import { HeroScene } from './HeroScene'
import { Parallax } from './Parallax'

// Section 1, the cover: the terrace at sunset. It fills the window exactly, so the next section never shows under
// it, and the scene covers it. The picture (1668 × 1082) is taller than any window this section takes, so it always
// fits by its width and keeps its top, where the tree's leaves are: what a shorter window loses is the foot of the
// bench. The words sit where the design puts them on the picture; one design pixel is the picture's own, or less
// in a window shorter than the words were laid out for, so nothing outgrows the window. The lettering is the
// design's (the headline in the display face's medium weight, "motion" in its italic), set a little smaller than
// drawn: at full screen its sizes were overwhelming.

const W = HERO_SCENE.width
/** The height the words were laid out for. */
const H = 941
/** Past this the words stop growing with the window (very large displays). */
const LARGEST = 1.2
const v = (px: number) =>
  `${px < 0 ? 'max' : 'min'}(${((px / W) * 100).toFixed(3)}cqw, ${((px / H) * 100).toFixed(3)}cqh, ${(px * LARGEST).toFixed(1)}px)`

/** Where a professor and a company go in. Each leads to its workspace's own entry page. */
export const WORKSPACE_LOGINS = [
  { href: '/professors/login', label: 'Professors log in' },
  { href: '/business/login', label: 'Business log in' },
] as const

export function Hero() {
  return (
    <section
      id="top"
      aria-labelledby="hero-title"
      className="relative h-svh max-h-[62.5vw] min-h-[520px] w-full overflow-hidden bg-[#f3e2cf] [container-type:size]"
    >
      <Parallax speed={0.18} startAtTop className="absolute inset-0">
        <HeroScene {...HERO_SCENE} position={[0.5, 0]} />
      </Parallax>

      <p
        className="absolute m-0 whitespace-nowrap font-sans font-semibold uppercase leading-none text-[#a4701c]"
        style={{ left: v(204), top: v(228), fontSize: v(16.2), letterSpacing: '0.258em' }}
      >
        The Lyceum, reimagined
      </p>
      <span
        aria-hidden="true"
        className="absolute bg-[#9e6a10]"
        style={{ left: v(204), top: v(281), width: v(86), height: v(4) }}
      />
      <h1
        id="hero-title"
        className="absolute m-0 whitespace-nowrap font-display font-medium text-[#1d2f1a] [font-variation-settings:'opsz'_36]"
        style={{ left: v(202), top: v(322), fontSize: v(84), lineHeight: v(77), letterSpacing: '0.004em' }}
      >
        For minds
        <br />
        in <em className="italic">motion.</em>
      </h1>
      <p
        className="absolute m-0 whitespace-nowrap font-display text-[#283a26] [font-variation-settings:'opsz'_24]"
        style={{ left: v(204), top: v(506), fontSize: v(25.5), lineHeight: v(31) }}
      >
        Inspired by the thinkers of yesterday.
        <br />
        Built for the curious minds of tomorrow.
      </p>

      <div className="absolute flex items-center" style={{ left: v(202), top: v(610), gap: v(20) }}>
        <SignInButton
          label="Enter the Academy"
          signedInLabel="Enter the Academy"
          icon="arrow"
          className="inline-flex items-center justify-center rounded-full bg-[#1d2f1a] font-display font-medium text-[#f6f0e4] shadow-[0_14px_30px_-18px_rgba(20,45,20,0.8)] transition-colors hover:bg-[#26401f] [&_.btn-arrow]:ml-[0.75em] [&_.btn-arrow]:size-[1em]"
          style={{ width: v(248), height: v(47), fontSize: v(19.5) }}
        />
        <a
          href="#academy"
          className="inline-flex items-center justify-center rounded-full border-2 border-[#1d2f1a]/70 bg-[#f6ede2]/85 font-display font-medium text-[#1d2a1d] no-underline backdrop-blur-[2px] transition-colors hover:bg-[#fbf5ec]"
          style={{ width: v(196), height: v(47), fontSize: v(19.5) }}
        >
          Explore Lyceo
        </a>
      </div>

      {/* The ways into the two workspaces. They are not in the cover's design: the founder asked for them to be in
          plain sight on the main page, so they take a second, smaller row under the cover's own two buttons. */}
      <div className="absolute flex items-center" style={{ left: v(202), top: v(676), gap: v(14) }}>
        {WORKSPACE_LOGINS.map((login) => (
          <a
            key={login.href}
            href={login.href}
            className="inline-flex items-center justify-center whitespace-nowrap rounded-full border-[1.5px] border-[#1d2f1a]/60 bg-[#f6ede2]/80 font-display font-medium text-[#1d2a1d] no-underline backdrop-blur-[2px] transition-colors hover:bg-[#fbf5ec] [font-variation-settings:'opsz'_24]"
            style={{ height: v(38), padding: `0 ${v(20)}`, fontSize: `max(13px, ${v(16.5)})` }}
          >
            {login.label}
          </a>
        ))}
      </div>
    </section>
  )
}
