import * as z from 'zod/mini'
import { atlas3d, type AtlasSpec } from './atlas3d'
import { FIGURE_MAX_CHARS, readSpecJson } from './block'
import { bstSearch, type BstSpec } from './bst'
import { specTextProblem } from './common'
import { gradientField, type GradientSpec } from './gradient'
import { normalDistribution, type NormalSpec } from './normal'
import type { FigureCommon, FigureDef, FigureRead } from './types'

// The kinds of figure Lyceo can draw. A closed list: a specification names one of these or it isn't a figure, and
// nothing a specification says is ever run as code. Everything that reads a figure goes through readFigure.

/** Any kind's definition, for code that handles a figure without knowing its kind. */
export type AnyFigureDef = FigureDef<FigureCommon, unknown>

export const FIGURES = {
  normal_distribution: normalDistribution,
  atlas_3d: atlas3d,
  bst_search: bstSearch,
  gradient_field: gradientField,
} satisfies Record<string, AnyFigureDef>

export type FigureType = keyof typeof FIGURES
export const FIGURE_TYPES = Object.keys(FIGURES) as FigureType[]
export type FigureSpec = NormalSpec | AtlasSpec | BstSpec | GradientSpec

/**
 * A figure a lesson's plan gives a concept: which kind, and what it is for (what the student should do with it and
 * what they should discover). The plan only chooses; the section that teaches the concept writes its specification.
 */
export type PlannedFigure = { type: FigureType; purpose: string }

export const isFigureType = (type: unknown): type is FigureType => typeof type === 'string' && figureDef(type) !== null

export function figureDef(type: string): AnyFigureDef | null {
  return Object.prototype.hasOwnProperty.call(FIGURES, type) ? (FIGURES as Record<string, AnyFigureDef>)[type] : null
}

const clip = (s: string, max = 200) => (s.length > max ? `${s.slice(0, max)}...` : s)

/**
 * A figure block's text as a checked specification, or what is wrong with it. `open`: the block's end hasn't arrived
 * (the section is still being written), so there is nothing to read yet. Never throws, whatever the text holds.
 */
export function readFigure(raw: string, open = false): FigureRead<FigureSpec> {
  if (open) return { ok: false, problem: 'open', message: 'The figure is still being written.' }
  if (raw.length > FIGURE_MAX_CHARS)
    return { ok: false, problem: 'too-large', message: `The specification has ${raw.length} characters; a figure's has at most ${FIGURE_MAX_CHARS}.` }
  const json = readSpecJson(raw)
  if (!json.ok) return { ok: false, problem: 'not-json', message: clip(json.message) }
  const type = json.value.type
  const def = typeof type === 'string' ? figureDef(type) : null
  if (!def)
    return {
      ok: false,
      problem: 'unknown-type',
      message: clip(`There is no figure of type ${JSON.stringify(type ?? null)}. The types are: ${FIGURE_TYPES.join(', ')}.`),
    }
  const parsed = z.safeParse(def.schema, json.value)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const where = issue?.path.length ? `${issue.path.join('.')}: ` : ''
    return { ok: false, problem: 'invalid', message: clip(`${where}${issue?.message ?? 'not a valid specification'}`) }
  }
  // Every piece of text the figure would show: no stray control characters, and only math KaTeX can draw.
  const wrong = specTextProblem(parsed.data) ?? def.check(parsed.data)
  if (wrong) return { ok: false, problem: 'invalid', message: clip(wrong) }
  return { ok: true, spec: parsed.data as FigureSpec }
}

/** The state a figure opens in. */
export function initialFigureState(spec: FigureSpec): unknown {
  return figureDef(spec.type)!.initial(spec)
}

/** A state from outside (the browser) brought inside what the specification allows. */
export function clampFigureState(spec: FigureSpec, state: unknown): unknown {
  return figureDef(spec.type)!.clamp(spec, state)
}

/** The figure as it stands, in words: every number computed from the checked specification and the clamped state. */
export function describeFigure(spec: FigureSpec, state: unknown): string {
  const def = figureDef(spec.type)!
  return def.describe(spec, def.clamp(spec, state))
}
