import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { LyceoMark } from '../../app/components/LyceoMark'

// The landing's cover as the page draws it. (How it moves is looked at in a browser; tests/landing-cover.test.ts
// holds its pictures and its rules. The logo has its own tests.)

const root = join(__dirname, '../..')
const source = (path: string) => readFileSync(join(root, path), 'utf8')
const outline = (markup: string) => /<path d="([^"]+)"/.exec(markup)?.[1] ?? ''

describe('the landing’s cover', () => {
  let Hero: typeof import('../../app/components/landing/Hero').Hero
  let SiteNav: typeof import('../../app/components/landing/SiteNav').SiteNav
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    Hero = (await import('../../app/components/landing/Hero')).Hero
    SiteNav = (await import('../../app/components/landing/SiteNav')).SiteNav
  })

  test('shows the terrace at sunset, sharp on dense screens, keeping its top', () => {
    const html = renderToStaticMarkup(<Hero />)
    const image = /<img[^>]*>/.exec(html)?.[0] ?? ''
    assert.match(image, / src="\/images\/lyceo\/landing\/01_cover_terrace_at_sunset\.webp"/)
    assert.match(
      image,
      / srcSet="\/images\/lyceo\/landing\/01_cover_terrace_at_sunset\.webp 1668w, \/images\/lyceo\/landing\/01_cover_terrace_at_sunset_2x\.webp 3336w"/,
    )
    assert.match(image, / sizes="100vw"/)
    assert.match(image, / width="1668" height="1082"/)
    assert.match(image, / alt=""/)
    assert.match(image, /object-position:50% 0%/)
    // The canvas that moves it lies over the image and says nothing to a screen reader.
    assert.match(html, /<canvas aria-hidden="true"[^>]*><\/canvas>/)
    assert.equal((html.match(/<img/g) ?? []).length, 1)
  })

  test('the words are real text over the picture, as the cover sets them', () => {
    const html = renderToStaticMarkup(<Hero />)
    assert.match(html, /<h1 id="hero-title"[^>]*>For minds<br\/>in <em class="italic">motion\.<\/em><\/h1>/)
    assert.match(html, />The Lyceum, reimagined<\/p>/)
    assert.ok(html.includes('Inspired by the thinkers of yesterday.<br/>Built for the curious minds of tomorrow.'))
    assert.match(html, /<button type="button"[^>]*>Enter the Academy<svg/)
    assert.match(html, /<a href="#academy"[^>]*>Explore Lyceo<\/a>/)
    // Nothing of the old cover's light is left behind (the sun's rays are the scene's now).
    assert.ok(!html.includes('sun-breathe'))
    assert.ok(!source('app/globals.css').includes('sun-breathe'))
  })

  test('under its two buttons, in plain sight, are the ways into the two workspaces', () => {
    const html = renderToStaticMarkup(<Hero />)
    // Four things to press on the cover, in this order: the cover's own two, then a smaller row of two.
    const pressed = [...html.matchAll(/<(?:a href="([^"]+)"|button type="button")[^>]*>([^<]+)</g)].map((m) => `${m[2]} → ${m[1] ?? 'sign-in'}`)
    assert.deepEqual(pressed, ['Enter the Academy → sign-in', 'Explore Lyceo → #academy', 'Professors log in → /professors/login', 'Business log in → /business/login'])
    const rows = [...html.matchAll(/<div class="absolute flex items-center" style="([^"]*)">/g)].map((m) => m[1])
    assert.equal(rows.length, 2)
    assert.match(rows[0], /top:min\(36\.571cqw, 64\.825cqh, 732\.0px\)/)
    assert.match(rows[1], /top:min\(40\.528cqw, 71\.838cqh, 811\.2px\)/)
    // They are links, each a pill a size below the cover's, and their letters never fall under 13px.
    for (const label of ['Professors log in', 'Business log in']) {
      const pill = new RegExp(`<a href="/(?:professors|business)/login" class="([^"]*)" style="([^"]*)">${label}</a>`).exec(html)
      assert.ok(pill, label)
      assert.match(pill[1], /\brounded-full border-\[1\.5px\][^"]*\bbg-\[#f6ede2\]\/80 font-display\b/)
      assert.match(pill[2], /height:min\(2\.278cqw, 4\.038cqh, 45\.6px\)/)
      assert.match(pill[2], /font-size:max\(13px, min\(/)
    }
  })

  test('the menu: the logo, the four places, then Log in, all of it over the sky', () => {
    const html = renderToStaticMarkup(<SiteNav />)
    const brand = html.indexOf('aria-label="Lyceo, back to the top"')
    const nav = html.indexOf('<nav aria-label="Lyceo"')
    const login = html.indexOf('>Log in</button>')
    assert.ok(brand > 0 && nav > brand && login > nav)
    // The logo is the mark and the name.
    const link = html.slice(brand, nav)
    assert.equal(outline(link), outline(renderToStaticMarkup(<LyceoMark />)))
    assert.match(link, />Lyceo<\/span><\/a>/)
    // Log in follows the menu in the same row, so it can never run into it.
    assert.match(html, /<\/nav><button type="button" class="[^"]*shrink-0[^"]*"[^>]*>Log in<\/button><\/div><\/header>$/)
    for (const place of ['Product', 'The Lyceum', 'Resources', 'About']) assert.ok(html.slice(nav, login).includes(place), place)
  })

  test('the lettering is the design’s: the display face throughout, Log in as an outline', () => {
    const hero = renderToStaticMarkup(<Hero />)
    assert.match(hero, /<h1 id="hero-title" class="[^"]*font-display font-medium[^"]*"/)
    const html = renderToStaticMarkup(<SiteNav />)
    assert.match(html, /<nav aria-label="Lyceo" class="flex items-center font-display[^"]*"/)
    const login = /<button type="button" class="([^"]*)"[^>]*>Log in<\/button>/.exec(html)?.[1] ?? ''
    assert.match(login, /\bborder-\[1\.5px\] border-\[#1d2f1a\]\/75 bg-transparent font-display\b/)
    // The menu that drops from Product keeps its own setting.
    assert.match(source('app/components/landing/SiteNav.tsx'), /p-2 font-sans text-\[15px\] font-medium shadow-xl \[font-variation-settings:normal\]/)
  })
})
