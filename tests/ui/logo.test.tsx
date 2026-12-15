import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { LyceoMark, LyceoWordmark } from '../../app/components/LyceoMark'
import { Logo } from '../../app/components/Logo'

// Lyceo's logo: the laurel wreath round an Ionic column, with the name. One drawing, shown wherever the app shows a
// logo, and no older mark in its place.

const root = join(__dirname, '../..')
const source = (path: string) => readFileSync(join(root, path), 'utf8')
/** Every .tsx file under a directory, as paths from the repository's root. */
function pages(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? pages(`${dir}/${entry.name}`) : entry.name.endsWith('.tsx') ? [`${dir}/${entry.name}`] : [],
  )
}
const outline = (markup: string) => /<path d="([^"]+)"/.exec(markup)?.[1] ?? ''

describe('Lyceo’s logo', () => {
  const mark = renderToStaticMarkup(<LyceoMark height={44} />)

  test('the mark is one drawing that takes the color it is given', () => {
    assert.match(mark, /^<svg width="59\.83" height="44" viewBox="0 0 480 353" class="" aria-hidden="true" fill="currentColor"><path d="M[^"]+Z"><\/path><\/svg>$/)
    // The wreath and the capital as traced; the neck and the four flutes as straight bars, evenly set.
    assert.match(outline(mark), /ZM190 54H298V74H190ZM186 84H303V247H283V97H271V247H251V97H238V247H218V97H206V247H186Z$/)
    // Sized in CSS units instead: a height is enough, the width follows.
    const fluid = renderToStaticMarkup(<LyceoMark height={0} style={{ height: '2vw' }} />)
    assert.match(fluid, /^<svg viewBox="0 0 480 353" class="" style="aspect-ratio:480 \/ 353;height:2vw"/)
  })

  test('the wordmark and the older header’s logo are that mark and the name', () => {
    for (const html of [renderToStaticMarkup(<LyceoWordmark />), renderToStaticMarkup(<LyceoWordmark large tone="light" />), renderToStaticMarkup(<Logo />)]) {
      assert.equal(outline(html), outline(mark))
      assert.match(html, />Lyceo<\/span>/)
    }
    assert.match(renderToStaticMarkup(<Logo href="/dashboard" />), /^<a aria-label="Lyceo home" class="[^"]*" href="\/dashboard">/)
  })

  test('the landing’s menu opens with it', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    const { SiteNav } = await import('../../app/components/landing/SiteNav')
    const html = renderToStaticMarkup(<SiteNav />)
    const link = /<a href="#top" aria-label="Lyceo, back to the top"[^>]*>(.*?)<\/a>/.exec(html)?.[1] ?? ''
    assert.equal(outline(link), outline(mark))
    assert.match(link, />Lyceo<\/span>$/)
  })

  test('the tab’s icon is the same mark', () => {
    const icon = source('app/icon.svg')
    assert.ok(icon.includes(` d="${outline(mark)}"`))
    assert.match(icon, /<circle cx="256" cy="256" r="243" fill="#1f3b2d" stroke="#c2a15a" stroke-width="18"\/>/)
  })

  test('Lyceo Professors and Lyceo Business wear the same mark and the same icon', () => {
    // The two workspaces are static pages, so they hold a copy of the outline. It is one copy, and it is this one.
    const shared = source('public/workspaces/assets/lyceo-mark.js')
    assert.ok(shared.includes(`const OUTLINE = '${outline(mark)}';`))
    assert.ok(shared.includes('<svg class="brand-mark" width="56" height="41" viewBox="0 0 480 353" fill="currentColor" aria-hidden="true"><path d="${OUTLINE}"/></svg>'))
    assert.equal(Math.round((41 * 480) / 353), 56)
    // Each sidebar draws it once, from that file, beside the name. The sprig they were first drawn with is gone.
    assert.ok(source('public/workspaces/professors/ui.js').includes("export { lyceoMark as laurel } from '../assets/lyceo-mark.js';"))
    assert.ok(source('public/workspaces/business/app.js').includes("import { lyceoMark as laurel } from '../assets/lyceo-mark.js';"))
    for (const page of ['professors', 'business']) {
      const app = source(`public/workspaces/${page}/app.js`)
      assert.equal((app.match(/\$\{laurel\(\)\}/g) ?? []).length, 1, page)
      assert.match(app, /<a class="brand"[^>]*>\$\{laurel\(\)\}<(?:span|div)><span class="brand-word">Lyceo<\/span>/, page)
      assert.match(source(`public/workspaces/${page}/index.html`), /<link rel="icon" type="image\/svg\+xml" href="\/workspaces\/assets\/favicon\.svg">/, page)
    }
    for (const file of ['professors/app.js', 'professors/ui.js', 'business/app.js', 'business/manager.js']) {
      assert.ok(!source(`public/workspaces/${file}`).includes('viewBox="0 0 36 51"'), file)
    }
    assert.equal(source('public/workspaces/assets/favicon.svg'), source('app/icon.svg'))
  })

  test('nowhere is an older mark shown as the logo', () => {
    const all = [...pages('app/components'), ...pages('app/dev'), ...pages('app')].filter((path, i, list) => list.indexOf(path) === i)
    // The theta in its roundel is gone.
    for (const path of all) assert.ok(!source(path).includes('ThetaMark'), path)
    // The laurel on its own stays only where it is an ornament or an icon, never the logo: Learning Identity's
    // approved pages, and the faint wreath in the corner of the green card.
    const laurel = all.filter((path) => /from '[^']*\/LaurelMark'/.test(source(path))).sort()
    assert.deepEqual(laurel, [
      'app/components/academy/board.tsx',
      'app/components/identity/Families.tsx',
      'app/components/identity/IdentityFrame.tsx',
      'app/components/identity/Overview.tsx',
      'app/dev/identity/Demo.tsx',
    ])
    // And the logo is drawn where the app has one.
    const logo = all.filter((path) => /from '[^']*\/(LyceoMark|Logo)'/.test(source(path))).sort()
    assert.deepEqual(logo, [
      'app/components/AppShell.tsx',
      'app/components/Logo.tsx',
      'app/components/landing/AcademyPreview.tsx',
      'app/components/landing/Closing.tsx',
      'app/components/landing/LearningPreview.tsx',
      'app/components/landing/LyceumSection.tsx',
      'app/components/landing/SiteNav.tsx',
      'app/components/learn/AskPanel.tsx',
      'app/components/shell/Sidebar.tsx',
      'app/components/shell/TopBar.tsx',
      'app/demo/page.tsx',
      'app/dev/figures/Gallery.tsx',
      'app/dev/reading/Gallery.tsx',
      'app/install/page.tsx',
      'app/privacy/page.tsx',
      'app/sign-in/page.tsx',
    ])
  })
})
