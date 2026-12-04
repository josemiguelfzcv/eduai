import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import nextConfig from '../next.config'

// Lyceo Professors and Lyceo Business: two interactive previews with example content. They are static pages kept
// beside the app (public/workspaces), reached from the landing's Product menu at /professors and /business.
//
// They run on the app's own origin, which is where a signed-in student's session is kept. So what they may do there
// is held here: they ask nothing of the network, run no code they did not ship, and keep only their own two entries
// in the browser's storage.

const ROOT = join(import.meta.dirname, '..')
const PUBLIC = join(ROOT, 'public')
const HOME = join(PUBLIC, 'workspaces')
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')
const files = readdirSync(HOME, { recursive: true, encoding: 'utf8' })
  .map((f) => f.split('\\').join('/'))
  .filter((f) => /\.[a-z0-9]+$/i.test(f))
  .sort()
const text = files.filter((f) => /\.(js|css|html|svg)$/.test(f))
const body = (f: string) => readFileSync(join(HOME, f), 'utf8')

const WORKSPACES = [
  { name: 'Lyceo Professors', address: '/professors', folder: 'professors', key: 'lyceo-professors-demo-v1', labels: ['Example workspace', 'About this preview'] },
  { name: 'Lyceo Business', address: '/business', folder: 'business', key: 'lyceo-business-sales-demo-v1', labels: ['Interactive preview', 'About this preview'] },
]

describe('where the two workspaces are', () => {
  test('each has its own address, and the address leads to a page that is in the repository', async () => {
    const rewrites = await nextConfig.rewrites!()
    assert.ok(Array.isArray(rewrites))
    assert.deepEqual(
      rewrites,
      WORKSPACES.map((w) => ({ source: w.address, destination: `/workspaces/${w.folder}/index.html` })),
    )
    for (const r of rewrites) assert.ok(existsSync(join(PUBLIC, r.destination)), r.destination)
    // Neither address is also a page of the app: a page there would be shown instead of the workspace.
    for (const w of WORKSPACES) assert.ok(!existsSync(join(ROOT, 'app', w.folder)), w.folder)
  })

  test("the landing's Product menu leads to both, after the app's own two entries, and so does its footer", () => {
    const nav = read('app/components/landing/SiteNav.tsx')
    const entries = [...nav.matchAll(/<MenuLink\s+href="([^"]+)"\s+title="([^"]+)"/g)].map((m) => `${m[2]} → ${m[1]}`)
    assert.deepEqual(entries, ['My Academy → #academy', 'The learning experience → #learning', 'Lyceo Professors → /professors', 'Lyceo Business → /business'])
    const footer = read('app/components/landing/Closing.tsx')
    for (const w of WORKSPACES) assert.match(footer, new RegExp(`<a href="${w.address}"[^>]*>${w.name}</a>`))
  })

  test('each leads back to Lyceo', () => {
    for (const w of WORKSPACES) assert.match(body(`${w.folder}/app.js`), /<a class="nav-item" href="\/">Lyceo home<\/a>/)
  })
})

describe('what a workspace is made of', () => {
  test('every file a page, a script or a stylesheet asks for is in the repository', () => {
    const asked: [string, string][] = []
    for (const f of text) {
      const source = body(f)
      const from = posix.dirname(`/workspaces/${f}`)
      const add = (to: string) => {
        if (!to || to.startsWith('#') || to.startsWith('data:') || to.includes('${')) return
        asked.push([f, to.startsWith('/') ? to : posix.join(from, to)])
      }
      if (f.endsWith('.html')) for (const m of source.matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)="([^"]+)"/g)) add(m[1])
      if (f.endsWith('.js')) for (const m of source.matchAll(/(?:^|[;\n])\s*(?:import|export)\b[^'"\n;]*\bfrom\s*['"]([^'"]+)['"]/g)) add(m[1])
      if (f.endsWith('.css')) for (const m of source.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) add(m[1])
    }
    assert.ok(asked.length >= 20, `only ${asked.length} references were found`)
    for (const [f, to] of asked) {
      if (to === '/') continue
      assert.ok(to.startsWith('/workspaces/'), `${f} asks for ${to}, which is outside the workspaces`)
      assert.ok(existsSync(join(PUBLIC, to)), `${f} asks for ${to}`)
    }
    // And each page loads its own script as a module, from its own folder.
    for (const w of WORKSPACES) assert.match(body(`${w.folder}/index.html`), new RegExp(`<script type="module" src="/workspaces/${w.folder}/app\\.js"></script>`))
  })

  test('nothing in them reaches the network or runs code they did not ship', () => {
    const outside = /https?:\/\/(?!www\.w3\.org\/)[^\s"'`)<]+/
    const reach = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\s*\(|\beval\s*\(|new Function\b|document\.cookie|indexedDB|sessionStorage|postMessage|serviceWorker|window\.open|<iframe|<script|\.src\s*=/
    for (const f of text) {
      const source = body(f)
      assert.ok(!outside.test(source), `${f} names an address outside Lyceo: ${outside.exec(source)?.[0]}`)
      // A page's own <script> tag is how it starts; anywhere else one would be code written at run time.
      const checked = f.endsWith('.html') ? source.replace(/<script type="module" src="\/workspaces\/[a-z]+\/app\.js"><\/script>/, '') : source
      assert.ok(!reach.test(checked), `${f}: ${reach.exec(checked)?.[0]}`)
    }
  })

  test("each keeps one entry of its own in the browser's storage, and reads no other", () => {
    for (const w of WORKSPACES) {
      const app = body(`${w.folder}/app.js`)
      const name = /const (STORE_KEY|STORAGE_KEY) = '([^']+)'/.exec(app)
      assert.ok(name, w.folder)
      assert.equal(name[2], w.key)
      const uses = [...app.matchAll(/localStorage\.(\w+)\(([^,)]*)/g)].map((m) => `${m[1]}(${m[2].trim()})`)
      assert.deepEqual(uses.sort(), [`getItem(${name[1]})`, `setItem(${name[1]})`])
    }
    // Only those two files touch the storage at all, and nothing anywhere names the entry the app keeps a session in.
    assert.deepEqual(text.filter((f) => /localStorage/.test(body(f))), ['business/app.js', 'professors/app.js'])
    for (const f of text) assert.ok(!/\bsb-|supabase|auth-token/i.test(body(f)), f)
  })

  test('each says on its face that it is a preview with example content', () => {
    for (const w of WORKSPACES) {
      const app = body(`${w.folder}/app.js`)
      for (const label of w.labels) assert.ok(app.includes(label), `${w.folder}: ${label}`)
      assert.match(body(`${w.folder}/index.html`), /<meta name="description" content="[^"]*(?:preview|prototype)[^"]*">/i)
    }
    // The teaching preview says what it does not do, where a professor would otherwise assume it does.
    assert.ok(body('professors/app.js').includes('with no live AI generation, grading, or student accounts.'))
    assert.ok(body('professors/app.js').includes('It is not a signed-in Lyceo faculty account.'))
    assert.ok(body('professors/studio.js').includes('This preview publishes locally. No real course or student is notified.'))
    assert.ok(body('professors/insights.js').includes('This preview does not grade student work or infer mastery.'))
    // And the customer an employee practises with is marked as made up.
    assert.ok(body('business/app.js').includes('Simulated customer'))
  })

  test('the files are the ones this test knows: a new one is read before it is served', () => {
    assert.deepEqual(files, [
      'assets/academy-courtyard.webp',
      'assets/favicon.svg',
      'assets/fonts.css',
      'assets/inter-OFL.txt',
      'assets/inter-latin-wght-normal.woff2',
      'assets/lyceo-mark.js',
      'assets/newsreader-OFL.txt',
      'assets/newsreader-latin-wght-normal.woff2',
      'business/app.js',
      'business/data.js',
      'business/index.html',
      'business/manager.css',
      'business/manager.js',
      'business/styles.css',
      'professors/app.js',
      'professors/data.js',
      'professors/index.html',
      'professors/insights.css',
      'professors/insights.js',
      'professors/studio.css',
      'professors/studio.js',
      'professors/styles.css',
      'professors/ui.js',
    ])
  })
})
