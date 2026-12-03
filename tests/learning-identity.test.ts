import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ARCHETYPES, ARCHETYPE_IDS, archetypesOf, FAMILIES, FAMILY_IDS, FAMILY_ORDER, familyOf, isArchetypeId, isFamilyId } from '../app/lib/learning-identity/catalog'
import { DEMO_ACTIVITY, DEMO_AS_OF, DEMO_CIRCLE, DEMO_FORMING, DEMO_IDENTITY } from '../app/lib/learning-identity/demo/fixture'
import { ARCHETYPE_GLYPH, FAMILY_EMBLEM, FAMILY_TINT } from '../app/lib/learning-identity/emblems'
import {
  activeDays,
  addDays,
  byTopic,
  changeInCount,
  changeInShare,
  duration,
  firstDay,
  mondayOf,
  PERIODS,
  periodWindow,
  practice,
  previousWindow,
  rhythm,
  skillsConfirmed,
  studyMinutes,
  summarize,
  weekdayOf,
  weeklyPractice,
  windowLabel,
  type PeriodId,
} from '../app/lib/learning-identity/metrics'
import { identityPaths, TABS } from '../app/lib/learning-identity/paths'
import { shareCard } from '../app/lib/learning-identity/share'
import type { ActivityRecord } from '../app/lib/learning-identity/types'

// Learning Identity, the parts that are plain data and arithmetic: the catalogue, the figures, the card a student can
// save, and the made-up student the demonstration shows them on.

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
describe('the catalogue', () => {
  test('four families, twelve archetypes, in the mapping that was approved', () => {
    assert.deepEqual([...FAMILY_IDS].sort(), ['builders', 'explorers', 'reflectors', 'sprinters'])
    assert.equal(ARCHETYPE_IDS.length, 12)
    const names = (family: keyof typeof FAMILIES) => archetypesOf(family).map((a) => a.name)
    assert.equal(FAMILIES.builders.name, 'The Builders')
    assert.deepEqual(names('builders'), ['The Architect', 'The Climber', 'The Engineer'])
    assert.equal(FAMILIES.explorers.name, 'The Explorers')
    assert.deepEqual(names('explorers'), ['The Wanderer', 'The Connector', 'The Visionary'])
    assert.equal(FAMILIES.reflectors.name, 'The Reflectors')
    assert.deepEqual(names('reflectors'), ['The Analyst', 'The Reviewer', 'The Synthesizer'])
    assert.equal(FAMILIES.sprinters.name, 'The Sprinters')
    assert.deepEqual(names('sprinters'), ['The Sprinter', 'The Challenger', 'The Finisher'])
    // The gallery's order, as drawn: Explorers and Builders above, Reflectors and Sprinters below.
    assert.deepEqual(FAMILY_ORDER, ['explorers', 'builders', 'reflectors', 'sprinters'])
  })

  test('every archetype is in exactly one family, and its family lists it', () => {
    const listed = FAMILY_IDS.flatMap((f) => FAMILIES[f].archetypes)
    assert.equal(new Set(listed).size, 12)
    for (const id of ARCHETYPE_IDS) {
      assert.equal(ARCHETYPES[id].id, id)
      assert.ok(FAMILIES[ARCHETYPES[id].family].archetypes.includes(id), id)
      assert.equal(familyOf(id).id, ARCHETYPES[id].family)
    }
    for (const id of FAMILY_IDS) assert.equal(FAMILIES[id].id, id)
    assert.ok(isFamilyId('builders') && !isFamilyId('analysts') && !isFamilyId('guides') && !isFamilyId('toString'))
    assert.ok(isArchetypeId('architect') && !isArchetypeId('builder') && !isArchetypeId('constructor'))
  })

  test('its words describe ways of learning: said of anyone unless it is yours, and never a best way or a limit', () => {
    for (const a of Object.values(ARCHETYPES)) {
      assert.ok(/^You /.test(a.yours), a.id)
      assert.ok(!/\byou(r|rself)?\b/i.test(a.line), `${a.id}: the general line is not addressed to anyone`)
      assert.equal(a.tendencies.length, 3)
      assert.equal(a.strategies.length, 3)
    }
    const all = JSON.stringify({ FAMILIES, ARCHETYPES })
    assert.ok(!/learn(s)? best|can(no|')t|unable|weak(ness)?|always|never|intelligen|IQ\b|diagnos/i.test(all))
    for (const f of Object.values(FAMILIES)) {
      assert.equal(f.themes.length, 3)
      assert.ok(f.quote && f.summary && f.philosophy && f.approach && f.community)
      assert.ok(/ often /.test(f.approach), `${f.id}: an approach is a tendency`)
    }
    // The words that came from the approved mockups.
    assert.equal(FAMILIES.builders.quote, 'Great things grow from foundations.')
    assert.deepEqual(FAMILIES.builders.themes, ['Structure', 'Creation', 'Application'])
    assert.equal(ARCHETYPES.architect.yours, 'You build understanding by connecting ideas, patterns, and principles.')
  })

  test('every family has an emblem and a colour, every archetype a glyph', () => {
    for (const id of FAMILY_IDS) {
      assert.ok(FAMILY_EMBLEM[id].length > 0 && FAMILY_EMBLEM[id].every((d) => /^[Mm]/.test(d)))
      assert.ok(/^#[0-9a-f]{6}$/.test(FAMILY_TINT[id].ink) && /^#[0-9a-f]{6}$/.test(FAMILY_TINT[id].deep))
    }
    assert.equal(new Set(FAMILY_IDS.map((id) => FAMILY_TINT[id].ink)).size, 4)
    for (const id of ARCHETYPE_IDS) assert.ok(ARCHETYPE_GLYPH[id].length > 0 && ARCHETYPE_GLYPH[id].every((d) => /^[Mm]/.test(d)), id)
  })
})

describe('where the pages live', () => {
  test('four tabs in their order, and families and archetypes under My Archetype', () => {
    assert.deepEqual(TABS.map((t) => t.label), ['Overview', 'My Archetype', 'Performance', 'Learning Insights'])
    const p = identityPaths('/dev/identity/')
    assert.equal(p.tab('overview'), '/dev/identity')
    assert.equal(p.tab('archetype'), '/dev/identity/archetype')
    assert.equal(p.tab('performance'), '/dev/identity/performance')
    assert.equal(p.tab('insights'), '/dev/identity/insights')
    assert.equal(p.families, '/dev/identity/archetype/families')
    assert.equal(p.family('reflectors'), '/dev/identity/archetype/families/reflectors')
    assert.equal(p.archetype('synthesizer'), '/dev/identity/archetype/families/reflectors/synthesizer')
    for (const id of ARCHETYPE_IDS) assert.ok(p.archetype(id).startsWith(`${p.family(ARCHETYPES[id].family)}/`))
    assert.equal(identityPaths('/identity').tab('overview'), '/identity')
  })
})

const record = DEMO_ACTIVITY
const periods: PeriodId[] = ['7d', '30d', 'term']

describe('the figures', () => {
  test('a period is counted back from the record’s last day, and compared with the one just before', () => {
    assert.deepEqual(periodWindow(record, '7d'), { from: '2026-11-23', to: '2026-11-29', days: 7 })
    assert.deepEqual(previousWindow(record, '7d'), { from: '2026-11-16', to: '2026-11-22', days: 7 })
    assert.deepEqual(periodWindow(record, '30d'), { from: '2026-10-31', to: '2026-11-29', days: 30 })
    assert.deepEqual(previousWindow(record, '30d'), { from: '2026-10-01', to: '2026-10-30', days: 30 })
    assert.deepEqual(periodWindow(record, 'term'), { from: '2026-10-05', to: '2026-11-29', days: 56 })
    assert.equal(previousWindow(record, 'term'), null)
    assert.equal(firstDay(record), '2026-10-05')
    assert.equal(windowLabel(periodWindow(record, '7d')), 'Nov 23 – Nov 29, 2026')
    assert.deepEqual(PERIODS.map((p) => p.label), ['Last 7 days', 'Last 30 days', 'This term'])
    assert.equal(addDays('2026-12-31', 1), '2027-01-01')
    assert.equal(mondayOf('2026-11-29'), '2026-11-23')
    assert.equal(weekdayOf('2026-11-29'), 'Sun')
  })

  test('the last seven days of the demonstration, each figure from the rows it counts', () => {
    const s = summarize(record, '7d')
    assert.equal(s.study.minutes, 655)
    assert.equal(duration(s.study.minutes), '10h 55m')
    assert.equal(changeInShare(s.study.change!), '+18%')
    assert.deepEqual([s.active.days, s.active.of, s.active.change], [5, 7, 2])
    assert.deepEqual([s.accuracy.right, s.accuracy.questions, Math.round(s.accuracy.value! * 100), s.accuracy.change], [21, 25, 84, 6])
    assert.deepEqual(s.confirmed, { total: 18, gained: 6 })
    assert.deepEqual(activeDays(record, s.window), ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'])
  })

  test('the same record gives the same answer wherever it is asked: bars, topics and weeks add up to the figures', () => {
    for (const period of periods) {
      const w = periodWindow(record, period)
      const s = summarize(record, period)
      assert.equal(rhythm(record, period).reduce((n, b) => n + b.minutes, 0), s.study.minutes, period)
      const topics = byTopic(record, w)
      assert.equal(topics.reduce((n, t) => n + t.questions, 0), s.accuracy.questions, period)
      assert.equal(topics.reduce((n, t) => n + t.right, 0), s.accuracy.right, period)
      // By course, the parts make the whole.
      const each = record.courses.map((c) => summarize(record, period, c.id))
      assert.equal(each.reduce((n, e) => n + e.study.minutes, 0), s.study.minutes)
      assert.equal(each.reduce((n, e) => n + e.accuracy.questions, 0), s.accuracy.questions)
      assert.equal(each.reduce((n, e) => n + e.confirmed.total, 0), s.confirmed.total)
    }
    const weeks = weeklyPractice(record)
    const term = practice(record, periodWindow(record, 'term'))
    assert.equal(weeks.length, 8)
    assert.equal(weeks.reduce((n, w) => n + w.questions, 0), term.questions)
    assert.equal(weeks.reduce((n, w) => n + w.right, 0), term.right)
    assert.equal(rhythm(record, '7d').length, 7)
    assert.deepEqual(rhythm(record, '7d').map((b) => b.label), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    assert.equal(rhythm(record, '30d').length, 30)
    assert.equal(rhythm(record, 'term').length, 8)
  })

  test('a second answer is practice, not accuracy; and nothing answered is no figure, not zero', () => {
    const one: ActivityRecord = {
      asOf: '2026-11-29',
      courses: [{ id: 'c', code: 'C 1', name: 'C' }],
      study: [{ day: '2026-11-28', courseId: 'c', minutes: 9 }, { day: '2026-11-29', courseId: 'c', minutes: 10 }],
      practice: [{ day: '2026-11-27', courseId: 'c', topic: 't', first: [true, false], retries: 5 }],
      confirmed: [],
    }
    const w = periodWindow(one, '7d')
    assert.deepEqual(practice(one, w), { questions: 2, right: 1, accuracy: 0.5, sittings: 1, retries: 5 })
    // Nine minutes is not an active day; ten is; a day with an answer is.
    assert.deepEqual(activeDays(one, w), ['2026-11-27', '2026-11-29'])
    const none: ActivityRecord = { ...one, practice: [] }
    const s = summarize(none, '7d')
    assert.equal(s.accuracy.value, null)
    assert.equal(s.accuracy.change, null)
    assert.equal(practice(none, w).accuracy, null)
    assert.equal(weeklyPractice(none).every((p) => p.accuracy === null), true)
    // Nothing before to compare with: no change is claimed.
    assert.equal(summarize(one, '7d').study.change, null)
    assert.deepEqual(skillsConfirmed(one, w), { total: 0, gained: 0 })
    assert.equal(studyMinutes(one, w, 'other'), 0)
  })

  test('how a figure and its change are worded', () => {
    assert.deepEqual([duration(655), duration(45), duration(120), duration(0)], ['10h 55m', '45m', '2h', '0m'])
    assert.deepEqual([changeInShare(0.18), changeInShare(-0.064), changeInShare(0.001)], ['+18%', '−6%', 'no change'])
    assert.deepEqual([changeInCount(2, 'days', 'day'), changeInCount(-1, 'days', 'day'), changeInCount(6, 'pp'), changeInCount(0, 'pp')], ['+2 days', '−1 day', '+6 pp', 'no change'])
  })

  test('none of it knows who the student is: the figures take a record, and a record holds no identity', () => {
    const metrics = read('app/lib/learning-identity/metrics.ts')
    assert.ok(!/catalog|archetype|famil|assignment/i.test(metrics.replace(/\/\/.*$/gm, '')), 'metrics.ts reads nothing of the catalogue')
    assert.deepEqual(Object.keys(record).sort(), ['asOf', 'confirmed', 'courses', 'practice', 'study'])
    // Whatever the period, the example is the same example.
    for (const period of periods) {
      summarize(record, period)
      assert.deepEqual(DEMO_IDENTITY.assignment, { archetype: 'architect' })
    }
  })
})

describe('the made-up student of the demonstration', () => {
  test('eight written-out weeks that end on a Sunday, so the last seven days are one whole week', () => {
    assert.equal(record.asOf, DEMO_AS_OF)
    assert.equal(weekdayOf(DEMO_AS_OF), 'Sun')
    const days = [...record.study, ...record.practice, ...record.confirmed].map((r) => r.day)
    assert.ok(days.every((d) => d >= '2026-10-05' && d <= DEMO_AS_OF))
    assert.ok(record.study.every((s) => s.minutes > 0 && Number.isInteger(s.minutes)))
    const ids = new Set(record.courses.map((c) => c.id))
    assert.ok([...record.study, ...record.practice, ...record.confirmed].every((r) => ids.has(r.courseId)))
  })

  test('it holds together: practice on days with study, and nothing confirmed on a single day’s answers', () => {
    const studied = new Set(record.study.map((s) => `${s.courseId}|${s.day}`))
    for (const p of record.practice) assert.ok(studied.has(`${p.courseId}|${p.day}`), `${p.day} ${p.topic}`)
    for (const c of record.confirmed) {
      const that = record.practice.filter((p) => p.courseId === c.courseId && p.day === c.day)
      assert.ok(that.some((d) => record.practice.some((e) => e.courseId === d.courseId && e.topic === d.topic && e.day < d.day)), c.skill)
    }
    assert.equal(new Set(record.confirmed.map((c) => c.skill)).size, record.confirmed.length)
  })

  test('it is marked as a demonstration, and its examples are dated inside the record', () => {
    assert.equal(DEMO_IDENTITY.mode, 'demo')
    assert.equal(DEMO_IDENTITY.status, 'available')
    assert.equal(DEMO_IDENTITY.patterns.length, 3)
    assert.deepEqual(DEMO_IDENTITY.patterns.map((p) => p.title), ['Organizes ideas into frameworks', 'Connects concepts across lessons', 'Builds from worked examples'])
    assert.equal(DEMO_IDENTITY.strengths.length, 3)
    assert.equal(DEMO_IDENTITY.growth.length, 3)
    const codes = new Set(record.courses.map((c) => c.code))
    for (const e of [...DEMO_IDENTITY.patterns.map((p) => p.example), ...DEMO_IDENTITY.insights.map((i) => i.example)]) {
      assert.ok(codes.has(e.course) && e.day >= '2026-10-05' && e.day <= DEMO_AS_OF, e.text)
    }
    // No figure about the identity itself anywhere: no percentage, score or confidence in what is said of the student.
    const said = JSON.stringify({ ...DEMO_IDENTITY, activity: null })
    assert.ok(!/\d+\s?%|confidence|score|probab(?!ility table)/i.test(said.replace(/conditional probability/gi, '')))
  })

  test('before there is a result nothing is said about who the student is, and what they did is unchanged', () => {
    assert.equal(DEMO_FORMING.status, 'forming')
    assert.equal(DEMO_FORMING.assignment, null)
    assert.deepEqual([DEMO_FORMING.patterns, DEMO_FORMING.strengths, DEMO_FORMING.growth, DEMO_FORMING.insights], [[], [], [], []])
    assert.ok(DEMO_FORMING.evolution.every((s) => s.archetype === null))
    assert.equal(DEMO_FORMING.activity, DEMO_ACTIVITY)
  })

  test('its circle is three made-up people, each with an archetype of the catalogue', () => {
    assert.equal(DEMO_CIRCLE.length, 3)
    for (const m of DEMO_CIRCLE) assert.ok(isArchetypeId(m.archetype) && /^[A-Z][a-z]+ [A-Z]\.$/.test(m.name))
  })
})

describe('the card a student can save', () => {
  test('it is made from the catalogue alone: a name, a family, a motto', () => {
    // It is handed an archetype and whether this is a demonstration. Nothing about a student can reach it.
    assert.equal(shareCard.length, 2)
    const card = shareCard('architect', { demo: false })
    assert.deepEqual([card.title, card.family, card.quote, card.notice], ['The Architect', 'THE BUILDERS', '“Great things grow from foundations.”', null])
    assert.ok(/^[A-Za-z0-9 .-]+\.png$/.test(card.fileName))
    const share = read('app/lib/learning-identity/share.ts')
    assert.ok(!/types'|fixture|activity|evidence:|patterns|insights/.test(share.replace(/\/\/.*$/gm, '')))
  })

  test('a demonstration’s card says so, on the card and in its file’s name', () => {
    for (const id of ARCHETYPE_IDS) {
      const card = shareCard(id, { demo: true })
      assert.equal(card.notice, 'Illustrative profile · demonstration')
      assert.ok(card.fileName.includes('illustrative') && /^[A-Za-z0-9 .-]+\.png$/.test(card.fileName))
      assert.ok(card.description.includes(ARCHETYPES[id].name) && card.description.includes('illustrative'))
    }
  })
})
