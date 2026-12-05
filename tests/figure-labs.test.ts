import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isLab, LAB_IDS, labOf, LABS, labSpec, readLab } from '../app/lib/figures/labs'
import { readFigure } from '../app/lib/figures/registry'

// The labs: hand-built interactive figures a lesson shows by name. A block names a lab of the list or it is not a
// lab, and nothing a block says is ever run.

const root = join(import.meta.dirname, '..')
const block = (change: Record<string, unknown> = {}) => JSON.stringify({ type: 'lab', v: 1, model: 'planet-orbit', ...change })

describe('the labs', () => {
  test('are five, each with a title and a subject', () => {
    assert.deepEqual(LAB_IDS, ['smooth-track', 'three-world-drop', 'planet-orbit', 'commuter-table', 'bond-dipoles'])
    for (const id of LAB_IDS) {
      assert.ok(LABS[id].title.length > 5, id)
      assert.match(LABS[id].subject, /^(Physics|Mathematics|Chemistry)$/, id)
    }
  })

  test('a figure block names one of them, or it is not a lab', () => {
    assert.equal(labOf(block()), 'planet-orbit')
    for (const id of LAB_IDS) assert.equal(labOf(JSON.stringify(labSpec(id))), id)
    // The name the demonstration used for the block still reads.
    assert.equal(labOf(block({ type: 'maya_lab', model: 'smooth-track', title: 'Energy on a track' })), 'smooth-track')
    assert.equal(labOf(block({ model: 'rocket' })), null)
    assert.equal(labOf(block({ model: 'constructor' })), null)
    assert.equal(labOf(block({ model: '__proto__' })), null)
    assert.equal(labOf(block({ v: 2 })), null)
    assert.equal(labOf(block({ type: 'laboratory' })), null)
    assert.equal(labOf(block({ model: ['planet-orbit'] })), null)
    for (const junk of ['', 'lab', '"lab"', '{"type":"lab"', '[{"type":"lab","v":1,"model":"planet-orbit"}]', 'null', '{"type":"normal_distribution","v":1}'])
      assert.equal(labOf(junk), null, junk)
    assert.equal(isLab('toString'), false)
    assert.equal(isLab(3), false)
  })

  test('a block may say where the lab belongs, as a short line of text and nothing else', () => {
    assert.deepEqual(readLab(block({ course: ' PHYS 141 ' })), { id: 'planet-orbit', course: 'PHYS 141' })
    assert.deepEqual(readLab(block({ course: 'x'.repeat(41) })), { id: 'planet-orbit' })
    assert.deepEqual(readLab(block({ course: { html: '<b>' } })), { id: 'planet-orbit' })
    assert.deepEqual(readLab(block({ course: '' })), { id: 'planet-orbit' })
    assert.deepEqual(readLab(JSON.stringify(labSpec('commuter-table', 'MATH 241'))), { id: 'commuter-table', course: 'MATH 241' })
  })

  test('are not among the kinds a lesson’s writer chooses from', () => {
    const read = readFigure(block())
    assert.ok(!read.ok)
    assert.equal(read.problem, 'unknown-type')
  })
})

describe('the track lab’s page', () => {
  const page = readFileSync(join(root, 'public/figures/labs/energy-track.html'), 'utf8')

  test('is one self-contained document: nothing is asked of any other address', () => {
    assert.match(page, /^<!doctype html>/)
    assert.doesNotMatch(page, /\b(?:src|href)\s*=\s*["'][^"'#]/, 'no file or address is loaded')
    assert.doesNotMatch(page, /https?:\/\//)
    assert.doesNotMatch(page, /\bfetch\(|XMLHttpRequest|WebSocket|\bimport\s*\(|navigator\.sendBeacon|EventSource/)
  })

  test('touches nothing outside itself: not the page around it, not what the browser stores', () => {
    assert.doesNotMatch(page, /\bparent\.|\btop\.|window\.opener|postMessage/)
    assert.doesNotMatch(page, /localStorage|sessionStorage|document\.cookie|indexedDB/)
    assert.doesNotMatch(page, /\beval\(|new Function\(/)
  })

  test('says in words what it shows, for Ask Lyceo and for a reader who cannot see the drawing', () => {
    assert.match(page, /id="words"/)
    assert.match(page, /<canvas[^>]*id="plot"/)
    // It is shown inside a lesson: its own title and its line about a course are hidden there.
    assert.match(page, /\.context,h1\{display:none\}/)
  })
})
