import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { TreeInspector, type TreeActions } from '../../app/components/knowledge/TreeInspector'
import { TreeList } from '../../app/components/knowledge/TreeList'
import { TreeOfKnowledge } from '../../app/components/knowledge/TreeOfKnowledge'
import { academicFromDetail, type AcademicCourse } from '../../app/lib/knowledge-tree/academic'
import { syntheticDetail } from '../../app/lib/knowledge-tree/fixtures'
import { plateFixtures } from '../../app/lib/knowledge-tree/plate-fixtures'
import { academicRelations } from '../../app/lib/knowledge-tree/relations'
import { lectureStructure, type TreeStructure } from '../../app/lib/knowledge-tree/structure'
import { tallyUnder } from '../../app/lib/knowledge-tree/summary'
import { thematicStructure } from '../../app/lib/knowledge-tree/thematic'

// The tree's inspector, list and page on a hierarchy other than the records' own (areas, concepts, skills), drawn to
// a string without a browser: they say the same things in the same words, and the hierarchy by lecture reads as it
// did.

const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length
const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

const noop: TreeActions = { openLecture: () => {}, quickCheck: async () => {}, addMaterialHref: '/courses/1/materials' }

const model = (course: AcademicCourse, structure: TreeStructure) => ({
  course,
  structure,
  tallies: Object.fromEntries(Object.values(structure.nodes).filter((n) => n.kind !== 'leaf').map((n) => [n.id, tallyUnder(structure, n.id)])),
})
const byArea = () => {
  const f = plateFixtures().find((x) => x.id === 'areas')!
  const course = academicFromDetail(f.detail)
  return { ...model(course, thematicStructure(course, f.outline!)), outline: f.outline!, detail: f.detail }
}
const byLecture = (n: number) => {
  const course = academicFromDetail(syntheticDetail({ lectures: n, assignment: n >= 10 }))
  return model(course, lectureStructure(course, academicRelations(course)))
}

describe('the inspector and the list, on a hierarchy by area', () => {
  const m = byArea()
  const panel = (selected: string) => renderToStaticMarkup(<TreeInspector course={m.course} structure={m.structure} tallies={m.tallies} selected={selected} act={() => {}} actions={noop} />)

  test('an area lists its concepts with their counts in words; a concept goes back to its area and lists its skills', () => {
    const area = words(panel('topic:time'))
    assert.match(area, /Tree of Knowledge Area 2 of 5 Time response/)
    assert.match(area, /6 of 9 skills confirmed/)
    assert.match(area, /Concepts First-order response 2 of 3 confirmed Second-order response 3 of 4 confirmed Steady-state error 1 of 2 confirmed/)
    assert.match(area, /Quick Check on these skills/)
    assert.ok(!/no lecture of this course teaches/.test(area))
    const concept = words(panel(`concept:${m.outline[1].concepts[1].id}`))
    assert.match(concept, /^ ?Time response Time response Second-order response/)
    assert.match(concept, /Skills /)
    assert.ok(!/Reading/.test(concept), 'a concept is not a lecture: it has no reading of its own')
  })

  test('a skill says its concept, where it is taught, and the policy’s own state and sentence', () => {
    const id = m.outline[1].concepts[1].skills[3]
    const skill = m.course.skills.find((s) => s.id === id)!
    const text = words(panel(`skill:${id}`))
    assert.ok(text.includes(skill.name))
    assert.match(text, /Second-order response/)
    assert.ok(text.includes(skill.reason))
    assert.match(text, /Learning/)
    assert.match(text, /In this concept/)
    assert.match(text, /Quick Check, starting here/)
    assert.match(text, /(Continue Learning|Review Lesson)/, 'the lecture that teaches it can be opened')
  })

  test('the list says the same course area by area, each concept’s skills under its name, every skill once', () => {
    const html = renderToStaticMarkup(<TreeList course={m.course} structure={m.structure} tallies={m.tallies} act={() => {}} actions={noop} top={190} />)
    assert.equal(count(html, /<section /g), 5)
    assert.equal(count(html, /Show in tree/g), m.course.skills.length)
    const text = words(html)
    assert.match(text, /Modeling 11 of 11 skills confirmed SIGNALS AND SYSTEMS|Modeling 11 of 11 skills confirmed Signals and systems/i)
    for (const area of m.outline) for (const c of area.concepts) assert.ok(text.includes(c.label), c.label)
  })

  test('the inspector and the list are unchanged for the hierarchy by lecture', () => {
    const l = byLecture(10)
    const text = words(renderToStaticMarkup(<TreeInspector course={l.course} structure={l.structure} tallies={l.tallies} selected="group:other" act={() => {}} actions={noop} />))
    assert.match(text, /Skills from assignments, readings and other materials that no lecture of this course teaches yet\./)
    assert.match(text, /Quick Check on these skills/)
    const list = renderToStaticMarkup(<TreeList course={l.course} structure={l.structure} tallies={l.tallies} act={() => {}} actions={noop} top={190} />)
    assert.equal(count(list, /<section /g), 11)
    assert.equal(count(list, /<h3 /g), 0)
  })
})

describe('the tree’s page, given another hierarchy', () => {
  test('shows it with the same heading and counts, and its own line about what a branch stands for', () => {
    const m = byArea()
    const html = renderToStaticMarkup(
      <TreeOfKnowledge detail={m.detail} actions={noop} memory={null} structureOf={(course) => thematicStructure(course, m.outline)} lede="Every area of the course is a branch." />,
    )
    const text = words(html)
    assert.match(text, /18 of 50 skills confirmed/)
    assert.match(text, /Every area of the course is a branch\./)
    assert.ok(!/\d+ lectures?\b/.test(text), 'by area, the heading does not count lectures')
    assert.equal(count(html, /<button type="button" class="tok-medallion"/g), 5, 'five areas, five branches of the painted tree')
    assert.match(html, /aria-label="Area 2 of 5: Time response\. 6 of 9 skills confirmed, 1 due for review\."/)
  })

  test('is the tree by lecture when none is given, as before', () => {
    const text = words(renderToStaticMarkup(<TreeOfKnowledge detail={syntheticDetail({ lectures: 3 })} actions={noop} memory={null} />))
    assert.match(text, /Every lecture grows a branch\. Every skill your answers confirm turns to gold\./)
    assert.match(text, /3 lectures/)
  })
})
