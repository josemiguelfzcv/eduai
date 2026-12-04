import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderInline } from '../app/lib/lesson-render'

// A heading in capitals must never capitalise the mathematics inside it: \sigma drawn as \Sigma, or x as X, is a
// different formula. Lesson boxes set their titles in spaced capitals (LessonDocument), and those titles carry math,
// so KaTeX's root resets both properties for everything it draws. These tests fail if that rule goes, if it is
// narrowed to one place, or if a title's math stops being drawn by KaTeX (where the rule applies).

const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8')

/** The declarations of every rule whose whole selector is `selector`, comments removed. */
function rulesFor(selector: string) {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: Record<string, string>[] = []
  for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].trim() !== selector) continue
    out.push(Object.fromEntries(m[2].split(';').map((d) => d.split(':').map((x) => x.trim())).filter((d) => d.length === 2)))
  }
  return out
}

describe('math inside a heading keeps its letters', () => {
  test('KaTeX never takes capitals or letter-spacing from the text around it', () => {
    const rules = rulesFor('.katex')
    assert.equal(rules.length, 1, 'one rule for every formula, wherever it is drawn')
    assert.equal(rules[0]['text-transform'], 'none')
    assert.equal(rules[0]['letter-spacing'], 'normal')
  })

  test('the rule is not inside a cascade layer, where a later layer could not be told apart from it', () => {
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const at = plain.search(/(^|\n)\.katex\s*\{/)
    assert.ok(at >= 0)
    const before = plain.slice(0, at)
    assert.equal((before.match(/\{/g) ?? []).length, (before.match(/\}/g) ?? []).length, 'at the top level of the stylesheet')
  })

  test('a box title is drawn through KaTeX, letter for letter as written', () => {
    const html = renderInline('Why $\\sigma$ matters when $x$ is far from $\\mu$')
    assert.equal((html.match(/class="katex"/g) ?? []).length, 3, 'each formula under the root the rule names')
    assert.match(html, /σ/)
    assert.match(html, /μ/)
    assert.doesNotMatch(html, /Σ/, 'the markup itself never holds the capital')
  })
})
