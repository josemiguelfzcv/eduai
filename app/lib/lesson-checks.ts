import katex from 'katex'
import { figureClaims, type SaidAboutFigure } from './figures/claims'
import { readFigure, type FigureSpec, type PlannedFigure } from './figures/registry'
import { INLINE_MATH } from './lesson-render'
import { figureKind, FIGURES_PER_SECTION } from './figures/block'
import {
  containFigures,
  figuresOf,
  OWN_EXAMPLE,
  parseSection,
  UNREADABLE_FIGURE_TYPE,
  type Block,
  type OutlineSection,
  type SectionKind,
} from './written-lesson'

// Deterministic checks of what a model wrote, before it is kept and shown as finished. A model call that "succeeded"
// can still return an empty section, a box that never closes, a formula KaTeX can't draw, a table without its header
// rule, or a section that only mentions the concept it was meant to teach. These checks are structural: they look at
// the text itself, in the section responsible for it, and never ask another model. A check that can only guess (a
// model reading for meaning) would be reported apart, as uncertain; nothing here guesses.

export type CheckIssue = { code: string; message: string }

export type CheckResult = {
  ok: boolean
  /** Anything here keeps the text from being kept as finished. */
  errors: CheckIssue[]
  /** Worth knowing, not a reason to rewrite. */
  warnings: CheckIssue[]
  words: number
}

/**
 * A concept the plan gives a section to teach: its name, the definition or result at its core (LaTeX in $...$), and
 * the pages of the lecture's own example for it when the course relies on that example (lesson v2.2).
 */
export type PlannedConcept = { name: string; keyResult?: string | null; lectureExamplePages?: number[] }

export type SectionExpectation = Pick<OutlineSection, 'id' | 'title' | 'kind' | 'minutes'> & {
  concepts: PlannedConcept[]
  workedExample: boolean
  /** The material's page numbers: a section may only cite pages that exist. Omitted, citations aren't checked. */
  validPages?: number[]
  /** For the introduction: the lesson's main concepts, which its map of the lecture names. */
  roadmap?: string[]
  /**
   * The figures the plan gives this section, when the lesson was planned with figures and they are on (none: an
   * empty list). Absent for every other lesson: what it draws is then not compared with any plan. Whatever is here,
   * a figure is never a reason to rewrite a section: everything said about one is a warning.
   */
  figures?: PlannedFigure[]
  /**
   * Lesson v2.4: the kinds of figure the section may add on its own, where its explanation calls for one (the kinds
   * its plan found fitting for the lecture). A figure of one of these kinds is not one the plan didn't give.
   */
  openFigures?: string[]
  /**
   * Lesson v2.4: a page is cited once, where it is first drawn on. A citation that only repeats the one before it in
   * the same paragraph is taken out when the section is repaired (lightenCitations).
   */
  lightCitations?: boolean
}

const STOP = new Set(
  'the a an and or of to in on for with by from as at its it is are be this that these those how why what when which into via vs using use its their our your between within over under about than then'.split(
    ' ',
  ),
)

/** The words of a piece of text, lower case, without math or Markdown, singular where a plain -s plural ends. */
export function words(text: string): string[] {
  return text
    .replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\\\([\s\S]*?\\\)/g, ' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}
const stem = (w: string) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)
const significant = (text: string) => [...new Set(words(text).filter((w) => w.length >= 3 && !STOP.has(w)).map(stem))]

// ---------- the parts of a section ----------

type Leaf = { kind: 'prose' | 'heading' | 'title' | 'math' | 'table' | 'code'; text: string; inExample: boolean }

function leaves(blocks: Block[], inExample = false, out: Leaf[] = []): Leaf[] {
  for (const b of blocks) {
    switch (b.type) {
      case 'paragraph':
        out.push({ kind: 'prose', text: b.text, inExample })
        break
      case 'heading':
        out.push({ kind: 'heading', text: b.text, inExample })
        break
      case 'list':
        for (const item of b.items) out.push({ kind: 'prose', text: item, inExample })
        break
      case 'math':
        out.push({ kind: 'math', text: b.tex, inExample })
        break
      case 'table':
        out.push({ kind: 'table', text: [b.header, ...b.rows].map((r) => r.join(' ')).join('\n'), inExample })
        break
      case 'code':
        out.push({ kind: 'code', text: b.text, inExample })
        break
      case 'figure':
        // A figure's specification is not teaching text: it is neither counted nor read as prose (see figures below).
        break
      case 'box': {
        const example = inExample || b.kind === 'example' || b.kind === 'practice'
        if (b.title) out.push({ kind: 'title', text: b.title, inExample: example })
        leaves(b.blocks, example, out)
        if (b.aside) leaves([b.aside], example, out)
        break
      }
    }
  }
  return out
}

function openBoxes(blocks: Block[]): string[] {
  return blocks.flatMap((b) =>
    b.type === 'box' ? [...(b.open ? [b.title ?? b.kind] : []), ...openBoxes(b.blocks), ...(b.aside ? openBoxes([b.aside]) : [])] : [],
  )
}

/** Every figure block, at any depth. */
export const figures = figuresOf

/** The figures a section's page draws: the specifications of its first FIGURES_PER_SECTION blocks that can be read. */
export function drawnFigures(blocks: Block[]): { spec: FigureSpec; block: Extract<Block, { type: 'figure' }> }[] {
  return figures(blocks)
    .slice(0, FIGURES_PER_SECTION)
    .flatMap((block) => {
      const read = readFigure(block.raw, block.open)
      return read.ok ? [{ spec: read.spec, block }] : []
    })
}

/** A section's teaching text as a figure's claims are read from it: its prose, and each formula on its own. */
export function saidIn(blocks: Block[]): SaidAboutFigure {
  return {
    prose: leaves(blocks)
      .filter((l) => l.kind === 'prose' || l.kind === 'title')
      .map((l) => l.text)
      .join('\n'),
    formulas: formulas(blocks).map((f) => f.tex),
  }
}

/** A question, or a request to predict: what the text just before a figure does when it sets the student a task. */
const ASKS = /\?|\b(?:predict|guess|estimate|what do you expect)\b/i

/**
 * Where a figure sits in its section: how many words of teaching come before it and after it, and whether the text
 * just before it asks the student something (a question, or to predict: a rough sign, for the evaluation's count,
 * never a check). A figure is set up by what precedes it and made sense of by what follows.
 */
export function figurePlace(blocks: Block[], figureId: string): { before: number; after: number; asksBefore: boolean } {
  let before = 0
  let after = 0
  let passed = false
  let last = ''
  let asksBefore = false
  const walk = (list: Block[]) => {
    for (const b of list) {
      if (b.type === 'figure') {
        if (b.id === figureId) {
          passed = true
          asksBefore = ASKS.test(last)
        }
      } else if (b.type === 'box') {
        walk(b.blocks)
        if (b.aside) walk([b.aside])
      } else if (b.type === 'paragraph' || b.type === 'list') {
        const text = b.type === 'paragraph' ? b.text : b.items.join(' ')
        const count = words(text).length
        if (passed) after += count
        else {
          before += count
          last = text
        }
      }
    }
  }
  walk(blocks)
  return { before, after, asksBefore }
}

/** Whether a figure gives the student something to do: a control to move, or a search or a model to step through. */
export const figureMoves = (spec: FigureSpec) => spec.type === 'bst_search' || spec.type === 'atlas_3d' || spec.controls.length > 0

/** The least teaching a figure needs before it (to know what it shows) and after it (to say what was found), in words. */
export const FIGURE_SETUP_WORDS = 40
export const FIGURE_FOLLOW_WORDS = 25

/**
 * A section's figures in numbers, for the logs and the evaluation: how many blocks it has, the kinds of those the
 * page draws, and how many can't be drawn. Nothing of what the section or a figure says.
 */
export function figureSummary(text: string): { blocks: number; drawn: string[]; invalid: number } {
  const blocks = parseSection('summary', text)
  const all = figures(blocks)
  const drawn = drawnFigures(blocks).map((f) => f.spec.type)
  return { blocks: all.length, drawn, invalid: Math.min(all.length, FIGURES_PER_SECTION) - drawn.length }
}

/** Every formula in the text, inline and displayed, as KaTeX would be given it. */
export function formulas(blocks: Block[]): { tex: string; display: boolean }[] {
  const out: { tex: string; display: boolean }[] = []
  for (const leaf of leaves(blocks)) {
    if (leaf.kind === 'math') out.push({ tex: leaf.text, display: true })
    else if (leaf.kind !== 'code')
      for (const part of leaf.text.split(INLINE_MATH))
        if (part.length > 4 && part.startsWith('$$') && part.endsWith('$$')) out.push({ tex: part.slice(2, -2), display: true })
        else if (part.length > 2 && part.startsWith('$') && part.endsWith('$')) out.push({ tex: part.slice(1, -1), display: false })
        else if (part.length > 4 && part.startsWith('\\(') && part.endsWith('\\)')) out.push({ tex: part.slice(2, -2), display: false })
  }
  return out
}

/** The first formula KaTeX can't draw, with its error, or null. */
export function brokenFormula(blocks: Block[]): { tex: string; error: string } | null {
  for (const f of formulas(blocks)) {
    try {
      katex.renderToString(f.tex, { throwOnError: true, displayMode: f.display, trust: false, strict: 'ignore' })
    } catch (err) {
      return { tex: f.tex.slice(0, 120), error: err instanceof Error ? err.message.slice(0, 160) : String(err) }
    }
  }
  return null
}

/** A dollar sign left open in a line of prose: the rest of the line would be drawn as a formula, or not at all. */
function unbalancedDollar(text: string) {
  const bare = text.replace(/\\\$/g, '').replace(/\$\$/g, '')
  return (bare.match(/\$/g)?.length ?? 0) % 2 === 1
}

// ---------- the teaching a concept needs ----------

/** TeX commands and subscripted symbols that make a formula recognizable: \pi_x, \Omega, \arg\min, QK, d_k. */
export function texSymbols(tex: string): string[] {
  const generic = new Set(['\\left', '\\right', '\\frac', '\\cdot', '\\text', '\\mathrm', '\\quad', '\\qquad', '\\,', '\\;', '\\!', '\\big', '\\Big', '\\bigl', '\\bigr', '\\displaystyle', '\\operatorname', '\\mathbf', '\\boldsymbol', '\\in', '\\sum'])
  const commands = (tex.match(/\\[a-zA-Z]+/g) ?? []).filter((c) => !generic.has(c))
  const subscripted = (tex.match(/[A-Za-z](?:_\{?[A-Za-z0-9]+\}?)/g) ?? []).map((s) => s.replace(/[{}]/g, ''))
  return [...new Set([...commands, ...subscripted])]
}

/**
 * How a section treats a concept: whether its name is there, in how many separate places, and whether the formula at
 * its core is. A name that turns up once, in passing, is a mention, not teaching.
 */
export function conceptCoverage(blocks: Block[], concept: PlannedConcept) {
  const terms = significant(concept.name)
  const parts = leaves(blocks)
  const present = new Set<string>()
  let places = 0
  let named = false
  for (const p of parts) {
    if (p.kind === 'math' || p.kind === 'code') continue
    const here = new Set(significant(p.text))
    const hits = terms.filter((t) => here.has(t))
    hits.forEach((t) => present.add(t))
    if (terms.length && hits.length >= Math.ceil(terms.length * 0.6)) {
      places++
      if (p.kind === 'heading' || p.kind === 'title' || /\*\*[^*]+\*\*/.test(p.text)) named = true
    }
  }
  const nameShare = terms.length ? present.size / terms.length : 1
  const core = concept.keyResult ? texSymbols(concept.keyResult.replace(/^\$+|\$+$/g, '')) : []
  const written = new Set(formulas(blocks).flatMap((f) => texSymbols(f.tex)))
  const coreShare = core.length ? core.filter((c) => written.has(c)).length / core.length : 1
  return { nameShare, places, named, coreShare, coreSymbols: core.length }
}

/** A worked example: a box for one, or a formula that computes with numbers (= 0.54, 3 \times 4 = 12). */
function hasWorkedExample(blocks: Block[]) {
  const parts = leaves(blocks)
  if (parts.some((p) => p.inExample)) return true
  const numeric = /=\s*-?\d|\d\s*(\\times|\\cdot|\*|\+|-|\/)\s*\d|\\approx\s*-?\d/
  return formulas(blocks).filter((f) => numeric.test(f.tex)).length >= 2 || parts.some((p) => p.kind === 'table' && /\d/.test(p.text))
}

// ---------- a section ----------

/** What a section has to be for the minimum to count as teaching, by its kind. */
const MIN_WORDS: Record<SectionKind, number> = {
  introduction: 140,
  foundations: 180,
  concept: 220,
  derivation: 180,
  example: 150,
  practice: 100,
  summary: 80,
}

const NOT_TEACHING =
  /^(?:i(?:'|’)m sorry|i cannot|i can(?:'|’)t|as an ai|sorry,)|\b(?:lorem ipsum|todo:|\[(?:content|insert)[^\]]*\]|\(not written\)|section content goes here)\b/i

/** The page numbers a text cites: (p. 12), p. 3, (pp. 4-6), [p. 7]. A range counts its first and last page. */
export function citedPages(text: string): number[] {
  const out = new Set<number>()
  for (const m of text.matchAll(/\bpp?\.\s*(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?/gi)) {
    out.add(Number(m[1]))
    if (m[2]) out.add(Number(m[2]))
  }
  return [...out]
}

/**
 * The introduction orients before it teaches, and that is checked by its structure, not by looking for words like
 * "why": its opening is prose, not a formula or a definition; formal content (definition or theorem boxes, more than
 * one displayed formula) is left to the sections that follow; it names the lesson's main concepts, by the plan's own
 * names, so the student has the map; and it cites the lecture. Whether its prose explains the problem, the stakes and
 * the outcomes well is beyond a deterministic check: the plan's orientation, checked by checkPlan, is the brief the
 * introduction is written from.
 */
function checkIntroduction(text: string, blocks: Block[], parts: Leaf[], expect: SectionExpectation, errors: CheckIssue[], warnings: CheckIssue[]) {
  const first = blocks.find((b) => b.type !== 'heading')
  const opening = first?.type === 'paragraph' ? first.text : ''
  if (!first || first.type !== 'paragraph' || words(opening).length < 20 || /\$\$|\\\[/.test(opening))
    errors.push({ code: 'intro-opening', message: 'The introduction must open with plain prose that sets up the problem, not with a formula, a heading or a box.' })
  const formal = blocks.filter((b) => b.type === 'box' && (b.kind === 'definition' || b.kind === 'theorem'))
  if (formal.length)
    errors.push({ code: 'intro-formal', message: 'Formal definitions and results belong to the sections that follow, not the introduction.' })
  const displayed = parts.filter((p) => p.kind === 'math').length
  if (displayed > 1)
    errors.push({ code: 'intro-formal', message: `The introduction has ${displayed} displayed formulas; it orients in words (one formula that frames the lecture at most).` })
  const roadmap = expect.roadmap ?? []
  if (roadmap.length) {
    const named = roadmap.filter((name) => conceptCoverage(blocks, { name }).nameShare >= 0.6)
    if (named.length < Math.ceil(roadmap.length * 0.6))
      errors.push({
        code: 'intro-roadmap',
        message: `The introduction should show how the lecture's main ideas connect, naming them; it names ${named.length} of ${roadmap.length} (${roadmap.filter((n) => !named.includes(n)).join('; ')} missing).`,
      })
  }
  if (expect.validPages && !citedPages(text).length)
    warnings.push({ code: 'intro-uncited', message: 'The introduction cites no page of the lecture.' })
}

/**
 * Checks a section before it is kept. `text` is what the model wrote (after `repairSection`); `expect` is what the
 * plan gave this section to do.
 */
export function checkSection(text: string, expect: SectionExpectation): CheckResult {
  const errors: CheckIssue[] = []
  const warnings: CheckIssue[] = []
  const blocks = parseSection(expect.id, text)
  const parts = leaves(blocks)
  const prose = parts.filter((p) => p.kind === 'prose').map((p) => p.text)
  const count = words(prose.join(' ')).length

  if (!text.trim() || !blocks.length) errors.push({ code: 'empty', message: 'The section has no content.' })
  else if (count < MIN_WORDS[expect.kind])
    errors.push({ code: 'empty', message: `The section has ${count} words of teaching; a ${expect.kind} section needs at least ${MIN_WORDS[expect.kind]}.` })
  if (NOT_TEACHING.test(text.trim().slice(0, 400)) || NOT_TEACHING.test(text.trim().slice(-200)))
    errors.push({ code: 'not-teaching', message: 'The section is a refusal or a placeholder, not teaching.' })

  const open = openBoxes(blocks)
  if (open.length) errors.push({ code: 'unclosed-box', message: `A box is never closed: ${open.join(', ')}.` })
  const broken = brokenFormula(blocks)
  if (broken) errors.push({ code: 'math', message: `KaTeX can't draw $${broken.tex}$: ${broken.error}` })
  const dollar = prose.find(unbalancedDollar)
  if (dollar) errors.push({ code: 'math', message: `A $ is left open in: "${dollar.slice(0, 80)}"` })
  const pipes = parts.find((p) => p.kind === 'prose' && /^\|.*\|.*\|/.test(p.text))
  if (pipes) errors.push({ code: 'table', message: 'A table is missing its header rule (|---|), so it would show as raw text.' })
  // A figure that can't be drawn never costs the student the explanation: the page shows a quiet line in its place
  // and the text stays. So it is worth knowing (and worth a repair), not a reason to throw the section away.
  const drawn = figures(blocks)
  for (const f of drawn.slice(0, FIGURES_PER_SECTION)) {
    const read = readFigure(f.raw, f.open)
    if (read.ok) continue
    // A block set aside by repairSection says only that: its own text never was a specification.
    const message =
      figureKind(f.raw) === UNREADABLE_FIGURE_TYPE
        ? 'its specification was not one JSON object (a string broken over lines, or an object left unfinished), so it was set aside.'
        : read.message
    warnings.push({ code: 'figure-invalid', message: `A figure can't be drawn: ${message}` })
  }
  // The page draws a section's first figures and no more. The text of the others stays as it was written: the page
  // says a figure belongs there, and this says why it isn't drawn.
  if (drawn.length > FIGURES_PER_SECTION)
    warnings.push({
      code: 'figure-limit',
      message: `The section has ${drawn.length} figures; a section draws its first ${FIGURES_PER_SECTION}, so ${drawn.length - FIGURES_PER_SECTION} of them ${drawn.length - FIGURES_PER_SECTION === 1 ? "isn't" : "aren't"} shown.`,
    })

  // A figure as an instrument: set up before, explained after, with something to move, and saying what the text
  // says. All of it is worth knowing; none of it is a reason to rewrite.
  const said = drawn.length ? saidIn(blocks) : null
  for (const { spec, block } of drawnFigures(blocks)) {
    const place = figurePlace(blocks, block.id)
    if (place.before < FIGURE_SETUP_WORDS)
      warnings.push({ code: 'figure-unprepared', message: `A figure comes after only ${place.before} words: the student doesn't yet know what it shows.` })
    if (place.after < FIGURE_FOLLOW_WORDS)
      warnings.push({ code: 'figure-unexplained', message: 'Nothing after a figure says what the student should have found in it.' })
    if (!figureMoves(spec)) warnings.push({ code: 'figure-still', message: 'A figure gives the student nothing to move: it illustrates, and they cannot try anything.' })
    for (const claim of figureClaims(spec, said!))
      if (claim.verdict === 'contradicts')
        warnings.push({ code: 'figure-text-mismatch', message: `The text says ${claim.what} is ${claim.said}; the figure computes ${claim.computed}.` })
  }

  // What the plan gave the section against what it draws. The plan chooses and the section may still decide that a
  // figure doesn't help, so a planned figure that isn't there is worth knowing and nothing more.
  if (expect.figures) {
    const unplanned = drawnFigures(blocks).map((f) => f.spec.type as string)
    for (const planned of expect.figures) {
      const at = unplanned.indexOf(planned.type)
      if (at >= 0) unplanned.splice(at, 1)
      else warnings.push({ code: 'figure-missing', message: `The plan gives this section a ${planned.type} figure, and it has none that can be drawn.` })
    }
    // A figure of a kind the section may add on its own is its own choice, not a stray one.
    const open = new Set(expect.openFigures ?? [])
    const stray = unplanned.filter((type) => !open.has(type))
    if (stray.length)
      warnings.push({
        code: 'figure-unplanned',
        message: `The section draws ${stray.length === 1 ? 'a figure' : `${stray.length} figures`} the plan didn't give it (${stray.join(', ')}).`,
      })
  }

  for (const concept of expect.concepts) {
    const c = conceptCoverage(blocks, concept)
    if (c.nameShare < 0.6)
      errors.push({ code: 'concept-missing', message: `The section never teaches "${concept.name}", which the plan gives it.` })
    else if (c.places < 2 && !c.named)
      errors.push({ code: 'concept-mentioned', message: `"${concept.name}" is only mentioned in passing, not taught.` })
    else if (c.coreSymbols >= 2 && c.coreShare < 0.5)
      errors.push({ code: 'concept-core-missing', message: `The core of "${concept.name}" (${concept.keyResult}) is never written out.` })
  }
  if (expect.workedExample && !hasWorkedExample(blocks))
    errors.push({ code: 'example-missing', message: 'The plan asks for a worked example with numbers, and there is none.' })
  if (expect.validPages) {
    const bad = citedPages(text).filter((n) => !expect.validPages!.includes(n))
    if (bad.length)
      errors.push({ code: 'citation', message: `It cites ${bad.map((n) => `p. ${n}`).join(', ')}, which the lecture doesn't have: cite only its real pages.` })
  }
  // What the lecture covers is checked above, and an example of Lyceo's own is never a reason to rewrite: its page
  // citations are taken out by repairSection (an example Lyceo made up is on no page), and anything left, or a
  // lecture example the course relies on that the section never comes back to, is only worth knowing.
  const cited = citedPages(text)
  for (const concept of expect.concepts) {
    const pages = concept.lectureExamplePages ?? []
    if (pages.length && !cited.some((n) => pages.includes(n)))
      warnings.push({
        code: 'lecture-example-skipped',
        message: `The course relies on the lecture's own example for "${concept.name}" (${pages.map((n) => `p. ${n}`).join(', ')}), and the section never cites it.`,
      })
  }
  const ownCited = ownExamples(blocks)
    .filter((b) => citedPages(leaves([b]).map((l) => l.text).join('\n')).length)
    .map((b) => `"${b.title ?? 'Lyceo example'}"`)
  if (ownCited.length)
    warnings.push({
      code: 'own-example-cited',
      message:
        ownCited.length === 1
          ? `${ownCited[0]} is Lyceo's own example, yet it still names a page of the lecture.`
          : `${ownCited.join(', ')} are Lyceo's own examples, yet they still name pages of the lecture.`,
    })
  if (expect.kind === 'introduction') checkIntroduction(text, blocks, parts, expect, errors, warnings)

  const paragraphs = prose.filter((p) => p.length > 120)
  if (new Set(paragraphs).size < paragraphs.length) warnings.push({ code: 'repeated', message: 'A paragraph is repeated word for word.' })
  const planned = Math.max(2, expect.minutes) * 200
  if (count > planned * 3)
    warnings.push({ code: 'long', message: `${count} words for a section planned at about ${expect.minutes} minutes: check it isn't repeating itself.` })
  const last = text.trim().split('\n').at(-1)?.trim() ?? ''
  if (last && /[a-z,]$/i.test(last) && !/^[-*\d|:]/.test(last))
    warnings.push({ code: 'ends-mid-sentence', message: 'The last line ends without punctuation.' })
  return { ok: errors.length === 0, errors, warnings, words: count }
}

/**
 * Fixes, without another model call, what can be fixed safely: a section that restates its own title as a heading,
 * headings at the wrong level, a box, a figure or a formula left open at the very end, and a figure block that isn't
 * a JSON object, whose remains would otherwise be shown as lesson text (containFigures). Anything else is for a retry.
 */
export function repairSection(text: string, title: string, opts: { lightCitations?: boolean } = {}): string {
  let out = text.replace(/\r\n?/g, '\n').trim()
  const firstLine = out.split('\n')[0]?.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim().toLowerCase()
  if (firstLine && firstLine === title.trim().toLowerCase()) out = out.split('\n').slice(1).join('\n').trim()
  out = containFigures(out)
  out = out.replace(/^#{1,2}(\s+)/gm, '###$1')
  if (((out.match(/^\s*\$\$\s*$/gm) ?? []).length + (out.match(/^\s*\$\$[^$\n]+$|^[^$\n]+\$\$\s*$/gm) ?? []).length) % 2 === 1) out += '\n$$'
  const blocks = parseSection('repair', out)
  // A figure left open at the very end is closed first: it sits inside whatever boxes are still open.
  if (figures(blocks).some((f) => f.open)) out += '\n:::'
  const open = openBoxes(blocks).length
  if (open) out += '\n' + Array(open).fill(':::').join('\n')
  out = uncitedOwnExamples(out)
  return opts.lightCitations ? lightenCitations(out) : out
}

/** Lyceo's own example boxes, at any depth. */
function ownExamples(blocks: Block[]): Extract<Block, { type: 'box' }>[] {
  return blocks.flatMap((b) =>
    b.type === 'box' ? [...(b.own ? [b] : []), ...ownExamples(b.blocks), ...(b.aside ? ownExamples([b.aside]) : [])] : [],
  )
}

/** A page citation in parentheses: (p. 12), (pp. 3-4), (see p. 7), (p. 2; p. 5). */
const PAREN_CITATION = /[ \t]*\((?:see |cf\. )?pp?\.\s*\d{1,4}(?:\s*[-\u2013]\s*\d{1,4})?(?:\s*[,;]\s*(?:pp?\.\s*)?\d{1,4}(?:\s*[-\u2013]\s*\d{1,4})?)*\)/gi

/**
 * Takes the page citations out of Lyceo's own examples: an example Lyceo made up is on no page of the lecture, so a
 * citation there would credit the lecture with it. The lecture's results the example uses are cited where the section
 * states them. Only citations in parentheses go; a page named in a sentence is left, and reported by checkSection.
 */
export function uncitedOwnExamples(text: string): string {
  const lines = text.split('\n')
  let depth = 0
  let ownAt = -1
  for (let i = 0; i < lines.length; i++) {
    // The same fences parseSection reads: a lower-case kind opens a box, a bare ":::" closes one.
    const fence = /^:{3,}\s*([a-z]+)?\s*(.*)$/.exec(lines[i].trim())
    if (fence) {
      if (fence[1]) {
        depth++
        if (ownAt < 0 && fence[1] === 'example' && OWN_EXAMPLE.test(fence[2].trim())) ownAt = depth
      } else if (depth > 0) {
        if (depth === ownAt) ownAt = -1
        depth--
      }
      continue
    }
    if (ownAt > 0) lines[i] = lines[i].replace(PAREN_CITATION, '')
  }
  return lines.join('\n')
}

/**
 * Takes out a page citation that only repeats the one before it in the same paragraph (lesson v2.4): "(p. 5)" after
 * every sentence credits nothing the first one didn't, and gets in the way of reading. The first citation of a page
 * in each paragraph stays, so everything taken from the lecture can still be traced to its page. Only citations in
 * parentheses go; code, displayed formulas and figure specifications are left as they are.
 */
export function lightenCitations(text: string): string {
  const out: string[] = []
  let code = false
  let math = false
  let figure = false
  let last = ''
  for (const line of text.split('\n')) {
    const t = line.trim()
    if (/^(```|~~~)/.test(t)) {
      code = !code
      last = ''
    } else if (code) {
      // Kept as written.
    } else if (figure) {
      if (/^:{3,}\s*$/.test(t)) figure = false
    } else if (/^:{3,}\s*figure\b/.test(t)) {
      figure = true
      last = ''
    } else if (/^\$\$\s*$/.test(t)) math = !math
    else if (math) {
      // A displayed formula: nothing in it is a citation.
    } else if (!t || /^:{3,}/.test(t) || /^#{1,6}\s/.test(t)) last = ''
    else {
      out.push(
        line.replace(PAREN_CITATION, (cited) => {
          const pages = (cited.match(/\d{1,4}/g) ?? []).join(',')
          if (pages === last) return ''
          last = pages
          return cited
        }),
      )
      continue
    }
    out.push(line)
  }
  return out.join('\n')
}

// ---------- a lesson plan ----------

export type PlannedSection = Pick<OutlineSection, 'id' | 'title' | 'kind'> & { concepts: string[] }
export type PlanConcept = { name: string; dependsOn: string[] }

/**
 * What the introduction must establish, filled in by the planner as separate fields, so that its completeness is a
 * matter of structure (each part present and substantive, its pages real), not of keywords in prose.
 */
export type Orientation = {
  problem: string
  whyItMatters: string
  prerequisites: string[]
  roadmap: string
  outcomes: string[]
  hook: string
  /** The opening example is Lyceo's own, not the lecture's (lesson v2.2; absent before). */
  hookIsOwn?: boolean
  pages: number[]
}

/**
 * Checks that a plan can be taught in order: every concept is taught by a section, and everything a concept builds on
 * is either taught in an earlier section or is prior knowledge (not a later concept of this lecture).
 */
export function checkPlan(plan: {
  concepts: PlanConcept[]
  sections: PlannedSection[]
  /** Lesson v2.1 and later: the orientation the introduction is written from. */
  orientation?: Orientation | null
  validPages?: number[]
}): CheckResult {
  const errors: CheckIssue[] = []
  const warnings: CheckIssue[] = []
  if (plan.orientation !== undefined) {
    const o = plan.orientation
    if (plan.sections[0]?.kind !== 'introduction')
      errors.push({ code: 'intro-first', message: 'The lesson must open with an introduction section.' })
    const substantive = (t: string | undefined) => words(t ?? '').length >= 6
    const missing = !o
      ? ['the whole orientation']
      : [
          !substantive(o.problem) && 'the problem the lecture solves',
          !substantive(o.whyItMatters) && 'why it matters',
          !o.prerequisites.some((x) => words(x).length >= 2) && 'what the student needs to know first',
          !substantive(o.roadmap) && 'how the main concepts connect',
          !o.outcomes.some((x) => words(x).length >= 3) && 'what the student will understand by the end',
        ].filter((x): x is string => !!x)
    if (missing.length) errors.push({ code: 'orientation-incomplete', message: `The plan's orientation is missing ${missing.join(', ')}.` })
    if (o && plan.validPages) {
      const bad = o.pages.filter((n) => !plan.validPages!.includes(n))
      if (bad.length) errors.push({ code: 'citation', message: `The orientation cites pages the lecture doesn't have: ${bad.join(', ')}.` })
      if (!o.pages.length) warnings.push({ code: 'orientation-uncited', message: 'The orientation cites no page of the lecture.' })
    }
  }
  const key = (n: string) => significant(n).join(' ')
  const taughtIn = new Map<string, number>()
  plan.sections.forEach((s, i) => s.concepts.forEach((c) => !taughtIn.has(key(c)) && taughtIn.set(key(c), i)))
  if (!plan.sections.length) errors.push({ code: 'no-sections', message: 'The plan has no sections.' })
  for (const c of plan.concepts) {
    const at = taughtIn.get(key(c.name))
    if (at === undefined) {
      errors.push({ code: 'concept-unassigned', message: `No section teaches "${c.name}".` })
      continue
    }
    for (const d of c.dependsOn) {
      const before = taughtIn.get(key(d))
      if (before !== undefined && before > at)
        errors.push({ code: 'order', message: `"${c.name}" builds on "${d}", which is taught later.` })
    }
  }
  plan.sections.forEach((s) => {
    if (!s.concepts.length && s.kind !== 'summary' && s.kind !== 'practice' && s.kind !== 'introduction')
      warnings.push({ code: 'section-without-concept', message: `"${s.title}" teaches none of the plan's concepts.` })
  })
  return { ok: errors.length === 0, errors, warnings, words: 0 }
}

// ---------- the explanation after a wrong answer ----------

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\$|\\[a-z]+|[{}]/g, ' ')
    .replace(/[^a-z0-9.\-/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** The numbers in a piece of text, as numbers (2/3, 0.67 and 66.7% are kept as written: compared with a tolerance). */
function numbers(text: string): number[] {
  return [...text.matchAll(/-?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?%?/g)].map((m) => {
    const raw = m[0].replace(/\s+/g, '')
    if (raw.includes('/')) {
      const [a, b] = raw.split('/').map(Number)
      return b ? a / b : NaN
    }
    return raw.endsWith('%') ? Number(raw.slice(0, -1)) / 100 : Number(raw)
  })
}

export type ExplanationExpectation = {
  /** The question's correct answer: the letter of a choice, a number, or a model answer. */
  correct: { type: 'choice'; letter: string; text: string } | { type: 'number'; value: number } | { type: 'text'; text: string }
  /** A graded assignment: the explanation must not give the answer away. */
  graded: boolean
}

/** Whether `text` states the correct answer: the number (within 0.5%), the choice, or most of a model answer's words. */
export function statesAnswer(text: string, correct: ExplanationExpectation['correct']): boolean {
  if (correct.type === 'number')
    return numbers(text).some((n) => Math.abs(n - correct.value) <= Math.max(1e-6, Math.abs(correct.value) * 0.005))
  if (correct.type === 'choice')
    return (
      new RegExp(`\\b(?:answer|choice|option)\\s*(?:is\\s*)?\\(?${correct.letter}\\)?(?![a-z])`, 'i').test(text) ||
      (!!correct.text.trim() && norm(text).includes(norm(correct.text)))
    )
  const want = significant(correct.text)
  if (!want.length) return !!norm(correct.text) && norm(text).includes(norm(correct.text))
  const have = new Set(significant(text))
  return want.filter((w) => have.has(w)).length / want.length >= 0.6
}

/**
 * Checks that corrective feedback resolves the question it follows. `answerLine` is the part that goes back to the
 * question (the whole text when there is no such part): it must state the correct answer, or on graded work must not.
 * The answer is looked for there, not everywhere: a "2" in $x^2$ is not the answer 2.
 */
export function checkExplanation(text: string, answerLine: string, expect: ExplanationExpectation): CheckResult {
  const errors: CheckIssue[] = []
  const warnings: CheckIssue[] = []
  const all = `${text}\n${answerLine}`
  const count = words(text).length
  if (count < 25) errors.push({ code: 'empty', message: 'The explanation is too short to teach anything.' })
  const broken = brokenFormula(parseSection('x', all))
  if (broken) errors.push({ code: 'math', message: `KaTeX can't draw $${broken.tex}$: ${broken.error}` })
  const where = answerLine.trim() ? answerLine : all
  const stated = statesAnswer(where, expect.correct)
  if (expect.graded) {
    if (stated) errors.push({ code: 'answer-given', message: 'On graded work the explanation must not give the answer: give the method and a hint only.' })
  } else {
    if (!stated) errors.push({ code: 'answer-missing', message: 'It never goes back to the question to state its correct answer.' })
    if (!answerLine.trim()) warnings.push({ code: 'no-answer-line', message: 'No separate line returning to the original question.' })
  }
  return { ok: errors.length === 0, errors, warnings, words: count }
}

// ---------- an Ask Lyceo answer ----------

/** Checks a quick answer before it is kept: there is one, its formulas draw, and it isn't a lesson in itself. */
export function checkAnswer(text: string): CheckResult {
  const errors: CheckIssue[] = []
  const warnings: CheckIssue[] = []
  const blocks = parseSection('chat', text)
  const count = words(text).length
  if (!text.trim() || count < 3) errors.push({ code: 'empty', message: 'No answer was written.' })
  if (NOT_TEACHING.test(text.trim().slice(0, 200))) errors.push({ code: 'not-teaching', message: 'The answer is a refusal or a placeholder.' })
  const broken = brokenFormula(blocks)
  if (broken) errors.push({ code: 'math', message: `KaTeX can't draw $${broken.tex}$: ${broken.error}` })
  if (openBoxes(blocks).length) errors.push({ code: 'unclosed-box', message: 'A box is never closed.' })
  if (count > 700) warnings.push({ code: 'long', message: `${count} words: longer than a quick answer.` })
  return { ok: errors.length === 0, errors, warnings, words: count }
}
