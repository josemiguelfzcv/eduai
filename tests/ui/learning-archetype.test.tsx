import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { ArchetypeDetail, FamiliesGallery, FamilyDetail } from '../../app/components/identity/Families'
import { IdentityFrame } from '../../app/components/identity/IdentityFrame'
import { IdentityProvider } from '../../app/components/identity/IdentityProvider'
import { Insights } from '../../app/components/identity/Insights'
import { MyArchetype } from '../../app/components/identity/MyArchetype'
import { Overview } from '../../app/components/identity/Overview'
import { Performance } from '../../app/components/identity/Performance'
import { ARCHETYPES, FAMILIES, archetypesOf, type ArchetypeId, type FamilyId } from '../../app/lib/learning-identity/catalog'
import type { TabId } from '../../app/lib/learning-identity/paths'
import type { IdentityData } from '../../app/lib/learning-identity/types'

// Learning Archetype, as a signed-in student opens it from My Academy (/learning-identity): the catalogue of the four
// families and the twelve archetypes, and nothing about the student. No rule assigns an archetype yet, so the section
// is given an identity with no result and no evidence, and every page has to say so. A made-up result shown to a real
// student is the one thing it must never do.

const BASE = '/learning-identity'
const ROOT = join(import.meta.dirname, '..', '..')
const source = (path: string) => readFileSync(join(ROOT, path), 'utf8')
const sources = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []))

/** What the section is given until an identity source exists: the same as app/learning-identity/LearningIdentity.tsx. */
const UNASSIGNED: IdentityData = {
  mode: 'live',
  status: 'forming',
  assignment: null,
  activity: null,
  patterns: [],
  strengths: [],
  growth: [],
  insights: [],
  evolution: [],
  circle: [],
}

const draw = (page: React.ReactNode) =>
  renderToStaticMarkup(
    <IdentityProvider data={UNASSIGNED} base={BASE}>
      {page}
    </IdentityProvider>,
  )
const framed = (tab: TabId, page: React.ReactNode) => draw(<IdentityFrame tab={tab}>{page}</IdentityFrame>)
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const links = (html: string) => [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1])
/** Anything that would tell a student which archetype is theirs, or show them a made-up one. */
const PERSONAL = />You<\/span>|Your family|Your learning archetype|Your identity is ready|Go to the reveal|Why this is you|Your strengths|Your circle|Demo data|Illustrative profile/

describe('what the section is given', () => {
  test('an identity with no result and no evidence, for the signed-in student and nobody else', () => {
    const mount = source('app/learning-identity/LearningIdentity.tsx')
    const given = /const unassigned: IdentityData = \{([\s\S]*?)\n\}/.exec(mount)?.[1].replace(/\s+/g, ' ').trim()
    assert.equal(given, "mode: 'live', status: 'forming', assignment: null, activity: null, patterns: [], strengths: [], growth: [], insights: [], evolution: [], circle: [],")
    assert.deepEqual(
      Object.entries(UNASSIGNED).map(([key, value]) => `${key}: ${Array.isArray(value) ? '[]' : value === null ? 'null' : `'${value}'`}`).join(', ') + ',',
      given,
    )
    // It waits for the student's session, is keyed to them, and is mounted at the section's own address.
    assert.match(mount, /const user = useRequiredUser\(\)/)
    assert.match(mount, /if \(!user\) return null/)
    assert.match(mount, /<IdentityProvider key=\{user\.id\} base="\/learning-identity" data=\{unassigned\}>/)
  })

  test('none of its pages knows the made-up student or the development gallery', () => {
    const pages = sources('app/learning-identity')
    assert.deepEqual(pages.sort(), [
      'app/learning-identity/LearningIdentity.tsx',
      'app/learning-identity/archetype/families/[family]/[archetype]/page.tsx',
      'app/learning-identity/archetype/families/[family]/page.tsx',
      'app/learning-identity/archetype/families/page.tsx',
      'app/learning-identity/archetype/page.tsx',
      'app/learning-identity/insights/page.tsx',
      'app/learning-identity/layout.tsx',
      'app/learning-identity/page.tsx',
      'app/learning-identity/performance/page.tsx',
    ])
    for (const path of pages) {
      const code = source(path).replace(/\/\/.*$/gm, '')
      assert.ok(!/fixture|demo|\/dev\/|DEMO_|revealed|onRevealed/i.test(code), path)
      if (path.endsWith('page.tsx')) assert.match(code, /<IdentityFrame\s+tab="(overview|archetype|performance|insights)"/, path)
    }
    // Search engines are told to leave it alone, as they are for the rest of the signed-in app.
    assert.match(source('app/learning-identity/layout.tsx'), /robots: \{ index: false, follow: false \}/)
  })
})

describe('what a student reads there', () => {
  const tabs: [TabId, React.ReactNode][] = [
    ['overview', <Overview key="o" />],
    ['archetype', <MyArchetype key="a" />],
    ['performance', <Performance key="p" />],
    ['insights', <Insights key="i" />],
  ]

  test('four tabs at the section’s own addresses, and nothing on any of them that is about the student', () => {
    for (const [tab, page] of tabs) {
      const html = framed(tab, page)
      const shown = [...html.matchAll(/<a[^>]*data-tab="([a-z]+)"[^>]*>/g)]
      assert.deepEqual(shown.map((m) => /href="([^"]+)"/.exec(m[0])![1]), [BASE, `${BASE}/archetype`, `${BASE}/performance`, `${BASE}/insights`])
      assert.deepEqual(shown.filter((m) => m[0].includes('aria-current="page"')).map((m) => m[1]), [tab])
      assert.ok(!PERSONAL.test(html), `${tab}: ${PERSONAL.exec(html)?.[0]}`)
      // No archetype is named on a tab: the names are in the catalogue, a click away.
      for (const a of Object.values(ARCHETYPES)) assert.ok(!text(html).includes(a.name), `${tab} names ${a.name}`)
      for (const href of links(html)) assert.ok(href.startsWith(BASE) || href.startsWith('#'), `${tab} leads to ${href}`)
    }
  })

  test('each tab says plainly what is not there yet', () => {
    const said = Object.fromEntries(tabs.map(([tab, page]) => [tab, text(framed(tab, page))]))
    assert.ok(said.archetype.includes('You can explore all twelve learning archetypes. Personal archetype results are not available yet.'))
    assert.ok(said.overview.includes('There is no result to show yet.'))
    assert.ok(said.overview.includes('Learning Identity metrics are not connected yet.'))
    assert.ok(said.overview.includes('Study time is not available here yet.'))
    assert.ok(said.performance.includes('Practice results are not connected to Learning Identity yet.'))
    assert.ok(said.insights.includes('Nothing to point out yet'))
    // No figure is shown where there is nothing to count: not a zero, not a dash that reads as one.
    for (const tab of ['overview', 'performance']) assert.ok(!/\b\d+(?:\.\d+)?\s?(?:%|h\b|min\b|pp\b)/.test(said[tab].replace(/Last \d+ days/g, '')), tab)
  })

  test('the way into the catalogue is on the first two tabs', () => {
    for (const [tab, page] of tabs.slice(0, 2)) assert.ok(links(framed(tab, page)).includes(`${BASE}/archetype/families`), tab)
  })
})

describe('the catalogue', () => {
  const families = Object.keys(FAMILIES) as FamilyId[]

  test('four families and twelve archetypes, each at its own address under the section', () => {
    const html = framed('archetype', <FamiliesGallery />)
    const there = links(html).filter((href) => href.startsWith(`${BASE}/archetype/families/`))
    const expected = families.flatMap((f) => [...archetypesOf(f).map((a) => `${BASE}/archetype/families/${f}/${a.id}`), `${BASE}/archetype/families/${f}`])
    assert.deepEqual([...new Set(there)].sort(), [...expected].sort())
    assert.equal(expected.length, 16)
    assert.ok(!PERSONAL.test(html))
  })

  test('a family and an archetype are described the same for everyone, and say so', () => {
    for (const f of families) {
      const html = framed('archetype', <FamilyDetail family={f} />)
      assert.ok(!PERSONAL.test(html), f)
      assert.ok(text(html).includes('What this family is known for, not observed in you.'), f)
      for (const a of archetypesOf(f)) {
        const one = framed('archetype', <ArchetypeDetail archetype={a.id as ArchetypeId} />)
        assert.ok(!PERSONAL.test(one), a.id)
        assert.ok(text(one).includes('It says nothing about you unless it is marked as yours.'), a.id)
      }
    }
  })
})

describe('how a student gets there', () => {
  test('My Academy’s sidebar lists it after the three places, and the development gallery puts its own entry in its stead', () => {
    const sidebar = source('app/components/shell/Sidebar.tsx')
    assert.match(sidebar, /href: '\/learning-identity\/archetype', label: 'Learning Archetype', icon: FingerprintIcon,/)
    assert.match(sidebar, /match: \(path\) => path === '\/learning-identity' \|\| path\.startsWith\('\/learning-identity\/'\)/)
    assert.match(sidebar, /const DEFAULT_EXTRA_PLACES: Place\[\] = \[archetypePlace\]\nconst MorePlaces = createContext<Place\[\]>\(DEFAULT_EXTRA_PLACES\)/)
    assert.match(sidebar, /return more\.length \? \[\.\.\.GLOBAL_PLACES, \.\.\.more\] : GLOBAL_PLACES/)
    // The sidebar still opens with the official mark.
    assert.match(sidebar, /import \{ LyceoMark \} from '\.\.\/LyceoMark'/)
    assert.ok(!sidebar.includes('LaurelMark'))
    const gallery = source('app/dev/identity/Demo.tsx')
    assert.match(gallery, /<SidebarPlaces value=\{/)
  })

  test('the older header, the search and the breadcrumb know it too', () => {
    const header = source('app/components/AppShell.tsx')
    assert.equal((header.match(/\{ href: '\/learning-identity\/archetype', label: 'Learning Archetype' \}/g) ?? []).length, 2)
    assert.match(source('app/components/shell/Search.tsx'), /label: 'Learning Archetype', context: 'Learning Identity · My Archetype', href: '\/learning-identity\/archetype'/)
    assert.match(source('app/components/shell/Breadcrumbs.tsx'), /if \(path\.startsWith\('\/learning-identity'\)\) return \[home, \{ label: 'Learning Identity' \}\]/)
  })

  test('it is drawn inside the app’s frame, and the temple stands at the foot of the sidebar only there', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    const { isInside } = await import('../../app/components/shell/Frame')
    for (const path of ['/learning-identity', '/learning-identity/archetype', '/learning-identity/archetype/families/builders/architect']) assert.ok(isInside(path), path)
    for (const path of ['/', '/learning-identities', '/professors', '/business', '/dev/identity']) assert.ok(!isInside(path), path)
    const frame = source('app/components/shell/Frame.tsx')
    assert.match(frame, /return path\.startsWith\('\/learning-identity'\) \? <IdentityShellArt>\{frame\}<\/IdentityShellArt> : frame/)
    assert.equal((frame.match(/IdentityShellArt/g) ?? []).length, 3)
  })
})
