import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'

// These tests exercise the browser handoff, not a native HEIC decoder. A real
// Safari/device check is still needed for the picker, camera and image codec.
function photoBrowser(t: TestContext, decodes = true) {
  const descriptors = {
    Image: Object.getOwnPropertyDescriptor(globalThis, 'Image'),
    document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
  }
  const encodings: [string, number][] = []
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }),
    toDataURL: (type: string, quality: number) => {
      encodings.push([type, quality])
      return 'data:image/jpeg;base64,bounded-photo'
    },
  }
  class PhoneImage {
    src = ''
    naturalWidth = 4800
    naturalHeight = 6000
    async decode() {
      if (!decodes) throw new Error('Codec unavailable')
    }
  }
  Object.defineProperty(globalThis, 'Image', { value: PhoneImage, configurable: true })
  Object.defineProperty(globalThis, 'document', {
    value: { createElement: (tag: string) => { assert.equal(tag, 'canvas'); return canvas } },
    configurable: true,
  })
  const create = t.mock.method(URL, 'createObjectURL', () => 'blob:phone-photo')
  const revoke = t.mock.method(URL, 'revokeObjectURL', () => {})
  t.after(() => {
    for (const [name, descriptor] of Object.entries(descriptors)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    }
  })
  return { canvas, encodings, create, revoke }
}

test('the answer editor offers a photo-library picker separately from the rear camera', async () => {
  const { Editor } = await import('../../app/components/exams/Focus')
  const html = renderToStaticMarkup(
    <Editor text="" change={() => {}} photo={async () => ''} disabled={false} rich />,
  )
  const inputs = html.match(/<input\b[^>]*type="file"[^>]*>/g) ?? []
  assert.equal(inputs.length, 2)
  assert.match(inputs[0], /image\/heic/)
  assert.doesNotMatch(inputs[0], /capture=/)
  assert.match(inputs[1], /capture="environment"/)
  assert.match(html, /Take photo/)
})

test('decoded phone photos become bounded JPEGs even when a HEIC file has no MIME type', async (t) => {
  const { photoData } = await import('../../app/components/exams/Focus')
  const { canvas, encodings, revoke } = photoBrowser(t)
  for (const type of ['image/heic', '']) {
    const data = await photoData(new File(['photo'], 'answer.HEIC', { type }))
    assert.equal(data, 'data:image/jpeg;base64,bounded-photo')
  }
  assert.deepEqual([canvas.width, canvas.height], [1600, 2000])
  assert.deepEqual(encodings, [['image/jpeg', 0.85], ['image/jpeg', 0.85]])
  assert.equal(revoke.mock.callCount(), 2)
  assert.deepEqual(revoke.mock.calls[0].arguments, ['blob:phone-photo'])
})

test('an unsupported phone codec gives an actionable fallback and releases the local photo', async (t) => {
  const { photoData } = await import('../../app/components/exams/Focus')
  const { encodings, revoke } = photoBrowser(t, false)
  await assert.rejects(
    photoData(new File(['photo'], 'answer.heic', { type: 'image/heic' })),
    /Choose a JPEG or PNG image, or take a new photo/,
  )
  assert.equal(encodings.length, 0)
  assert.equal(revoke.mock.callCount(), 1)
})

test('a non-photo attachment is rejected before image decoding starts', async (t) => {
  const { photoData } = await import('../../app/components/exams/Focus')
  const { create } = photoBrowser(t)
  await assert.rejects(
    photoData(new File(['document'], 'answer.pdf', { type: 'application/pdf' })),
    /Choose a JPEG, PNG, WebP or HEIC photo/,
  )
  assert.equal(create.mock.callCount(), 0)
})
