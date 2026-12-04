import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GENERATED_ID, readGeneratedLesson } from '../app/dev/reading/generated'
import { cannedAnswers, FIGURES_LIMITS, LESSON_MODEL } from '../bench/figures/harness'
import { lessonFiles } from '../bench/figures/report'
import { runAll } from '../bench/figures/run'
import { fakeProviders } from '../bench/teach/fake'
import { Ledger } from '../bench/teach/ledger'
import { checkSection, drawnFigures } from '../app/lib/lesson-checks'
import { parseSection } from '../app/lib/written-lesson'

// A lesson written by a run of the figures evaluation, opened in the reading preview from its file. The file is a
// model's output and whatever else someone picks: it is read without trusting any of it.

describe('opening a generated lesson in the reading preview', () => {
  test('the file a run writes opens as a lesson, with its sections in order and its figures drawable', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'lyceo-generated-test-'))
    const fake = fakeProviders(cannedAnswers())
    const result = await runAll({
      ledger: new Ledger(join(outDir, 'ledger.jsonl'), FIGURES_LIMITS, 'test-run'),
      fetch: fake.fetch,
      keys: { anthropicKey: 'dry', openaiKey: 'dry' },
      outDir,
      runId: 'test-run',
      dryRun: true,
      model: LESSON_MODEL,
      parts: { controls: false, pairs: false, plansOff: false },
    })
    const files = lessonFiles(result).filter((f) => f.name.endsWith('.json'))
    assert.deepEqual(files.map((f) => f.name), ['normal-distribution.json', 'binary-search-trees.json', 'the-gradient.json'])
    for (const file of files) {
      const read = readGeneratedLesson(file.content)
      assert.ok(read.ok)
      const { lesson } = read
      assert.equal(lesson.id, GENERATED_ID)
      assert.equal(lesson.subject, 'Generated')
      assert.deepEqual(lesson.asked, [])
      assert.deepEqual(lesson.sections.map((s) => s.id), lesson.sections.map((_, i) => `g${i + 1}`))
      const drawn = lesson.sections.flatMap((s) => drawnFigures(parseSection(s.id, s.text)))
      assert.ok(drawn.length >= 1, `${file.name} has a figure to look at`)
      for (const s of lesson.sections) assert.equal(checkSection(s.text, { id: s.id, title: s.title, kind: 'summary', minutes: 3, concepts: [], workedExample: false }).ok, true)
    }
  })

  test('anything else is refused with a sentence, and nothing of it is taken on trust', () => {
    const refused = (text: string) => {
      const read = readGeneratedLesson(text)
      assert.equal(read.ok, false)
      return read.ok ? '' : read.message
    }
    assert.match(refused('not json at all'), /isn’t JSON/)
    assert.match(refused('[1, 2, 3]'), /isn’t a lesson written by the figures evaluation/)
    assert.match(refused('{"title":"A lesson","sections":[{"title":"One","text":"Text."}]}'), /isn’t a lesson written by the figures evaluation/)
    assert.match(refused('{"lyceoGeneratedLesson":1,"sections":[]}'), /has no written sections/)
    assert.match(refused('{"lyceoGeneratedLesson":1,"sections":[{"title":"One","text":42},null,"x"]}'), /has no written sections/)
    assert.match(refused(`{"lyceoGeneratedLesson":1,"sections":[{"text":"${'x'.repeat(2_000_001)}"}]}`), /too large/)
    // What a file says about itself is cut to size and never used as an id or as markup.
    const read = readGeneratedLesson(
      JSON.stringify({
        lyceoGeneratedLesson: 1,
        id: '../../etc',
        title: `A title\nover lines <script>alert(1)</script> ${'long '.repeat(80)}`,
        course: 7,
        sections: [...Array.from({ length: 30 }, (_, i) => ({ id: '__proto__', title: '', text: `Section ${i + 1}.` })), { title: 'Empty', text: '   ' }],
      }),
    )
    assert.ok(read.ok)
    assert.equal(read.lesson.id, GENERATED_ID)
    assert.equal(read.lesson.title.length, 200)
    assert.doesNotMatch(read.lesson.title, /\n/)
    assert.equal(read.lesson.course, 'Figures evaluation')
    assert.equal(read.lesson.sections.length, 20)
    assert.deepEqual(read.lesson.sections.slice(0, 2).map((s) => [s.id, s.title]), [['g1', 'Section 1'], ['g2', 'Section 2']])
  })
})
