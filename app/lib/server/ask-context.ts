import 'server-only'
import type { SkillStateName } from '../mastery'
import type { PageText } from '../skill-map'
import { figureTitle } from '../figures/block'
import { parseSection, type Block, type OutlineSection } from '../written-lesson'
import { digestOf, type LessonPlan } from './prompts-v2'
import { sectionPages } from './prompts'

// What Ask Lyceo (v2) is given to answer a question beside the lesson: the passage the student selected and the
// teaching around it, the definitions and notation it relies on, what earlier sections taught, the conversation so far
// (bounded), the section's common mistakes and what the student's answers show about its skills. Not the whole
// lecture: the section's own pages, and a page the question names.

export type AskTurn = { role: 'student' | 'lyceo'; content: string; context?: { quote?: string } | null }

export type AskContextInput = {
  lectureTitle: string
  outline: OutlineSection[]
  /** The sections that passed their checks, by id. */
  sections: Record<string, string>
  plan: LessonPlan | null
  sectionId: string | undefined
  quote: string | null
  question: string
  history: AskTurn[]
  skills: { id: number; name: string; state: SkillStateName; reason: string }[]
  pages: PageText[]
}

export type AskContext = {
  background: string
  history: { role: 'user' | 'assistant'; content: string }[]
  /** Skills of the section the student's answers show they haven't got yet. */
  struggling: string[]
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

function blockText(b: Block): string {
  switch (b.type) {
    case 'paragraph':
    case 'heading':
      return b.text
    case 'math':
      return `$$${b.tex}$$`
    case 'list':
      return b.items.map((x, i) => (b.ordered ? `${b.start + i}. ${x}` : `- ${x}`)).join('\n')
    case 'table':
      return [b.header, ...b.rows].map((r) => `| ${r.join(' | ')} |`).join('\n')
    case 'code':
      return b.text
    case 'figure': {
      // Named only, for now: what the figure shows, as it stands on the student's screen, is added with its state.
      const title = figureTitle(b.raw)
      return title ? `[figure: ${title}]` : '[figure]'
    }
    case 'box':
      return `[${b.kind}${b.own ? ' (Lyceo\'s own, not the lecture\'s)' : b.theirs ? ' (the lecture\'s own)' : ''}${b.title ? `: ${b.title}` : ''}]\n${b.blocks.map(blockText).join('\n')}`
  }
}

/** The passage's place in the section: the block that contains it, the one before and the two after. */
export function aroundQuote(sectionId: string, text: string, quote: string, limit = 3500): string | null {
  const blocks = parseSection(sectionId, text)
  const want = squash(quote).slice(0, 160)
  if (!want) return null
  const at = blocks.findIndex((b) => squash(blockText(b)).includes(want.slice(0, Math.min(want.length, 80))))
  if (at < 0) return null
  const out = blocks.slice(Math.max(0, at - 1), at + 3).map(blockText).join('\n\n')
  return out.slice(0, limit)
}

/** The notation entries whose symbol appears in the text (as LaTeX or as the bare letters). */
export function notationFor(plan: LessonPlan | null, text: string, max = 12) {
  if (!plan) return []
  const bare = (s: string) => s.replace(/[\\${}\s]/g, '')
  const hay = bare(text)
  return plan.notation.filter((n) => bare(n.symbol).length > 0 && hay.includes(bare(n.symbol))).slice(0, max)
}

/** The most recent turns that fit in `limit` characters, oldest first. A turn about a passage carries the passage. */
export function boundedHistory(turns: AskTurn[], limit = 6000, maxTurns = 12) {
  const out: AskContext['history'] = []
  let used = 0
  for (const t of [...turns].reverse().slice(0, maxTurns)) {
    const content =
      t.role === 'student' && t.context?.quote ? `About this passage: "${t.context.quote}"\n\n${t.content}` : t.content
    if (used + content.length > limit && out.length) break
    used += content.length
    out.unshift({ role: t.role === 'student' ? 'user' : 'assistant', content: content.slice(0, limit) })
  }
  // A conversation sent to a model starts with the student.
  while (out[0]?.role === 'assistant') out.shift()
  return out
}

export function buildAskContext(i: AskContextInput): AskContext {
  const index = Math.max(0, i.outline.findIndex((s) => s.id === i.sectionId))
  const section = i.outline[index]
  const text = section ? i.sections[section.id] : undefined
  const around = text && i.quote ? aroundQuote(section.id, text, i.quote) : null
  const reading = around ?? text?.slice(0, 9000) ?? null
  const concepts = (i.plan?.concepts ?? []).filter((c) => section?.concepts?.includes(c.name))
  const notation = notationFor(i.plan, `${i.quote ?? ''} ${i.question} ${reading ?? ''}`)
  const earlier = i.outline
    .slice(0, index)
    .filter((s) => i.sections[s.id])
    .map((s) => digestOf(s.id, s.title, i.sections[s.id]))
  const mine = i.skills.filter((s) => !section || section.skillIds.includes(s.id))
  const struggling = mine.filter((s) => s.state === 'needs_practice').map((s) => s.name)
  const named = [...i.question.matchAll(/\b(?:p\.|pp?\.|page)\s*(\d{1,4})\b/gi)].map((m) => Number(m[1]))
  const pageList = [...new Set([...(section?.pages ?? []), ...named])]
  const parts = [
    `Lecture: ${i.lectureTitle}`,
    `The lesson's sections: ${i.outline.map((s, n) => `${n + 1}. ${s.title}`).join(' | ')}`,
    section ? `The student is reading section ${index + 1}, "${section.title}": ${section.goal}` : '',
    around
      ? `The passage they selected, with the teaching around it in that section:\n${around}`
      : reading
        ? `That section's text:\n${reading}`
        : 'That section has not been written yet.',
    concepts.length
      ? `What this section teaches, and the mistakes students make with it:\n${concepts.map((c) => `- ${c.name}: ${c.keyResult ?? ''} Mistakes: ${c.mistakes.join(' ') || 'none listed'}`).join('\n')}`
      : '',
    notation.length ? `Notation used here:\n${notation.map((n) => `- ${n.symbol}: ${n.meaning}`).join('\n')}` : '',
    earlier.length ? `What earlier sections taught:\n${earlier.join('\n')}` : '',
    mine.length
      ? `What the student's answers show about this section's skills:\n${mine.map((s) => `- ${s.name}: ${s.reason}`).join('\n')}`
      : '',
    `The lecture's pages for this section (they set what is right for the course and its notation, not the only way to explain it):\n${sectionPages(i.pages, pageList, 10_000)}`,
  ].filter(Boolean)
  return { background: parts.join('\n\n'), history: boundedHistory(i.history), struggling }
}
