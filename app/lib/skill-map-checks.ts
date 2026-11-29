import { findQuote, MAX_IDEAS, normalizeText, verifyIdeas, type PageText, type ProposedIdea } from './skill-map'

// Deterministic checks of a proposed skill map, before it is accepted: what a model can get wrong in a way the text
// itself can show. A map that fails them is asked for again, a bounded number of times (learning.ts). Whatever is
// accepted still goes through verifyIdeas, which keeps only real pages, marks every idea whose quote isn't on the
// material as inferred (for the student to confirm), joins existing skills and merges duplicates, so nothing
// unverified is ever shown as taken from the material.
//
// What these checks can't see, and nothing deterministic can: whether an idea is named and scoped well, whether its
// objective is the right one, whether an inferred idea is really implied by the material, whether two differently
// named ideas are the same, whether a page left unmapped holds an examinable idea or only an example, and how
// important each idea is. Coverage is measured, not judged: pages with substantial text that no idea cites are
// reported, and the model is asked to map them or leave them if they teach nothing new.

export type MapIssue = { code: string; message: string }

export type MapCheck = {
  ok: boolean
  errors: MapIssue[]
  warnings: MapIssue[]
  /** Ideas that would survive verifyIdeas. */
  kept: number
  /** Pages with substantial text that no idea cites (or neighbours). */
  uncovered: number[]
}

const WORDS_FOR_CONTENT = 60
const NOT_CONTENT = /^(references|bibliography|sources|works cited|acknowledg|thank you|questions\??$|any questions|agenda|outline|contents|table of contents)/i

/** Pages that carry teaching: enough words, and not a references, thanks or agenda page. */
export function substantivePages(pages: PageText[]) {
  return pages
    .filter((p) => {
      const text = normalizeText(p.text)
      return text.split(' ').filter((w) => /[a-z]/.test(w)).length >= WORDS_FOR_CONTENT && !NOT_CONTENT.test(text.slice(0, 60))
    })
    .map((p) => p.n)
}

/** "3-5, 9" from [3, 4, 5, 9]. */
export const pageRanges = (ns: number[]) =>
  [...ns]
    .sort((a, b) => a - b)
    .reduce<[number, number][]>((out, n) => {
      const last = out.at(-1)
      if (last && n === last[1] + 1) last[1] = n
      else out.push([n, n])
      return out
    }, [])
    .map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`))
    .join(', ')

export function checkSkillMap(proposed: ProposedIdea[], pages: PageText[], existing: { id: number; name: string }[]): MapCheck {
  const errors: MapIssue[] = []
  const warnings: MapIssue[] = []
  const valid = new Set(pages.map((p) => p.n))
  const existingIds = new Set(existing.map((e) => e.id))
  const kept = verifyIdeas(proposed, pages, existing).length

  if (!proposed.length || !kept) errors.push({ code: 'no-ideas', message: 'The map has no ideas the student can be quizzed on.' })
  if (proposed.length > MAX_IDEAS)
    errors.push({
      code: 'too-many',
      message: `The map has ${proposed.length} ideas; at most ${MAX_IDEAS} are kept, so the rest would be lost. Merge closely related ideas so that every examinable idea fits in ${MAX_IDEAS}.`,
    })

  const fabricatedPages = new Set<number>()
  const unfound: string[] = []
  const unknownIds: number[] = []
  const covered = new Set<number>()
  const names = new Map<string, number>()
  proposed.forEach((idea) => {
    const name = String(idea.name ?? '').trim() || '(unnamed)'
    const cited = (idea.pages ?? []).map(Number)
    cited.filter((n) => !valid.has(n)).forEach((n) => fabricatedPages.add(n))
    const quote = String(idea.quote ?? '').trim()
    const found = quote ? findQuote(quote, pages) : []
    if (quote && !found.length) unfound.push(`"${name}": "${quote.slice(0, 90)}${quote.length > 90 ? '…' : ''}"`)
    else if (found.length && !found.some((n) => cited.includes(n)))
      warnings.push({ code: 'quote-elsewhere', message: `The quote for "${name}" is on page ${found.join(', ')}, not on the pages it cites.` })
    const located = [...cited.filter((n) => valid.has(n)), ...found]
    if (!located.length)
      errors.push({ code: 'no-pages', message: `"${name}" cites no page of the material: give the pages where it is taught.` })
    located.forEach((n) => [n - 1, n, n + 1].forEach((m) => covered.add(m)))
    if (String(idea.objective ?? '').trim().split(/\s+/).filter(Boolean).length < 3)
      errors.push({ code: 'no-objective', message: `"${name}" has no learning objective: one sentence, starting with a verb.` })
    if (idea.sameAsExistingId !== null && idea.sameAsExistingId !== undefined && !existingIds.has(Number(idea.sameAsExistingId)))
      unknownIds.push(Number(idea.sameAsExistingId))
    if (!(idea.facets ?? []).length) warnings.push({ code: 'no-facets', message: `"${name}" has no facets; it will count as conceptual.` })
    const key = normalizeText(name)
    names.set(key, (names.get(key) ?? 0) + 1)
  })
  if (fabricatedPages.size)
    errors.push({ code: 'fabricated-page', message: `It cites pages the material doesn't have: ${[...fabricatedPages].sort((a, b) => a - b).join(', ')}.` })
  if (unfound.length)
    errors.push({
      code: 'fabricated-quote',
      message: `These quotes aren't on any page of the material; copy the words exactly, or leave the quote empty if no sentence states the idea: ${unfound.join('; ')}.`,
    })
  if (unknownIds.length)
    errors.push({ code: 'unknown-skill', message: `It joins ideas to course skills that don't exist (ids ${unknownIds.join(', ')}): use only the ids listed, or null.` })
  for (const [key, n] of names) if (n > 1) warnings.push({ code: 'duplicate', message: `"${key}" appears ${n} times; it will be merged.` })
  const inferred = proposed.filter((p) => !String(p.quote ?? '').trim()).length
  if (proposed.length && inferred / proposed.length > 0.5)
    warnings.push({ code: 'mostly-inferred', message: `${inferred} of ${proposed.length} ideas have no quote; the student confirms each of them.` })

  const content = substantivePages(pages)
  const uncovered = content.filter((n) => !covered.has(n))
  if (content.length >= 8 && kept > 0 && kept < 3)
    errors.push({ code: 'too-few', message: `${kept} ideas for ${content.length} pages of teaching: map every idea the material teaches.` })
  if (uncovered.length >= 3 && uncovered.length / Math.max(1, content.length) >= 0.35)
    errors.push({
      code: 'uncovered',
      message: `Pages ${pageRanges(uncovered)} have substantial text but no idea cites them. Map the ideas they teach; if they only hold examples, logistics or references, leave them out.`,
    })
  else if (uncovered.length >= 2) warnings.push({ code: 'uncovered', message: `Pages ${pageRanges(uncovered)} aren't cited by any idea.` })

  return { ok: errors.length === 0, errors, warnings, kept, uncovered }
}
