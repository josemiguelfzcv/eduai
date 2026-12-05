import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { IdentityProvider, IdentitySource, useIdentity } from '../../app/components/identity/IdentityProvider'
import { OutsideShowcase, ShowcaseBar, ShowcaseFrame, isOutsideShowcase } from '../../app/components/showcase/ShowcaseBar'
import type { IdentityData } from '../../app/lib/learning-identity/types'

// The showcase as a visitor meets it: a strip over every page that says the student is simulated, the two ways out,
// and the application's pages under it, unchanged. And the rule that makes it safe: while it is on, every request the
// application makes to its own API goes through one function, which answers in the browser.

const root = join(import.meta.dirname, '../..')
const readSource = (path: string) => readFileSync(join(root, path), 'utf8')
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const sources = (dir: string): string[] =>
  readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []))

describe('the strip over the showcase', () => {
  test('names the student, says she is simulated, and offers to start her over or to leave', () => {
    const html = renderToStaticMarkup(<ShowcaseBar />)
    assert.match(html, /^<div class="demo-bar" role="region" aria-label="Demonstration">/)
    assert.match(html, /<strong>Maya Rivera<\/strong>/)
    assert.match(text(html), /Maya Rivera \/ Simulated student · 3D figure gallery .* · Reset demo · Leave demo$/)
    assert.match(html, /<a href="\/figure-gallery">3D figure gallery<\/a>/)
    assert.deepEqual([...html.matchAll(/<button type="button">([^<]+)<\/button>/g)].map((m) => m[1]), ['Reset demo', 'Leave demo'])
  })

  test('sits above the application, which is drawn under it as it is', () => {
    const html = renderToStaticMarkup(
      <ShowcaseFrame>
        <div data-student-workspace="">The application</div>
      </ShowcaseFrame>,
    )
    assert.match(html, /^<div class="showcase-frame"><div class="demo-bar"[\s\S]*<\/div><div data-student-workspace="">The application<\/div><\/div>$/)
    const css = readSource('app/components/showcase/showcase.css')
    // The strip takes its own height and the application the rest: nothing in the application is cut off by it.
    assert.match(css, /\.showcase-frame \{[^}]*display: flex;[^}]*flex-direction: column;[^}]*height: 100dvh;/)
    assert.match(css, /\.showcase-frame > \[data-student-workspace\] \{[^}]*flex: 1 1 0;[^}]*height: auto !important;[^}]*min-height: 0;/)
  })

  test('forgets only what the showcase kept, and only what was kept for the simulated student', () => {
    const bar = readSource('app/components/showcase/ShowcaseBar.tsx')
    assert.match(bar, /key\.startsWith\(SHOWCASE_PREFIX\) \|\| key\.includes\(`\.\$\{SHOWCASE_USER\.id\}\.`\)/)
    // Leaving and resetting load the application again: it decides whose pages it shows when it starts.
    assert.match(bar, /leaveShowcase\(\)\s+window\.location\.replace\('\/'\)/)
    assert.match(bar, /resetShowcase\(\)\s+window\.location\.replace\('\/dashboard'\)/)
  })

  test('stands in for the pages that send a file to Lyceo', () => {
    assert.deepEqual(['/materials/new', '/materials/new/x', '/upload', '/materials/12', '/dashboard', '/uploads'].map(isOutsideShowcase), [true, true, true, false, false, false])
    const html = renderToStaticMarkup(<OutsideShowcase />)
    assert.match(text(html), /This is outside Maya’s demonstration .* nothing leaves this browser while the demonstration is on\./)
    assert.match(html, /href="\/dashboard"/)
  })
})

describe('where the showcase is', () => {
  test('opens at /demo/maya, on a developer’s machine only, and is kept out of search engines', () => {
    const page = readSource('app/demo/maya/page.tsx')
    assert.match(page, /if \(!SHOWCASE_OFFERED\) notFound\(\)/)
    assert.match(page, /robots: \{ index: false, follow: false \}/)
    const mode = readSource('app/lib/showcase/mode.ts')
    // A developer's machine only. No setting turns it on in a production build.
    assert.match(mode, /SHOWCASE_OFFERED = process\.env\.NODE_ENV !== 'production'\n/)
    assert.doesNotMatch(mode, /NEXT_PUBLIC_/)
    // The switch is the tab's: closing the tab ends it, and another tab is not in it.
    assert.match(mode, /window\.sessionStorage\.getItem\(SWITCH\) === 'maya'/)
    assert.doesNotMatch(mode, /localStorage/)
  })

  test('is not drawn for an account: the frame adds the strip only when the switch is on', () => {
    const frame = readSource('app/components/shell/Frame.tsx')
    assert.match(frame, /if \(showcaseOn\(\)\)\s+return \(\s+<AcademyProvider>[\s\S]*?<ShowcaseFrame>\s+<AcademyShell>\s+<ShowcasePage>\{children\}<\/ShowcasePage>/)
    // Outside it, the frame draws the shell and the page, with no strip and nothing of the showcase around them.
    const account = frame.slice(frame.lastIndexOf('\n  return ('))
    assert.match(account, /<AcademyShell>\{children\}<\/AcademyShell>/)
    assert.doesNotMatch(account, /Showcase/)
  })

  test('gives the Learning Identity section her identity from outside it, and nothing else ever does', () => {
    // The section's own mount gives a signed-in student an identity with no result (tests/ui/learning-archetype):
    // that file is not touched. The showcase's page hands the section hers through IdentitySource, which the
    // section's provider prefers to what it was mounted with.
    const page = readSource('app/components/showcase/ShowcaseBar.tsx')
    assert.match(page, /if \(!identity\) return null\s+return <IdentitySource\.Provider value=\{\{ data: identity, revealed: true \}\}>\{children\}<\/IdentitySource\.Provider>/)
    const givers = sources('app').filter((path) => /IdentitySource\.Provider/.test(readSource(path)))
    assert.deepEqual(givers, ['app/components/showcase/ShowcaseBar.tsx'])
    const provider = readSource('app/components/identity/IdentityProvider.tsx')
    assert.match(provider, /export const IdentitySource = createContext<\{ data: IdentityData; revealed: boolean \} \| null>\(null\)/)
    assert.match(provider, /const data = given\?\.data \?\? own\n/)
  })

  test('with no identity given from outside, the section shows what it was mounted with', () => {
    const forming: IdentityData = { mode: 'live', status: 'forming', assignment: null, activity: null, patterns: [], strengths: [], growth: [], insights: [], evolution: [], circle: [] }
    const hers: IdentityData = { ...forming, mode: 'demo', status: 'available', assignment: { archetype: 'architect' } as IdentityData['assignment'] }
    function Seen() {
      const { data, mine, phase } = useIdentity()
      return <p>{`${data.mode} ${phase} ${mine?.archetype.name ?? 'nobody'}`}</p>
    }
    const mounted = (
      <IdentityProvider data={forming} base="/learning-identity">
        <Seen />
      </IdentityProvider>
    )
    assert.equal(renderToStaticMarkup(mounted), '<p>live forming nobody</p>')
    assert.equal(renderToStaticMarkup(<IdentitySource.Provider value={{ data: hers, revealed: true }}>{mounted}</IdentitySource.Provider>), '<p>demo revealed The Architect</p>')
    // A result that has not been seen is not given away by being handed in.
    assert.equal(renderToStaticMarkup(<IdentitySource.Provider value={{ data: hers, revealed: false }}>{mounted}</IdentitySource.Provider>), '<p>demo ready nobody</p>')
  })
})

describe('nothing leaves the browser while the showcase is on', () => {
  test('Supabase’s client is not created, and the API is asked through one function', () => {
    const supabase = readSource('app/lib/supabase.ts')
    assert.match(supabase, /const SHOWCASE = showcaseOn\(\)/)
    assert.match(supabase, /export const supabase = SHOWCASE \? showcaseClient : createClient\(supabaseUrl, supabaseKey\)/)
    assert.match(supabase, /export const apiFetch = \(url: string, init\?: RequestInit\): Promise<Response> => \(SHOWCASE \? showcaseFetch\(url, init\) : fetch\(url, init\)\)/)
    assert.match(supabase, /const res = await apiFetch\(url, \{ method, headers,/)
  })

  test('no page or component asks the network for the API on its own', () => {
    // Every use of fetch in what the browser runs. A new one has to go through apiFetch, or be listed here with
    // the reason it cannot matter to the showcase.
    const allowed: Record<string, string> = {
      'app/lib/supabase.ts': 'apiFetch itself',
      'app/components/LessonPlayer.tsx': 'the public demo lesson’s recorded audio, by its own address; not a page of the showcase',
    }
    const found = sources('app')
      .filter((path) => !path.startsWith('app/api/') && !path.startsWith('app/lib/server/'))
      .filter((path) => /(^|[^.\w])fetch\(/.test(readSource(path).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')))
    assert.deepEqual(found.sort(), Object.keys(allowed).sort())
    for (const path of ['app/components/learn/stream.ts', 'app/sessions/[id]/page.tsx']) assert.match(readSource(path), /apiFetch\(/, path)
  })

  test('the student and her courses are fetched only once the showcase is on', () => {
    // What every visitor's browser loads of the showcase is the switch and the stand-in client; her courses and
    // lessons are imported when first asked for.
    const client = readSource('app/lib/showcase/client.ts')
    assert.match(client, /import\('\.\/server'\)/)
    assert.doesNotMatch(client, /^import (?!type)[^\n]*'\.\/(server|courses|handwriting)'/m)
    assert.doesNotMatch(readSource('app/lib/showcase/mode.ts'), /^import /m)
    for (const path of ['app/lib/supabase.ts', 'app/components/shell/Frame.tsx', 'app/components/identity/IdentityProvider.tsx', 'app/components/figures/FigureLibrary.tsx', 'app/components/showcase/ShowcaseBar.tsx'])
      assert.doesNotMatch(readSource(path), /showcase\/(server|courses|handwriting)'/, path)
  })
})
