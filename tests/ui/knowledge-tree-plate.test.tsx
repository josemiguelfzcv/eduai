import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { PlateBackdrop, PlateScene } from '../../app/components/knowledge/plate/PlateScene'
import type { TreeActions } from '../../app/components/knowledge/TreeInspector'
import { TreeOfKnowledge } from '../../app/components/knowledge/TreeOfKnowledge'
import { academicFromDetail, type AcademicCourse } from '../../app/lib/knowledge-tree/academic'
import { syntheticDetail } from '../../app/lib/knowledge-tree/fixtures'
import { initialUI, type TreeUI } from '../../app/lib/knowledge-tree/interaction'
import { OLIVE_PLATE } from '../../app/lib/knowledge-tree/plate'
import { plateFixtures } from '../../app/lib/knowledge-tree/plate-fixtures'
import { academicRelations } from '../../app/lib/knowledge-tree/relations'
import { NO_CHANGES } from '../../app/lib/knowledge-tree/snapshot'
import { lectureStructure, type TreeStructure } from '../../app/lib/knowledge-tree/structure'
import { tallyUnder } from '../../app/lib/knowledge-tree/summary'
import { thematicStructure } from '../../app/lib/knowledge-tree/thematic'

// The Tree of Knowledge on the approved picture, drawn to a string without a browser: what a student and a screen
// reader are given by the prototype, that it says what the painted tree and the list say and no more, and that it is
// kept where a prototype belongs.

const readSource = (path: string) => readFileSync(join(import.meta.dirname, '../..', path), 'utf8')
const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length
const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

const noop: TreeActions = { openLecture: () => {}, quickCheck: async () => {}, addMaterialHref: '/courses/1/materials' }
const fixture = (id: string) => plateFixtures().find((f) => f.id === id)!

const model = (course: AcademicCourse, structure: TreeStructure) => ({
  course,
  structure,
  tallies: Object.fromEntries(Object.values(structure.nodes).filter((n) => n.kind !== 'leaf').map((n) => [n.id, tallyUnder(structure, n.id)])),
})
const byArea = () => {
  const f = fixture('areas')
  const course = academicFromDetail(f.detail)
  return { ...model(course, thematicStructure(course, f.outline!)), outline: f.outline! }
}
const byLecture = (n: number) => {
  const course = academicFromDetail(syntheticDetail({ lectures: n, assignment: n >= 10 }))
  return model(course, lectureStructure(course, academicRelations(course)))
}
const scene = (m: ReturnType<typeof model>, ui: TreeUI = initialUI, extra: Partial<Parameters<typeof PlateScene>[0]> = {}) =>
  renderToStaticMarkup(
    <PlateScene course={m.course} structure={m.structure} tallies={m.tallies} ui={ui} act={() => {}} panelOpen={!!ui.selected} reducedMotion={false} fill={false} changes={NO_CHANGES} {...extra} />,
  )

describe('the tree on the approved picture', () => {
  test('the picture is the scene: the approved picture itself, the course’s name as live text on its pedestal', () => {
    const html = scene(byArea())
    assert.match(html, /data-plate="lyceum-olive-v1"/)
    assert.match(html, /<img class="tok-plate-img" src="\/images\/lyceo\/tree\/olive\/plate\.webp" width="1672" height="941" alt=""/)
    assert.match(html, /role="group" aria-label="Tree of Knowledge: Synthetic Control Systems"/)
    // Carved text, not part of the picture: any course's name, in the face's own perspective.
    assert.match(html, /class="tok-plate-inscription" style="[^"]*transform:matrix3d\([^)]+\)[^"]*"[^>]*aria-hidden="true"/)
    assert.equal(count(html, />SYNTHETIC CONTROL SYSTEMS</g), 2, 'the cut and its lit edge')
    const other = scene({ ...byArea(), course: { ...byArea().course, name: 'Responsible AI' } })
    assert.equal(count(other, />RESPONSIBLE AI</g), 2)
    assert.ok(!other.includes('SYNTHETIC CONTROL SYSTEMS'))
  })

  test('each area is a medallion on a limb: a real button, named with its share of skills confirmed', () => {
    const html = scene(byArea())
    assert.equal(count(html, /<button type="button" class="tok-plate-medal"/g), 5)
    assert.equal(count(html, /aria-expanded="false"/g), 5)
    assert.match(html, /aria-label="Area 1 of 5: Modeling\. 10 of 11 skills confirmed, 1 due for review\."/)
    assert.match(html, /aria-label="Area 5 of 5: Control design\. 0 of 9 skills confirmed\."/)
    assert.deepEqual([...html.matchAll(/data-limb="([a-z-]+)"/g)].map((m) => m[1]), OLIVE_PLATE.limbs.map((l) => l.id))
    // The states are the policy's own, shown as materials on the stone; the rim's polish says the share.
    assert.deepEqual([...html.matchAll(/data-finish="([a-z]+)"/g)].map((m) => m[1]), ['patina', 'enamel', 'enamel', 'enamel', 'stone'])
    assert.match(html, /data-finish="enamel" data-share="part" style="--c:0\.778;--r:0\.000"/)
    assert.equal(count(html, /data-share="none"/g), 2, 'nothing confirmed yet: no part of the rim is polished')
    const text = words(html)
    assert.ok(!/\d\s*%/.test(text), 'no percentage')
    assert.ok(!/prerequisite|unlock|locked/i.test(text), 'no prerequisites or locks')
  })

  test('a limb explored shows its three parts along it, and the other limbs step back', () => {
    const m = byArea()
    const html = scene(m, { view: 'tree', selected: 'topic:time', expanded: ['topic:time'] })
    assert.equal(count(html, /<button type="button" class="tok-plate-medal"/g), 8)
    assert.equal(count(html, /class="tok-plate-node[^"]*"[^>]*data-rank="part"/g), 3)
    assert.equal(count(html, /tok-plate-node[^"]* is-dim/g), 4)
    assert.match(html, /class="tok-plate-node is-open is-selected"[^>]*data-node="topic:time"/)
    assert.match(html, /aria-label="Time response: First-order response\. 3 of 3 skills confirmed\."/)
    // A skill of a concept is not on the picture: the concept that holds it is the one marked.
    const skill = `skill:${m.outline[1].concepts[1].skills[0]}`
    const deep = scene(m, { view: 'tree', selected: skill, expanded: ['topic:time', `concept:${m.outline[1].concepts[1].id}`] })
    assert.match(deep, new RegExp(`class="tok-plate-node is-open is-selected"[^>]*data-node="concept:${m.outline[1].concepts[1].id}" data-rank="part"`))
    // Some of its places are partly behind the picture's own leaves: those, and only those, are cut by them.
    const masked = count(html, /class="tok-plate-occlude" data-masked=""/g)
    assert.ok(masked >= 1 && masked <= 3, `${masked} of its places are behind foliage`)
    assert.equal(count(scene(m), /data-masked/g), 0, 'no limb’s own medallion is')
  })

  test('every medallion is the one approved picture; its material, its rim and its engraving are laid on it by the page', () => {
    const html = scene(byArea())
    assert.equal(count(html, /--medal:url\(\/images\/lyceo\/tree\/props\/medallion\.webp\)/g), 1, 'set once, on the scene')
    assert.ok(!/<img[^>]*medallion/.test(html), 'no picture per medallion in the page')
    assert.equal(count(html, /class="tok-plate-medal-face"/g), 5)
    assert.equal(count(html, /class="tok-plate-medal-rim"/g), 5, 'a branch’s rim carries its share')
    // The synthetic outline names a pictogram for each area: five different engravings.
    const engraved = [...html.matchAll(/class="tok-plate-medal-glyph">(<svg[\s\S]*?<\/svg>)/g)].map((m) => m[1])
    assert.equal(new Set(engraved).size, 5)
    // What the records hold names none: a lecture's medallion carries its number, a skill's a sprig.
    const m = byLecture(5)
    const lectures = scene(m, { view: 'tree', selected: 'lecture:700002', expanded: ['lecture:700002'] })
    assert.deepEqual([...lectures.matchAll(/class="tok-plate-medal-number">(\d+)</g)].map((x) => x[1]), ['1', '2', '3', '4', '5'])
    assert.ok(count(lectures, /data-rank="part"/g) >= 1)
    // Names are plaques for the eye; the buttons carry them for everyone else.
    assert.equal(count(html, /class="tok-plate-name[^"]*"[^>]*aria-hidden="true"/g), 5)
  })

  test('the hierarchy the records hold today works the same: lectures on the limbs, their skills along them', () => {
    const m = byLecture(5)
    const html = scene(m, { view: 'tree', selected: 'lecture:700002', expanded: ['lecture:700002'] })
    assert.match(html, /aria-label="Lecture 3 of 5: Transfer functions\. \d of \d skills confirmed[^"]*\."/)
    assert.equal(count(html, /class="tok-plate-medal"[^>]*aria-pressed="false"/g), Math.min(3, m.structure.nodes['lecture:700002'].children.length))
  })

  test('what the picture has no wood for is said in words', () => {
    const html = scene(byLecture(10))
    assert.equal(count(html, /<button type="button" class="tok-plate-medal"/g), 5)
    assert.match(words(html), /6 more branches are in the list view: the picture has 5 limbs\./)
    const one = byLecture(10)
    const open = scene(one, { view: 'tree', selected: 'lecture:700000', expanded: ['lecture:700000'] })
    const extra = one.structure.nodes['lecture:700000'].children.length - 3
    if (extra > 0) assert.match(words(open), new RegExp(`${extra} more parts? of this branch (is|are) in the panel`))
    assert.ok(!/more branch/.test(words(scene(byArea()))))
  })

  test('the picture moves only where motion is wanted: no living picture and no dust with reduced motion', () => {
    const live = scene(byArea())
    assert.match(live, /<canvas class="tok-plate-live"/)
    assert.match(live, /<canvas class="tok-plate-motes"/)
    const still = scene(byArea(), initialUI, { reducedMotion: true })
    assert.ok(!/<canvas/.test(still))
    assert.match(still, /data-picture="still"/)
    assert.equal(count(still, /<button type="button" class="tok-plate-medal"/g), 5, 'the same medallions')
    assert.ok(!/<canvas class="tok-plate-live"/.test(scene(byArea(), initialUI, { living: false })))
  })

  test('nothing is celebrated on arrival: the light at rest is the share of skills confirmed, and no flare is drawn', () => {
    const html = scene(byArea())
    assert.ok(!/tok-plate-flare|tok-plate-bloom|is-lighting/.test(html))
    // Each limb's light at rest: brighter the larger its share; none where nothing is confirmed.
    const rest = [...html.matchAll(/energy-([a-z-]+)\.webp"[^>]*style="opacity:([\d.]+)"/g)].map((m) => [m[1], Number(m[2])] as const)
    const of = Object.fromEntries(rest)
    assert.ok(of['crown'] > of['east-high'] && of['east-high'] > of['west'] && of['west'] > 0)
    assert.equal(of['east'], 0)
    assert.equal(of['west-low'], 0)
  })
})

describe('the tree’s own page, with the picture as its scene', () => {
  const f = fixture('areas')
  const page = (extra: Partial<Parameters<typeof TreeOfKnowledge>[0]> = {}) =>
    renderToStaticMarkup(
      <TreeOfKnowledge
        detail={f.detail}
        actions={noop}
        memory={null}
        demo="Synthetic"
        Scene={PlateScene}
        structureOf={(course) => thematicStructure(course, f.outline!)}
        backdrop={<PlateBackdrop />}
        lede="Every area of the course is a limb."
        {...extra}
      />,
    )

  test('keeps the heading, the counts in words, the Tree and List views; and says the data is synthetic', () => {
    const html = page()
    assert.match(html, /class="tok tok-on-plate"[^>]*data-view="tree" data-art="plate"/)
    const text = words(html)
    assert.match(text, /Tree of Knowledge Synthetic/)
    assert.match(text, /18 of 50 skills confirmed/)
    assert.match(text, /Every area of the course is a limb\./)
    assert.ok(!/\d+ lectures?\b/.test(text), 'by area, the heading does not count lectures')
    assert.match(html, /role="group" aria-label="View"/)
    assert.ok(!/\d\s*%/.test(text))
  })

  test('without a course it shows the still picture; the painted tree is untouched when no scene is given', () => {
    const waiting = page({ detail: null })
    assert.match(waiting, /class="tok-plate-scene"[^>]*aria-hidden="true"/)
    assert.match(words(waiting), /Opening the course/)
    const painted = renderToStaticMarkup(<TreeOfKnowledge detail={syntheticDetail({ lectures: 3 })} actions={noop} memory={null} />)
    assert.match(painted, /class="tok" data-view="tree" data-art="provisional"/)
    assert.ok(!/tok-plate/.test(painted))
    assert.match(words(painted), /Every lecture grows a branch\. Every skill your answers confirm turns to gold\./)
    assert.match(words(painted), /3 lectures/)
  })
})

describe('where the prototype is kept', () => {
  test('its styles reach its own scene and the tree’s root while it is shown, and nothing else', () => {
    const css = readSource('app/components/knowledge/plate/plate.css').replace(/\/\*[\s\S]*?\*\//g, '')
    const selectors = [...css.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((m) => m[2].trim()).filter((s) => !/^(from|to|\d+%(,\s*\d+%)*)$/.test(s))
    assert.ok(selectors.length > 40)
    for (const group of selectors) for (const s of group.split(',')) assert.match(s.trim(), /^\.tok(-plate|\.tok-fill \.tok-plate|\.tok-on-plate|-on-plate)/, s.trim())
    assert.match(readSource('app/components/knowledge/plate/PlateScene.tsx'), /^import '\.\/plate\.css'$/m)
  })

  test('the product’s pages don’t use it', () => {
    for (const path of ['app/courses/[id]/knowledge-map/page.tsx', 'app/components/knowledge/TreeOfKnowledge.tsx', 'app/components/knowledge/TreeScene.tsx', 'app/layout.tsx'])
      assert.ok(!/PlateScene|plate\.css|plate-fixtures|thematicStructure|StaticAcademy/.test(readSource(path)), path)
  })

  test('only the development gallery shows it: on synthetic courses, in the app’s shell around a made-up academy, with no request', () => {
    const gallery = readSource('app/dev/tree/cinematic/Gallery.tsx')
    assert.match(gallery, /Prototype · synthetic data/)
    assert.ok(!/\bfetch\(|postJSON|putJSON|deleteJSON|getJSON|\/api\//.test(gallery), 'no request of its own')
    assert.match(gallery, /<StaticAcademy courses=\{courses\} details=\{details\}>/)
    assert.match(gallery, /<AcademyShell>\{tree\}<\/AcademyShell>/)
    const page = readSource('app/dev/tree/cinematic/page.tsx')
    assert.match(page, /await connection\(\)\s+if \(!devGalleryOpen\(\)\) notFound\(\)/)
    assert.match(page, /robots: \{ index: false, follow: false \}/)
    // The made-up academy signs nobody in and loads nothing.
    const academy = readSource('app/components/shell/academy.tsx')
    assert.match(academy, /export function StaticAcademy\(/)
    assert.match(academy, /user: null, courses, details, problems: \{\}, loadCourse: nothing, loadAll: nothing, reloadCourses: nothing/)
  })

  test('the living picture only moves the picture’s own pixels, and gives way when it can’t keep up', () => {
    const source = readSource('app/components/knowledge/plate/LivingPlate.tsx')
    // One program, two textures (the picture and its maps); no library.
    assert.equal(count(source, /texture2D\(uPlate/g), 1)
    assert.ok(!/from 'three'|from "three"|@react-three|gsap|framer-motion|pixi/.test(source))
    assert.match(source, /minFps = 24/)
    assert.match(source, /webglcontextlost/)
    const pkg = JSON.parse(readSource('package.json')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> }
    for (const name of ['three', '@react-three/fiber', 'gsap', 'framer-motion', 'pixi.js', 'lottie-web']) assert.ok(!(name in pkg.dependencies) && !(name in pkg.devDependencies), name)
  })
})
