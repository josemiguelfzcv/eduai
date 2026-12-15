import assert from 'node:assert/strict'
import test from 'node:test'
import { HttpError } from '../app/lib/server/auth'
import { ModelConfigError } from '../app/lib/server/models'
import { syntheticPdf } from '../bench/teach/pdf'
import { readExamPdf, readExamMaterial } from '../app/lib/server/exam-pdf'

const user = '62be36dc-e6aa-4892-9a38-4ae677c519f9'
const filename = 'Review problems.pdf'
const mixed = () => syntheticPdf([
  { lines: ['Native instructions about review problems.'] },
  { lines: ['Scanned with a phone'], image: true },
  { lines: [], image: true },
  { lines: [] },
  { lines: ['End of the review.'] },
])

test('native text, photographed equations next to a text header, and continuation pages keep their order', async () => {
  const seen: number[] = []
  const formula = String.raw`P(X \ge t) \le \frac{E[X]}{t}`
  const read = async (owner: string, image: Uint8Array, page: number) => {
    assert.equal(owner, user)
    assert.deepEqual([...image.slice(0, 2)], [0xff, 0xd8])
    seen.push(page)
    return { status: 'transcribed' as const, text: page === 2 ? 'Scanned with a phone. ' + formula : 'Next exercise.' }
  }
  const first = await readExamPdf(mixed(), filename, user, 1, true, read)
  assert.deepEqual(first, { totalPages: 5, nextPage: 3, text: 'Native instructions about review problems.\n\nScanned with a phone. ' + formula })
  const second = await readExamPdf(mixed(), filename, user, 3, true, read)
  assert.equal(second.nextPage, 4)
  assert.equal(second.text, 'Next exercise.')
  const last = await readExamPdf(mixed(), filename, user, 4, true, read)
  assert.equal(last.nextPage, null)
  assert.equal(last.text, 'End of the review.')
  assert.deepEqual(seen, [2, 3])
})

test('unreadable scans identify the file and page; empty or damaged PDFs fail clearly', async () => {
  await assert.rejects(readExamPdf(mixed(), filename, user, 3, true,
    async () => ({ status: 'unreadable', text: '' })), /unreadable on page 3 of Review problems.pdf/)
  await assert.rejects(readExamPdf(syntheticPdf([{ lines: [] }]), filename, user), /no readable text or formulas/)
  await assert.rejects(readExamPdf(new Uint8Array([1, 2]), filename, user), /Could not open/)
  await assert.rejects(readExamPdf(mixed(), filename, user, 0), /Choose a page/)
})

test('older text materials remain usable and a foreign storage key cannot supply a scan', async () => {
  const material = { id: 1, title: filename, text: 'Previous reading', kind: 'pdf', status: 'extracted', storage_key: null }
  assert.equal((await readExamMaterial(user, material, 1)).text, 'Previous reading')
  await assert.rejects(readExamMaterial(user, { ...material, storage_key: 'materials/another-user/1', text: null }, 1), /no readable text or saved PDF/)
})

const lines = ['Our research studies differential privacy and algorithmic fairness.', 'Students will use these methods to evaluate real machine learning systems.']
const body = lines.join('\n')
const illustrated = () => syntheticPdf([{ lines, image: true }])

test('a mixed lecture keeps the original text alongside visual formulas and documents an image-only failure', async () => {
  const formula = String.raw`$\frac{x^2}{2}$`
  const result = await readExamPdf(illustrated(), filename, user, 1, true, async (_, __, page, native) => {
    assert.equal(page, 1)
    assert.equal(native, body)
    return { status: 'transcribed', text: formula }
  }, 'lecture')
  assert.equal(result.text, body + '\n' + formula)
  const failed = async () => { throw new Error('private provider payload') }
  const fallback = await readExamPdf(illustrated(), filename, user, 1, true, failed, 'lecture')
  assert.deepEqual(fallback, { totalPages: 1, nextPage: null, text: body, nativeOnlyPages: [1] })
  await assert.rejects(readExamPdf(illustrated(), filename, user, 1, true, failed, 'review_problems'), /document model could not transcribe page 1/)
  await assert.rejects(readExamPdf(mixed(), filename, user, 2, true, failed, 'lecture'), /document model could not transcribe page 2/)
  const limited = new HttpError(429, 'Daily study limit')
  await assert.rejects(readExamPdf(illustrated(), filename, user, 1, true, async () => { throw limited }, 'lecture'), e => e === limited)
})

test('a failed scan names the missing configuration without exposing the provider request', async () => {
  const run = (error: Error) => readExamPdf(mixed(), filename, user, 3, true, async () => { throw error }, 'review_problems')
  await assert.rejects(run(new ModelConfigError("Document model needs OPENAI_API_KEY, which isn't set.")), /requires OPENAI_API_KEY/)
  await assert.rejects(run(new Error('private provider payload')), e =>
    e instanceof HttpError && e.status === 502 && e.message.includes('page 3') && !e.message.includes('private provider payload'))
})

const shortSlide = ['Early Application: Bag of Words and Spam Filtering', 'Represent each email as a collection of words...', '15']
const unreadable = async () => ({ status: 'unreadable' as const, text: '' })

test('a short lecture caption survives an unreadable illustration, in both batched and whole-PDF reads', async () => {
  const pdf = () => syntheticPdf([
    { lines: shortSlide, image: true },
    { lines: ['Scanned with a phone', 'Page 2 of 3'], image: true },
    { lines: ['Bayes rule'], image: true },
  ])
  const read = async (_user: string, _image: Uint8Array, page: number) =>
    page === 3 ? { status: 'transcribed' as const, text: 'P(A|B) = P(B|A) P(A) / P(B)' } : unreadable()
  for (const role of ['lecture', 'reading'] as const) {
    const whole = await readExamPdf(pdf(), filename, user, 1, false, read, role)
    assert.deepEqual(whole.nativeOnlyPages, [1, 2])
    assert.match(whole.text, /Represent each email as a collection of words/)
    assert.match(whole.text, /P\(A\|B\)/)
    assert.doesNotMatch(whole.text, /Scanned with a phone|Page 2 of 3/)
    const chunks = []
    const flagged = []
    let next: number | null = 1
    while (next !== null) {
      const batch = await readExamPdf(pdf(), filename, user, next, true, read, role)
      if (batch.text) chunks.push(batch.text)
      flagged.push(...(batch.nativeOnlyPages ?? []))
      next = batch.nextPage
    }
    assert.equal(chunks.join('\n\n'), whole.text)
    assert.deepEqual(flagged, whole.nativeOnlyPages)
  }
})

test('an image-only slide can be skipped, but an entire illegible source cannot count as evidence', async () => {
  const onlyImage = () => syntheticPdf([{ lines: ['CamScanner', 'Page 15 of 74'], image: true }])
  for (const status of ['unreadable', 'blank'] as const) {
    await assert.rejects(readExamPdf(onlyImage(), filename, user, 1, true, async () => ({ status, text: '' }), 'lecture'),
      /no readable text or formulas/)
  }
  const deck = syntheticPdf([{ lines: [], image: true }, { lines: ['A readable slide follows.'] }])
  const first = await readExamPdf(deck, filename, user, 1, true, unreadable, 'lecture')
  assert.deepEqual(first, { text: '', nextPage: 2, totalPages: 2, nativeOnlyPages: [1] })
  for (const role of ['review_problems', 'practice_final'] as const) {
    await assert.rejects(readExamPdf(syntheticPdf([{ lines: shortSlide, image: true }]), filename, user, 1, true, unreadable, role),
      /unreadable on page 1/)
  }
})
