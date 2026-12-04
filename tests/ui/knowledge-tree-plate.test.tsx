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
import { BRANCH_PLATE, LIMB_PLATES, OLIVE_PLATE } from '../../app/lib/knowledge-tree/plate'
import { plateFixtures } from '../../app/lib/knowledge-tree/plate-fixtures'
import { academicRelations } from '../../app/lib/knowledge-tree/relations'
import { NO_CHANGES } from '../../app/lib/knowledge-tree/snapshot'
import { lectureStructure, type TreeStructure } from '../../app/lib/knowledge-tree/structure'
import { tallyUnder } from '../../app/lib/knowledge-tree/summary'
import { thematicStructure } from '../../app/lib/knowledge-tree/thematic'

// The Tree of Knowledge on the approved pictures, drawn to a string without a browser: what a student and a screen
// reader are given, that it says what the painted tree and the list say and no more, and that it is kept where it
// belongs.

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
/** The two pictures of a drawn scene, each from its own opening tag: the whole tree, then the close-up. */
const stages = (html: string): [string, string] => {
  const whole = html.indexOf('<div class="tok-plate-stage" data-stage-of="course"')
  const near = html.indexOf('<div class="tok-plate-stage" data-stage-of="close"')
  const end = html.indexOf('class="tok-plate-vignette"')
  assert.ok(whole >= 0 && near > whole && end > near)
  return [html.slice(whole + 4, near), html.slice(near + 4, end)]
}
const scene = (m: ReturnType<typeof model>, ui: TreeUI = initialUI, extra: Partial<Parameters<typeof PlateScene>[0]> = {}) =>
  renderToStaticMarkup(
    <PlateScene course={m.course} structure={m.structure} tallies={m.tallies} ui={ui} act={() => {}} panelOpen={!!ui.selected} reducedMotion={false} fill={false} changes={NO_CHANGES} {...extra} />,
  )

describe('the tree on the approved picture', () => {
  test('the picture is the scene: the approved overview itself, the course’s name as live text on its pedestal', () => {
    const html = scene(byArea())
    assert.match(html, /data-plate="lyceum-olive-v2"/)
    assert.match(html, /<img class="tok-plate-img" src="\/images\/lyceo\/tree\/olive\/plate\.webp" width="1672" height="941" alt=""/)
    assert.match(html, /role="group" aria-label="Tree of Knowledge: Synthetic Control Systems"/)
    // Shown whole: nothing stands in for a part of the scene the picture doesn't reach.
    assert.ok(!html.includes('tok-plate-past'))
    // Before a branch is opened, no close-up is drawn or fetched: the page has the overview's picture and no other.
    assert.equal(count(html, /<img class="tok-plate-img[ "]/g), 2, 'the overview, and itself again past its right edge')
    assert.equal(count(html, /<img class="tok-plate-img tok-plate-mirror" src="\/images\/lyceo\/tree\/olive\/plate\.webp"/g), 1)
    assert.ok(!/tree\/(limbs|branch|props\/frond)/.test(html))
    // Carved text, not part of the picture: any course's name, in the face's own perspective.
    assert.match(html, /class="tok-plate-inscription" style="[^"]*transform:matrix3d\([^)]+\)[^"]*"[^>]*aria-hidden="true"/)
    // (This name takes two lines of the band between the laurels; a shorter one, one.)
    assert.equal(count(html, />SYNTHETIC</g), 2, 'the cut and its lit edge')
    assert.equal(count(html, />CONTROL SYSTEMS</g), 2)
    const other = scene({ ...byArea(), course: { ...byArea().course, name: 'Responsible AI' } })
    assert.equal(count(other, />RESPONSIBLE AI</g), 2)
    assert.ok(!other.includes('CONTROL SYSTEMS'))
  })

  test('each area is the approved medallion on its limb: one button for the disc and its name, named with its share of skills confirmed', () => {
    const html = scene(byArea())
    assert.equal(count(html, /<button type="button" class="tok-plate-area"/g), 5)
    assert.equal(count(html, /aria-expanded="false"/g), 5)
    assert.match(html, /aria-label="Area 1 of 5: Modeling\. 11 of 11 skills confirmed\."/)
    assert.match(html, /aria-label="Area 2 of 5: Time response\. 6 of 9 skills confirmed, 1 due for review\."/)
    assert.match(html, /aria-label="Area 5 of 5: Control design\. 0 of 9 skills confirmed\."/)
    assert.deepEqual([...html.matchAll(/data-limb="([a-z-]+)"/g)].map((m) => m[1]), OLIVE_PLATE.limbs.map((l) => l.id))
    // Each sits where its place was approved, at the approved disc's size.
    const placed = [...html.matchAll(/style="--x:([\d.]+);--y:([\d.]+);--s:([\d.]+)[^"]*" data-node="[^"]+" data-rank="limb"/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])])
    assert.deepEqual(placed, OLIVE_PLATE.limbs.map((l) => [l.anchor.x, l.anchor.y, 90]))
    // The name is inside the button, on its own tag: pressing the name is pressing the medallion.
    const buttons = [...html.matchAll(/<button type="button" class="tok-plate-area"[\s\S]*?<\/button>/g)].map((m) => m[0])
    assert.deepEqual(buttons.map((b) => /<span class="tok-plate-area-name">([^<]+)<\/span>/.exec(b)?.[1]), ['Modeling', 'Time response', 'Stability', 'Frequency methods', 'Control design'])
    assert.ok(!/class="tok-plate-name[^"]*"[^>]*data-rank="limb"/.test(html), 'no separate plaque beside it')
    // The frame is the approved one, its gradients drawn once for the scene and used by all five.
    assert.equal(count(html, /<linearGradient id="tokp\d+-gold"/g), 1)
    assert.equal(count(html, /<radialGradient id="tokp\d+-face"/g), 1)
    for (const b of buttons) {
      assert.match(b, /<svg viewBox="0 0 96 96"[^>]*><circle cx="48" cy="48" r="46\.3" fill="url\(#tokp\d+-gold\)" stroke="#8c662e" stroke-width="1\.2"/)
      assert.match(b, /<circle cx="48" cy="47\.3" r="43\.7" stroke="#ffe8a9" stroke-width="1\.1" fill="url\(#tokp\d+-face\)"/)
      assert.match(b, /<g transform="translate\(24 22\)" class="tok-plate-area-drawing"><svg viewBox="0 0 32 32" width="48" height="48"/)
    }
    // The synthetic outline names the approved drawing for each area: five different ones, each as delivered.
    const drawn = buttons.map((b) => /class="tok-plate-area-drawing">([\s\S]*?)<\/g><\/svg><\/g>/.exec(b)?.[1])
    assert.equal(new Set(drawn).size, 5)
    for (const d of drawn) assert.match(d!, /<g transform="scale\(1\.33333\)" fill="none" stroke="currentColor" stroke-width="1\.35" stroke-linecap="round" stroke-linejoin="round">/)
    assert.match(drawn[0]!, /<rect x="8\.6" y="2" width="6\.8" height="6\.8" rx="\.45"/, 'Modeling: the block diagram')
    assert.match(drawn[2]!, /M12 3v17m-4 1h8M2 7l10-1 10 1/, 'Stability: the balance')
    const text = words(html)
    assert.ok(!/\d\s*%/.test(text), 'no percentage')
    assert.ok(!/prerequisite|unlock|locked/i.test(text), 'no prerequisites or locks')
  })

  test('the badge says only what the records say: every skill of the branch confirmed, never that it is open or selected', () => {
    const m = byArea()
    const html = scene(m)
    // Modeling is the one area of the synthetic course with every skill confirmed.
    const marked = [...html.matchAll(/<button type="button" class="tok-plate-area"( data-mastery="confirmed")? aria-label="([^"]+)"/g)].map((x) => [x[2].split(':')[1].split('.')[0].trim(), !!x[1]])
    assert.deepEqual(marked, [['Modeling', true], ['Time response', false], ['Stability', false], ['Frequency methods', false], ['Control design', false]])
    assert.equal(count(html, /class="tok-plate-area-badge"/g), 1)
    // Opening or selecting another area gives it no badge, and takes none away.
    const open = scene(m, { view: 'tree', selected: 'topic:stability', expanded: ['topic:stability'] })
    assert.deepEqual([...open.matchAll(/<button type="button" class="tok-plate-area"( data-mastery="confirmed")? aria-label="Area (\d)/g)].map((x) => [x[2], !!x[1]]), [['1', true], ['2', false], ['3', false], ['4', false], ['5', false]])
    assert.match(open, /class="tok-plate-node is-open"[^>]*data-node="topic:stability" data-rank="limb"/)
    // One skill short of all, or one due a review, is not confirmed.
    const lectures = byLecture(5)
    assert.ok(!/data-mastery/.test(scene(lectures)), 'no lecture of that course has every skill confirmed')
  })

  test('a branch opened is shown in the close view of its own limb: its parts on the seats there, the whole tree set aside', () => {
    const m = byArea()
    const html = scene(m, { view: 'tree', selected: 'topic:time', expanded: ['topic:time'] })
    assert.match(html, /data-stage="close"/)
    assert.match(html, /role="group" aria-label="Tree of Knowledge: Synthetic Control Systems\. Time response, seen from close"/)
    const [whole, near] = stages(html)
    // The whole tree is still drawn under it for the way back, but nobody can reach into it.
    assert.match(whole, /^[^>]*inert=""[^>]*aria-hidden="true"/)
    assert.ok(!/^[^>]*inert/.test(near))
    // Time response is on the second limb: the picture is that limb's.
    assert.match(near, /^[^>]*data-plate="lyceum-limb-east-high-v1"/)
    assert.match(near, /<img class="tok-plate-img" src="\/images\/lyceo\/tree\/limbs\/east-high\/plate\.webp" width="1672" height="941" alt=""/)
    assert.equal(count(near, /<button type="button" class="tok-plate-medal"/g), 3)
    assert.equal(count(near, /data-rank="part"/g), 3 + 3, 'three medallions and their three names')
    assert.match(near, /aria-label="Time response: First-order response\. 2 of 3 skills confirmed, 1 due for review\."/)
    assert.equal(count(near, /aria-expanded="false"/g), 3, 'each concept can be opened')
    // Where the student is, in the words the inspector uses, and the way back.
    const title = words(html.slice(html.indexOf('class="tok-plate-title"')))
    assert.match(title, /SYN 210 · Area 2 of 5 Time response 3 concepts 6 of 9 skills confirmed Back to tree/)
    assert.match(html, /<button type="button" class="tok-plate-title-back" aria-label="Back to the whole tree of Synthetic Control Systems">/)
    assert.equal(count(scene(m), /class="tok-plate-title"[^>]*data-on/g), 0, 'no such panel over the whole tree')
  })

  test('each branch has its own background: five areas, five pictures, by the limb each is on', () => {
    const m = byArea()
    const pictures = ['modeling', 'time', 'stability', 'frequency', 'design'].map((area) => {
      const [, near] = stages(scene(m, { view: 'tree', selected: `topic:${area}`, expanded: [`topic:${area}`] }))
      return [/^[^>]*data-plate="([^"]+)"/.exec(near)?.[1], /<img class="tok-plate-img" src="([^"]+)"/.exec(near)?.[1]]
    })
    assert.deepEqual(pictures, OLIVE_PLATE.limbs.map((l) => [LIMB_PLATES[l.id].id, `/images/lyceo/tree/limbs/${l.id}/plate.webp`]))
    assert.equal(new Set(pictures.map((p) => p[1])).size, 5)
    // The same for a course as the records hold it: the third lecture is on the third limb.
    const lectures = byLecture(5)
    const [, third] = stages(scene(lectures, { view: 'tree', selected: 'lecture:700002', expanded: ['lecture:700002'] }))
    assert.match(third, /^[^>]*data-plate="lyceum-limb-west-v1"/)
    // A tree whose limbs have no pictures of their own opens every branch in the one close-up, as before.
    const bare = { ...OLIVE_PLATE, limbs: OLIVE_PLATE.limbs.map((l) => ({ ...l, close: undefined })) }
    for (const area of ['modeling', 'design']) {
      const [, near] = stages(scene(m, { view: 'tree', selected: `topic:${area}`, expanded: [`topic:${area}`] }, { plate: bare }))
      assert.match(near, /^[^>]*data-plate="lyceum-branch-v1"/)
      assert.match(near, /<img class="tok-plate-img" src="\/images\/lyceo\/tree\/branch\/plate\.webp"/)
    }
  })

  test('a concept opened shows its skills as smaller medallions beside it; its neighbours step back', () => {
    const m = byArea()
    const concept = `concept:${m.outline[1].concepts[1].id}`
    const [, near] = stages(scene(m, { view: 'tree', selected: concept, expanded: ['topic:time', concept] }))
    assert.equal(count(near, /<button type="button" class="tok-plate-medal"/g), 3 + 4)
    assert.match(near, new RegExp(`class="tok-plate-node is-open is-selected"[^>]*data-node="${concept}" data-rank="part"`))
    assert.equal(count(near, /class="tok-plate-node is-dim"[^>]*data-rank="part"/g), 2)
    const skills = [...near.matchAll(/data-node="(skill:\d+)" data-rank="skill"/g)].map((x) => x[1])
    assert.deepEqual(skills, m.outline[1].concepts[1].skills.map((id) => `skill:${id}`))
    assert.equal(count(near, /class="tok-plate-medal"[^>]*aria-pressed="false"/g), 4, 'a skill is selected, not opened')
    // A skill is named in words on its button; its plaque shows only while it is pointed at or selected.
    assert.equal(count(near, /class="tok-plate-name is-quiet"[^>]*data-rank="skill"/g), 4)
    const picked = stages(scene(m, { view: 'tree', selected: skills[2], expanded: ['topic:time', concept] }))[1]
    assert.match(picked, new RegExp(`class="tok-plate-node is-selected"[^>]*data-node="${skills[2]}" data-rank="skill"`))
    assert.equal(count(picked, /class="tok-plate-name is-quiet"[^>]*data-rank="skill"/g), 3)
    assert.match(picked, new RegExp(`class="tok-plate-name"[^>]*data-rank="skill" data-name-of="${skills[2]}"`))
    // Where a leaf of the close-up's own picture hangs in front of a place, it is cut by that leaf; elsewhere not.
    const picture = LIMB_PLATES['east-high']
    const beads = picture.seats[1].beads
    assert.equal(count(near, /class="tok-plate-occlude" data-masked=""/g), [picture.seats[0], picture.seats[1], picture.seats[2], ...beads].filter((p) => p.hidden > 0.002).length)
  })

  test('in a close-up every medallion is the one approved picture; its material, its rim and its engraving are laid on it by the page', () => {
    const m = byArea()
    const html = scene(m, { view: 'tree', selected: 'topic:time', expanded: ['topic:time'] })
    assert.equal(count(html, /--medal:url\(\/images\/lyceo\/tree\/props\/medallion\.webp\)/g), 1, 'set once, on the scene')
    assert.ok(!/<img[^>]*medallion/.test(html), 'no picture per medallion in the page')
    const [whole, near] = stages(html)
    assert.equal(count(near, /class="tok-plate-medal-face"/g), 3)
    assert.equal(count(near, /class="tok-plate-medal-rim"/g), 3, 'a branch’s rim carries its share')
    // The states are the policy's own, shown as materials on the stone; the rim's polish says the share.
    assert.deepEqual([...near.matchAll(/data-finish="([a-z]+)"/g)].map((x) => x[1]), ['patina', 'enamel', 'enamel'])
    assert.match(near, /data-finish="enamel" data-share="part" style="--c:0\.750;--r:0\.000"/)
    // The whole tree's medallions are the approved discs, not this picture: no material is laid on them.
    assert.equal(count(whole, /class="tok-plate-medal"/g), 0)
    assert.ok(!/data-finish/.test(whole))
    assert.equal(count(stages(scene(m))[1], /class="tok-plate-medal"/g), 0, 'the close-up holds nothing until a branch is opened')
    // What the records hold names no drawing: a lecture's medallion carries its number, a skill's a sprig.
    const lectures = scene(byLecture(5), { view: 'tree', selected: 'lecture:700002', expanded: ['lecture:700002'] })
    assert.deepEqual([...lectures.matchAll(/class="tok-plate-area-number" font-size="34">(\d+)</g)].map((x) => x[1]), ['1', '2', '3', '4', '5'])
    assert.ok(count(stages(lectures)[1], /<svg viewBox="0 0 32 32"[^>]*><path d="M9 25c3\.4-4\.6/g) >= 1, 'a sprig on each skill')
    // In a close-up names are plaques for the eye; the buttons carry them for everyone else.
    assert.equal(count(near, /class="tok-plate-name[^"]*"[^>]*aria-hidden="true"/g), 3)
  })

  test('the hierarchy the records hold today works the same: lectures on the limbs, their skills in the close-up', () => {
    const m = byLecture(5)
    const html = scene(m, { view: 'tree', selected: 'lecture:700002', expanded: ['lecture:700002'] })
    const [whole, near] = stages(html)
    assert.match(whole, /aria-label="Lecture 3 of 5: Transfer functions\. \d of \d skills confirmed[^"]*\."/)
    const skills = m.structure.nodes['lecture:700002'].children.length
    // The third lecture is on the third limb: its skills take the places of that limb's picture.
    assert.equal(count(near, /class="tok-plate-medal"[^>]*aria-pressed="false"/g), Math.min(LIMB_PLATES.west.seats.length, skills))
    assert.equal(count(near, /data-rank="skill"/g), 0, 'a lecture’s skills take the seats themselves')
    assert.match(words(html.slice(html.indexOf('class="tok-plate-title"'))), /Lecture 3 of 5 Transfer functions \d of \d skills confirmed Back to tree/)
  })

  test('what one page has no place for is a press away, on the wood: nothing is left to the list alone', () => {
    const ten = byLecture(10)
    const html = scene(ten)
    assert.equal(count(html, /<button type="button" class="tok-plate-area"/g), 5)
    // Ten lectures and the ideas no lecture teaches: three pages, each a button that says what it holds.
    assert.match(html, /class="tok-plate-pager" role="group" aria-label="Branches: 3 pages"/)
    assert.deepEqual([...html.matchAll(/aria-label="(Branches [\d–]+ of 11)"/g)].map((x) => x[1]), ['Branches 1–5 of 11', 'Branches 6–10 of 11', 'Branches 11 of 11'])
    assert.equal(count(html, /aria-current="true" aria-label="Branches 1–5 of 11"/g), 1)
    assert.ok(!/in the list view|in the panel/.test(words(html)), 'the first prototype’s "the rest is in the list" is gone')
    // A course that fits has no pager at all.
    assert.ok(!/tok-plate-pager/.test(scene(byArea())))
    // A lecture with more skills than the close-up has places turns pages there too.
    const course = academicFromDetail(fixture('lectures-thirty').detail)
    const thirty = model(course, lectureStructure(course, academicRelations(course)))
    assert.match(scene(thirty), /aria-label="Lectures: 7 pages"/)
    // (Its lecture's limb is the one whose picture it opens in; no picture has more than six places.)
    const big = Object.values(thirty.structure.nodes).find((n) => n.kind === 'branch' && n.children.length > 6 && n.children.length <= 10)!
    const open = scene(thirty, { view: 'tree', selected: big.id, expanded: [big.id] })
    assert.match(open, new RegExp(`aria-label="Skills: 2 pages" data-pager="${big.id}"`))
    assert.ok(!/aria-label="Lectures: 7 pages"/.test(open), 'one level’s pages at a time: the close-up shows its own')
  })

  test('a course with more pages than fit as buttons turns them one at a time, and says where it stands', () => {
    // Forty-seven lectures are ten pages of five; a row of ten buttons would not fit beside the Tree and List switch.
    const course = academicFromDetail(syntheticDetail({ lectures: 47 }))
    const long = model(course, lectureStructure(course, academicRelations(course)))
    const html = scene(long)
    const pager = html.slice(html.indexOf('class="tok-plate-pager"'), html.indexOf('</div>', html.indexOf('class="tok-plate-pager"')))
    assert.match(pager, /role="group" aria-label="Lectures: 10 pages"/)
    assert.equal(count(pager, /<button /g), 2, 'back and forward, not a button per page')
    assert.match(pager, /<button type="button" disabled="" aria-label="Previous lectures">/)
    assert.match(pager, /<span class="tok-plate-pager-now" aria-live="polite">1–5 of 47<\/span>/)
    assert.match(pager, /<button type="button" aria-label="Next lectures">/)
    // The limbs still hold five lectures, the first five; the other forty-two are a press of "next" away.
    assert.equal(count(stages(html)[0], /<button type="button" class="tok-plate-area"/g), 5)
  })

  test('the pictures move only where motion is wanted: no living picture and no dust with reduced motion', () => {
    const live = scene(byArea())
    assert.equal(count(live, /<canvas class="tok-plate-live"/g), 1, 'the whole tree alone, until a branch is opened')
    assert.equal(count(scene(byArea(), { view: 'tree', selected: 'topic:time', expanded: ['topic:time'] }), /<canvas class="tok-plate-live"/g), 2, 'then one for each picture')
    assert.match(live, /<canvas class="tok-plate-motes"/)
    const still = scene(byArea(), initialUI, { reducedMotion: true })
    assert.ok(!/<canvas/.test(still))
    assert.match(still, /data-picture="still"/)
    assert.equal(count(still, /<button type="button" class="tok-plate-area"/g), 5, 'the same medallions')
    assert.ok(!/<canvas class="tok-plate-live"/.test(scene(byArea(), initialUI, { living: false })))
  })

  test('the approved foliage is hung only in front of a close-up without a foreground of its own, takes no pointer, and can be left out', () => {
    const open: TreeUI = { view: 'tree', selected: 'topic:time', expanded: ['topic:time'] }
    // A limb's own picture is shown as it was approved: nothing is hung in front of it, over the whole tree or in a branch.
    assert.ok(!/tok-plate-frond/.test(scene(byArea())))
    assert.ok(!/tok-plate-frond/.test(scene(byArea(), open)))
    // The close-up kept for a limb without a picture has none: there the fronds hang, once a branch is open.
    const bare = { ...OLIVE_PLATE, limbs: OLIVE_PLATE.limbs.map((l) => ({ ...l, close: undefined })) }
    assert.equal(BRANCH_PLATE.fronds, true)
    const whole = scene(byArea(), initialUI, { plate: bare })
    assert.match(whole, /<div class="tok-plate-fronds" aria-hidden="true">/)
    assert.ok(!/class="tok-plate-fronds" data-on/.test(whole), 'not over the whole tree: that picture is left as approved')
    const near = scene(byArea(), open, { plate: bare })
    assert.match(near, /<div class="tok-plate-fronds" data-on="" aria-hidden="true">/)
    assert.equal(count(near, /class="tok-plate-frond" data-at="(top|left)"/g), 2)
    assert.match(near, /data-at="top" style="background-image:url\(\/images\/lyceo\/tree\/props\/frond\.webp\)"/)
    assert.match(near, /data-at="left" style="background-image:url\(\/images\/lyceo\/tree\/props\/frond-soft\.webp\)"/)
    // Nothing has changed pictures yet: no leaves pass.
    assert.ok(!/tok-plate-passage/.test(near))
    assert.ok(!/tok-plate-frond/.test(scene(byArea(), open, { plate: bare, foliage: false })))
    // Pictures moved by the styles: no canvas, no script per frame; and nothing behind them is harder to press.
    const source = readSource('app/components/knowledge/plate/Fronds.tsx')
    assert.ok(!/canvas|requestAnimationFrame|useEffect/.test(source.replace(/\/\/.*$/gm, '')))
    const css = readSource('app/components/knowledge/plate/plate.css')
    for (const rule of ['.tok-plate-fronds {', '.tok-plate-frond {', '.tok-plate-passage {']) assert.match(css.slice(css.indexOf(rule), css.indexOf('}', css.indexOf(rule))), /pointer-events: none/, rule)
  })

  test('nothing is celebrated on arrival: the light at rest is the share of skills confirmed, and no flare is drawn', () => {
    const html = scene(byArea())
    assert.ok(!/tok-plate-flare|tok-plate-bloom|is-lighting|tok-plate-veil/.test(html))
    // Each limb's light at rest: brighter the larger its share; none where nothing is confirmed.
    const rest = [...html.matchAll(/energy-([a-z-]+)\.webp"[^>]*style="opacity:([\d.]+)"/g)].map((m) => [m[1], Number(m[2])] as const)
    const of = Object.fromEntries(rest)
    assert.ok(of['crown'] > of['east-high'] && of['east-high'] > of['west'] && of['west'] > 0)
    assert.equal(of['east'], 0)
    assert.equal(of['west-low'], 0)
    // Opening a branch celebrates nothing either: the close-up's limbs rest at that branch's own share.
    const open = scene(byArea(), { view: 'tree', selected: 'topic:design', expanded: ['topic:design'] })
    assert.ok(!/tok-plate-flare|tok-plate-bloom|is-lighting/.test(open))
    assert.deepEqual([...stages(open)[1].matchAll(/energy-(high|low)\.webp"[^>]*style="opacity:([\d.]+)"/g)].map((m) => Number(m[2])), [0, 0])
    // A branch with skills confirmed: both limbs of its picture rest at the same light, its own share's.
    const time = [...stages(scene(byArea(), { view: 'tree', selected: 'topic:time', expanded: ['topic:time'] }))[1].matchAll(/limbs\/east-high\/energy-(main|up)\.webp"[^>]*style="opacity:([\d.]+)"/g)].map((m) => Number(m[2]))
    assert.equal(time.length, 2)
    assert.ok(time[0] === time[1] && time[0] > 0.2 && time[0] < 0.4)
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

  test('over the picture the heading is a short summary: the course, the title, the skills confirmed, how to go on; and it says the data is synthetic', () => {
    const html = page()
    assert.match(html, /class="tok tok-on-plate"[^>]*data-view="tree" data-art="plate"/)
    // The page's one heading, with what the approved summary holds and in its order.
    const head = html.slice(html.indexOf('<header class="tok-head">'), html.indexOf('</header>'))
    assert.equal(words(head).trim(), 'SYN 210 · Synthetic Control Systems Tree of Knowledge Synthetic 18 of 50 skills confirmed Select a medallion to explore its branch.')
    assert.equal(count(html, /<h1 /g), 1)
    assert.match(head, /<h1 class="tok-title">Tree of Knowledge<span class="tok-demo-badge">Synthetic<\/span><\/h1>/)
    assert.match(head, /<p class="tok-tally" aria-live="polite"><span><strong>18 of 50 skills confirmed<\/strong><\/span><\/p>/)
    assert.match(head, /<p class="tok-how">Select a medallion to explore its branch\.<\/p>/)
    // The paragraph and the legend of states are not over the picture.
    assert.ok(!/tok-lede/.test(head))
    assert.ok(!words(html).includes('Every area of the course is a limb.'))
    assert.ok(!/learning|needs practice|not checked/.test(words(head)), 'no count of every state')
    assert.ok(!/<i style="background/.test(head), 'no legend dots')
    const text = words(html)
    assert.ok(!/\d+ lectures?\b/.test(text), 'by area, the heading does not count lectures')
    assert.match(html, /role="group" aria-label="View"/)
    assert.match(html, /role="toolbar" aria-label="View of the tree"/)
    assert.ok(!/\d\s*%/.test(text))
    // An empty course is told how to start, not how to explore medallions it doesn't have.
    const empty = renderToStaticMarkup(<TreeOfKnowledge detail={syntheticDetail({ lectures: 0 })} actions={noop} memory={null} Scene={PlateScene} backdrop={<PlateBackdrop />} />)
    assert.ok(!/tok-how/.test(empty))
    assert.match(words(empty), /Your tree starts with a lecture/)
  })

  test('the summary stands by the steps at the picture’s lower left, over the Tree and List switch, and gives way to the branch’s own panel', () => {
    const css = readSource('app/components/knowledge/plate/plate.css').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = (selector: string) => {
      const at = css.indexOf(`${selector} {`)
      assert.ok(at >= 0, selector)
      return css.slice(at, css.indexOf('}', at))
    }
    // The same place and the same dress for both: lower left, above the switch (which is 22 from the bottom, 50 high).
    for (const selector of [".tok-on-plate[data-view='tree'] .tok-head", '.tok-plate-title']) {
      const r = rule(selector)
      assert.match(r, /left: 22px;/, selector)
      assert.match(r, /bottom: 84px;/, selector)
      assert.match(r, /background: linear-gradient\(105deg, rgba\(18, 37, 27, 0\.89\), rgba\(23, 42, 32, 0\.75\)\);/, selector)
      assert.ok(!/\btop: \d/.test(r), `${selector}: nothing of it is placed from the top`)
    }
    assert.match(rule(".tok-on-plate[data-view='tree'] .tok-head"), /top: auto;/)
    // In a branch the page's summary steps out and the scene's panel is in its place.
    assert.match(css, /\.tok-on-plate\[data-view='tree'\]:has\(\.tok-panel\) \.tok-head,\s*\.tok-plate-scene\[data-stage='close'\] ~ \.tok-head \{\s*opacity: 0;/)
    // The scene comes before the heading in the page, so that rule reaches it.
    const html = page()
    assert.ok(html.indexOf('class="tok-plate-scene"') < html.indexOf('<header class="tok-head">'))
    // The letters keep the approved measure against the scene's width, between sizes that read.
    assert.match(rule(".tok-on-plate[data-view='tree'] .tok-title"), /font-size: clamp\(22px, calc\(var\(--tok-w, 1400\) \* 0\.017px\), 30px\);/)
    assert.match(rule('.tok-plate-title-name'), /font-size: clamp\(22px, calc\(var\(--tok-w, 1400\) \* 0\.017px\), 30px\);/)
    // In the list the heading is whole again, where it always was.
    assert.ok(!css.includes(".tok-on-plate[data-view='list']"))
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

  test('the product’s pages don’t use it, but for the course tree behind its own flag', () => {
    for (const path of ['app/components/knowledge/TreeOfKnowledge.tsx', 'app/components/knowledge/TreeScene.tsx', 'app/layout.tsx'])
      assert.ok(!/PlateScene|plate\.css|plate-fixtures|thematicStructure|StaticAcademy/.test(readSource(path)), path)
    const page = readSource('app/courses/[id]/knowledge-map/page.tsx')
    // Never the synthetic courses, the outline by area or the made-up academy.
    assert.ok(!/plate-fixtures|thematicStructure|StaticAcademy|structureOf|demo=/.test(page))
    // The scene is not part of the page's own code: it is fetched when, and only when, the flag is on.
    assert.ok(!/^import [^\n]*plate\//m.test(page), 'no static import of the scene')
    assert.equal(count(page, /dynamic\(\(\) => import\('\.\.\/\.\.\/\.\.\/components\/knowledge\/plate\/PlateScene'\)/g), 2)
    assert.match(page, /\{\.\.\.\(cinematic\s+\? \{ Scene: CinematicScene, backdrop: <CinematicBackdrop \/>, lede: [^}]+\}\s+: \{\}\)\}/)
    assert.match(page, /<TreeOfKnowledgePage cinematic=\{!!features\.knowledgeTreeCinematic\} \/>/)
    // Off, the tree's page is given exactly what it was given before: the painted tree.
  })

  test('only the development gallery shows it: on synthetic courses, in the app’s shell around a made-up academy, with no request', () => {
    const gallery = readSource('app/dev/tree/cinematic/Gallery.tsx')
    assert.match(gallery, /Prototype · synthetic data/)
    // It offers the courses that show the capacity: by area, thirty-two lectures, and one large area.
    const ids = plateFixtures().map((f) => f.id)
    for (const id of ['areas', 'mastery', 'dense', 'lectures-thirty']) assert.ok(ids.includes(id), id)
    assert.ok((fixture('lectures-thirty').detail.lectures ?? []).filter((l) => l.role === 'lecture').length >= 30)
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

  test('the gallery’s experiment stays in the gallery: left out, the scene is as it was, and nothing else passes it', () => {
    // Left out, the wind is on: the scene the Knowledge Map is given.
    const source = readSource('app/components/knowledge/plate/PlateScene.tsx')
    assert.match(source, /\n {2}foliage = true,\n {2}wind = true,\n\}: TreeSceneProps & \{/)
    const html = scene(byArea())
    // It only stills the picture's pixels: what the scene says is the same with it.
    assert.equal(scene(byArea(), initialUI, { wind: false }), html)
    // The gallery passes it from one place, to every scene it offers; the product's pages never do.
    const gallery = readSource('app/dev/tree/cinematic/Gallery.tsx')
    assert.equal(count(gallery, /<PlateScene /g), 1)
    assert.match(gallery, /<PlateScene \{\.\.\.p\} wind=\{e\.wind\} \/>/)
    assert.match(gallery, /createContext<Experiment>\(\{ wind: true \}\)/)
    for (const path of ['app/courses/[id]/knowledge-map/page.tsx', 'app/components/knowledge/TreeOfKnowledge.tsx', 'app/components/knowledge/TreeScene.tsx'])
      assert.ok(!/framing|onFramed|\bwind\b|calm/i.test(readSource(path)), path)
  })

  test('the looser framing that was tried in the gallery is gone: the approved overview has the wider field itself', () => {
    // No stand-in above the picture, no size under the one it covers the scene at, no control for one.
    for (const path of ['app/components/knowledge/plate/PlateScene.tsx', 'app/components/knowledge/plate/plate.css', 'app/lib/knowledge-tree/plate.ts', 'app/dev/tree/cinematic/Gallery.tsx'])
      assert.ok(!/tok-plate-past|plateFraming|LooseFraming|onFramed|FRAMINGS/.test(readSource(path)), path)
    assert.ok(!/framing=\{/.test(readSource('app/dev/tree/cinematic/Gallery.tsx')))
    // The scene tells the camera what stands at its left, so the picture is framed against the window.
    const source = readSource('app/components/knowledge/plate/PlateScene.tsx')
    assert.match(source, /const lead = Math\.max\(0, Math\.round\(el\.getBoundingClientRect\(\)\.left\)\)/)
    assert.match(source, /plateOverview\(plate, view\)/)
  })

  test('a branch’s picture is fetched when the student comes to its medallion, and the keyboard returns to that medallion on the way back', () => {
    const source = readSource('app/components/knowledge/plate/PlateScene.tsx')
    assert.match(source, /onIntent=\{\(\) => fetchAhead\(plateUrl\(picture, picture\.plate\)\)\}/)
    assert.match(readSource('app/components/knowledge/plate/Medallion.tsx'), /onPointerEnter=\{onIntent\}\s+onFocus=\{onIntent\}/)
    // Once per picture, and never while the page is drawn on the server.
    assert.match(source, /if \(typeof window === 'undefined' \|\| fetched\.has\(src\)\) return/)
    // Coming out of a branch, its medallion on the whole tree takes the keyboard.
    assert.match(source, /stage === 'course' && origin\.current \? \[\.\.\.el\.querySelectorAll<HTMLElement>\('\[data-stage-of="course"\] \[data-node\]'\)\]\.find\(\(n\) => n\.dataset\.node === origin\.current\)/)
    assert.match(source, /\(back\?\.querySelector<HTMLElement>\('button'\) \?\? el\)\.focus\(\{ preventScroll: true \}\)/)
  })

  test('the living picture only moves the picture’s own pixels, and gives way when it can’t keep up', () => {
    const source = readSource('app/components/knowledge/plate/LivingPlate.tsx')
    // One program, three textures (the picture, its maps, its thread); no library.
    assert.equal(count(source, /texture2D\(uPlate/g), 1)
    // The one thing added to the picture's pixels is the golden thread, read from the picture's own map of it:
    // per limb (so a limb that carries nothing has none), travelling outward, and laid on as light, never as paint.
    assert.equal(count(source, /texture2D\(uThread/g), 2)
    assert.match(source, /uniform float uLevel\[8\]/)
    assert.match(source, /along \/ \$\{THREAD\.apart\.toFixed\(1\)\} - uTime \* \$\{THREAD\.perSecond\.toFixed\(3\)\}/)
    assert.match(source, /col = 1\.0 - \(1\.0 - col\) \* \(1\.0 - clamp\(light \* level, 0\.0, 1\.0\)\)/)
    // It is drawn only where the living picture is: asleep, hidden or too slow, there is no thread to animate.
    assert.match(source, /if \(s\.asleep\)/)
    assert.ok(!/from 'three'|from "three"|@react-three|gsap|framer-motion|pixi/.test(source))
    assert.match(source, /minFps = 24/)
    assert.match(source, /webglcontextlost/)
    const pkg = JSON.parse(readSource('package.json')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> }
    for (const name of ['three', '@react-three/fiber', 'gsap', 'framer-motion', 'pixi.js', 'lottie-web']) assert.ok(!(name in pkg.dependencies) && !(name in pkg.devDependencies), name)
  })
})
