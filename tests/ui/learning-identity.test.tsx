import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { IdentityFrame } from '../../app/components/identity/IdentityFrame'
import { IdentityProvider } from '../../app/components/identity/IdentityProvider'
import { Insights } from '../../app/components/identity/Insights'
import { MyArchetype } from '../../app/components/identity/MyArchetype'
import { Overview } from '../../app/components/identity/Overview'
import { Performance } from '../../app/components/identity/Performance'
import { REVEAL, REVEAL_CALM_END } from '../../app/components/identity/Reveal'
import { ARCHETYPES, archetypesOf } from '../../app/lib/learning-identity/catalog'
import { DEMO_FORMING, DEMO_IDENTITY } from '../../app/lib/learning-identity/demo/fixture'
import type { PeriodId } from '../../app/lib/learning-identity/metrics'
import type { TabId } from '../../app/lib/learning-identity/paths'
import type { IdentityData } from '../../app/lib/learning-identity/types'

// The Learning Identity pages, drawn to strings on the demonstration's made-up student: what each page says in each
// of its states, and above all what it must not say before the student has asked to see their result.

const BASE = '/dev/identity'
type Options = { data?: IdentityData; revealed?: boolean; period?: PeriodId }

const draw = (page: React.ReactNode, { data = DEMO_IDENTITY, revealed = true, period }: Options = {}) =>
  renderToStaticMarkup(
    <IdentityProvider data={data} base={BASE} revealed={revealed} period={period}>
      {page}
    </IdentityProvider>,
  )
const framed = (tab: TabId, page: React.ReactNode, o?: Options) => draw(<IdentityFrame tab={tab}>{page}</IdentityFrame>, o)
/** What a page says, without its markup. */
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length
const source = (path: string) => readFileSync(join(import.meta.dirname, '..', '..', path), 'utf8')

const ready: Options = { revealed: false }
const forming: Options = { data: DEMO_FORMING, revealed: false }

describe('the frame', () => {
  test('four tabs, always these four in this order, each a link to its own page, and the open one marked as such', () => {
    for (const tab of ['overview', 'archetype', 'performance', 'insights'] as TabId[]) {
      const html = framed(tab, <p>page</p>)
      const tabs = [...html.matchAll(/<a[^>]*data-tab="([a-z]+)"[^>]*>/g)]
      assert.deepEqual(tabs.map((m) => m[1]), ['overview', 'archetype', 'performance', 'insights'])
      assert.deepEqual(tabs.map((m) => /href="([^"]+)"/.exec(m[0])![1]), ['/dev/identity', '/dev/identity/archetype', '/dev/identity/performance', '/dev/identity/insights'])
      // More than a colour: the open tab says so to assistive technology, and carries a bar under it.
      assert.deepEqual(tabs.filter((m) => m[0].includes('aria-current="page"')).map((m) => m[1]), [tab])
      const said = text(html)
      assert.ok(said.indexOf('Overview') < said.indexOf('My Archetype') && said.indexOf('My Archetype') < said.indexOf('Performance') && said.indexOf('Performance') < said.indexOf('Learning Insights'))
    }
  })

  test('its heading, the period its figures cover, and the way to share', () => {
    const html = framed('overview', <p>page</p>)
    assert.match(html, /<h1[^>]*>Learning Identity<\/h1>/)
    assert.ok(text(html).includes('Discover how you learn, and how far you’ve come.'))
    assert.deepEqual([...html.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)].map((m) => `${m[1]}:${m[2]}`), ['7d:Last 7 days', '30d:Last 30 days', 'term:This term'])
    assert.match(html, /<option value="7d" selected=""/)
    assert.match(html, /<button[^>]*aria-label="Share your identity"/)
    assert.match(framed('overview', <p>page</p>, { period: '30d' }), /<option value="30d" selected=""/)
  })

  test('a page reached from My Archetype shows the way back, and keeps My Archetype lit', () => {
    const html = draw(
      <IdentityFrame tab="archetype" trail={[{ label: 'My Archetype', href: '/dev/identity/archetype' }, { label: 'The Four Families', href: '/dev/identity/archetype/families' }, { label: 'The Builders' }]}>
        <p>page</p>
      </IdentityFrame>,
    )
    assert.match(html, /<nav aria-label="Breadcrumb"/)
    assert.match(html, /aria-label="Back to The Four Families"[^>]*|href="\/dev\/identity\/archetype\/families"[^>]*aria-label="Back to The Four Families"/)
    assert.match(html, /<span aria-current="page"[^>]*>The Builders<\/span>/)
    assert.equal(count(html, /data-tab="archetype"[^>]*aria-current="page"|aria-current="page"[^>]*data-tab="archetype"/g), 1)
  })

  test('on a narrow page the leaves over the heading stay clear of the tabs, and the four tabs draw tighter', () => {
    const html = framed('overview', <p>page</p>)
    const leaves = html.match(/<div aria-hidden="true" class="pointer-events-none absolute inset-x-0[^>]*><img[^>]*>/)?.[0] ?? ''
    assert.ok(leaves.includes('02_philosopher_library.webp'), leaves)
    // The picture is sized in pixels, not by the page's width: a narrower page shows less of the same strip of
    // leaves, and never more of the picture (its roofs are lower down).
    assert.match(leaves, /<img[^>]*style="width:1766px;right:-217px"/)
    // It fades in from a fixed distance, past where the last tab ends, so no leaf sits behind a label.
    assert.match(leaves, /mask-image:linear-gradient\(to right, transparent 720px, #000 1010px\)/)
    assert.equal(count(html, /<a[^>]*data-tab="[a-z]+"[^>]*class="[^"]*@max-3xl:px-2\.5/g), 4)
  })
})

describe('My Archetype, once the student has seen their result', () => {
  const html = draw(<MyArchetype />)
  const said = text(html)

  test('the stage: the figure, the name, the family and its motto, and the two things to do', () => {
    for (const words of ['Your learning archetype', 'The Architect', 'The Builders', 'Your family', '“Great things grow from foundations.”', 'Illustrative profile', 'Explore my family', 'Share identity'])
      assert.ok(said.includes(words), words)
    assert.match(html, /<img[^>]*class="li-hero-statue"[^>]*src="\/images\/lyceo\/identity\/architect\.webp"[^>]*alt="Marble statue of The Architect/)
    assert.match(html, /<a[^>]*href="\/dev\/identity\/archetype\/families\/builders"[^>]*>Explore my family/)
    assert.match(html, /<h2[^>]*tabindex="-1"[^>]*>The Architect<\/h2>/)
    // The label that says the profile is illustrative is the light one the design sets on the dark stage.
    assert.match(html, /<span title="An example written for this demonstration[^"]*" class="[^"]*bg-\[#e4dfd0\][^"]*">Illustrative profile/)
    // The family's emblem is the solid temple, and its name is set in the sans, bold.
    assert.match(html, /<svg[^>]*viewBox="0 0 24 24" fill="currentColor"[^>]*><path d="M12 2\.6 22 8\.1/)
    assert.match(html, /<span class="[^"]*font-bold uppercase[^"]*">The Builders<\/span>/)
  })

  test('the family card shows the three medallions as drawn objects in a light laurel, the student’s card marked', () => {
    // A plan under a compass, a summit, a gear: SVG drawings, provisional stand-ins for the sculpted reliefs.
    assert.equal((html.match(/class="li-medal[^"]*"[^>]*data-relief=""/g) ?? []).length, 3)
    assert.ok(!/<img[^>]*medal/i.test(html))
    assert.match(html, /aria-label="The Architect, your archetype"[^>]*class="[^"]*border-\[#dcaa4b\]/)
    assert.equal((html.match(/>You<\/span>/g) ?? []).length, 1)
    const medal = source('app/components/identity/Medal.tsx')
    assert.ok(/architect: Plan, climber: Summit, engineer: Gear/.test(medal) && /PROVISIONAL/.test(medal))
  })

  test('the three columns under it, as designed', () => {
    for (const words of ['Why this is you', 'Patterns Lyceo has observed in your learning.', 'Organizes ideas into frameworks', 'Connects concepts across lessons', 'Builds from worked examples', 'Your strengths', 'Growth opportunities', 'Your family: The Builders', 'Explore all four families'])
      assert.ok(said.includes(words), words)
    assert.ok(said.indexOf('Why this is you') < said.indexOf('Your strengths') && said.indexOf('Your strengths') < said.indexOf('Growth opportunities') && said.indexOf('Growth opportunities') < said.indexOf('Your family: The Builders'))
    for (const line of [...DEMO_IDENTITY.strengths, ...DEMO_IDENTITY.growth]) assert.ok(said.includes(line), line)
    // The family's three archetypes, each a link to its page, and one of them marked as the student's.
    for (const a of archetypesOf('builders')) assert.match(html, new RegExp(`href="/dev/identity/archetype/families/builders/${a.id}"`))
    assert.equal(count(html, />You<\/span>/g), 1)
    assert.match(html, /aria-label="The Architect, your archetype"/)
    assert.match(html, /<a[^>]*href="\/dev\/identity\/archetype\/families"[^>]*>Explore all four families/)
  })

  test('each pattern opens onto the example it rests on, and the example says it is synthetic', () => {
    assert.equal(count(html, /<button[^>]*aria-expanded="false"[^>]*aria-controls=/g), 3)
    assert.equal(count(html, /role="region"[^>]*hidden=""|hidden=""[^>]*role="region"/g), 3)
    assert.equal(count(html, /Synthetic example/g), 3)
    for (const p of DEMO_IDENTITY.patterns) assert.ok(said.includes(p.example.text) && said.includes(p.example.source), p.id)
  })

  test('what it ends on: the evolution, the replay, and the line under every page', () => {
    assert.match(html, /<button[^>]*data-action="evolution"[^>]*>.*?Identity evolution<\/button>/)
    assert.match(html, /<button[^>]*data-action="replay"[^>]*>.*?Replay reveal<\/button>/)
    assert.ok(said.includes('Your learning identity evolves as you continue to learn.'))
  })

  test('nothing in it is a figure about the identity: no percentage, no score, no confidence', () => {
    assert.ok(!/\d\s?%|\bscore\b|confidence|\blevel\b/i.test(said))
  })
})

describe('before the reveal, nothing gives the result away', () => {
  const secret = /Architect|Builders|architect\.webp|builders/

  test('My Archetype waits for the student to ask, and holds neither the name nor the figure', () => {
    const html = draw(<MyArchetype />, ready)
    const said = text(html)
    assert.ok(said.includes('Your identity is ready.') && said.includes('Nothing is revealed until you ask.'))
    assert.match(html, /<button[^>]*data-action="reveal"/)
    assert.match(html, /<button[^>]*data-action="skip"[^>]*>Skip to my profile<\/button>/)
    assert.ok(!secret.test(html), 'neither in what it says nor in what it loads')
    assert.match(html, /class="li-stage"[^>]*data-step="idle"|data-step="idle"/)
    assert.ok(!html.includes('li-hall-statue'))
  })

  test('the Overview says a result is ready and shows the four families, none of them marked', () => {
    const html = draw(<Overview />, ready)
    assert.ok(text(html).includes('Your identity is ready.') && text(html).includes('Go to the reveal'))
    assert.ok(!secret.test(html))
    assert.ok(!text(html).includes('Illustrative profile'))
    // What the student did is theirs to see either way.
    assert.ok(text(html).includes('10h 55m'))
  })

  test('the frame’s share control has nothing to share yet, and the timeline stops short of the result', () => {
    // The dialogs are drawn when asked for; what decides them is read here.
    const frame = source('app/components/identity/IdentityFrame.tsx')
    assert.match(frame, /\{sharing && \(mine \? <ShareDialog archetype=\{mine\.archetype\.id\} .*? : <NothingToShare /)
    assert.match(source('app/components/identity/Evolution.tsx'), /data\.evolution\.filter\(\(s\) => phase === 'revealed' \|\| !s\.archetype\)/)
    // The pages read `mine`, never the assignment: only the provider and the reveal know what is coming.
    for (const file of ['Overview', 'MyArchetype', 'Hero', 'Performance', 'Insights', 'IdentityFrame', 'Evolution', 'Share'])
      assert.ok(!/assignment|awaiting/.test(source(`app/components/identity/${file}.tsx`)), file)
  })
})

describe('while the identity is forming', () => {
  test('My Archetype says so, with no figure, no threshold and nothing to count down', () => {
    const html = draw(<MyArchetype />, forming)
    const said = text(html)
    assert.ok(said.includes('Your story is taking shape.') && said.includes('it will not guess'))
    assert.ok(!/\d\s?%|\d+ of \d+|days? left|almost|unlock|progress/i.test(said))
    assert.ok(!/Architect|Builders|data-action="reveal"/.test(html))
    assert.match(html, /<a[^>]*href="\/dev\/identity\/archetype\/families"[^>]*>Explore the four families/)
    assert.match(html, /data-action="evolution"/)
    // It is said on the profile's own stage. The room is the reveal's alone, and there is no figure to show.
    assert.match(html, /<section class="li-hero"[^>]*data-phase="forming"/)
    assert.ok(html.includes('li-hero-scene') && !html.includes('li-hero-statue') && !html.includes('li-hero-figure'))
    assert.ok(!/li-hall|hall\.webp|li-stage/.test(html))
    assert.ok(/li-hall/.test(draw(<MyArchetype />, ready)), 'the room is still where the reveal starts')
  })

  test('the other tabs stay open: the figures are there, and the insights say more needs to be seen', () => {
    const overview = text(draw(<Overview />, forming))
    assert.ok(overview.includes('Your story is taking shape.') && overview.includes('10h 55m') && overview.includes('Lyceo is still getting to know how you learn.'))
    const insights = text(draw(<Insights />, forming))
    assert.ok(insights.includes('Nothing to point out yet') && insights.includes('It does not mean something is wrong.'))
    assert.ok(text(draw(<Performance />, forming)).includes('Accuracy by topic'))
  })
})

describe('the Overview and Performance', () => {
  test('the Overview: four figures of the period, the rhythm of study, and one thing noticed', () => {
    const html = draw(<Overview />)
    const said = text(html)
    for (const words of ['Your learning archetype', 'The Architect', ARCHETYPES.architect.yours, 'Explore your archetype', 'Illustrative profile', 'Demo data', 'Nov 23 – Nov 29, 2026'])
      assert.ok(said.includes(words), words)
    assert.deepEqual([...html.matchAll(/data-figure="([^"]+)"/g)].map((m) => m[1]), ['Study time', 'Active days', 'Practice accuracy', 'Skills confirmed'])
    for (const words of ['10h 55m', '+18% from the week before', '5/7', '+2 days from the week before', '84%', '+6 pp from the week before', '+6 in this period'])
      assert.ok(said.includes(words), words)
    assert.ok(said.includes('Your learning rhythm') && said.includes('Active study time in Lyceo'))
    assert.ok(said.includes('What Lyceo knows about you') && said.includes('Worked examples help you approach abstract concepts.'))
    assert.match(html, /<a[^>]*href="\/dev\/identity\/insights"[^>]*>View learning insights/)
    assert.match(html, /<a[^>]*href="\/dev\/identity\/archetype"[^>]*>Explore your archetype/)
    // On this stage too, the label that says the profile is illustrative is the light one.
    assert.match(html, /<span title="An example written for this demonstration[^"]*" class="[^"]*bg-\[#e4dfd0\][^"]*">Illustrative profile/)
  })

  test('each chart carries its figures as a table, inside a box that hides it without lengthening the page', () => {
    // A table hidden on its own keeps the size of its rows, and the page scrolls on into nothing under it.
    for (const html of [draw(<Overview />), draw(<Performance />)]) {
      assert.match(html, /<div class="sr-only"><table><caption>/)
      assert.ok(!/<table[^>]*class="[^"]*sr-only/.test(html))
    }
    assert.match(draw(<Overview />), /<caption>Active study time<\/caption><tbody><tr><th scope="row">Mon, Nov 23<\/th><td>1h 25m<\/td><\/tr><tr><th scope="row">Tue, Nov 24<\/th><td>2h 30m<\/td>/)
  })

  test('the stages are as tall as the designs draw them: the Overview’s lower than the profile’s', () => {
    assert.match(draw(<Overview />), /<section class="li-hero"[^>]*data-stage="summary"/)
    assert.ok(!/<section class="li-hero"[^>]*data-stage/.test(draw(<MyArchetype />)))
    const css = source('app/components/identity/identity.css')
    assert.match(css, /\.li-hero\[data-stage='summary'\]\s*\{[^}]*--stage-h/)
    assert.match(css, /\.li-hero\[data-stage='family'\]\s*\{[^}]*--stage-h/)
  })

  test('the figure is drawn close and may stand above its stage, and its own shape is never changed', () => {
    const css = source('app/components/identity/identity.css')
    // Head and shoulders: about 1.35 times what it was (2.46 stage heights), sized by the page's width.
    assert.match(css, /--statue-h: clamp\(560px, 78\.4cqw, 1070px\);/)
    // Cut at the stage's sides and foot, free at its top by as much as the stage allows.
    assert.match(css, /\.li-hero-figure\s*\{[^}]*inset: calc\(-12px - var\(--rise\)\) 0 0 0;[^}]*overflow: hidden;/)
    // Only its height is set: its width follows, so the approved statue keeps its proportions.
    const statue = /\.li-hero-statue\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    assert.match(statue, /height: var\(--statue-h\);\s*width: auto;/)
    assert.ok(!/object-fit|scale|skew|aspect-ratio/.test(statue))
    // It stands in front of the stage's gold edge and behind everything said: it is in the markup before the words.
    const html = draw(<MyArchetype />)
    assert.ok(html.indexOf('class="li-hero-figure"') > html.indexOf('class="li-hero-back"'))
    assert.ok(html.indexOf('class="li-hero-figure"') < html.indexOf('Your learning archetype'))
    // On a narrow page it fades out before the words begin, so pale words never lie on pale marble.
    assert.match(css, /@container \(width < 64rem\) \{\s*\.li-hero-figure:has\(\.li-hero-statue:not\(\[data-side='right'\]\)\) \{\s*mask-image:/)
  })

  test('the stage is framed by leaves and a colonnade Lyceo already had, with no horizon in the frame', () => {
    const html = draw(<MyArchetype />)
    assert.match(html, /<div class="li-hero-back" aria-hidden="true">/)
    assert.equal((html.match(/class="li-hero-frond"/g) ?? []).length, 2)
    assert.ok(html.includes('/banners/01_colonnade_sunlit.webp') && html.includes('/tree/props/frond.webp'))
    // Decoration lies behind the words and takes no pointer.
    const css = source('app/components/identity/identity.css')
    assert.match(css, /\.li-hero-back\s*\{[^}]*z-index: -2;/)
    assert.match(css, /\.li-hero-frond\s*\{[^}]*pointer-events: none;/)
    // No picture was made for it. The section's own folder holds the three approved ones (the statue, the hall of
    // the reveal, and the temple that stood at the foot of the sidebar) and what the approved demonstration carried:
    // three families' portraits, and the five pictures the Builders' plates are made of. Nothing else.
    const held = (dir = '') => readdirSync(join(import.meta.dirname, '..', '..', 'public/images/lyceo/identity', dir)).sort()
    assert.deepEqual(held(), ['architect.webp', 'builders', 'families', 'hall.webp', 'temple.webp'])
    assert.deepEqual(held('families'), ['explorers.webp', 'reflectors.webp', 'sprinters.webp'])
    assert.deepEqual(held('builders'), ['climber.webp', 'compass.webp', 'laurels.webp', 'pinion.webp', 'wheel.webp'])
  })

  test('each figure says what it counts, and study time is never time with a tab open', () => {
    const html = draw(<Overview />)
    assert.match(html, /title="Active study time: minutes spent reading on, answering or asking\. Not time with a tab open\."/)
    assert.match(html, /title="Days with at least ten minutes of active study, or at least one practice question answered\."/)
    assert.match(html, /title="First answers that were right, out of first answers\. A second answer to the same question does not count\."/)
    assert.match(html, /title="Skills in Confirmed at the end of the period, as Lyceo’s mastery policy decides it\."/)
  })

  test('Performance counts the same way: the same accuracy and the same skills as the Overview, period by period', () => {
    for (const period of ['7d', '30d', 'term'] as PeriodId[]) {
      const overview = text(draw(<Overview />, { period }))
      const performance = text(draw(<Performance />, { period }))
      const accuracy = /Practice accuracy (\d+%)/.exec(overview)![1]
      const confirmed = /Skills confirmed (\d+)/.exec(overview)![1]
      assert.ok(performance.includes(`${accuracy} Accuracy ·`), `${period}: ${accuracy}`)
      assert.ok(new RegExp(`${confirmed} Skills confirmed`).test(performance), `${period}: ${confirmed}`)
    }
    const said = text(draw(<Performance />))
    for (const words of ['All courses', 'CSCI 382', 'MATH 341', '84% Accuracy · 21 of 25', '25 Questions answered', '5 Practice sittings', '18 Skills confirmed · +6', 'Accuracy by topic', 'Accuracy over time', 'How these figures are counted', 'Demo data'])
      assert.ok(said.includes(words), words)
    assert.ok(said.includes('is not a grade or a measure of what you know'))
  })

  test('another period changes the figures and nothing else: the student is the same student', () => {
    const week = text(draw(<Overview />, { period: '7d' }))
    const month = text(draw(<Overview />, { period: '30d' }))
    const term = text(draw(<Overview />, { period: 'term' }))
    assert.ok(month.includes('34h 35m') && month.includes('20/30') && term.includes('50h 5m') && term.includes('across the whole term'))
    for (const said of [week, month, term]) assert.ok(said.includes('The Architect') && said.includes(ARCHETYPES.architect.yours))
    for (const period of ['7d', '30d', 'term'] as PeriodId[]) {
      const profile = text(draw(<MyArchetype />, { period }))
      assert.equal(profile, text(draw(<MyArchetype />)), 'the profile does not depend on the period')
    }
  })
})

describe('Learning Insights', () => {
  const html = draw(<Insights />)
  const said = text(html)

  test('each one: what was observed, the example and where it comes from, what it may mean, and something to try', () => {
    assert.equal(count(html, /data-insight="/g), DEMO_IDENTITY.insights.length)
    for (const i of DEMO_IDENTITY.insights) {
      for (const words of [i.observed, i.example.text, i.example.course, i.example.source, i.suggests, i.action.text, i.why]) assert.ok(said.includes(words), words)
    }
    assert.equal(count(html, /Synthetic example/g), DEMO_IDENTITY.insights.length)
    assert.equal(count(html, /Why am I seeing this\?/g), DEMO_IDENTITY.insights.length)
  })

  test('a suggestion is never shown as something Lyceo has already done', () => {
    assert.ok(said.includes('Suggested teaching response') && said.includes('A suggestion. Lyceo has not changed how it teaches you.'))
    assert.ok(said.includes('Suggested next step') && said.includes('A suggestion, for you to try'))
    assert.ok(!/next teaching adjustment|Lyceo (now|has started|will now)|adapted|adjusted/i.test(said))
    // No figure is put on a pattern: it is said in words, and the page says it is not a score.
    assert.ok(!/\d\s?%|confidence/i.test(said) && said.includes('It is not a score'))
    // The Overview's preview says the same.
    assert.ok(text(draw(<Overview />)).includes('A suggestion, not applied'))
  })
})

describe('the reveal', () => {
  test('it lasts between three and four seconds, in three steps that the student starts', () => {
    assert.ok(REVEAL.end >= 3000 && REVEAL.end <= 4000)
    assert.ok(REVEAL.family < REVEAL.figure && REVEAL.figure < REVEAL.name && REVEAL.name < REVEAL.end)
    assert.ok(REVEAL_CALM_END < REVEAL.end)
    const reveal = source('app/components/identity/Reveal.tsx')
    // Started by a button and by nothing else; over on a timer, or at once when skipped.
    assert.equal(count(reveal, /onClick=\{reveal\}/g), 1)
    assert.ok(!/useEffect\(\(\) => \{\s*reveal\(\)/.test(reveal) && !/autoplay|Math\.random|setInterval/i.test(reveal))
    assert.match(reveal, /const pictures = useDecoded\(/)
    assert.match(reveal, /pictures === 'failed' \?/)
    assert.match(reveal, /disabled=\{pictures === 'loading'\}/)
  })

  test('with motion reduced it neither moves nor eases, and the room is one fixed picture', () => {
    const css = source('app/components/identity/identity.css')
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.li-hall-statue,\s*\.li-hall-shade,\s*\.li-hall::after,\s*\.li-appear \{\s*transition: none;\s*transform: none;/)
    assert.match(css, /\.li\[data-calm\] \.li-hall-statue/)
    const reveal = source('app/components/identity/Reveal.tsx')
    assert.equal(count(reveal, /src=\{IDENTITY_ART\.hall\}/g), 1)
    assert.ok(!/video|<audio|\.mp4|particles|rotate3d|perspective/i.test(reveal + css))
  })
})
