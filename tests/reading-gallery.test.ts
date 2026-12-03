import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EARLIER } from '../app/dev/reading/earlier'
import { LESSONS } from '../app/dev/reading/lessons'
import { figureDef, readFigure } from '../app/lib/figures/registry'
import { checkAnswer, checkSection, figures, type SectionExpectation } from '../app/lib/lesson-checks'
import { parseSection, type Block, type BoxKind } from '../app/lib/written-lesson'

// The Learning Workspace is how a lecture's lesson reads, and /dev/reading shows it with three lessons written by
// hand. What is checked here: those lessons are sound (the checks a model's section goes through, and the figures'
// own numbers); the workspace's stylesheet reaches a lesson and nothing else (every rule is under one of its own
// classes, so My Academy keeps its look); the lecture's page and the preview are made of the same parts; and the
// preview is one of the development pages, closed in production.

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

describe("the lessons of the workspace's preview", () => {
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

describe("the Learning Workspace's stylesheet", () => {
  const css = read('app/components/learn/workspace.css')
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '')
  /** The value a rule gives a property: `value('.lw-title', 'font-size')`. */
  const value = (selector: string, property: string) =>
    new RegExp(`(?:^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[^}]*?[\\s;{]${property}:\\s*([^;]+);`).exec(code)?.[1]

  test('reaches a lesson and nothing else: every rule starts at one of its own classes', () => {
    const all = selectors(css)
    assert.ok(all.length > 90, `${all.length} selectors read`)
    // The leftmost part of a selector, up to its first combinator: that is what decides where a rule can apply.
    const first = (selector: string) => {
      let level = 0
      for (let i = 0; i < selector.length; i++) {
        const c = selector[i]
        if (c === '(' || c === '[') level++
        else if (c === ')' || c === ']') level--
        else if (level === 0 && /[\s>+~]/.test(c)) return selector.slice(0, i)
      }
      return selector
    }
    const loose = all.filter((s) => !/\.lw(?:-[a-z0-9-]+)?(?![\w-])/.test(first(s)))
    assert.deepEqual(loose, [])
    assert.ok(!/@import|@font-face/.test(code), 'nothing global: no imports, no fonts')
    assert.deepEqual(all.filter((s) => /(?:^|[\s>+~,(])(?:html|body|:root|\*)(?![\w-])/.test(first(s))), [], 'no rule on the document itself')
  })

  test('is the only stylesheet of its kind, and My Academy never asks for it', () => {
    // The classes exist in this one file; the pages that use them are a lesson's own (and the two development pages).
    const users = ['app/components/learn/LessonDocument.tsx', 'app/components/learn/LessonParts.tsx']
    for (const path of users) assert.match(read(path), /^import '\.\/workspace\.css'$/m, path)
    for (const path of ['app/layout.tsx', 'app/dashboard/page.tsx', 'app/components/shell/Shell.tsx', 'app/components/shell/Sidebar.tsx', 'app/components/shell/TopBar.tsx'])
      assert.ok(!/workspace\.css|\blw-[a-z]/.test(read(path)), `${path} has nothing of the workspace's`)
    // The classic tokens and the page's own ivory are where they were.
    const globals = read('app/globals.css')
    for (const token of ['--color-ivory:', '--color-parchment:', '--color-grove:', '--color-gold:', '--font-display:']) assert.ok(globals.includes(token), token)
    assert.match(read('app/components/shell/Shell.tsx'), /tone === 'workspace' \? 'bg-ws-page' : 'bg-\[#f8f1e6\]'/)
  })

  test('the workspace tone is asked for by a lesson, never by a page of My Academy', () => {
    const asks = (path: string) => /^\s+useWorkspaceTone\(\)$/m.test(read(path))
    assert.ok(asks('app/components/learn/LectureWorkspace.tsx'))
    assert.ok(asks('app/dev/reading/Gallery.tsx') && asks('app/dev/figures/Gallery.tsx'))
    const pages = readdirSync(join(ROOT, 'app'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx$/.test(f) && !f.startsWith('dev/'))
    const others = pages.filter((f) => f !== 'components/learn/LectureWorkspace.tsx' && asks(`app/${f}`))
    assert.deepEqual(others, [])
  })

  test('sets the sizes that were approved: a sans page at 34, 24, 19 and 16 px, in lines of about 80 characters', () => {
    assert.equal(value('.lw-title', 'font-size'), '34px')
    assert.equal(value('.lw-h2', 'font-size'), '24px')
    assert.equal(value('.lw-h3', 'font-size'), '19px')
    assert.equal(value('.lw :is(.lw-p, .lw-list)', 'font-size'), '16px')
    assert.equal(value('.lw :is(.lw-p, .lw-list)', 'line-height'), '1.7')
    assert.equal(value('.lw :is(.lw-p, .lw-list)', 'font-family'), 'var(--font-sans)')
    assert.equal(value('.lw-sections > * + *', 'margin-top'), '64px')
    // 600 px of 16 px Inter is about 81 characters: the measure is a line's length, whatever the page's width.
    assert.equal(value('.lw', '--lw-measure'), '600px')
    const wide = Number(/--lw-wide:\s*(\d+)px/.exec(code)?.[1])
    assert.ok(wide >= 900 && wide <= 1040, `figures, tables, code and long formulas may use up to ${wide} px`)
    assert.ok(!/font-chalk|Caveat|cursive|font-display/i.test(code), 'no handwriting, no serif')
  })

  test('gives what is not prose more room than prose, without rewrapping a paragraph', () => {
    // Text blocks are held to the measure; code, tables and boxes may grow past it; figures and formulas use the column.
    assert.match(code, /\.lw-flow > :is\(\.lw-p, \.lw-list, \.lw-h3\) \{\s*max-width: var\(--lw-measure\);\s*margin-inline: auto;/)
    assert.match(code, /\.lw-flow > \.lw-code,\s*\.lw-flow > \.lw-table \{\s*width: max-content;\s*min-width: min\(100%, var\(--lw-measure\)\);\s*max-width: 100%;/)
    assert.match(code, /@supports \(contain: inline-size\) \{\s*\.lw-flow > \.lw-box \{\s*width: max-content;/)
    assert.ok(!/\.lw-flow > \.lw-(?:figure|math)[^{]*\{[^}]*max-width: var\(--lw-measure\)/.test(code), 'a figure and a formula are not held to the measure')
  })

  test('leaves the math to KaTeX and stops easing for whoever asked for less motion', () => {
    assert.ok(!/\.katex[^{]*\{[^}]*(?:font-family|text-transform|letter-spacing|font-variant)/.test(code))
    const eased = [...code.matchAll(/(?:^|\})\s*([^{}@]+)\{[^}]*\btransition:(?!\s*none)/g)].map((m) => m[1].trim())
    const stopped = /@media \(prefers-reduced-motion: reduce\) \{([^}]*)\{\s*transition: none;/.exec(code)?.[1] ?? ''
    for (const selector of eased) assert.ok(stopped.includes(selector), `${selector} eases, and must stop under reduced motion`)
    assert.ok(eased.length >= 2)
    assert.ok(!/animation:/.test(code), 'nothing moves on its own')
  })
})

describe("the lecture's page and its preview", () => {
  test('the preview shows lessons in the formats they were stored in before, beside the three in today\'s', () => {
    const preview = read('app/dev/reading/Gallery.tsx')
    assert.match(preview, /const ALL = \[\.\.\.LESSONS, \.\.\.EARLIER\]/)
    assert.match(preview, /aria-label="Lessons as they were stored before"/)
    // They are told apart from today's lessons by their ids, so a choice kept in the tab can't land on the wrong one.
    assert.ok(EARLIER.every((l) => l.id.startsWith('earlier-')) && LESSONS.every((l) => !l.id.startsWith('earlier-')))
    assert.equal(new Set([...LESSONS, ...EARLIER].map((l) => l.id)).size, LESSONS.length + EARLIER.length)
  })

  test('are put together from the same parts', () => {
    const page = read('app/components/learn/LessonView.tsx')
    const preview = read('app/dev/reading/Gallery.tsx')
    for (const part of ['LessonSheet', 'LessonHeader', 'LessonProgress', 'LessonSections', 'LessonSection', 'LessonLine'])
      for (const [name, source] of [['the page', page], ['the preview', preview]] as const) assert.ok(new RegExp(`<${part}[\\s>]`).test(source), `${name} uses ${part}`)
    for (const source of [page, preview]) assert.match(source, /<SectionBody sectionId=\{s\.id\}/)
    assert.ok(!/variants\.css|data-reading|\brd-[a-z]/.test(preview + read('app/components/learn/LessonParts.tsx')), 'no style of its own: what it shows is the page')
  })
})

describe('the development galleries', () => {
  test('are all decided when the page is asked for, and closed in production', () => {
    // Every page under app/dev, at any depth: a gallery inside another is held to the same.
    const pages = readdirSync(join(ROOT, 'app/dev'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /(^|\/)page\.tsx$/.test(f))
      .map((f) => `app/dev/${f}`)
    assert.deepEqual(pages.sort(), [
      'app/dev/figures/page.tsx',
      'app/dev/identity/archetype/families/[family]/[archetype]/page.tsx',
      'app/dev/identity/archetype/families/[family]/page.tsx',
      'app/dev/identity/archetype/families/page.tsx',
      'app/dev/identity/archetype/page.tsx',
      'app/dev/identity/insights/page.tsx',
      'app/dev/identity/page.tsx',
      'app/dev/identity/performance/page.tsx',
      'app/dev/reading/page.tsx',
      'app/dev/tree/cinematic/page.tsx',
      'app/dev/tree/page.tsx',
    ])
    for (const path of pages) {
      const source = read(path)
      assert.match(source, /await connection\(\)\s+if \(!devGalleryOpen\(\)\) notFound\(\)/, path)
      assert.match(source, /robots: \{ index: false, follow: false \}/, path)
    }
  })

  test('the preview asks no model and saves nothing', () => {
    const source = read('app/dev/reading/Gallery.tsx') + read('app/dev/reading/lessons.ts') + read('app/dev/reading/earlier.ts') + read('app/dev/reading/page.tsx')
    assert.ok(!/\bfetch\(|postJSON|putJSON|deleteJSON|getJSON|\/api\//.test(source), 'no request of its own')
    assert.ok(!/localStorage/.test(source), 'nothing kept beyond the tab')
    // Ask Lyceo's own panel is shown, with sending and clearing stopped before the panel hears of them.
    assert.match(source, /onSubmitCapture=\{stop\}/)
    assert.match(source, /lectureId=\{0\}/)
  })
})
