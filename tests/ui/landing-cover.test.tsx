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
  let LogInWays: typeof import('../../app/components/landing/SiteNav').LogInWays
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    Hero = (await import('../../app/components/landing/Hero')).Hero
    ;({ SiteNav, LogInWays } = await import('../../app/components/landing/SiteNav'))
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

  test('the cover has its own two buttons to press and nothing else: the ways into the workspaces are under Log in', () => {
    const html = renderToStaticMarkup(<Hero />)
    const pressed = [...html.matchAll(/<(?:a href="([^"]+)"|button type="button")[^>]*>([^<]+)</g)].map((m) => `${m[2]} → ${m[1] ?? 'sign-in'}`)
    assert.deepEqual(pressed, ['Enter the Academy → sign-in', 'Explore Lyceo → #academy'])
    const rows = [...html.matchAll(/<div class="landing-hero-actions absolute flex items-center" style="([^"]*)">/g)].map((m) => m[1])
    assert.equal(rows.length, 1)
    assert.match(rows[0], /top:min\(36\.571cqw, 64\.825cqh, 732\.0px\)/)
    assert.ok(!/log in|professors|business/i.test(html))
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
    // Log in follows the menu in the same row, so it can never run into it. It says that it opens a menu, and until
    // it is pressed neither it nor Product has one open.
    assert.match(
      html,
      /<\/nav><div class="relative shrink-0"><button type="button" aria-expanded="false" aria-haspopup="menu" class="[^"]*"[^>]*>Log in<\/button><\/div><\/div><div class="site-nav-mobile-actions">/,
    )
    assert.ok(!html.includes('role="menu"'))
    for (const place of ['Product', 'The Lyceum', 'Resources', 'About']) assert.ok(html.slice(nav, login).includes(place), place)
    // A phone has a direct way into the app and an explicitly labelled navigation control, rather than tiny links.
    assert.match(html, /<a class="site-nav-entry" href="\/sign-in">Log in<\/a>/)
    assert.match(html, /<button type="button" class="site-nav-menu-button" aria-label="Open navigation" aria-controls="site-navigation-mobile" aria-expanded="false" aria-haspopup="dialog"/)
  })

  test('Log in opens the ways in: a student’s sign-in, then the two workspaces, each named as a preview', () => {
    const html = renderToStaticMarkup(<LogInWays onPick={() => {}} />)
    // A sheet under Log in, on the same paper as the one Product drops.
    assert.match(html, /^<div role="menu" aria-label="Log in" class="absolute right-0 top-\[calc\(100%\+10px\)\] max-sm:left-0 max-sm:right-auto [^"]*\bbg-\[#fbf6ee\] p-2 font-sans\b/)
    const ways = [...html.matchAll(/<(a|button)\b[^>]*>(.*?)<\/\1>/g)].map((m) => {
      assert.match(m[0], / role="menuitem"/)
      const words = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      return `${words} → ${/ href="([^"]+)"/.exec(m[0])?.[1] ?? 'sign-in'}`
    })
    assert.deepEqual(ways, ['Students Sign in with Google → sign-in', 'Professors Lyceo Professors preview → /professors/login', 'Business Lyceo Business preview → /business/login'])
    // The student's is the site's own sign-in button, so the flow is the one every other button starts.
    assert.match(html, /<button type="button" role="menuitem" class="[^"]*\bw-full text-left\b[^"]*">/)
    assert.ok(!/<input|<form/.test(html))
    // On a phone it is as wide as the window leaves it after the logo.
    assert.match(html, /style="width:min\(18rem, calc\(100vw - min\(32\.614vw, 57\.811svh, 652\.8px\) - 16px\)\)"/)
    // The bar shows it only while Log in is open and nobody is signed in; with a session, My Academy stands there.
    const bar = source('app/components/landing/SiteNav.tsx')
    assert.ok(bar.includes("{open === 'login' && !signedIn && <LogInWays onPick={() => setOpen(null)} />}"))
    assert.match(bar, /\{signedIn \? \(\s*<Link href="\/dashboard" className=\{`\$\{pill\} no-underline`\} style=\{pillSize\}>\s*My Academy\s*<\/Link>/)
  })

  test('the lettering is the design’s: the display face throughout, Log in as an outline', () => {
    const hero = renderToStaticMarkup(<Hero />)
    assert.match(hero, /<h1 id="hero-title" class="[^"]*font-display font-medium[^"]*"/)
    const html = renderToStaticMarkup(<SiteNav />)
    assert.match(html, /<nav aria-label="Lyceo" class="flex items-center font-display[^"]*"/)
    const login = /<button type="button" aria-expanded="false" aria-haspopup="menu" class="([^"]*)"[^>]*>Log in<\/button>/.exec(html)?.[1] ?? ''
    assert.match(login, /\bborder-\[1\.5px\] border-\[#1d2f1a\]\/75 bg-transparent font-display\b/)
    // The sheets that drop from Product and from Log in keep their own setting.
    assert.match(source('app/components/landing/SiteNav.tsx'), /p-2 font-sans text-\[15px\] font-medium shadow-xl \[font-variation-settings:normal\]/)
  })
})
