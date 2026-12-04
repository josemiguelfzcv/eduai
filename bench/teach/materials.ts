import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { z } from 'zod'
import type { PageText } from '../../app/lib/skill-map'
import type { LessonInput, MistakeCase, SimulatedStudent } from './conditions'
import { lyceoPages, syntheticPdf } from './pdf'
import { privatePath } from './privacy'

// Benchmark materials. Each lives in its own folder under bench/private/materials (never committed): the lecture
// PDF and a material.json that fixes everything the conditions must share, so only the condition (or, later, the
// model) changes between samples: the skills Lyceo mapped, a simulated student's record, and the wrong answers the
// explanations respond to. See bench/teach/README.md for the format.

const STATES = ['new', 'learning', 'needs_practice', 'confirmed', 'review'] as const

export const manifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  title: z.string().min(1),
  course: z.string().min(1),
  pdf: z.string().min(1),
  /** Who may see this material; the run refuses anything but "authorized-private" or "synthetic". */
  source: z.enum(['authorized-private', 'synthetic']),
  graded: z.boolean().default(false),
  skills: z
    .array(
      z.object({
        id: z.number().int().positive(),
        name: z.string().min(1),
        objective: z.string().nullable().default(null),
        pages: z.array(z.number().int().positive()).min(1),
        quote: z.string().nullable().default(null),
      }),
    )
    .min(1),
  student: z.object({
    career: z.string().nullable().default(null),
    learningStyle: z.string().nullable().default(null),
    skills: z
      .array(
        z.object({
          skillId: z.number().int().positive(),
          state: z.enum(STATES),
          reason: z.string().min(1),
          mistakes: z.array(z.string()).default([]),
        }),
      )
      .default([]),
  }),
  mistakes: z
    .array(
      z.object({
        id: z.string().min(1),
        skillId: z.number().int().positive(),
        question: z.object({ prompt: z.string().min(1), choices: z.array(z.string()).optional() }),
        answer: z.string(),
        verdict: z.enum(['incorrect', 'partial']),
        mistake: z.string().nullable().default(null),
        solution: z.string().min(1),
        round: z.union([z.literal(1), z.literal(2)]).default(1),
      }),
    )
    .default([]),
  /** Statements a correct lesson must contain, as regular expressions over its text: flags for the reviewer. */
  facts: z.array(z.object({ label: z.string(), pattern: z.string() })).default([]),
  /**
   * What a reviewer should know about the lecture itself: where the slides simplify, or disagree with themselves, so a
   * lesson that corrects them isn't marked down. Shown on the blind review; never sent to a model.
   */
  reviewNotes: z.array(z.string()).default([]),
})
export type Manifest = z.infer<typeof manifestSchema>

export type Material = {
  manifest: Manifest
  pdf: Uint8Array
  /** The pages as Lyceo reads them today. */
  pages: PageText[]
}

export function lessonInput(m: Material, pages: PageText[] = m.pages): LessonInput {
  return {
    courseName: m.manifest.course,
    lectureTitle: m.manifest.title,
    graded: m.manifest.graded,
    pages,
    skills: m.manifest.skills,
    student: m.manifest.student as SimulatedStudent,
  }
}

export const mistakeCases = (m: Material): MistakeCase[] => m.manifest.mistakes as MistakeCase[]

/** Checks that a manifest refers to its own skills and pages consistently. */
export function checkManifest(manifest: Manifest, pageCount: number) {
  const problems: string[] = []
  const ids = new Set(manifest.skills.map((s) => s.id))
  for (const s of manifest.skills)
    for (const p of s.pages) if (p > pageCount) problems.push(`skill ${s.id} cites page ${p}; the PDF has ${pageCount}`)
  for (const s of manifest.student.skills) if (!ids.has(s.skillId)) problems.push(`student record names unknown skill ${s.skillId}`)
  for (const c of manifest.mistakes) if (!ids.has(c.skillId)) problems.push(`mistake ${c.id} names unknown skill ${c.skillId}`)
  for (const f of manifest.facts) {
    try {
      new RegExp(f.pattern, 'u')
    } catch {
      problems.push(`fact "${f.label}" has an invalid pattern`)
    }
  }
  return problems
}

export async function loadMaterial(dir: string): Promise<Material> {
  const manifest = manifestSchema.parse(JSON.parse(readFileSync(join(dir, 'material.json'), 'utf8')))
  // Real lecture material lives only under bench/private, where git can't pick it up.
  if (manifest.source !== 'synthetic') privatePath(dir, { what: `Lecture material "${manifest.id}"` })
  if (basename(dir) !== manifest.id) throw new Error(`${dir}: the folder name must be the material's id ("${manifest.id}")`)
  const pdf = new Uint8Array(readFileSync(join(dir, manifest.pdf)))
  const pages = await lyceoPages(pdf)
  const problems = checkManifest(manifest, pages.length)
  if (problems.length) throw new Error(`${manifest.id}: ${problems.join('; ')}`)
  return { manifest, pdf, pages }
}

export async function loadMaterials(root: string): Promise<Material[]> {
  if (!existsSync(root)) throw new Error(`No materials folder at ${root}`)
  const dirs = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(root, d.name, 'material.json')))
    .map((d) => join(root, d.name))
  if (!dirs.length) throw new Error(`No material folders (with a material.json) in ${root}`)
  return Promise.all(dirs.sort().map(loadMaterial))
}

/**
 * A made-up lecture for tests and the dry run: written for this harness, no course material in it. Its pages
 * reproduce how a real deck's text layer breaks (an equation page, a plot, a table with an image).
 */
export async function syntheticMaterial(): Promise<Material> {
  const pdf = syntheticPdf([
    {
      lines: [
        'Moment generating functions',
        'The moment generating function of a random variable summarizes its whole distribution.',
        'When it exists near zero, its derivatives at zero give every moment of the variable.',
      ],
    },
    { lines: ['Definition', 'M X (t) = E', 'h', 'etX i', '= X', 'x', 'etx p(x).', 'Its n-th derivative at 0 is E[X n].'] },
    { lines: ['The MGF of an exponential variable with rate 2, plotted for t below 2.'], drawingSegments: 60 },
    { lines: ['Moments of common distributions', 'Bernoulli 0.3 0.21', 'Poisson 4 4', 'Exponential 0.5 0.25'], image: true },
    {
      lines: [
        'Sums of independent variables',
        'If X and Y are independent, the MGF of X + Y is the product of their MGFs.',
        'This is why MGFs make sums of independent variables easy to study.',
      ],
    },
  ])
  const manifest = manifestSchema.parse({
    id: 'synthetic-mgf',
    title: 'Moment generating functions (synthetic)',
    course: 'Synthetic Probability',
    pdf: 'synthetic.pdf',
    source: 'synthetic',
    skills: [
      { id: 1, name: 'Define and compute an MGF', objective: 'Write M_X(t) for a distribution', pages: [1, 2], quote: 'its derivatives at zero give every moment' },
      { id: 2, name: 'Moments from MGF derivatives', objective: null, pages: [2, 3, 4], quote: null },
      { id: 3, name: 'MGF of a sum of independent variables', objective: null, pages: [5], quote: 'the MGF of X + Y is the product of their MGFs' },
    ],
    student: {
      career: 'Computer Science',
      learningStyle: 'formal',
      skills: [
        { skillId: 1, state: 'learning', reason: 'Practiced so far.', mistakes: [] },
        {
          skillId: 2,
          state: 'needs_practice',
          reason: 'The last answer was wrong.',
          mistakes: ['set t = 0 before differentiating', 'confused E[X^2] with Var(X)'],
        },
      ],
    },
    mistakes: [
      {
        id: 'm1',
        skillId: 2,
        question: { prompt: 'X has MGF M(t) = 2/(2 - t). What is E[X]?' },
        answer: '1',
        verdict: 'incorrect',
        mistake: 'evaluated M at 0 instead of its derivative',
        solution: "M'(t) = 2/(2 - t)^2, so E[X] = M'(0) = 1/2.",
        round: 1,
      },
      {
        id: 'm2',
        skillId: 3,
        question: { prompt: 'X and Y are independent with MGFs e^{t^2} and e^{2t}. What is the MGF of X + Y?', choices: ['e^{t^2} + e^{2t}', 'e^{t^2 + 2t}', 'e^{2t^3}', '2e^{t}'] },
        answer: 'A',
        verdict: 'incorrect',
        mistake: 'added the MGFs instead of multiplying them',
        solution: 'For independent X and Y, M_{X+Y}(t) = M_X(t) M_Y(t) = e^{t^2 + 2t}.',
        round: 2,
      },
    ],
    facts: [
      { label: 'E[X] = M\'(0)', pattern: "M'\\(0\\)|M_X'\\(0\\)|M\\^\\{\\(1\\)\\}" },
      { label: 'MGF of a sum is a product', pattern: 'M_\\{X\\s*\\+\\s*Y\\}' },
    ],
  })
  const pages = await lyceoPages(pdf)
  return { manifest, pdf, pages }
}
