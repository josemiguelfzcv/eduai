import type * as z from 'zod/mini'

// What every kind of figure provides. A figure is data: the lesson carries a small JSON specification (what to draw,
// with which parameters, and what the student may change), and trusted functions here turn it into numbers, a
// drawing and words. Nothing in this folder touches the page or a model, so the server and the browser run the same
// code: the server to check a specification before a lesson is kept and to describe a figure to Ask Lyceo, the
// browser to draw it.
//
// A new kind of figure is one module that exports a FigureDef (see normal.ts) and one line in registry.ts; its
// drawing is one component in components/figures, loaded only by lessons that use it.

/** A number the text around a figure should agree with: its name in words, and the value the figure starts from. */
export type FigureFact = { name: string; value: number }

/** The fields every figure has, whatever its kind. */
export type FigureCommon = {
  type: string
  v: number
  /** Shown as the figure's heading; may hold inline math ($...$). */
  title: string
  /** What the student should come to understand by looking at it. */
  goal: string
  /** What to watch for, or what to predict before touching anything. */
  look?: string
  /**
   * Pages of the student's material whose stated values the figure uses. Never a claim that the figure reproduces a
   * drawing on those pages: Lyceo reads the material's text, not its images. Without pages the figure is Lyceo's own.
   */
  pages?: number[]
}

export type FigureDef<Spec extends FigureCommon, State> = {
  type: Spec['type']
  /** Strict: an unknown field, a number out of range or of the wrong kind fails. */
  schema: z.ZodMiniType<Spec>
  /** What the schema can't say (a value inside its own range, two fields that must agree). Null when all is well. */
  check(spec: Spec): string | null
  /** The state the figure opens in. Only numbers and booleans: it is sent to the server when the student asks about it. */
  initial(spec: Spec): State
  /**
   * A state brought back inside what the specification allows. Whatever arrives (from the browser, with a question
   * for Ask Lyceo) is untrusted: a value out of range is moved to the nearest allowed one, and a parameter the
   * specification doesn't let the student change keeps the specification's value.
   */
  clamp(spec: Spec, state: unknown): State
  /**
   * The figure as it stands, in words, with every number computed here. It is the text alternative of the drawing
   * and what Ask Lyceo is told the student is looking at; a model never writes or edits it.
   */
  describe(spec: Spec, state: State): string
  /** The numbers the surrounding text should state, so a figure can be checked against the lesson it sits in. */
  facts(spec: Spec): FigureFact[]
  /** For the lesson plan: what this kind of figure shows and what the student does with it, in one line. */
  when: string
  /** For the section that teaches the concept: how to write its specification. */
  guide: string
}

export type FigureProblem =
  /** The block's end hasn't arrived (it is still being written). */
  | 'open'
  | 'too-large'
  | 'not-json'
  | 'unknown-type'
  | 'invalid'

export type FigureRead<Spec extends FigureCommon = FigureCommon> =
  | { ok: true; spec: Spec }
  | { ok: false; problem: FigureProblem; message: string }
