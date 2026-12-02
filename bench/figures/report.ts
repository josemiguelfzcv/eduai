import { FIGURES_CEILING_USD, type Evaluation, type FigureMeasure, type PlanResult, type SectionResult } from './harness'
import { CONTROLS, MATERIALS, TAUGHT } from './materials'

// The figures evaluation as a report a person reads, and each generated lesson as a file the reading preview opens.
// Everything written here stays under bench/private (a paid run) or in a temporary folder (a dry run).

const usd = (n: number) => `USD ${n.toFixed(4)}`
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const pct = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : 'n/a')
const table = (head: string[], rows: (string | number)[][]) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')
const titleOf = (id: string) => MATERIALS.find((m) => m.id === id)?.title ?? id
const subjectOf = (id: string) => MATERIALS.find((m) => m.id === id)?.subject ?? ''

/** The numbers the report states, so a test (or a reader) can check them against the results. */
export function summary(e: Evaluation) {
  const on = e.sections.filter((s) => s.figures)
  const withPlan = on.filter((s) => s.planned.length)
  const drawn = withPlan.flatMap((s) => s.drawn)
  const claims = drawn.flatMap((f) => f.claims)
  const pairs = withPlan.flatMap((a) => {
    const b = e.sections.find((s) => !s.figures && s.lecture === a.lecture && s.section === a.section && s.status === 'complete')
    return b && a.status === 'complete' ? [{ with: a, without: b }] : []
  })
  const planPairs = TAUGHT.flatMap((m) => {
    const a = e.plans.find((p) => p.lecture === m.id && p.figures && p.status === 'ok')
    const b = e.plans.find((p) => p.lecture === m.id && !p.figures && p.status === 'ok')
    return a && b ? [{ with: a, without: b }] : []
  })
  const controls = e.plans.filter((p) => p.figures && CONTROLS.some((m) => m.id === p.lecture))
  const taughtPlans = e.plans.filter((p) => p.figures && TAUGHT.some((m) => m.id === p.lecture))
  return {
    plannedFigures: taughtPlans.reduce((n, p) => n + p.planned.length, 0),
    /** Planned figures of a kind that has a place in the lecture (materials.ts: fits). */
    fitting: taughtPlans.reduce((n, p) => n + p.planned.filter((f) => MATERIALS.find((m) => m.id === p.lecture)!.fits.includes(f.type)).length, 0),
    controlPlans: controls.length,
    controlFigures: controls.reduce((n, p) => n + p.planned.length, 0),
    figureSections: withPlan.length,
    figuresPlannedInSections: withPlan.reduce((n, s) => n + s.planned.length, 0),
    figuresDrawn: drawn.length,
    /** Blocks written that can't be drawn, among the sections a figure was planned for. */
    figuresInvalid: withPlan.reduce((n, s) => n + Math.max(0, Math.min(2, s.blocks) - s.drawn.length), 0),
    setAside: on.filter((s) => s.setAside).length,
    unplanned: on.filter((s) => s.warnings.includes('figure-unplanned')).length,
    claims: claims.length,
    contradictions: claims.filter((c) => c.verdict === 'contradicts').length,
    figuresThatMove: drawn.filter((f) => f.moves).length,
    askedBefore: drawn.filter((f) => f.asksBefore).length,
    sectionsWritten: on.length,
    sectionsComplete: on.filter((s) => s.status === 'complete').length,
    sectionsInOneCall: on.filter((s) => s.status === 'complete' && s.attempts === 1).length,
    pairs: pairs.length,
    addedSectionUsd: mean(pairs.map((p) => p.with.costUsd - p.without.costUsd)),
    addedSectionMs: mean(pairs.map((p) => p.with.latencyMs - p.without.latencyMs)),
    addedSectionWords: mean(pairs.map((p) => p.with.words - p.without.words)),
    planPairs: planPairs.length,
    addedPlanUsd: mean(planPairs.map((p) => p.with.costUsd - p.without.costUsd)),
    addedPlanMs: mean(planPairs.map((p) => p.with.latencyMs - p.without.latencyMs)),
    spentUsd: [...e.plans, ...e.sections].reduce((n, x) => n + x.costUsd, 0),
    // Every input token is billed one way: plain, written to the cache, or read from it. Reasoning is part of output.
    inputTokens: [...e.plans, ...e.sections].reduce((n, x) => n + x.inputTokens, 0),
    cacheWriteTokens: [...e.plans, ...e.sections].reduce((n, x) => n + x.cacheWriteTokens, 0),
    cacheReadTokens: [...e.plans, ...e.sections].reduce((n, x) => n + x.cacheReadTokens, 0),
    outputTokens: [...e.plans, ...e.sections].reduce((n, x) => n + x.outputTokens, 0),
    reasoningTokens: [...e.plans, ...e.sections].reduce((n, x) => n + x.reasoningTokens, 0),
  }
}

const tokens = (rows: { inputTokens: number; cacheWriteTokens: number; cacheReadTokens: number; outputTokens: number; reasoningTokens: number }[]) =>
  (['inputTokens', 'cacheWriteTokens', 'cacheReadTokens', 'outputTokens', 'reasoningTokens'] as const).map((k) => rows.reduce((n, r) => n + r[k], 0))

const figureLine = (f: FigureMeasure) =>
  `${f.type}: ${f.claims.length ? f.claims.map((c) => `${c.what} said ${c.said}, computed ${c.computed} (${c.verdict})`).join('; ') : 'no claim the checks can read'}`

export function report(e: Evaluation, spent: { ledgerUsd: number | null } = { ledgerUsd: null }): string {
  const s = summary(e)
  const plan = (p: PlanResult) => (p.planned.length ? p.planned.map((f) => `${f.type} for “${f.concept}” (${f.section})`).join('; ') : 'none')
  const onSections = e.sections.filter((x) => x.figures)
  const row = (x: SectionResult) => [
    `${titleOf(x.lecture)} ${x.section}`,
    x.planned.join(', ') || 'none',
    x.drawn.map((f) => f.type).join(', ') || (x.blocks ? 'not drawable' : 'none'),
    x.attempts,
    x.words,
    usd(x.costUsd),
    secs(x.latencyMs),
    x.warnings.filter((w) => w.startsWith('figure-')).join(', ') || '',
  ]
  const lines = [
    `# Figures evaluation, ${e.runId}`,
    '',
    e.dryRun
      ? '**A dry run: every answer was written by hand (bench/figures/canned.ts) and no model was called.** It shows that the harness runs and what its report looks like. Its costs and times are those of the stand-in providers and mean nothing; nothing here says how a model plans or writes a figure.'
      : `Model: ${e.model}, through the app's own requests, post-processing and checks. This run spent ${usd(s.spentUsd)}${spent.ledgerUsd === null ? '' : `; the evaluation's ledger stands at ${usd(spent.ledgerUsd)} of its USD ${FIGURES_CEILING_USD} ceiling`}.`,
    ...(e.stopped ? ['', `**The run stopped early: ${e.stopped}** What follows covers what was done before that.`] : []),
    '',
    '## What the plans chose',
    '',
    table(
      ['Lecture', 'Subject', 'Role', 'Concepts', 'Figures planned'],
      e.plans.filter((p) => p.figures).map((p) => [titleOf(p.lecture), subjectOf(p.lecture), CONTROLS.some((m) => m.id === p.lecture) ? 'control (no figure fits)' : 'taught', p.concepts, p.status === 'ok' ? plan(p) : `plan failed: ${p.problems.join(', ')}`]),
    ),
    '',
    `- Taught lectures: ${s.plannedFigures} figure(s) planned, ${s.fitting} of a kind that has a place in its lecture.`,
    `- Controls: ${s.controlFigures} figure(s) planned across ${s.controlPlans} lecture(s) that none of Lyceo's figures fits (the right number is 0).`,
    ...e.plans.filter((p) => p.figures && p.planned.length).flatMap((p) => p.planned.map((f) => `- ${titleOf(p.lecture)}, “${f.concept}” (${f.type}): ${f.purpose}`)),
    '',
    '## What the sections wrote',
    '',
    table(['Section', 'Planned', 'Drawn', 'Calls', 'Words', 'Cost', 'Time', 'Figure warnings'], onSections.map(row)),
    '',
    `- Figures planned for the sections written: ${s.figuresPlannedInSections}. Drawn: ${s.figuresDrawn}. Written but not drawable: ${s.figuresInvalid}. Sections kept with a figure set aside: ${s.setAside}. Sections that drew a figure nobody planned: ${s.unplanned}.`,
    `- Sections written: ${s.sectionsWritten}; complete: ${s.sectionsComplete}; complete in one call: ${s.sectionsInOneCall}. A figure never causes a rewrite, so a second call is always for another check.`,
    `- What the text says of its figure, where the checks can read it: ${s.claims} claim(s), ${s.contradictions} contradicting the figure.`,
    `- Figures the student can move something in: ${s.figuresThatMove} of ${s.figuresDrawn}. Figures the text asks about just before: ${s.askedBefore} of ${s.figuresDrawn} (a rough sign).`,
    ...onSections.flatMap((x) => x.drawn.map((f) => `- ${titleOf(x.lecture)} ${x.section}, ${figureLine(f)}; ${f.facts.stated} of ${f.facts.of} of its opening numbers stated; ${f.wordsBefore} words before it, ${f.wordsAfter} after; it starts ${pct(f.startsAt, 1)} of the way into the section.`)),
    '',
    '## What a figure adds in cost and time',
    '',
    s.pairs
      ? table(
          ['Section', 'With: cost', 'Without: cost', 'With: time', 'Without: time', 'With: words', 'Without: words'],
          onSections.flatMap((a) => {
            const b = e.sections.find((x) => !x.figures && x.lecture === a.lecture && x.section === a.section)
            return b && a.planned.length ? [[`${titleOf(a.lecture)} ${a.section}`, usd(a.costUsd), usd(b.costUsd), secs(a.latencyMs), secs(b.latencyMs), a.words, b.words]] : []
          }),
        )
      : 'No section was written both ways in this run.',
    '',
    s.pairs ? `- A section with a figure, against the same section without (same plan, same earlier sections), on average over ${s.pairs} pair(s): ${usd(s.addedSectionUsd)} and ${secs(s.addedSectionMs)} more, ${Math.round(s.addedSectionWords)} more words of text.` : '',
    s.planPairs ? `- A plan with figures on, against the same lecture planned with them off, on average over ${s.planPairs} lecture(s): ${usd(s.addedPlanUsd)} and ${secs(s.addedPlanMs)} more.` : '- No lecture was planned both ways in this run.',
    '- Each pair is two separate answers of a model: with so few, the differences say how large the effect is, not more.',
    '- Time is that of one whole call; in the app a section streams, so the student starts reading at once and a figure reaches them where it stands in the text.',
    '',
    '## Tokens and the prompt cache',
    '',
    `Prompt cache: ${e.cache === 'implicit' ? 'the provider’s own (every request cached up to its end)' : e.cache === 'none' ? 'off (LYCEO_LESSON_CACHE=none)' : 'the shared instructions only (LYCEO_LESSON_CACHE=instructions)'}.`,
    '',
    table(
      ['Calls', 'Input, plain', 'Input, written to cache', 'Input, read from cache', 'Output', 'of which reasoning'],
      [
        ['Plans', ...tokens(e.plans)],
        ['Sections', ...tokens(e.sections)],
      ],
    ),
    '',
    `- Each input token is billed one way: plain, written to the cache (1.25 times the plain price) or read from it (a twentieth of it on this model). Written and never read is the dearest way to send a prompt: ${s.cacheWriteTokens} written, ${s.cacheReadTokens} read in this run.`,
    `- Reasoning is part of the output count: ${s.reasoningTokens} of ${s.outputTokens} output tokens.`,
    '',
    '## For a person to judge',
    '',
    'The checks say whether a figure is there, can be drawn, sits after its setup and agrees with its text. Whether it helps is read off the lesson itself: open each file under lessons/ in the reading preview (see README.md) and, for every figure, answer the five questions of the rubric there.',
    '',
  ]
  return lines.filter((l) => l !== undefined).join('\n')
}

/**
 * Each lesson written in a run, as the reading preview (/dev/reading, "Open a generated lesson") takes it, and as
 * text to read. Only lessons with every section written are whole; a partial one says so in its title.
 */
export function lessonFiles(e: Evaluation): { name: string; content: string }[] {
  return Object.entries(e.lessons).flatMap(([id, lesson]) => {
    const m = MATERIALS.find((x) => x.id === id)!
    const sections = lesson.outline.filter((s) => lesson.sections[s.id]).map((s) => ({ id: s.id, title: s.title, text: lesson.sections[s.id] }))
    if (!sections.length) return []
    const whole = sections.length === lesson.outline.length
    const title = whole ? m.title : `${m.title} (first ${sections.length} of ${lesson.outline.length} sections)`
    const json = { lyceoGeneratedLesson: 1, id: `generated-${id}`, subject: m.subject, course: m.course, title, runId: e.runId, model: e.dryRun ? 'none (hand-written answers)' : e.model, sections }
    const text = [`# ${title}`, `${m.course}. ${e.dryRun ? 'Hand-written answers (dry run).' : `Written by ${e.model}, run ${e.runId}.`}`, ...sections.flatMap((s) => [`## ${s.title}`, s.text])].join('\n\n')
    return [
      { name: `${id}.json`, content: `${JSON.stringify(json, null, 2)}\n` },
      { name: `${id}.md`, content: `${text}\n` },
    ]
  })
}
