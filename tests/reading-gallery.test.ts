import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LESSONS } from '../app/dev/reading/lessons'
import { figureDef, readFigure } from '../app/lib/figures/registry'
import { checkAnswer, checkSection, figures, type SectionExpectation } from '../app/lib/lesson-checks'
import { parseSection, type Block, type BoxKind } from '../app/lib/written-lesson'

// The reading gallery (/dev/reading) shows three hand-written lessons in the way lessons look today and in three
// other ways. What is checked here is what keeps that comparison honest and harmless: the lessons are sound (the
// checks a model's section goes through, and the figures' own numbers), the three styles cannot reach a real
// lesson (every rule of their stylesheet is under an attribute only the gallery sets), and the page is one of the
// development galleries, closed in production.

const ROOT = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')

const flat = (blocks: Block[]): Block[] => blocks.flatMap((b) => (b.type === 'box' ? [b, ...flat(b.blocks), ...(b.aside ? flat([b.aside]) : [])] : [b]))
const lessonBlocks = (lesson: (typeof LESSONS)[number]) => lesson.sections.flatMap((s) => flat(parseSection(s.id, s.text)))
const lessonText = (lesson: (typeof LESSONS)[number]) => lesson.sections.map((s) => s.text).join('\n\n')
/** What a section is held to, as the shortest kind there is: these are shorter than a lecture's, and nothing else is let off. */
const asShortest = (s: { id: string; title: string }): SectionExpectation => ({ id: s.id, title: s.title, kind: 'summary', minutes: 3, concepts: [], workedExample: false })

/** Whether a text states a number, to the three or four places a lesson writes it with. */
function states(text: string, value: number) {
  const written = Number.isInteger(value) ? [String(value)] : [...new Set([value.toFixed(4), value.toFixed(3), String(value)])]
  return written.some((n) => new RegExp(`(?<![\\d.])${n.replace(/[-.]/g, '\\$&')}(?!\\d)`).test(text))
}

describe('the lessons of the reading gallery', () => {
  test('are the three the comparison needs: probability, computing and calculus', () => {
    assert.deepEqual(LESSONS.map((l) => l.id), ['probability', 'computing', 'calculus'])
    for (const lesson of LESSONS) {
      const ids = lesson.sections.map((s) => s.id)
      assert.equal(new Set(ids).size, ids.length, `${lesson.id}: section ids are unique`)
      assert.ok(lesson.sections.length >= 4, `${lesson.id}: several sections, so the space between them shows`)
    }
  })

  test('pass the checks a written section goes through before it is kept', () => {
    for (const lesson of LESSONS)
      for (const s of lesson.sections) {
        const result = checkSection(s.text, asShortest(s))
        assert.deepEqual(result.errors, [], `${lesson.id} ${s.id}`)
        assert.deepEqual(result.warnings, [], `${lesson.id} ${s.id}`)
      }
  })

  test('hold every kind of block a lesson can have, so each style is seen on all of them', () => {
    const kinds = new Set<string>()
    const boxes = new Set<BoxKind>()
    for (const lesson of LESSONS)
      for (const b of lessonBlocks(lesson)) {
        kinds.add(b.type)
        if (b.type === 'box') boxes.add(b.kind)
      }
    assert.deepEqual([...kinds].sort(), ['box', 'code', 'figure', 'heading', 'list', 'math', 'paragraph', 'table'])
    assert.deepEqual([...boxes].sort(), ['definition', 'example', 'note', 'practice', 'takeaways', 'theorem'])
    const all = LESSONS.flatMap(lessonBlocks)
    assert.ok(all.some((b) => b.type === 'list' && b.ordered) && all.some((b) => b.type === 'list' && !b.ordered), 'numbered and plain lists')
    assert.ok(all.some((b) => b.type === 'box' && b.kind === 'example' && b.aside), 'an example with its takeaways beside it')
    assert.ok(all.some((b) => b.type === 'box' && b.own), "an example of Lyceo's own, with its label")
    assert.ok(all.some((b) => b.type === 'box' && !b.title), 'a box without a title of its own')
    assert.ok(/\(p\. \d+\)/.test(lessonText(LESSONS[0])), 'page citations')
  })

  test('the probability lesson has a long stretch of explanation, the computing one has code', () => {
    const [probability, computing] = LESSONS
    const longest = Math.max(...probability.sections.map((s) => checkSection(s.text, asShortest(s)).words))
    assert.ok(longest >= 400, `the longest section has ${longest} words of prose`)
    const code = lessonBlocks(computing).filter((b) => b.type === 'code')
    assert.equal(code.length, 1)
    assert.match(code[0].type === 'code' ? code[0].text : '', /^def search\(root, target\):/)
  })

  test('each has one figure, which draws, and the text states the numbers the figure computes', () => {
    const types = []
    for (const lesson of LESSONS) {
      const found = figures(lesson.sections.flatMap((s) => parseSection(s.id, s.text)))
      assert.equal(found.length, 1, `${lesson.id}: one figure`)
      const figure = readFigure(found[0].raw, found[0].open)
      assert.ok(figure.ok, `${lesson.id}: ${figure.ok ? '' : figure.message}`)
      if (!figure.ok) continue
      types.push(figure.spec.type)
      const text = lessonText(lesson)
      for (const fact of figureDef(figure.spec.type)!.facts(figure.spec))
        assert.ok(states(text, fact.value), `${lesson.id}: the text never states the figure's ${fact.name} (${fact.value})`)
    }
    assert.deepEqual(types, ['normal_distribution', 'bst_search', 'gradient_field'])
  })

  test('the calculus lesson opens its figure as a surface, with the level plane', () => {
    const calculus = LESSONS[2]
    const found = figures(calculus.sections.flatMap((s) => parseSection(s.id, s.text)))
    const figure = readFigure(found[0].raw)
    assert.ok(figure.ok && figure.spec.type === 'gradient_field')
    if (!figure.ok || figure.spec.type !== 'gradient_field') return
    const state = figureDef('gradient_field')!.initial(figure.spec) as { surface: boolean; plane: boolean; x: number; y: number }
    assert.deepEqual({ surface: state.surface, plane: state.plane, x: state.x, y: state.y }, { surface: true, plane: true, x: 1.5, y: 1 })
  })

  test('the conversations with Ask Lyceo are sound, and point at passages the lesson really has', () => {
    for (const lesson of LESSONS) {
      assert.ok(lesson.asked.length >= 4 && lesson.asked.length % 2 === 0, `${lesson.id}: questions and answers in turn`)
      lesson.asked.forEach((m, i) => assert.equal(m.role, i % 2 === 0 ? 'student' : 'lyceo'))
      for (const m of lesson.asked) {
        if (m.role === 'lyceo') {
          const result = checkAnswer(m.content)
          assert.deepEqual(result.errors, [], `${lesson.id}: ${m.content.slice(0, 40)}`)
          assert.deepEqual(result.warnings, [], `${lesson.id}: ${m.content.slice(0, 40)}`)
          continue
        }
        if (!m.context?.sectionId) continue
        const section = lesson.sections.find((s) => s.id === m.context!.sectionId)
        assert.ok(section, `${lesson.id}: a question is about section ${m.context.sectionId}, which the lesson doesn't have`)
        if (m.context.quote) assert.ok(section.text.includes(m.context.quote), `${lesson.id}: "${m.context.quote}" is not in that section`)
      }
      // Between them the answers show what an answer can hold: lists, displayed math, a table, code, emphasis.
      const answers = lesson.asked.filter((m) => m.role === 'lyceo').flatMap((m) => flat(parseSection('chat', m.content)))
      assert.ok(answers.some((b) => b.type === 'list'), `${lesson.id}: a list`)
      assert.ok(answers.some((b) => b.type === 'math' || b.type === 'table' || b.type === 'code'), `${lesson.id}: something set apart`)
    }
    const everything = LESSONS.flatMap((l) => l.asked.filter((m) => m.role === 'lyceo').flatMap((m) => flat(parseSection('chat', m.content))))
    for (const type of ['paragraph', 'list', 'math', 'table', 'code'] as const) assert.ok(everything.some((b) => b.type === type), type)
  })
})

/** Every selector of a stylesheet, with at-rules opened up (the selectors inside a @media count; the @media doesn't). */
function selectors(css: string): string[] {
  const found: string[] = []
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  let depth = 0
  let from = 0
  const nested: boolean[] = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '{') {
      const prelude = text.slice(from, i).trim()
      const group = prelude.startsWith('@')
      if (!group && nested.every(Boolean)) {
        // Split on the commas between selectors, not on the ones inside :is(…) or :has(…).
        let level = 0
        let start = 0
        for (let k = 0; k <= prelude.length; k++) {
          const p = prelude[k]
          if (p === '(') level++
          else if (p === ')') level--
          else if ((p === ',' && level === 0) || k === prelude.length) {
            found.push(prelude.slice(start, k).trim())
            start = k + 1
          }
        }
      }
      nested.push(group)
      depth++
      from = i + 1
    } else if (c === '}') {
      nested.pop()
      depth--
      from = i + 1
    } else if (c === ';') from = i + 1
  }
  assert.equal(depth, 0, 'the stylesheet closes every block it opens')
  return found
}

describe('the three reading styles', () => {
  const css = read('app/dev/reading/variants.css')

  test('cannot reach a real lesson: every rule is under the attribute only the gallery sets', () => {
    const all = selectors(css)
    assert.ok(all.length > 120, `${all.length} selectors read`)
    const loose = all.filter((s) => !/^html\[data-reading(?:='[abc]')?\]/.test(s))
    assert.deepEqual(loose, [])
    assert.ok(!/@import|@font-face|:root\b/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'nothing global: no imports, no fonts, no root variables')
  })

  test('are three, each with the whole set of values', () => {
    const named = ['--rd-page', '--rd-ink', '--rd-head', '--rd-h1', '--rd-h2', '--rd-h3', '--rd-body', '--rd-leading', '--rd-measure', '--rd-gap', '--rd-section']
    for (const style of ['a', 'b', 'c']) {
      const block = css.match(new RegExp(`html\\[data-reading='${style}'\\] \\{([^}]*)\\}`))?.[1] ?? ''
      for (const name of named) assert.ok(block.includes(`${name}:`), `style ${style} sets ${name}`)
    }
  })

  test('stay inside the sizes the brief gave, and never use the handwriting face', () => {
    const px = (style: string, name: string) => Number(css.match(new RegExp(`html\\[data-reading='${style}'\\] \\{[^}]*${name}: ([\\d.]+)px`))?.[1])
    const leading = (style: string) => Number(css.match(new RegExp(`html\\[data-reading='${style}'\\] \\{[^}]*--rd-leading: ([\\d.]+)`))?.[1])
    for (const style of ['a', 'b', 'c']) {
      assert.ok(px(style, '--rd-h1') >= 32 && px(style, '--rd-h1') <= 40, `${style}: title ${px(style, '--rd-h1')}px`)
      assert.ok(px(style, '--rd-h2') >= 24 && px(style, '--rd-h2') <= 28, `${style}: headings ${px(style, '--rd-h2')}px`)
      assert.ok(px(style, '--rd-h3') >= 19 && px(style, '--rd-h3') <= 22, `${style}: subheadings ${px(style, '--rd-h3')}px`)
      assert.ok(px(style, '--rd-body') >= 16 && px(style, '--rd-body') <= 17, `${style}: body ${px(style, '--rd-body')}px`)
      assert.ok(leading(style) >= 1.65 && leading(style) <= 1.8, `${style}: leading ${leading(style)}`)
      assert.ok(px(style, '--rd-h1') > px(style, '--rd-h2') && px(style, '--rd-h2') > px(style, '--rd-h3') && px(style, '--rd-h3') > px(style, '--rd-body'))
    }
    assert.ok(!/font-chalk|Caveat|cursive/i.test(css))
    // KaTeX keeps drawing the math: the styles size it and never replace its letters or change their case.
    const code = css.replace(/\/\*[\s\S]*?\*\//g, '')
    assert.ok(!/\.katex[^{]*\{[^}]*(?:font-family|text-transform|letter-spacing|font-variant)/.test(code))
  })
})

describe('the development galleries', () => {
  test('are all decided when the page is asked for, and closed in production', () => {
    const pages = readdirSync(join(ROOT, 'app/dev'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => `app/dev/${d.name}/page.tsx`)
    assert.deepEqual(pages.sort(), ['app/dev/figures/page.tsx', 'app/dev/reading/page.tsx'])
    for (const path of pages) {
      const source = read(path)
      assert.match(source, /await connection\(\)\s+if \(!devGalleryOpen\(\)\) notFound\(\)/, path)
      assert.match(source, /robots: \{ index: false, follow: false \}/, path)
    }
  })

  test('the reading gallery asks no model and saves nothing', () => {
    const source = read('app/dev/reading/Gallery.tsx') + read('app/dev/reading/lessons.ts') + read('app/dev/reading/page.tsx')
    assert.ok(!/\bfetch\(|postJSON|putJSON|deleteJSON|getJSON|\/api\//.test(source), 'no request of its own')
    assert.ok(!/localStorage/.test(source), 'nothing kept beyond the tab')
    // Ask Lyceo's own panel is shown, with sending and clearing stopped before the panel hears of them.
    assert.match(source, /onSubmitCapture=\{stop\}/)
    assert.match(source, /lectureId=\{0\}/)
  })
})
