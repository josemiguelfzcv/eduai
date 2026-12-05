import { AtomIcon, BookIcon, ChartIcon, CodeIcon, LayersIcon, PaletteIcon, SigmaIcon, TempleIcon } from '../learn/icons'

// A course's emblem: a small tile with a sign for its subject, read from its code and name (Σ for mathematics, an
// atom for physics, a palette for art…). The same course wears the same emblem and the same colour everywhere.

const ICONS = {
  math: SigmaIcon,
  language: LayersIcon,
  economics: ChartIcon,
  history: TempleIcon,
  computing: CodeIcon,
  physics: AtomIcon,
  art: PaletteIcon,
  other: BookIcon,
}
export type Subject = keyof typeof ICONS

// Read in this order: the first that fits wins. Physics and art come before the wider words that would claim them
// ("analysis" for mathematics, "art" for history).
const SUBJECTS: { subject: RegExp; is: Subject }[] = [
  { subject: /\b(phys(?:ics)?|mechanics|electromagnetism|thermodynamics)\b/i, is: 'physics' },
  { subject: /\b(arth?|art history|painting|sculpture|fine arts)\b/i, is: 'art' },
  { subject: /\b(prob\w*|stat\w*|math\w*|calc\w*|algebra|geometr\w*|number|analysis)/i, is: 'math' },
  { subject: /\b(nlp|language\w*|linguist\w*|literat\w*|writing|english|spanish|french|rhetoric)/i, is: 'language' },
  { subject: /\b(econ\w*|financ\w*|account\w*|business|market\w*|money|invest\w*|trading)/i, is: 'economics' },
  {
    subject: /\b(hist\w*|classic\w*|philosoph\w*|art|archae\w*|greek|roman|europe\w*|religio\w*|politic\w*)/i,
    is: 'history',
  },
  {
    subject:
      /\b(ai|artificial|machine|robot\w*|intelligen\w*|neural|comput\w*|program\w*|software|data|algorithm\w*|csci?|cs)\b/i,
    is: 'computing',
  },
]

/** A course's subject: what its code says first (PHYS 141, ARTH 206), and its name where the code says nothing. */
export function courseSubject(course: { name: string; code: string | null }): Subject {
  const letters = course.code?.trim().match(/^[A-Za-z]+/)?.[0] ?? ''
  return (
    SUBJECTS.find((s) => s.subject.test(letters))?.is ?? SUBJECTS.find((s) => s.subject.test(course.name))?.is ?? 'other'
  )
}

/** Each subject's own colour: the tile's ground where the emblem is shown in colour. */
export const SUBJECT_COLORS: Record<Subject, string> = {
  history: '#a04429',
  physics: '#285978',
  math: '#46633a',
  art: '#743d67',
  computing: '#414c7c',
  economics: '#79602b',
  language: '#426961',
  other: '#285139',
}

const TONES = {
  /** In the subject's colour, the sign in ivory. */
  subject: '',
  /** The subject's colour as a sign on a wash of itself. */
  tint: '',
  /** On paper. */
  sage: 'bg-[#e6ead6] text-[#1f4a2c]',
  /** Filled, on paper. */
  grove: 'bg-[#1f4a2c] text-[#f6f1e7]',
  /** On the sidebar's green. */
  mist: 'bg-ivory/[0.12] text-ivory ring-1 ring-ivory/[0.08]',
} as const

export function CourseGlyph({
  course,
  size = 42,
  tone = 'sage',
}: {
  course: { name: string; code: string | null }
  size?: number
  tone?: keyof typeof TONES
}) {
  const subject = courseSubject(course)
  const Icon = ICONS[subject]
  const color = SUBJECT_COLORS[subject]
  const own =
    tone === 'subject'
      ? { color: '#fffaf1', backgroundColor: color }
      : tone === 'tint'
        ? { color, backgroundColor: `${color}19` }
        : undefined
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-[24%] ${TONES[tone]}`}
      style={{ width: size, height: size, ...own }}
    >
      <Icon size={Math.round(size * 0.56)} />
    </span>
  )
}
