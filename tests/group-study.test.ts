// Group Study and the classroom demonstration: where they are shown, and what the two recovered widgets are held
// to. They are previews with simulated partners. They must say so, send nothing, and keep what they keep in the
// browser under names of their own.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GROUP_MODES, isGroupMode } from '../app/lib/group-study'
import { groupStudyEnabled } from '../app/lib/server/group-study'
import nextConfig from '../next.config'

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
/** A script without its comments and without what it draws as text: the calls it could make. */
const NETWORK = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|navigator\.serviceWorker|importScripts|\bimport\s*\(|document\.cookie|postMessage\s*\(/

describe('where Group Study is shown', () => {
  test('on the local development server, and elsewhere only where the setting says so', () => {
    assert.equal(groupStudyEnabled({ NODE_ENV: 'development' }), true)
    assert.equal(groupStudyEnabled({ NODE_ENV: 'production' }), false)
    assert.equal(groupStudyEnabled({ NODE_ENV: 'test' }), false)
    assert.equal(groupStudyEnabled({}), false)
    for (const on of ['on', '1', 'true', ' ON ']) assert.equal(groupStudyEnabled({ NODE_ENV: 'production', LYCEO_GROUP_STUDY: on }), true, on)
    for (const off of ['off', '0', 'false', 'no']) assert.equal(groupStudyEnabled({ NODE_ENV: 'development', LYCEO_GROUP_STUDY: off }), false, off)
  })

  test('the navigation is told by the server, with the learning environment', () => {
    const features = read('app/api/features/route.ts')
    assert.match(features, /groupStudy: learningLoop && groupStudyEnabled\(\),/)
    assert.match(read('app/lib/features.ts'), /groupStudy\?: boolean/)
    // Its pages answer "not found" to an account where it is not shown.
    assert.match(read('app/components/group/GroupStudy.tsx'), /const enabled = useContext\(GroupStudyEnabled\)\s+if \(user && !enabled\) notFound\(\)/)
  })

  test('has four ways of studying together, each at its own address', () => {
    assert.deepEqual(GROUP_MODES, { 'whiteboard-relay': 'Whiteboard Relay', 'open-table': 'Open Table', 'guided-session': 'Guided Session', 'parallel-challenge': 'Parallel Challenge' })
    assert.ok(isGroupMode('open-table'))
    for (const not of ['', 'gallery', 'constructor', 'toString', 'Open Table', '../x']) assert.equal(isGroupMode(not), false, not)
    assert.match(read('app/group-study/[mode]/page.tsx'), /if \(!isGroupMode\(mode\)\) notFound\(\)/)
  })
})

describe('the Group Study widget', () => {
  const widget = read('public/widgets/group-study.js')

  test('draws the gallery and the four rounds as two elements, each in its own shadow root', () => {
    assert.deepEqual([...widget.matchAll(/customElements\.define\(["']([a-z-]+)["']/g)].map((m) => m[1]).sort(), ['lyceo-board-relay', 'lyceo-group-study'])
    assert.equal((widget.match(/attachShadow\(\{mode:'open'\}\)/g) ?? []).length, 2)
    // Loaded twice (a page opened again), it defines them once.
    assert.match(widget, /if \(customElements\.get\('lyceo-group-study'\)\) return;/)
    for (const [id, name] of Object.entries(GROUP_MODES)) assert.ok(widget.includes(`{"id":"${id}","name":"${name}"`), id)
    // A way of studying is one of the application's addresses.
    assert.match(widget, /'<a class="card" href="\/group-study\/' \+ m\.id \+ '"/)
    assert.doesNotMatch(widget, /href="#\//)
  })

  test('says its partners are simulated, in every round that has them', () => {
    assert.ok(widget.includes('Ana and Luis are simulated partners.'))
    assert.ok(widget.includes('Ana and Luis left sample notes. Your additions stay in this demo tab.'))
    assert.ok(widget.includes('"Mesa de estudio · Demostración": "Study table · Demo round"'))
    // And the application says it above each of them to an account (in the showcase the strip already does).
    const page = read('app/components/group/GroupStudy.tsx')
    assert.match(page, /simulated === false && \(\s*<p className="group-preview" role="note">\s*<strong>Preview\.<\/strong>/)
    assert.match(page, /with two simulated partners, Ana and Luis\. Open Group Study to start a live session with classmates\./)
  })

  test('sends nothing anywhere, and keeps only the table’s notes and the relay’s language', () => {
    assert.doesNotMatch(widget, NETWORK)
    // The one address in it is the name SVG elements are created under, which nothing is fetched from.
    assert.deepEqual([...new Set(widget.match(/https?:\/\/[^\s'"]+/g))], ['http://www.w3.org/2000/svg'])
    const kept = [...widget.matchAll(/(?:local|session)Storage\.(?:get|set)Item\(([^,)]+)/g)].map((m) => m[1].trim())
    assert.deepEqual([...new Set(kept)].sort(), ["'lyceo.relay.language'", 'noteKey'])
    assert.match(widget, /const noteKey = 'lyceo\.student-showcase\.group-study\.open-table';/)
    // What a student types is put on the page as text, never as markup; their name is escaped where it is drawn.
    assert.match(widget, /author\.textContent = by; body\.textContent = text;/)
    assert.match(widget, /\[plain\(mine\(' \(you\)'\)\), 'Ana', 'Luis'\]/)
    assert.doesNotMatch(widget, /\beval\s*\(|new Function\s*\(|document\.write/)
  })

  test('Parallel Challenge has its three levels, two hints a level, and a board for each of the three', () => {
    for (const level of ['Warm-up', 'Standard', 'Advanced']) assert.ok(widget.includes(`label: '${level}'`), level)
    assert.equal((widget.match(/hints: \['/g) ?? []).length, 3)
    assert.equal((widget.match(/cases: \[[\d., ]+\]/g) ?? []).every((c) => c.split(',').length === 6), true)
    assert.ok(widget.includes('const points = 3 - hints;'))
  })
})

describe('the classroom demonstration of Lyceo Professors', () => {
  const classroom = read('public/workspaces/professors/classroom.js')

  test('is a page of Lyceo Professors, linked from its workspace', async () => {
    const rewrites = (await nextConfig.rewrites?.()) as { source: string; destination: string }[]
    assert.deepEqual(rewrites.find((r) => r.source === '/professors/classroom'), { source: '/professors/classroom', destination: '/workspaces/professors/classroom.html' })
    const page = read('public/workspaces/professors/classroom.html')
    assert.match(page, /<title>Class activities · Lyceo Professors · Local classroom demo<\/title>/)
    assert.match(page, /<meta name="robots" content="noindex, nofollow">/)
    assert.match(read('public/workspaces/professors/app.js'), /href="\/professors\/classroom\?view=plan&from=professors">[^<]*<span>Class activity demo<\/span>/)
  })

  test('says what it is on every screen, plays both roles in one browser, and sends nothing', () => {
    assert.ok(classroom.includes('<span class="badge">Local classroom demo</span>'))
    for (const screen of ['Lesson planner', 'Student activity', 'Class insights']) assert.ok(classroom.includes(`'${screen}'`), screen)
    assert.doesNotMatch(classroom, NETWORK)
    assert.doesNotMatch(classroom, /https?:\/\/|data:image/)
    const kept = [...classroom.matchAll(/(?:local|session)Storage\.(?:get|set)Item\(([^,)]+)/g)].map((m) => m[1].trim())
    assert.deepEqual([...new Set(kept)], ['storageKey'])
    assert.match(classroom, /const storageKey='lyceo\.professors\.classroom\.v1';/)
    // Everything typed into it is escaped before it is drawn.
    assert.match(classroom, /const esc=v=>String\(v\?\?''\)\.replace\(\/\[&<>"'\]\/g/)
    assert.doesNotMatch(classroom, /\beval\s*\(|new Function\s*\(|document\.write/)
  })

  test('opens on the view its address asks for, and leads back to where it was opened from', () => {
    assert.match(classroom, /openApp\(\['plan','student','group','insight'\]\.includes\(view\)\?view:'plan'\);/)
    assert.match(classroom, /const back=from==='group-study'\?\['\/group-study\/guided-session','Group Study'\]:from==='academy'\?\['\/dashboard','My Academy'\]:\['\/professors','Lyceo Professors'\];/)
    // Only to one of those three: the address cannot send it anywhere else.
    assert.match(classroom, /window\.location\.assign\(back\[0\]\)/)
    assert.equal((classroom.match(/location\.assign\(/g) ?? []).length, 1)
  })
})
