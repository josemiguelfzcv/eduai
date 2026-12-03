// The line drawings of Learning Identity: the families' emblems and the archetypes' glyphs (from the catalogue's
// path data), and the few icons the section needs that Lyceo's set doesn't have. 24-unit grid, 1.6 stroke,
// currentColor, like the rest of the learning environment's icons.

import type { SVGProps } from 'react'
import type { ArchetypeId, FamilyId } from '../../lib/learning-identity/catalog'
import { ARCHETYPE_GLYPH, FAMILY_EMBLEM } from '../../lib/learning-identity/emblems'

type GlyphProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number; weight?: number }

function Glyph({ size = 20, weight = 1.6, paths, ...rest }: GlyphProps & { paths: string[] }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  )
}

export const FamilyEmblem = ({ family, ...p }: GlyphProps & { family: FamilyId }) => <Glyph paths={FAMILY_EMBLEM[family]} {...p} />
export const ArchetypeGlyph = ({ archetype, ...p }: GlyphProps & { archetype: ArchetypeId }) => <Glyph paths={ARCHETYPE_GLYPH[archetype]} {...p} />

const icon = (paths: string[]) => {
  const Icon = (p: GlyphProps) => <Glyph paths={paths} {...p} />
  return Icon
}

export const FingerprintIcon = icon([
  'M5.2 9.2a8 8 0 0 1 13.6 0',
  'M4.4 14.6c-.3-5 3-8.4 7.6-8.4s7.9 3.4 7.6 8.4c-.1 1.8-.5 3.5-1 4.9',
  'M7.5 19.8c.9-1.9 1.3-4 1.3-6.2a3.2 3.2 0 0 1 6.4 0c0 2.6-.4 5-1.3 7.1',
  'M12 13.5c0 2.9-.5 5.4-1.6 7.5',
])
export const BulbIcon = icon(['M9.2 17.5h5.6M10.2 20.5h3.6', 'M9 14.6C7.2 13.5 6 11.6 6 9.5a6 6 0 0 1 12 0c0 2.1-1.2 4-3 5.1l-.4 2.9H9.4z'])
export const CheckIcon = icon(['m5 12.5 4.5 4.5L19 7.5'])
export const RingIcon = icon(['M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z'])
export const InfoIcon = icon(['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 11v5.5M12 7.5v.3'])
export const PeopleIcon = icon([
  'M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  'M2.8 19c.5-3 2.8-5 5.7-5s5.2 2 5.7 5',
  'M15.6 11.1a2.7 2.7 0 1 0-.6-5.2',
  'M16.8 14.2c2.2.5 3.9 2.3 4.3 4.8',
])
export const BlocksIcon = icon(ARCHETYPE_GLYPH.architect)
export const DownloadIcon = icon(['M12 4v11M7.5 10.5 12 15l4.5-4.5M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15'])
export const CopyIcon = icon(['M9 9h10v11H9z', 'M5 15V4h10'])
