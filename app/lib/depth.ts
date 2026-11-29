// Technical depth: how a lecture is taught, chosen by the student. It changes the path to understanding (how much
// motivation, intuition and formalism, and in what order), never which ideas, results or formulas are covered, and
// never the model or its reasoning effort. Shared by the browser and the server; the server only ever accepts one of
// these three values and turns it into instructions itself.

export const DEPTHS = ['low', 'medium', 'high'] as const
export type TechnicalDepth = (typeof DEPTHS)[number]

/** For a student who hasn't chosen yet. */
export const DEFAULT_DEPTH: TechnicalDepth = 'medium'

export const DEPTH_LABEL: Record<TechnicalDepth, string> = { low: 'Low', medium: 'Medium', high: 'High' }

export const DEPTH_DESCRIPTION: Record<TechnicalDepth, string> = {
  low: 'Build intuition before formalism.',
  medium: 'Balance intuition and technical detail.',
  high: 'Explore the mathematical and theoretical foundations.',
}

/** One of the three depths, or null for anything else (a client can send nothing but these names). */
export function parseDepth(value: unknown): TechnicalDepth | null {
  return typeof value === 'string' && (DEPTHS as readonly string[]).includes(value) ? (value as TechnicalDepth) : null
}
