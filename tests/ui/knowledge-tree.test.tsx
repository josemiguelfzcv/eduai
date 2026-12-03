import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { TreeInspector, type TreeActions } from '../../app/components/knowledge/TreeInspector'
import { TreeList } from '../../app/components/knowledge/TreeList'
import { TreeOfKnowledge } from '../../app/components/knowledge/TreeOfKnowledge'
import { academicFromDetail } from '../../app/lib/knowledge-tree/academic'
import { syntheticDetail, treeFixtures } from '../../app/lib/knowledge-tree/fixtures'
import { academicRelations } from '../../app/lib/knowledge-tree/relations'
import { lectureStructure, OTHER_GROUP } from '../../app/lib/knowledge-tree/structure'
import { tallyUnder } from '../../app/lib/knowledge-tree/summary'
import type { CourseDetail } from '../../app/lib/academy'

// The Tree of Knowledge drawn to a string, without a browser: what a student and a screen reader are given, and
// that nothing on it claims more than the records hold.

const readSource = (path: string) => readFileSync(join(import.meta.dirname, '../..', path), 'utf8')
const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length
/** The words on the page, without markup or styles. */
const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

const noop: TreeActions = { openLecture: () => {}, quickCheck: async () => {}, addMaterialHref: '/courses/1/materials' }
const tree = (detail: CourseDetail | null, extra: Partial<Parameters<typeof TreeOfKnowledge>[0]> = {}) =>
  renderToStaticMarkup(<TreeOfKnowledge detail={detail} actions={noop} memory={null} {...extra} />)

const model = (detail: CourseDetail) => {
  const course = academicFromDetail(detail)
  const structure = lectureStructure(course, academicRelations(course))
  const tallies = Object.fromEntries(Object.values(structure.nodes).filter((n) => n.kind !== 'leaf').map((n) => [n.id, tallyUnder(structure, n.id)]))
  return { course, structure, tallies }
}

describe('the Tree of Knowledge', () => {
  test('every lecture is a branch medallion a keyboard reaches and a screen reader names, with its share of skills confirmed', () => {
    const d = syntheticDetail({ lectures: 10, assignment: true })
    const html = tree(d)
    assert.equal(count(html, /<button type="button" class="tok-medallion"/g), 11, 'ten lectures and the group of other ideas')
    assert.equal(count(html, /aria-expanded="false"/g), 11)
    assert.match(html, /aria-label="Lecture 1 of 10: Signals and systems\. \d+ of \d+ skills confirmed[^"]*\."/)
    assert.match(html, /aria-label="Not taught in a lecture: Other ideas\. \d+ of 2 skills confirmed\."/)
    assert.ok(count(html, /data-finish="(gold|patina|enamel|bronze|stone)"/g) === 11)
    // Closed branches show their skills as olives, not medallions.
    assert.equal(count(html, /class="tok-medallion"[^>]*aria-pressed=/g), 0)
  })

  test('the heading says the share of skills confirmed and the other states by their names; no percentage anywhere', () => {
    for (const f of treeFixtures()) {
      if (!f.detail) continue
      const text = words(tree(f.detail))
      assert.ok(!/\d\s*%/.test(text), `${f.id}: no percentage`)
      assert.ok(!/prerequisite|unlock|locked/i.test(text), `${f.id}: no prerequisites or locks`)
    }
    const text = words(tree(syntheticDetail({ lectures: 10 })))
    assert.match(text, /Tree of Knowledge/)
    assert.match(text, /\d+ of \d+ skills confirmed/)
    assert.match(text, /\d+ not checked yet/)
    assert.match(text, /Every lecture grows a branch\. Every skill your answers confirm turns to gold\./)
  })

  test('simulated data says so; a real course never carries the mark', () => {
    assert.match(tree(syntheticDetail({ lectures: 3 }), { demo: 'Synthetic' }), /class="tok-demo-badge">Synthetic</)
    assert.ok(!tree(syntheticDetail({ lectures: 3 })).includes('tok-demo-badge'))
  })

  test('an empty course: the trunk, its limbs, and the way to add a lecture; no medallion', () => {
    const html = tree(syntheticDetail({ lectures: 0 }))
    assert.equal(count(html, /class="tok-medallion"/g), 0)
    assert.match(words(html), /Your tree starts with a lecture/)
    assert.match(html, /href="\/courses\/1\/materials"/)
    assert.match(html, /data-layer="trunk"/)
  })

  test('loading and failure each say what they are; failure offers to try again', () => {
    assert.match(tree(null), /role="status"[^>]*><p class="tok-growing[^"]*">Opening the course</)
    const failed = tree(null, { problem: 'Could not load the course.', onRetry: () => {} })
    assert.match(failed, /role="alert"/)
    assert.match(words(failed), /The tree couldn’t be loaded Could not load the course\. Try again/)
  })

  test('the scene can be focused and says how to use it; the view switch says which view is on', () => {
    const html = tree(syntheticDetail({ lectures: 3 }))
    assert.match(html, /class="tok-scene" tabindex="0" role="group" aria-label="Tree of Knowledge: Synthetic Control Systems" aria-describedby="tok-help"/)
    assert.match(words(html), /Press Enter on a branch to explore it, Escape to go back, plus and minus to zoom/)
    assert.match(html, /<button type="button" aria-pressed="true"><svg[^>]*>[\s\S]*?<\/svg>Tree<\/button>/)
    assert.match(html, /<button type="button" aria-pressed="false"><svg[^>]*>[\s\S]*?<\/svg>List<\/button>/)
  })

  test('reduced motion: the tree says so to its styles, which then move nothing', () => {
    assert.match(tree(syntheticDetail({ lectures: 3 }), { reducedMotion: true }), /class="tok" data-motion="reduced"/)
    const css = readSource('app/components/knowledge/tree.css')
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
    assert.match(css, /\.tok\[data-motion='reduced'\] \*/)
  })

  test('the art says which of its layers are provisional, and draws the course’s name as text', () => {
    const html = tree(syntheticDetail({ lectures: 3 }))
    assert.match(html, /data-layer="environment" data-provisional="true"/)
    assert.match(html, /data-layer="trunk" data-provisional="true"/)
    assert.match(html, /<text[^>]*>SYNTHETIC CONTROL SYSTEMS<\/text>/)
    assert.ok(!/mockup|Imagen_de_ChatGPT|rbol_del_conocimiento/i.test(html))
  })
})

describe('the inspector', () => {
  const d = syntheticDetail({ lectures: 10, assignment: true })
  const { course, structure, tallies } = model(d)
  const inspect = (id: string, actions = noop) =>
    renderToStaticMarkup(<TreeInspector course={course} structure={structure} tallies={tallies} selected={id} act={() => {}} actions={actions} />)
  const leafWith = (pred: (s: (typeof course.skills)[number]) => boolean) => `skill:${course.skills.find((s) => s.id >= 800_000 && pred(s))!.id}`

  test('a skill: its state in the policy’s words, its lecture, its evidence, and the facets its answers show', () => {
    const id = leafWith((s) => s.state === 'confirmed')
    const text = words(inspect(id))
    const skill = course.skills.find((s) => `skill:${s.id}` === id)!
    assert.match(text, new RegExp(`Confirmed .*${skill.reason.replace(/[.()]/g, '\\$&')}`))
    assert.match(text, /Evidence 3 answers graded, 2 on your own, on 2 different days/)
    assert.match(text, /What it involves Explain the idea/)
    assert.match(text, /A check: at least one right answer of that kind, on your own\./)
    assert.match(text, /In this lecture/)
  })

  test('a skill with no answers names its facets without marks', () => {
    const html = inspect(leafWith((s) => s.state === 'new'))
    assert.match(words(html), /No answers yet\./)
    assert.ok(!words(html).includes('A check:'))
    assert.equal(count(html, /shown in an answer on your own/g), 0)
  })

  test('the Quick Check is described as what it does: this skill first, others of the course possibly added', () => {
    const text = words(inspect(leafWith(() => true)))
    assert.match(text, /Quick Check, starting here/)
    assert.match(text, /Starts with this skill and may add up to 3 other skills of the course that aren’t confirmed yet\./)
    assert.ok(!/Practice (This )?Skill/i.test(text))
    assert.ok(!/Prerequisites|Unlocks|Locked|Related|Parent/.test(text))
  })

  test('where no Quick Check can start (the gallery), none is offered', () => {
    assert.ok(!words(inspect(leafWith(() => true), { ...noop, quickCheck: null })).includes('Quick Check'))
  })

  test('a lecture: its reading, its share of skills confirmed, and Review Lesson once it is read, Continue Learning before', () => {
    const read = words(inspect('lecture:700000'))
    assert.match(read, /Lecture 1 of 10/)
    assert.match(read, /Reading Read/)
    assert.match(read, /Review Lesson/)
    const unread = words(inspect('lecture:700009'))
    assert.match(unread, /Reading 0 of 6 sections read/)
    assert.match(unread, /Continue Learning/)
    assert.match(unread, /Quick Check on this lecture/)
  })

  test('the group of other ideas says what it holds, and where its skills are taught', () => {
    assert.match(words(inspect(OTHER_GROUP)), /Skills from assignments, readings and other materials that no lecture of this course teaches yet\./)
    assert.match(words(inspect(structure.nodes[OTHER_GROUP].children[0])), /Also taught in Problem set 1/)
  })
})

describe('the list view', () => {
  test('lecture by lecture in course order, each skill with its state and sentence, the other ideas last', () => {
    const d = syntheticDetail({ lectures: 3, assignment: true })
    const { course, structure, tallies } = model(d)
    const html = renderToStaticMarkup(<TreeList course={course} structure={structure} tallies={tallies} act={() => {}} actions={noop} top={180} />)
    const headings = [...html.matchAll(/<h2 id="tok-l-([^"]+)"/g)].map((m) => m[1])
    assert.deepEqual(headings, ['lecture:700000', 'lecture:700001', 'lecture:700002', OTHER_GROUP])
    assert.equal(count(html, />Show in tree</g), course.skills.length)
    assert.match(words(html), /Guided Review Quick Check/)
  })
})

describe('the page', () => {
  test('the flag decides: on, the tree; off, the list exactly as it was', () => {
    const page = readSource('app/courses/[id]/knowledge-map/page.tsx')
    assert.match(page, /if \(features\?\.knowledgeTree\) return <TreeOfKnowledgePage cinematic=\{!!features\.knowledgeTreeCinematic\} \/>\n {2}return <KnowledgeMapList \/>/)
    const list = readSource('app/components/knowledge/KnowledgeMapList.tsx')
    assert.match(list, /title="Knowledge Map"/)
    assert.match(list, /An idea is confirmed after two right answers on different days, at least one of them a harder question\./)
  })

  test('the gallery is closed in production, like the figures gallery, and asks nothing of a server or a model', () => {
    const gallery = readSource('app/dev/tree/page.tsx')
    assert.match(gallery, /await connection\(\)\n {2}if \(!devGalleryOpen\(\)\) notFound\(\)/)
    const source = readSource('app/dev/tree/Gallery.tsx') + readSource('app/lib/knowledge-tree/fixtures.ts')
    assert.ok(!/\bfetch\(|postJSON|putJSON|deleteJSON|getJSON|\/api\//.test(source), 'no request of its own')
    assert.ok(!/localStorage|browserStore/.test(source), 'its memory of a visit lasts the tab')
    assert.match(source, /SYNTHETIC/)
  })
})
