import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { ArchetypeDetail, FamiliesGallery, FamilyDetail } from '../../app/components/identity/Families'
import { IdentityProvider } from '../../app/components/identity/IdentityProvider'
import { MyArchetype } from '../../app/components/identity/MyArchetype'
import { ARCHETYPES, ARCHETYPE_IDS, archetypesOf, FAMILIES, FAMILY_IDS } from '../../app/lib/learning-identity/catalog'
import { DEMO_FORMING, DEMO_IDENTITY } from '../../app/lib/learning-identity/demo/fixture'
import type { IdentityData } from '../../app/lib/learning-identity/types'

// The pages reached from My Archetype, drawn to strings: the four families, each family, each of the twelve
// archetypes, and the circle. A catalogue to walk through: it marks as the student's only what is, and only once
// they have seen their result.

const BASE = '/dev/identity'
type Options = { data?: IdentityData; revealed?: boolean }

const draw = (page: React.ReactNode, { data = DEMO_IDENTITY, revealed = true }: Options = {}) =>
  renderToStaticMarkup(
    <IdentityProvider data={data} base={BASE} revealed={revealed}>
      {page}
    </IdentityProvider>,
  )
/** What a page says, without its markup. */
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length
const source = (path: string) => readFileSync(join(import.meta.dirname, '..', '..', path), 'utf8')

const ready: Options = { revealed: false }
const forming: Options = { data: DEMO_FORMING, revealed: false }

describe('the families and the archetypes', () => {
  test('the gallery: four families, their twelve archetypes each a link, and the student’s family marked once', () => {
    const html = draw(<FamiliesGallery />)
    const said = text(html)
    assert.ok(said.includes('Find your intellectual community') && said.includes('Four families. Twelve ways to grow.'))
    assert.deepEqual([...html.matchAll(/<article[^>]*data-family="([a-z]+)"/g)].map((m) => m[1]), ['explorers', 'builders', 'reflectors', 'sprinters'])
    for (const id of FAMILY_IDS) {
      const f = FAMILIES[id]
      assert.ok(said.includes(f.name) && said.includes(f.summary) && said.includes(f.themes.slice(0, 2).join(' · ')), id)
      assert.match(html, new RegExp(`<a[^>]*href="/dev/identity/archetype/families/${id}"[^>]*aria-label="Explore ${f.name}"|aria-label="Explore ${f.name}"[^>]*href="/dev/identity/archetype/families/${id}"`))
    }
    for (const id of ARCHETYPE_IDS) assert.match(html, new RegExp(`<a[^>]*href="/dev/identity/archetype/families/${ARCHETYPES[id].family}/${id}"[^>]*>.*?${ARCHETYPES[id].name}</a>`), id)
    assert.equal(count(html, /Your family/g), 1)
    assert.ok(said.includes('Your circle') && said.includes('Illustrative example'))
  })

  test('each family’s page: its stage, what it is about, its three archetypes, how archetypes work, and the circle', () => {
    for (const id of FAMILY_IDS) {
      const f = FAMILIES[id]
      const html = draw(<FamilyDetail family={id} />)
      const said = text(html)
      for (const words of [f.name, `“${f.quote}”`, f.themes.join(' · '), f.philosophy, f.approach, 'The Three Archetypes', 'How archetypes work', 'Your circle', ...f.strengths]) assert.ok(said.includes(words), `${id}: ${words}`)
      assert.deepEqual([...html.matchAll(/data-archetype="([a-z]+)"/g)].map((m) => m[1]), [...f.archetypes])
      // Only the student's own family and archetype are marked, and only there.
      const mine = id === 'builders'
      assert.equal(count(html, />You<\/span>/g), mine ? 1 : 0, id)
      assert.equal(said.includes('Your strengths in this family'), mine, id)
      assert.equal(/class="li-kicker">Your family</.test(html), mine, id)
      assert.ok(said.includes('What this family is known for, not observed in you.'))
    }
    // A family's stage is a band, lower than the profile's, as its design draws it.
    assert.match(draw(<FamilyDetail family="builders" />), /<section class="li-hero"[^>]*data-stage="family"/)
    // The statue is The Architect's, so only The Builders' stage has it; the others are drawn by their emblem.
    assert.ok(draw(<FamilyDetail family="builders" />).includes('li-hero-statue'))
    assert.ok(!draw(<FamilyDetail family="sprinters" />).includes('architect.webp'))
  })

  test('the student’s own archetype is marked as on My Archetype: the same “You”, and a gold edge on its card', () => {
    // One mark, written once, on the profile, on the family's page and on the archetype's own page.
    const you = (page: React.ReactNode) => [...draw(page).matchAll(/<span class="([^"]*)">You<\/span>/g)].map((m) => m[1].replace(/^mt-1 /, ''))
    const [mark] = you(<MyArchetype />)
    assert.ok(mark.includes('rounded-full') && mark.includes('uppercase'), mark)
    assert.deepEqual(you(<FamilyDetail family="builders" />), [mark])
    assert.deepEqual(you(<ArchetypeDetail archetype="architect" />), [mark])
    assert.deepEqual(you(<ArchetypeDetail archetype="climber" />), [mark])
    // Ivory on a gold deep enough for its small letters to be read: 4.5 to 1 or better.
    const [gold, ivory] = [/bg-\[(#[0-9a-f]{6})\]/, /text-\[(#[0-9a-f]{6})\]/].map((re) => mark.match(re)?.[1] ?? '')
    assert.deepEqual([gold, ivory], ['#946c1b', '#fffaf0'])
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    assert.ok((light(ivory) + 0.05) / (light(gold) + 0.05) >= 4.5, `${ivory} on ${gold}`)
    // On the family's page the student's archetype has the gold edge of My Archetype's card, and only theirs has it.
    const family = draw(<FamilyDetail family="builders" />)
    const own = family.match(/<a[^>]*aria-label="The Architect, your archetype"[^>]*>/)?.[0] ?? ''
    assert.ok(own.includes('border-2') && own.includes('border-[#dcaa4b]'), own)
    assert.equal(count(family, /border-\[#dcaa4b\]/g), 1)
    assert.equal(count(draw(<FamilyDetail family="builders" />, ready), /border-\[#dcaa4b\]/g), 0)
  })

  test('with a figure at the far end of its stage, a family’s words keep to their side of it', () => {
    // The figure is drawn over the stage, so words that ran on under it would be hidden: they wrap instead.
    const words = (id: (typeof FAMILY_IDS)[number]) => draw(<FamilyDetail family={id} />).match(/<section class="li-hero"[^>]*data-stage="family"[^>]*><div class="([^"]*)"/)?.[1] ?? ''
    assert.ok(words('builders').includes('max-w-[55%]'), words('builders'))
    for (const id of FAMILY_IDS) if (id !== 'builders') assert.ok(words(id) !== '' && !words(id).includes('max-w-'), id)
    // And the emblem draws smaller on a narrow page, to leave them room.
    assert.match(draw(<FamilyDetail family="builders" />), /\[&amp;&gt;svg\]:size-\[clamp\(60px,7\.74cqw,104px\)\]/)
  })

  test('each of the twelve has its page, said of anyone unless it is the student’s', () => {
    for (const id of ARCHETYPE_IDS) {
      const a = ARCHETYPES[id]
      const html = draw(<ArchetypeDetail archetype={id} />)
      const said = text(html)
      const mine = id === 'architect'
      for (const words of [a.name, FAMILIES[a.family].name, a.description, 'Often seen doing', 'Things to try', `Also in ${FAMILIES[a.family].name}`, ...a.tendencies, ...a.strategies]) assert.ok(said.includes(words), `${id}: ${words}`)
      assert.ok(said.includes(mine ? a.yours : a.line), id)
      assert.equal(/Back to your profile/.test(said), mine, id)
      for (const other of archetypesOf(a.family).filter((o) => o.id !== id)) assert.match(html, new RegExp(`href="/dev/identity/archetype/families/${a.family}/${other.id}"`))
      assert.match(html, new RegExp(`href="/dev/identity/archetype/families/${a.family}"`))
      // Looking at The Climber from The Architect's seat: the student's own is still marked among the others.
      assert.equal(count(html, />You<\/span>/g), a.family === 'builders' ? 1 : 0, id)
      assert.equal(html.includes('architect.webp'), mine, `${id}: only The Architect has a sculpture`)
    }
  })

  test('the circle is made-up people shown by their initials, and says so', () => {
    const html = draw(<FamilyDetail family="builders" />)
    const said = text(html)
    for (const name of ['Elena R.', 'Marcus T.', 'Sofia L.']) assert.ok(said.includes(name), name)
    assert.ok(said.includes('Friends in the Builders family') && said.includes('Illustrative example') && said.includes('View your circle'))
    assert.match(html, /<button[^>]*aria-label="Add someone to your circle"/)
    // Each of them leads to the page of their archetype in the catalogue, never to a profile of theirs.
    for (const to of ['builders/architect', 'builders/engineer', 'builders/climber']) assert.ok(html.includes(`href="/dev/identity/archetype/families/${to}"`), to)
    assert.ok(text(draw(<FamilyDetail family="reflectors" />)).includes('Nobody in your circle is in this family.'))
    const circle = source('app/components/identity/Circle.tsx')
    assert.ok(!/<img|photo|avatar_url|\.jpg|\.png/.test(circle), 'no photograph of anyone')
    assert.ok(circle.includes('no invitation was sent'))
  })
})

describe('before the reveal, and while the identity is forming', () => {
  test('the catalogue can be walked through, and marks nothing as the student’s', () => {
    const gallery = draw(<FamiliesGallery />, ready)
    assert.ok(text(gallery).includes('The Builders') && !text(gallery).includes('Your family'))
    const builders = draw(<FamilyDetail family="builders" />, ready)
    assert.ok(!/>You<\/span>|Your family|Your strengths|Your learning approach|your archetype/.test(builders))
    assert.ok(text(builders).includes('Strengths in this family') && text(builders).includes('The learning approach'))
    const architect = draw(<ArchetypeDetail archetype="architect" />, ready)
    assert.ok(!/>You<\/span>|Back to your profile/.test(architect))
    assert.ok(text(architect).includes(ARCHETYPES.architect.line) && !text(architect).includes(ARCHETYPES.architect.yours))
  })

  test('neither page reads the assignment: only what the student has been shown', () => {
    for (const file of ['Families', 'Circle']) assert.ok(!/assignment|awaiting/.test(source(`app/components/identity/${file}.tsx`)), file)
  })

  test('with no result at all the catalogue is still open, and still marks nothing', () => {
    const gallery = draw(<FamiliesGallery />, forming)
    assert.ok(text(gallery).includes('Find your intellectual community') && !text(gallery).includes('Your family'))
    assert.ok(!/>You<\/span>/.test(draw(<FamilyDetail family="builders" />, forming)))
  })
})
