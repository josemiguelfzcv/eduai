import katex from 'katex'
import { INLINE_MATH } from './lesson-render'
import { parseSection, type Block, type OutlineSection, type SectionKind } from './written-lesson'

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

/** A concept the plan gives a section to teach: its name and the definition or result at its core (LaTeX in $...$). */
export type PlannedConcept = { name: string; keyResult?: string | null }

export type SectionExpectation = Pick<OutlineSection, 'id' | 'title' | 'kind' | 'minutes'> & {
  concepts: PlannedConcept[]
  workedExample: boolean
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
  foundations: 180,
  concept: 220,
  derivation: 180,
  example: 150,
  practice: 100,
  summary: 80,
}

const NOT_TEACHING =
  /^(?:i(?:'|’)m sorry|i cannot|i can(?:'|’)t|as an ai|sorry,)|\b(?:lorem ipsum|todo:|\[(?:content|insert)[^\]]*\]|\(not written\)|section content goes here)\b/i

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
 * headings at the wrong level, a box or a formula left open at the very end. Anything else is for a retry.
 */
export function repairSection(text: string, title: string): string {
  let out = text.replace(/\r\n?/g, '\n').trim()
  const firstLine = out.split('\n')[0]?.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim().toLowerCase()
  if (firstLine && firstLine === title.trim().toLowerCase()) out = out.split('\n').slice(1).join('\n').trim()
  out = out.replace(/^#{1,2}(\s+)/gm, '###$1')
  if (((out.match(/^\s*\$\$\s*$/gm) ?? []).length + (out.match(/^\s*\$\$[^$\n]+$|^[^$\n]+\$\$\s*$/gm) ?? []).length) % 2 === 1) out += '\n$$'
  const open = openBoxes(parseSection('repair', out)).length
  if (open) out += '\n' + Array(open).fill(':::').join('\n')
  return out
}

// ---------- a lesson plan ----------

export type PlannedSection = Pick<OutlineSection, 'id' | 'title' | 'kind'> & { concepts: string[] }
export type PlanConcept = { name: string; dependsOn: string[] }

/**
 * Checks that a plan can be taught in order: every concept is taught by a section, and everything a concept builds on
 * is either taught in an earlier section or is prior knowledge (not a later concept of this lecture).
 */
export function checkPlan(plan: { concepts: PlanConcept[]; sections: PlannedSection[] }): CheckResult {
  const errors: CheckIssue[] = []
  const warnings: CheckIssue[] = []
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
    if (!s.concepts.length && s.kind !== 'summary' && s.kind !== 'practice')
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
