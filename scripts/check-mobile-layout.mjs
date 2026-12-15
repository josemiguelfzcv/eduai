import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'

// Exercise the actual local build, with no account, auth token, or external
// service. These browser measurements do not claim physical iOS device testing.
const base = new URL(process.argv[2] ?? process.env.MOBILE_TEST_BASE_URL ?? 'http://127.0.0.1:3000')
assert.ok(['http:', 'https:'].includes(base.protocol), 'Use a local HTTP(S) build')
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'This check only runs against localhost')
const origin = base.origin
const output = fileURLToPath(new URL('../test-results/mobile/', import.meta.url))
await mkdir(output, { recursive: true })

const sizes = [
  { width: 320, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 1366 },
  { width: 1440, height: 900 },
]
const reports = []
const failures = []
const started = Date.now()
const budgetMs = 85_000
const tolerance = 2

function fail(label, error) {
  const message = String(error?.message ?? error).slice(0, 1400)
  failures.push({ label, message })
  console.error(`[mobile] FAIL ${label}: ${message}`)
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 10_000 })
  const missing = await page.evaluate(async () => {
    // Load below-the-fold public images before taking a full-page artifact.
    // This changes only loading priority, not layout or content.
    const images = [...document.images].filter((image) => image.getClientRects().length > 0)
    for (const image of images) image.loading = 'eager'
    await Promise.race([
      Promise.all([document.fonts.ready, ...images.map((image) => image.decode().catch(() => {}))]),
      new Promise((resolve) => setTimeout(resolve, 7000)),
    ])
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return images.filter((image) => !image.complete || image.naturalWidth === 0).map((image) => new URL(image.currentSrc || image.src).pathname)
  })
  assert.deepEqual(missing, [], `Public images did not load: ${missing.join(', ')}`)
}

async function geometry(page) {
  return page.evaluate(() => {
    const viewport = document.documentElement.clientWidth
    const scroll = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
    return {
      inner: window.innerWidth,
      viewport,
      scroll,
      overflow: Math.max(0, scroll - viewport),
      offenders: scroll > viewport + 2 ? [...document.querySelectorAll('body *')].flatMap((element) => {
        const rect = element.getBoundingClientRect()
        if (!rect.width || rect.right <= viewport + 2) return []
        return [{ tag: element.tagName.toLowerCase(), class: String(element.className).slice(0, 110), right: Math.round(rect.right) }]
      }).slice(0, 10) : [],
    }
  })
}

async function box(page, selector) {
  return page.locator(selector).first().evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const round = (number) => Math.round(number * 10) / 10
    return {
      visible: rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none',
      x: round(rect.left), y: round(rect.top), right: round(rect.right), bottom: round(rect.bottom), width: round(rect.width), height: round(rect.height),
      font: round(parseFloat(style.fontSize)),
      client: element.clientWidth, scroll: element.scrollWidth,
    }
  })
}

function fits(label, measured, viewport, { font = 0, width = 0, height = 0, content = true } = {}) {
  assert.ok(measured.visible, `${label} is not visible`)
  assert.ok(measured.x >= -tolerance && measured.right <= viewport + tolerance,
    `${label} lies outside the viewport: ${JSON.stringify(measured)}`)
  if (content) assert.ok(measured.scroll <= measured.client + tolerance, `${label} clips its contents: ${JSON.stringify(measured)}`)
  assert.ok(measured.font >= font, `${label} text is ${measured.font}px; expected at least ${font}px`)
  assert.ok(measured.width >= width - tolerance, `${label} is only ${measured.width}px wide; expected at least ${width}px`)
  assert.ok(measured.height >= height - tolerance, `${label} is only ${measured.height}px tall; expected at least ${height}px`)
}

function pageFits(measured, expectedWidth) {
  assert.ok(Math.abs(measured.inner - expectedWidth) <= tolerance,
    `Layout viewport is ${measured.inner}px for a ${expectedWidth}px device`)
  assert.ok(measured.overflow <= tolerance, `Horizontal overflow: ${JSON.stringify(measured)}`)
}

async function screenshot(page, name, fullPage = true) {
  const url = new URL(page.url())
  assert.ok(url.origin === origin && ['/', '/dashboard', '/sign-in', '/install'].includes(url.pathname),
    'Screenshots are limited to local public/guest pages')
  await page.screenshot({ path: `${output}${name}.png`, fullPage, animations: 'disabled', timeout: 12_000 })
}

async function runCase(page, label, pageErrors, name, action, capture = true) {
  const report = { label, status: 'FAIL', measurements: {} }
  const firstError = pageErrors.length
  try {
    await action(report)
    assert.deepEqual(pageErrors.slice(firstError), [], 'Uncaught page JavaScript errors')
    report.status = 'PASS'
  } catch (error) {
    report.error = String(error?.message ?? error).slice(0, 1400)
    report.pageErrors = pageErrors.slice(firstError)
    if (report.pageErrors.length) console.error(`[mobile] JavaScript errors ${label}: ${JSON.stringify(report.pageErrors)}`)
    fail(label, error)
  } finally {
    if (capture || report.status === 'FAIL') {
      try {
        await screenshot(page, report.status === 'PASS' ? name : `${name}-failed`)
      } catch (error) {
        report.screenshotError = String(error?.message ?? error).slice(0, 400)
        if (report.status === 'PASS') {
          report.status = 'FAIL'
          fail(`${label} screenshot`, error)
        }
      }
    }
    reports.push(report)
    console.log(`[mobile] ${report.status} ${label} ${JSON.stringify(report.measurements)}`)
  }
}

for (const [engine, browserType] of Object.entries({ chromium, webkit })) {
  let browser
  try {
    browser = await browserType.launch({ headless: true, timeout: 20_000 })
    for (const viewport of sizes) {
      if (Date.now() - started > budgetMs) {
        fail(`${engine} remaining viewports`, new Error('Browser check exceeded its 85-second budget; remaining cases were not verified'))
        break
      }
      const prefix = `${engine}-${viewport.width}`
      let context
      try {
        context = await browser.newContext({
          viewport, screen: viewport, deviceScaleFactor: 1,
          isMobile: viewport.width <= 1024, hasTouch: viewport.width <= 1024,
          reducedMotion: 'reduce', colorScheme: 'light', locale: 'en-US',
          timezoneId: 'America/New_York', serviceWorkers: 'block',
        })
        let featureRequests = 0
        const blockedOrigins = new Set()
        await context.route('**/*', async (route) => {
          const request = route.request()
          const url = new URL(request.url())
          if (url.origin !== origin) {
            blockedOrigins.add(url.origin)
            return route.abort('blockedbyclient')
          }
          if (url.pathname === '/api/features' && request.method() === 'GET') {
            featureRequests++
            return route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"Sign in required"}' })
          }
          if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
            return route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"No account in browser layout tests"}' })
          }
          if (!['GET', 'HEAD'].includes(request.method())) return route.abort('blockedbyclient')
          // Next.js scripts, fonts, images and GET/RSC navigation stay real.
          return route.continue()
        })
        const page = await context.newPage()
        page.setDefaultTimeout(8000)
        page.setDefaultNavigationTimeout(15_000)
        const pageErrors = []
        page.on('pageerror', (error) => pageErrors.push({ message: error.message, stack: error.stack, url: page.url() }))

        await runCase(page, `${prefix} landing`, pageErrors, `${prefix}-landing`, async (report) => {
          await page.goto(`${origin}/`, { waitUntil: 'load' })
          await settle(page)
          const measured = await geometry(page)
          const hero = await box(page, '#hero-title')
          const footer = await box(page, '.landing-footer')
          const closing = await box(page, '.landing-closing > div')
          report.measurements = { page: measured, hero, footer, closing }
          pageFits(measured, viewport.width)
          fits('Hero title', hero, measured.viewport)
          fits('Footer', footer, measured.viewport, { width: measured.viewport })
          for (const selector of ['#top', '#academy', '#learning', '#lyceum']) {
            // Wide scenes intentionally clip their transformed decorative stage.
            fits(selector, await box(page, selector), measured.viewport, { width: measured.viewport, content: false })
          }
          if (viewport.width < 1024) {
            const header = await box(page, '.site-nav')
            const brand = await box(page, '.site-nav-brand')
            report.measurements.brand = brand
            fits('Header wordmark', brand, measured.viewport)
            assert.ok(brand.y >= header.y - tolerance && brand.bottom <= header.bottom + tolerance, `Header wordmark is vertically clipped: ${JSON.stringify({ header, brand })}`)
            fits('Compact hero title', hero, measured.viewport, { font: 44 })
            fits('Closing invitation', closing, measured.viewport, { width: measured.viewport * 0.7 })
            const type = {}
            report.measurements.type = type
            for (const selector of ['#academy-title', '#learning-title', '#lyceum-title']) {
              const value = await box(page, selector)
              type[selector] = value.font
              fits(selector, value, measured.viewport, { font: 30 })
            }
            for (const selector of ['.landing-hero-description', '.landing-academy .landing-description', '.landing-learning .landing-description', '.landing-lyceum .landing-description', '.landing-closing > div > p + p']) {
              const value = await box(page, selector)
              type[selector] = value.font
              fits(selector, value, measured.viewport, { font: 16 })
            }
            for (const selector of ['.landing-academy-preview', '.landing-learning-preview', '.landing-footer-grid > #about']) {
              fits(selector, await box(page, selector), measured.viewport, { width: measured.viewport * 0.7 })
            }
            for (const selector of ['.landing-footer-grid nav[aria-label="Product"]', '.landing-footer-grid nav[aria-label="Resources"]']) {
              fits(selector, await box(page, selector), measured.viewport, { width: 110 })
            }
            const heroTargets = await page.locator('.landing-hero-actions a, .landing-hero-actions button').evaluateAll((elements) => elements.map((element) => {
              const rect = element.getBoundingClientRect()
              return { width: rect.width, height: rect.height }
            }))
            assert.equal(heroTargets.length, 2, 'Hero must retain its two real actions')
            assert.ok(heroTargets.every((target) => target.width >= 44 && target.height >= 44), 'Hero actions must be 44px touch targets')
            report.measurements.type = type
            report.measurements.heroTargets = heroTargets
          } else {
            assert.equal((await box(page, '.landing-academy-preview')).visible, false, 'Compact sample must not replace the approved wide scene')
          }
        })

        if (viewport.width < 1024) {
          await runCase(page, `${prefix} navigation`, pageErrors, `${prefix}-navigation`, async (report) => {
            const opener = page.getByRole('button', { name: 'Open navigation', exact: true })
            const trigger = await box(page, '.site-nav-mobile-actions .site-nav-menu-button')
            fits('Menu trigger', trigger, viewport.width, { width: 44, height: 44 })
            const login = await box(page, '.site-nav-mobile-actions .site-nav-entry')
            fits('Entry link', login, viewport.width, { width: 44, height: 44 })
            await opener.tap()
            const dialog = page.locator('#site-navigation-mobile')
            await dialog.waitFor({ state: 'visible' })
            assert.equal(await opener.getAttribute('aria-expanded'), 'true')
            const sheet = await box(page, '#site-navigation-mobile')
            const close = await box(page, '#site-navigation-mobile button[aria-label="Close navigation"]')
            fits('Navigation sheet', sheet, viewport.width)
            fits('Menu close', close, viewport.width, { width: 44, height: 44 })
            const links = await dialog.locator('a').evaluateAll((elements) => elements.map((element) => {
              const rect = element.getBoundingClientRect()
              return { width: rect.width, height: rect.height }
            }))
            assert.ok(links.length >= 7 && links.every((link) => link.width >= 44 && link.height >= 44), 'Menu links must be 44px touch targets')
            report.measurements = { trigger, login, sheet, close, links: links.length, minLinkHeight: Math.min(...links.map((link) => link.height)) }
            await screenshot(page, `${prefix}-menu`, false)
            await dialog.getByRole('button', { name: 'Close navigation', exact: true }).tap()
            await dialog.waitFor({ state: 'detached' })
            assert.equal(await opener.getAttribute('aria-expanded'), 'false')
            await opener.tap()
            await dialog.waitFor({ state: 'visible' })
            await dialog.getByRole('link', { name: 'How Lyceo works', exact: true }).tap()
            await dialog.waitFor({ state: 'detached' })
            await page.waitForURL((url) => url.pathname === '/' && url.hash === '#academy')
            pageFits(await geometry(page), viewport.width)
          }, false)
        }

        await runCase(page, `${prefix} guest entry`, pageErrors, `${prefix}-entry`, async (report) => {
          const previousRequests = featureRequests
          // The guest redirects on hydration; wait for the initial response,
          // then for the destination instead of a superseded page's load event.
          await page.goto(`${origin}/dashboard`, { waitUntil: 'commit' })
          await page.waitForURL((url) => url.pathname === '/sign-in')
          await page.getByRole('button', { name: 'Continue with Google', exact: true }).waitFor({ state: 'visible' })
          await settle(page)
          const measured = await geometry(page)
          const title = await box(page, '#sign-in-title')
          const control = await box(page, 'main section button')
          report.measurements = { page: measured, title, control, path: new URL(page.url()).pathname, feature401s: featureRequests - previousRequests }
          assert.ok(featureRequests > previousRequests, 'Guest navigation must exercise the mocked features 401')
          pageFits(measured, viewport.width)
          fits('Entry title', title, measured.viewport, { font: 32 })
          fits('Sign-in control', control, measured.viewport, { width: 44, height: 44, font: 16 })
          assert.equal(await page.locator('#hero-title').count(), 0, 'Guest entry must not land on the marketing homepage')
          assert.equal(await page.getByRole('button', { name: 'Continue with Google', exact: true }).isEnabled(), true)
          // Deliberately do not press Google or create a synthetic session.
        })

        await runCase(page, `${prefix} install`, pageErrors, `${prefix}-install`, async (report) => {
          await page.goto(`${origin}/install`, { waitUntil: 'load' })
          await settle(page)
          const measured = await geometry(page)
          const title = await box(page, 'main h1')
          const content = await page.locator('main').innerText()
          const entry = page.getByRole('link', { name: 'Open Lyceo', exact: true })
          const hrefs = await entry.evaluateAll((elements) => elements.map((element) => element.getAttribute('href')))
          report.measurements = { page: measured, title, academyLinks: hrefs.length, explicitlyWebApp: /web app/i.test(content) }
          pageFits(measured, viewport.width)
          fits('Install title', title, measured.viewport, { font: 32 })
          assert.ok(hrefs.length >= 1 && hrefs.every((href) => href === '/dashboard'), 'Install entry must open /dashboard')
          assert.match(content, /web app/i, 'Installation must identify the web app')
          assert.match(content, /opening a link does not install it/i, 'Opening a page must not be presented as installing an app')
          assert.match(content, /Add to Home Screen/i)
        })
        console.log(`[mobile] ${prefix} network: features401=${featureRequests}, blocked external origins=${blockedOrigins.size}`)
      } catch (error) {
        fail(`${prefix} browser context`, error)
      } finally {
        await context?.close().catch((error) => fail(`${prefix} close`, error))
      }
    }
  } catch (error) {
    fail(`${engine} launch`, error)
  } finally {
    await browser?.close().catch((error) => fail(`${engine} close`, error))
  }
}

await writeFile(`${output}measurements.json`, JSON.stringify({
  origin, engines: ['chromium', 'webkit'], viewports: sizes, elapsedMs: Date.now() - started,
  reports, failures, physicalDeviceValidation: false,
}, null, 2))
console.log(`[mobile] ${reports.filter((report) => report.status === 'PASS').length}/${reports.length} checks passed; ${failures.length} failures; artifacts: test-results/mobile`)
if (failures.length) process.exitCode = 1
