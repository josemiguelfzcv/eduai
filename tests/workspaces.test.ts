import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import nextConfig from '../next.config'

// Lyceo Professors and Lyceo Business: two interactive previews with example content. They are static pages kept
// beside the app (public/workspaces) at /professors and /business. Each has a way in of its own (/professors/login,
// /business/login), which is where the landing leads: a page that says it is a preview and opens it on an example
// profile, asking for nothing.
//
// They run on the app's own origin, which is where a signed-in student's session is kept. So what they may do there
// is held here: they ask nothing of the network, run no code they did not ship, and keep only their own two entries
// in the browser's storage.
//
// Lyceo Professors also has the classroom demonstration (/professors/classroom): a professor plans an activity,
// publishes it, a student takes part, and the professor reads the class's answers, both roles in one browser. It
// is held to the same rules, with an entry of its own in the storage.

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
      WORKSPACES.flatMap((w) => [
        { source: w.address, destination: `/workspaces/${w.folder}/index.html` },
        { source: `${w.address}/login`, destination: `/workspaces/${w.folder}/login.html` },
        // The classroom demonstration is a page of Lyceo Professors.
        ...(w.folder === 'professors' ? [{ source: '/professors/classroom', destination: '/workspaces/professors/classroom.html' }] : []),
      ]),
    )
    for (const r of rewrites) assert.ok(existsSync(join(PUBLIC, r.destination)), r.destination)
    // Neither address is also a page of the app: a page there would be shown instead of the workspace.
    for (const w of WORKSPACES) assert.ok(!existsSync(join(ROOT, 'app', w.folder)), w.folder)
  })

  test("the landing leads to each one's way in: from Log in, from the Product menu and from the footer", () => {
    const nav = read('app/components/landing/SiteNav.tsx')
    const entries = [...nav.matchAll(/<MenuLink\s+href="([^"]+)"\s+title="([^"]+)"/g)].map((m) => `${m[2]} → ${m[1]}`)
    assert.deepEqual(entries, ['My Academy → #academy', 'The learning experience → #learning', 'Install Lyceo → /install', 'Lyceo Professors → /professors/login', 'Lyceo Business → /business/login'])
    const footer = read('app/components/landing/Closing.tsx')
    for (const w of WORKSPACES) assert.match(footer, new RegExp(`<a href="${w.address}/login"[^>]*>${w.name}</a>`))
    // Log in offers the two beside a student's sign-in. The cover itself no longer shows them.
    assert.match(nav, /\{ href: '\/professors\/login', title: 'Professors', note: 'Lyceo Professors preview' \},\n  \{ href: '\/business\/login', title: 'Business', note: 'Lyceo Business preview' \},/)
    assert.ok(nav.includes('{WORKSPACE_LOGINS.map((way) => ('))
    assert.ok(!/professors|business/i.test(read('app/components/landing/Hero.tsx')))
    // Nothing on the landing opens a workspace past its way in.
    for (const file of ['SiteNav', 'Closing', 'Hero']) assert.ok(!/href[=:] ?['"]\/(?:professors|business)['"]/.test(read(`app/components/landing/${file}.tsx`)), file)
  })

  test('each leads back to Lyceo, and so does its way in', () => {
    for (const w of WORKSPACES) {
      assert.match(body(`${w.folder}/app.js`), /<a class="nav-item" href="\/">Lyceo home<\/a>/)
      const entry = body(`${w.folder}/login.html`)
      assert.match(entry, /<a class="entry-brand" href="\/" aria-label="Lyceo home">/)
      assert.match(entry, /<a href="\/">Back to Lyceo<\/a>/)
    }
  })
})

describe('the way into each workspace', () => {
  const ENTRIES = [
    { folder: 'professors', title: 'Log in · Lyceo Professors', profiles: ['MR · Maya Reed → /professors'], accounts: 'Faculty accounts are not open yet.' },
    {
      folder: 'business',
      title: 'Log in · Lyceo Business',
      profiles: ['AR · Alex Rivera → /business#employee/academy', 'JL · Jordan Lee → /business#manager/overview'],
      accounts: 'Company accounts are not open yet.',
    },
  ]

  test('it says it is a preview, that no account exists yet, and that it wants no password', () => {
    for (const e of ENTRIES) {
      const page = body(`${e.folder}/login.html`)
      assert.ok(page.includes(`<title>${e.title}</title>`), e.folder)
      assert.ok(page.includes('<span class="eyebrow">Log in</span><span class="entry-badge">Interactive preview</span>'), e.folder)
      assert.ok(page.includes(e.accounts), e.folder)
      assert.match(page, /no account(?:,| and) no password/, e.folder)
      assert.ok(page.includes('Everything in the preview is example content, and what you change stays in this browser.'), e.folder)
      assert.ok(page.includes('<meta name="robots" content="noindex">'), e.folder)
    }
  })

  test('it asks for nothing: there is no field to fill and no button to press, only links', () => {
    for (const e of ENTRIES) {
      const page = body(`${e.folder}/login.html`)
      assert.ok(!/<(?:form|input|button|select|textarea)\b|type="password"|autocomplete=/i.test(page), e.folder)
    }
    // Its one script draws the mark, and does nothing else.
    const script = body('assets/entry.js').replace(/\/\/.*$/gm, '').trim()
    assert.equal(script, "import { lyceoMark } from './lyceo-mark.js';\n\nfor (const place of document.querySelectorAll('[data-lyceo-mark]')) place.innerHTML = lyceoMark();")
  })

  test('it opens the workspace on the example profiles the workspace itself names', () => {
    for (const e of ENTRIES) {
      const page = body(`${e.folder}/login.html`)
      const profiles = [...page.matchAll(/<a class="entry-profile" href="([^"]+)">\s*<span class="entry-avatar[^"]*" aria-hidden="true">([A-Z]{2})<\/span>\s*<span class="entry-id"><span class="entry-who">([^<]+)<\/span>/g)].map((m) => `${m[2]} · ${m[3]} → ${m[1]}`)
      assert.deepEqual(profiles, e.profiles, e.folder)
    }
    // The names are the ones each workspace shows behind its avatar, and the two addresses are views it has.
    assert.ok(body('professors/app.js').includes('<div class="eyebrow">Example professor</div><h2>Maya Reed</h2>'))
    const business = body('business/app.js')
    assert.ok(business.includes("route.role==='manager'?'Jordan Lee':'Alex Rivera'"))
    assert.match(business, /role==='manager'\?\['overview',[^\]]*\]:\['academy',/)
    assert.ok(business.includes("${manager?'JL':'AR'}"))
    assert.ok(body('professors/app.js').includes('aria-label="View example professor profile">MR</button>'))
  })

  test('both ways in are drawn by one stylesheet, with the workspaces’ own type, picture and mark', () => {
    for (const e of ENTRIES) {
      const page = body(`${e.folder}/login.html`)
      assert.deepEqual(
        [...page.matchAll(/<link rel="(?:icon|stylesheet)"[^>]*href="([^"]+)"/g)].map((m) => m[1]),
        ['/workspaces/assets/favicon.svg', '/workspaces/assets/fonts.css', '/workspaces/assets/entry.css'],
      )
      assert.ok(page.includes('<span data-lyceo-mark></span>'), e.folder)
      assert.ok(page.includes('<script type="module" src="/workspaces/assets/entry.js"></script>'), e.folder)
    }
    const css = body('assets/entry.css')
    assert.ok(css.includes("url('academy-courtyard.webp')"))
    assert.ok(css.includes('--serif:Newsreader') && css.includes('--sans:Inter'))
    // On a short window it gives up air, not letters, so that the profiles and the way back stay in sight.
    const short = /@media\(max-height:780px\) and \(min-width:901px\)\{([^@]*)\}\n@media/.exec(css)?.[1] ?? ''
    assert.match(short, /\.entry-main\{padding:24px 0\}/)
    assert.ok(!/font-size/.test(short))
    // It keeps to a fade and a nudge, and drops both for someone who asked for less motion.
    assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{[^}]*transition:none/)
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
      const checked = f.endsWith('.html') ? source.replace(/<script type="module" src="\/workspaces\/(?:[a-z]+\/app|professors\/classroom|assets\/entry)\.js"><\/script>/, '') : source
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
    // The classroom demonstration keeps one entry too: what was planned, published and answered in it.
    const classroom = body('professors/classroom.js')
    assert.match(classroom, /const storageKey='lyceo\.professors\.classroom\.v1';/)
    assert.deepEqual([...classroom.matchAll(/localStorage\.(\w+)\(([^,)]*)/g)].map((m) => `${m[1]}(${m[2].trim()})`).sort(), ['getItem(storageKey)', 'setItem(storageKey)'])
    // Only those three files touch the storage at all, and nothing anywhere names the entry the app keeps a session in.
    assert.deepEqual(text.filter((f) => /localStorage/.test(body(f))), ['business/app.js', 'professors/app.js', 'professors/classroom.js'])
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
    // The classroom demonstration says what it is on every screen, and that the classmates in its figures are made up.
    assert.ok(body('professors/classroom.js').includes('<span class="badge">Local classroom demo</span>'))
    assert.ok(body('professors/classroom.js').includes('illustrative classmates'))
    assert.match(body('professors/classroom.html'), /<title>[^<]*Local classroom demo<\/title>/)
  })

  test('each sidebar is plain forest green to its foot: no picture in it, and no words laid over one', () => {
    for (const w of WORKSPACES) {
      const styles = body(`${w.folder}/styles.css`)
      assert.match(styles, /--green-deep:#0c331f\b/, w.folder)
      assert.match(styles, /\.sidebar\{[^}]*\bbackground:var\(--green-deep\)[^}]*\}/, w.folder)
      // As first delivered each ended in the temple of Learning Identity, with a line of words over it.
      for (const f of [`${w.folder}/app.js`, `${w.folder}/styles.css`]) assert.ok(!/sidebar-art|sidebar-bottom|identity\/temple/.test(body(f)), f)
    }
    // No workspace file asks the application for one of its pictures.
    for (const f of text) assert.ok(!/["'(]\/images\//.test(body(f)), f)
  })

  test('the files are the ones this test knows: a new one is read before it is served', () => {
    assert.deepEqual(files, [
      'assets/academy-courtyard.webp',
      'assets/entry.css',
      'assets/entry.js',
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
      'business/login.html',
      'business/manager.css',
      'business/manager.js',
      'business/styles.css',
      'professors/app.js',
      'professors/classroom-hero.webp',
      'professors/classroom.html',
      'professors/classroom.js',
      'professors/data.js',
      'professors/index.html',
      'professors/insights.css',
      'professors/insights.js',
      'professors/login.html',
      'professors/studio.css',
      'professors/studio.js',
      'professors/styles.css',
      'professors/ui.js',
    ])
  })
})
