import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import manifest from '../app/manifest'
import { GET, generateStaticParams } from '../app/mobile-icon/[size]/route'

test('the installable app opens the authenticated academy and supports portrait or landscape', () => {
  const app = manifest()
  assert.equal(app.id, '/')
  assert.equal(app.scope, '/')
  assert.equal(app.start_url, '/dashboard')
  assert.equal(app.display, 'standalone')
  assert.equal(app.orientation, undefined)
  assert.ok(app.icons?.some((icon) => icon.sizes === '192x192' && icon.type === 'image/png'))
  assert.ok(app.icons?.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'))
})

test('every advertised app icon is a PNG of its declared dimensions, without account access', async () => {
  const params = generateStaticParams()
  for (const { size } of params) {
    const response = await GET(new Request(`https://lyceo.example/mobile-icon/${size}`), { params: Promise.resolve({ size }) })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'image/png')
    const data = Buffer.from(await response.arrayBuffer())
    assert.deepEqual([...data.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    const expected = size === 'maskable' ? 512 : Number(size)
    assert.equal(data.readUInt32BE(16), expected)
    assert.equal(data.readUInt32BE(20), expected)
  }
  const missing = await GET(new Request('https://lyceo.example/mobile-icon/9999'), { params: Promise.resolve({ size: '9999' }) })
  assert.equal(missing.status, 404)
})

type WorkerEvent = {
  request?: { url: string; method: string; mode: string }
  waitUntil?: (promise: Promise<unknown>) => void
  respondWith?: (promise: Promise<Response>) => void
}

function worker(network: (request: unknown) => Promise<Response>, cached = new Response('Public offline page')) {
  const events = new Map<string, (event: WorkerEvent) => void>()
  const writes: string[] = []
  const deleted: string[] = []
  const cache = {
    add: async (request: Request) => { writes.push(request.url) },
    match: async (url: string) => url === '/offline.html' ? cached : undefined,
    put: async () => { throw new Error('Student content must never be cached') },
  }
  runInNewContext(readFileSync('public/lyceo-sw.js', 'utf8'), {
    URL, Response,
    Request: class extends Request {
      constructor(url: string, options: RequestInit) { super(new URL(url, 'https://lyceo.example'), options) }
    },
    fetch: network,
    caches: {
      open: async () => cache,
      keys: async () => ['lyceo-public-shell-v0', 'lyceo-public-shell-v1', 'some-other-app'],
      delete: async (key: string) => { deleted.push(key); return true },
    },
    self: {
      location: { origin: 'https://lyceo.example' },
      clients: { claim: async () => {} },
      addEventListener: (name: string, handler: (event: WorkerEvent) => void) => { events.set(name, handler) },
    },
  })
  return { events, writes, deleted }
}

test('installation stores only the public offline page and updates remove only Lyceo shell caches', async () => {
  const app = worker(async () => new Response('online'))
  let pending: Promise<unknown> | undefined
  app.events.get('install')!({ waitUntil: (promise) => { pending = promise } })
  await pending
  assert.deepEqual(app.writes, ['https://lyceo.example/offline.html'])
  app.events.get('activate')!({ waitUntil: (promise) => { pending = promise } })
  await pending
  assert.deepEqual(app.deleted, ['lyceo-public-shell-v0'])
})

test('student navigation always uses the network and never writes the returned account content to cache', async () => {
  const online = new Response('Private student course')
  let calls = 0
  const app = worker(async () => { calls++; return online })
  let response: Promise<Response> | undefined
  app.events.get('fetch')!({
    request: { url: 'https://lyceo.example/courses/12', method: 'GET', mode: 'navigate' },
    respondWith: (promise) => { response = promise },
  })
  assert.equal(await response, online)
  assert.equal(calls, 1)
  assert.deepEqual(app.writes, [])
})

test('network failure gives only the generic fallback, while API calls and writes are never intercepted', async () => {
  const cached = new Response('Public offline page')
  const app = worker(async () => { throw new Error('Offline') }, cached)
  let response: Promise<Response> | undefined
  app.events.get('fetch')!({
    request: { url: 'https://lyceo.example/exam-readiness?exam=3', method: 'GET', mode: 'navigate' },
    respondWith: (promise) => { response = promise },
  })
  assert.equal(await response, cached)
  for (const request of [
    { url: 'https://lyceo.example/api/exam-practice/3', method: 'POST', mode: 'cors' },
    { url: 'https://lyceo.example/api/exam-practice/3', method: 'GET', mode: 'navigate' },
    { url: 'https://lyceo.example/courses/12', method: 'GET', mode: 'cors' },
    { url: 'https://accounts.example/signin', method: 'GET', mode: 'navigate' },
  ]) {
    let intercepted = false
    app.events.get('fetch')!({ request, respondWith: () => { intercepted = true } })
    assert.equal(intercepted, false, request.url + ' ' + request.method)
  }
  assert.deepEqual(app.writes, [])
})
