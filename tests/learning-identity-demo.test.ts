import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// The Learning Identity demonstration, held to its own files: who may read the made-up student, what the pages may
// ask for and keep, where the section opens, and what it changed in the shell.

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
function files(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`
    return statSync(join(root, path)).isDirectory() ? files(path) : [path]
  })
}
const sources = (dir: string) => files(dir).filter((f) => /\.(ts|tsx)$/.test(f))

describe('what keeps the demonstration to itself', () => {
  const fixture = 'learning-identity/demo/fixture'

  test('only the development gallery reads the made-up student', () => {
    const readers = sources('app').filter((f) => read(f).includes(fixture))
    assert.deepEqual(readers, ['app/dev/identity/Demo.tsx'])
    // The pages themselves are handed their data: none of them knows where it came from.
    for (const f of sources('app/components/identity')) assert.ok(!read(f).includes('/demo/'), f)
  })

  test('the pages ask nothing of a server and keep nothing in the browser', () => {
    for (const f of [...sources('app/components/identity'), ...sources('app/lib/learning-identity')]) {
      const code = read(f).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      assert.ok(!/supabase|getJSON|fetch\(|\/api\/|sendBeacon|XMLHttpRequest/.test(code), `${f} makes no request`)
      assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(code), `${f} stores nothing`)
      assert.ok(!/from '[^']*\/(mastery|server\/|adaptive\/|study)'/.test(code), `${f} does not reach into mastery or the teaching engine`)
    }
  })

  test('the demonstration remembers one thing, under a name of its own, for the tab only', () => {
    const demo = read('app/dev/identity/Demo.tsx')
    assert.match(demo, /export const DEMO_KEY = 'lyceo:demo:learning-identity:v1'/)
    assert.ok(!demo.includes('localStorage'))
    assert.equal((demo.match(/sessionStorage\.(setItem|getItem|removeItem)\(DEMO_KEY/g) ?? []).length, 3)
    assert.equal((demo.match(/sessionStorage/g) ?? []).length, 3, 'every use is under DEMO_KEY')
    assert.ok(!/supabase|getJSON|fetch\(|\/api\//.test(demo))
  })

  test('every page of it is closed unless the development galleries are open, whatever the tree’s flags say', () => {
    const pages = files('app/dev/identity').filter((f) => /\/(page|layout)\.tsx$/.test(f))
    assert.equal(pages.length, 8)
    // The layout and each page under it, every one for itself: asked at request time, never decided by the build.
    for (const f of pages) {
      assert.match(read(f), /await connection\(\)\n {2}if \(!devGalleryOpen\(\)\) notFound\(\)/, f)
      assert.match(read(f), /robots: \{ index: false, follow: false \}/, f)
    }
    for (const f of [...sources('app/dev/identity'), ...sources('app/components/identity'), ...sources('app/lib/learning-identity')]) {
      assert.ok(!/LYCEO_TREE|LYCEO_KNOWLEDGE|knowledgeTree|features\b/i.test(read(f).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), f)
    }
    // No page a student opens leads to it, and the app's own frame does not know it.
    assert.ok(!read('app/components/shell/Frame.tsx').includes('identity'))
    assert.ok(!read('app/lib/features.ts').toLowerCase().includes('identity'))
  })

  test('the sidebar shows a fourth place only where a gallery adds one', () => {
    const sidebar = read('app/components/shell/Sidebar.tsx')
    assert.match(sidebar, /const MorePlaces = createContext<Place\[\]>\(NO_MORE\)/)
    assert.equal((sidebar.match(/\{places\.map\(\(place\) => \{/g) ?? []).length, 2)
    assert.equal((sidebar.match(/label: '(My Academy|Study Plan|Global Progress)'/g) ?? []).length, 3)
    assert.ok(!sidebar.includes('Learning Identity'))
    const users = sources('app').filter((f) => f !== 'app/components/shell/Sidebar.tsx' && read(f).includes('SidebarPlaces'))
    assert.deepEqual(users, ['app/dev/identity/Demo.tsx'])
  })
})
