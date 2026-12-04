import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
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
    assert.ok(!read('app/components/shell/Frame.tsx').includes('/dev/identity'))
    assert.ok(!read('app/lib/features.ts').toLowerCase().includes('identity'))
  })

  test('the shell is shared: one sidebar, which takes the temple at its foot only where the section asks for it', () => {
    const sidebar = read('app/components/shell/Sidebar.tsx')
    // One sidebar. The picture is a context it reads, not a second component, and with none given it draws none.
    assert.equal((sidebar.match(/export function GlobalSidebar\(/g) ?? []).length, 1)
    assert.equal(sources('app').filter((f) => /export function GlobalSidebar\(/.test(read(f))).length, 1)
    assert.match(sidebar, /const FootArt = createContext<SidebarFootArt \| null>\(null\)/)
    assert.match(sidebar, /\{foot && \(/)
    // It is decoration: hidden from assistive technology, behind the navigation, and it takes no pointer.
    assert.match(sidebar, /<div aria-hidden="true" data-sidebar-foot="" className="pointer-events-none absolute inset-x-0 bottom-0/)
    // It is drawn as it is: across the sidebar at its own proportion, with no filter, no mask and nothing laid over
    // it. What stands before it in its box is above it, and nothing comes after it.
    const drawn = sidebar.slice(sidebar.indexOf('{foot && ('), sidebar.indexOf('<div className="relative flex h-[70px]'))
    assert.match(drawn, /<img src=\{foot\.src\} alt="" width=\{foot\.width\} height=\{foot\.height\} className="block h-auto w-full" \/>\s*<\/div>\s*\)\}/)
    assert.ok(!/filter|mask|opacity|blend|absolute inset-0/.test(drawn), 'nothing recolours or covers the picture')
    // On a window too short for it, it is not drawn, and the list keeps no room for it: the same height says both.
    const short = [...sidebar.matchAll(/\[@media\(max-height:(\d+)px\)\]:(hidden|mb-0|\[mask-image:none\])/g)].map((m) => `${m[2]} at ${m[1]}`).sort()
    assert.deepEqual(short, ['[mask-image:none] at 760', 'hidden at 760', 'mb-0 at 760'])
    assert.ok(!/pb-\[\d+px\]/.test(sidebar), 'no padding is kept for the picture')
    // The courses, the places and the collapse control are what they were.
    for (const kept of ['Collapse the sidebar', 'My Academy', 'Add Course']) assert.ok(sidebar.includes(kept), kept)
    // Only Learning Identity asks for it, in one place, and the demonstration mounts the shell inside that.
    const askers = sources('app').filter((f) => f !== 'app/components/shell/Sidebar.tsx' && /\bSidebarFoot\b/.test(read(f)))
    assert.deepEqual(askers, ['app/components/identity/IdentityShell.tsx'])
    assert.match(read('app/dev/identity/Demo.tsx'), /<IdentityShellArt>\s*<AcademyShell>/)
    // The picture is the approved one: the painting of the Four Families design, cut out of it as it is. This is
    // that file and no other, at the only size the design holds of it, and the sidebar is told that size.
    const art = read('app/components/identity/art.ts')
    assert.match(art, /temple: '\/images\/lyceo\/identity\/temple\.webp'/)
    assert.ok(!art.includes('temple-hill'))
    const temple = readFileSync(join(root, 'public/images/lyceo/identity/temple.webp'))
    assert.equal(createHash('sha256').update(temple).digest('hex'), 'e02929ddfa3220a68065e1f037427f7b602282eea64ad3591a774ab262e4764b')
    // A lossless WebP says its size in its first bytes: 14 bits of width less one, then 14 of height less one.
    assert.equal(temple.subarray(12, 16).toString('latin1'), 'VP8L')
    const bits = temple.readUInt32LE(21)
    assert.deepEqual([(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1], [255, 385])
    assert.match(art, /SIDEBAR_TEMPLE = \{ src: IDENTITY_ART\.temple, width: 255, height: 385, /)
    // The top bar's search, notifications and account are not touched by the section.
    assert.ok(!sources('app/components/identity').some((f) => /TopBar/.test(read(f))))
  })

  test('the academy links to My Archetype and the gallery supplies its own destination', () => {
    const sidebar = read('app/components/shell/Sidebar.tsx')
    assert.match(sidebar, /const MorePlaces = createContext<Place\[\]>\(DEFAULT_EXTRA_PLACES\)/)
    assert.equal((sidebar.match(/\{places\.map\(\(place\) => \{/g) ?? []).length, 2)
    assert.equal((sidebar.match(/label: '(My Academy|Study Plan|Global Progress)'/g) ?? []).length, 3)
    assert.match(sidebar, /href: '\/learning-identity\/archetype', label: 'Learning Archetype'/)
    assert.ok(!sidebar.includes('/dev/identity'))
    const users = sources('app').filter((f) => f !== 'app/components/shell/Sidebar.tsx' && read(f).includes('SidebarPlaces'))
    assert.deepEqual(users, ['app/dev/identity/Demo.tsx'])
  })
})
