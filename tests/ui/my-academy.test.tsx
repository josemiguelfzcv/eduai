import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { courseCover, resumeArt } from '../../app/components/academy/MyAcademyBoard'
import { CourseGlyph, courseSubject, SUBJECT_COLORS } from '../../app/components/shell/glyph'

// My Academy: each course's emblem and cover by its subject, the lecture to pick up over a picture, and a board that
// shows the open account and scrolls evenly.

const root = join(import.meta.dirname, '../..')
const readSource = (path: string) => readFileSync(join(root, path), 'utf8')
const course = (code: string | null, name: string) => ({ code, name })

describe('a course’s subject', () => {
  test('is read from its code first, and from its name where the code says nothing', () => {
    assert.equal(courseSubject(course('HIST 214', 'Revolutions in the Atlantic World')), 'history')
    assert.equal(courseSubject(course('PHYS 141', 'Mechanics and Motion')), 'physics')
    assert.equal(courseSubject(course('MATH 241', 'Probability and Inference')), 'math')
    assert.equal(courseSubject(course('ARTH 206', 'Looking at Renaissance Art')), 'art')
    assert.equal(courseSubject(course('CSCI 136', 'Data Structures and Algorithms')), 'computing')
    // The code decides, whatever the name goes on to mention.
    assert.equal(courseSubject(course('HIST 110', 'A History of Mathematics')), 'history')
    assert.equal(courseSubject(course('CSCI 237', 'Computer Organization and the Art of Machines')), 'computing')
    // No code, or a code that names no subject: the name is read.
    assert.equal(courseSubject(course(null, 'Introduction to Painting')), 'art')
    assert.equal(courseSubject(course('X 12', 'Thermodynamics')), 'physics')
    assert.equal(courseSubject(course(null, 'Seminar')), 'other')
  })

  test('gives the emblem its colour: filled where it stands alone, a wash of it beside a step of the plan', () => {
    const filled = renderToStaticMarkup(<CourseGlyph course={course('PHYS 141', 'Mechanics and Motion')} size={34} tone="subject" />)
    assert.match(filled, /style="width:34px;height:34px;color:#fffaf1;background-color:#285978"/)
    const wash = renderToStaticMarkup(<CourseGlyph course={course('ARTH 206', 'Looking at Renaissance Art')} size={30} tone="tint" />)
    assert.match(wash, /style="width:30px;height:30px;color:#743d67;background-color:#743d6719"/)
    // The tones the rest of Lyceo already used are drawn as before, with no colour of their own.
    const plain = renderToStaticMarkup(<CourseGlyph course={course('PHYS 141', 'Mechanics and Motion')} />)
    assert.match(plain, /class="grid shrink-0 place-items-center rounded-\[24%\] bg-\[#e6ead6\] text-\[#1f4a2c\]" style="width:42px;height:42px"/)
    assert.equal(new Set(Object.values(SUBJECT_COLORS)).size, Object.keys(SUBJECT_COLORS).length)
  })
})

describe('a course’s cover', () => {
  test('is its subject’s picture, and the cover it already had for any other subject', () => {
    for (const [code, name, subject] of [
      ['HIST 214', 'Revolutions in the Atlantic World', 'history'],
      ['PHYS 141', 'Mechanics and Motion', 'physics'],
      ['MATH 241', 'Probability and Inference', 'math'],
      ['ARTH 206', 'Looking at Renaissance Art', 'art'],
      ['CSCI 136', 'Data Structures and Algorithms', 'computing'],
    ]) {
      const src = courseCover(course(code, name), '/fallback.webp')
      assert.equal(src, `/images/lyceo/academy/${subject}.webp`)
      assert.ok(existsSync(join(root, 'public', src)), `${src} is in public/`)
    }
    assert.equal(courseCover(course('ECON 110', 'Principles of Microeconomics'), '/fallback.webp'), '/fallback.webp')
    assert.equal(courseCover(course(null, 'Seminar'), '/fallback.webp'), '/fallback.webp')
  })

  test('behind the lecture to pick up: a mechanics lecture has its own picture, every other its course’s cover', () => {
    const physics = course('PHYS 141', 'Mechanics and Motion')
    assert.equal(resumeArt(physics, 'Energy on a track', '/fallback.webp'), '/images/lyceo/academy/energy-track.webp')
    assert.ok(existsSync(join(root, 'public/images/lyceo/academy/energy-track.webp')))
    assert.equal(resumeArt(course('PHYS 201', 'Electromagnetism'), 'Gauss’s law', '/fallback.webp'), '/images/lyceo/academy/physics.webp')
    assert.equal(resumeArt(course('MATH 241', 'Probability and Inference'), 'Motion of a random walk', '/fallback.webp'), '/images/lyceo/academy/math.webp')
    assert.equal(resumeArt(course('ECON 110', 'Principles of Microeconomics'), 'Supply', '/fallback.webp'), '/fallback.webp')
  })
})

describe('My Academy', () => {
  const board = readSource('app/components/academy/MyAcademyBoard.tsx')

  test('shows what the open account holds, and resumes the lecture it names', () => {
    // The lecture to pick up, its course, how far it was read and where it opens all come from the account's reading.
    assert.match(board, /href=\{lectureHref\(resume\.course\.id, resume\.lecture\)\}/)
    assert.match(board, /value=\{resume\.lecture\.completed\}\s+max=\{Math\.max\(1, resume\.lecture\.sections\)\}/)
    assert.match(board, /snapshot\.plan\.slice\(0, 3\)/)
    // An account with nothing to resume is told so, in the same card.
    assert.match(board, /academy-resume-empty/)
    assert.match(board, /Add a lecture to one of your courses and Lyceo turns it into a lesson to read here\./)
    // No student's name, course or figure is written into the board.
    assert.doesNotMatch(board, /Maya|PHYS 141|Energy on a track/)
  })

  test('is laid out by its own stylesheet, with the courses as covers', () => {
    const css = readSource('app/components/academy/academy.css')
    for (const name of ['academy-dashboard', 'academy-feature-row', 'academy-resume', 'academy-resume-art', 'academy-next', 'academy-secondary-row', 'academy-cover-grid', 'academy-course-card', 'academy-course-cover']) {
      assert.ok(board.includes(name), `${name} is on the board`)
      assert.ok(css.includes(`.${name}`), `${name} is styled`)
    }
    assert.match(board, /import '\.\/academy\.css'/)
    // The covers below the first screen are fetched as they come into view.
    assert.match(board, /loading="lazy"\s+decoding="async"\s+className="academy-course-cover"/)
  })

  test('scrolls without frosted glass over it, and without Lyceo running on every scroll', () => {
    // A blur over a page that scrolls under it is drawn again on every frame.
    assert.doesNotMatch(readSource('app/components/shell/TopBar.tsx'), /backdrop-blur/)
    assert.doesNotMatch(readSource('app/components/academy/MyAcademyBoard.tsx'), /backdrop-blur/)
    const strip = /export function StatStrip[\s\S]*?\n}\n/.exec(readSource('app/components/academy/board.tsx'))?.[0] ?? ''
    assert.ok(strip.length > 0)
    assert.doesNotMatch(strip, /backdrop-blur/)
    const shell = readSource('app/components/shell/Shell.tsx')
    assert.match(shell, /new IntersectionObserver\(\(\[entry\]\) => setScrolled\(!entry\.isIntersecting\), \{ root: el \}\)/)
    assert.doesNotMatch(shell, /addEventListener\('scroll'/)
  })
})
