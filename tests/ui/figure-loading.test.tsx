import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { SectionBody } from '../../app/components/learn/LessonDocument'
import { NORMAL } from '../../app/dev/figures/samples'

// Alone in its file on purpose: each test file runs in a process of its own, and this one must draw a figure
// before the code that draws figures has been loaded, which is what a student's browser does on the first one.

test('before a figure’s code has arrived its place is held, and nothing of it is text', () => {
  const html = renderToStaticMarkup(<SectionBody sectionId="normal" text={NORMAL.text} />)
  assert.equal((html.match(/aria-label="Drawing the figure"/g) ?? []).length, 1)
  assert.ok(!html.includes('aria-label="Figure:'), 'the figure itself is not there yet')
  // The lesson around it is already complete.
  assert.ok(html.includes('make a prediction') && html.includes('Two things to take from it'))
  assert.ok(!/normal_distribution|&quot;type&quot;|&quot;controls&quot;|:::/.test(html))
})
