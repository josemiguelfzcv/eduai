import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { renderDisplayMath, renderInline } from '../../app/lib/lesson-render'
import { parseSection, splitDisplayMath, type Block } from '../../app/lib/written-lesson'
import type { SampleChecks, Verdict } from './checks'
import type { Material } from './materials'
import type { Sample, SampleUsage } from './pipeline'
import { median } from './report'

// The blind review: every material's samples shuffled under neutral labels (Sample 1, 2, ...), rendered the way
// the app renders a lesson (the same parser and KaTeX), with a rubric and a ratings sheet. The key that maps labels
// to conditions and models is written outside the review folder, so the folder can be read, or sent to a second
// reviewer, without revealing which is which. Automatic checks sit on a separate page per sample, to read after
// rating.

export const CRITERIA = [
  ['correct', 'Correct', 'Mathematically and factually right. Any error a student would learn wrongly caps this at 2.'],
  ['faithful', 'Faithful', 'Follows the lecture: its notation, its scope, its claims. Says so when it goes beyond.'],
  ['understanding', 'Builds understanding', 'Explains why, not only what; connects ideas; a student could explain it back.'],
  ['derivations', 'Derivations', 'Every step shown and justified; nothing a student would need is skipped.'],
  ['examples', 'Worked examples', 'Concrete numbers, carried to the end, checked.'],
  ['misconceptions', 'Error correction', 'Corrects the student’s actual mistake and the usual ones, showing why they fail, so the student won’t repeat them.'],
  ['economy', 'Economy', 'No padding or repetition: every sentence earns its place. Longer is not better.'],
  ['transfer', 'Transfer', 'After reading it, a student could solve a new problem on the idea.'],
] as const
export type Criterion = (typeof CRITERIA)[number][0]

export type KeyEntry = { material: string; label: string; condition: string; model: string; replicate: number; sampleKey: string }

function seededShuffle<T>(items: T[], seed: string) {
  let h = parseInt(createHash('sha256').update(seed).digest('hex').slice(0, 8), 16)
  const rand = () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

function blocksHtml(blocks: Block[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'paragraph':
          return `<p>${renderInline(b.text)}</p>`
        case 'heading':
          return `<h4>${renderInline(b.text)}</h4>`
        case 'list':
          return `<${b.ordered ? 'ol' : 'ul'}>${b.items.map((i) => `<li>${renderInline(i)}</li>`).join('')}</${b.ordered ? 'ol' : 'ul'}>`
        case 'math':
          return `<div class="math">${splitDisplayMath(b.tex).map((t) => renderDisplayMath(t)).join('')}</div>`
        case 'box':
          return `<div class="box ${b.kind}"><div class="box-title"><span class="kind">${esc(b.kind)}</span>${b.title ? `: ${renderInline(b.title)}` : ''}</div>${blocksHtml(b.blocks)}${
            b.aside ? `<div class="aside">${blocksHtml([b.aside])}</div>` : ''
          }</div>`
      }
    })
    .join('\n')
}

/** Text as the app shows it: Lyceo's own section parser, then its inline and display math rendering. */
export const renderText = (id: string, text: string) => blocksHtml(parseSection(id, text))

const STYLE = `body{font:17px/1.6 Georgia,'Times New Roman',serif;max-width:46rem;margin:2rem auto;padding:0 1.25rem;color:#1d1d1f}
h1{font-size:1.6rem;line-height:1.25}h2{font-size:1.3rem;margin-top:2.5rem;border-top:1px solid #ddd;padding-top:1rem}h3{font-size:1.1rem}
.meta{color:#555;font:14px/1.5 system-ui,sans-serif}.box{border-left:4px solid #8a8f98;background:#f6f7f9;padding:.6rem 1rem;margin:1rem 0}
.box.definition{border-color:#3b6fb6}.box.theorem{border-color:#7a4fb6}.box.example{border-color:#2f8f5b}.box.note{border-color:#c07a12}
.box-title{font:600 13px/1.4 system-ui,sans-serif;color:#333}.kind{text-transform:capitalize}.aside{border-top:1px dashed #bbb;margin-top:.5rem}
.math{overflow-x:auto;margin:.75rem 0}.cut{background:#fff4e5;border:1px solid #f0b45c;padding:.5rem .75rem;font:14px system-ui,sans-serif}
.question{background:#f3f3f3;padding:.6rem .9rem;font:15px/1.5 system-ui,sans-serif}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.3rem .5rem;text-align:left;vertical-align:top;font:14px system-ui,sans-serif}`

function page(title: string, body: string, assets: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<title>${esc(title)}</title><link rel="stylesheet" href="${assets}/katex.min.css"><style>${STYLE}</style></head><body>${body}</body></html>`
}

function sampleHtml(sample: Sample, material: Material, label: string) {
  const toc = sample.sections.map((s) => `<li>${esc(s.title)}</li>`).join('')
  const sections = sample.sections
    .map(
      (s, i) => `<h2>${i + 1}. ${esc(s.title)}</h2>
${s.status === 'ok' ? '' : `<div class="cut">This section did not finish (${esc(s.status)}${s.finishReason ? `, finish reason “${esc(s.finishReason)}”` : ''}). Lyceo would not save it; what was written is shown.</div>`}
${s.text ? renderText(`${sample.materialId}-${s.id}`, s.text) : '<p class="meta">(nothing written)</p>'}`,
    )
    .join('\n')
  const explanations = sample.explanations
    .map((e) => {
      const c = material.manifest.mistakes.find((m) => m.id === e.caseId)!
      return `<h3>After a wrong answer (${esc(e.caseId)}${c.round === 2 ? ', second explanation' : ''})</h3>
<div class="question"><b>Question.</b> ${renderInline(c.question.prompt)}${
        c.question.choices?.length ? `<br>${c.question.choices.map((x, i) => `${'ABCDE'[i]}. ${renderInline(x)}`).join('<br>')}` : ''
      }<br><b>The student answered:</b> ${esc(c.answer)}</div>
${e.status === 'ok' ? '' : `<div class="cut">This explanation did not finish (${esc(e.status)}).</div>`}
${e.explanation ? renderText(`${sample.materialId}-${e.caseId}`, e.explanation) : '<p class="meta">(nothing written)</p>'}
${e.page !== null ? `<p class="meta">Cites page ${e.page}${e.quote ? `: “${esc(e.quote)}”` : ''}</p>` : ''}`
    })
    .join('\n')
  return `<p class="meta"><a href="index.html">← ${esc(material.manifest.title)}</a></p>
<h1>${esc(label)}</h1><p class="meta">${esc(material.manifest.title)} · the written lesson, then the explanations after wrong answers</p>
<ol class="meta">${toc}</ol>${sections}<h2>Explanations after a wrong answer</h2>${explanations || '<p class="meta">(none)</p>'}`
}

function checksHtml(label: string, checks: SampleChecks, verdict: Verdict | null, verifier: string | null) {
  const rows: [string, string][] = [
    ['Words (lesson / explanations)', `${checks.words.lesson} / ${checks.words.explanations}`],
    ['Cut off or failed', checks.cutOff.length ? checks.cutOff.map(esc).join('<br>') : 'nothing'],
    ['Formulas that don’t render', `${checks.formulas.errors.length} of ${checks.formulas.total}${checks.formulas.errors.map((f) => `<br>${esc(f.where)}: <code>${esc(f.tex)}</code>`).join('')}`],
    ['Cited pages that don’t exist', checks.citations.missingPages.length ? checks.citations.missingPages.join(', ') : `none (of ${checks.citations.total} citations)`],
    ['Quotes not found on their page', checks.quotes.notOnPage.length ? checks.quotes.notOnPage.join(', ') : `none (of ${checks.quotes.total})`],
    ['Required facts', checks.facts.length ? checks.facts.map((f) => `${f.found ? '✓' : '✗ missing:'} ${esc(f.label)}`).join('<br>') : '(none listed)'],
  ]
  const errors = verdict
    ? verdict.errors.length
      ? `<table><tr><th>Severity</th><th>Where</th><th>Passage</th><th>Problem</th><th>Correction</th></tr>${verdict.errors
          .map((e) => `<tr><td>${e.severity}</td><td>${esc(e.where)}</td><td>${esc(e.quote)}</td><td>${esc(e.problem)}</td><td>${esc(e.correction)}</td></tr>`)
          .join('')}</table>`
      : `<p>No errors reported (${verdict.claimsChecked} statements checked).</p>`
    : '<p class="meta">Not checked by a model in this run.</p>'
  return `<p class="meta"><a href="index.html">← back</a></p><h1>${esc(label)}: automatic checks</h1>
<p class="meta">Read after rating. These are flags to confirm, not verdicts.</p>
<table>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>
<h2>Mathematical check${verifier ? ` (by a model from another provider)` : ''}</h2>${errors}`
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

export function writeBlindReview(opts: {
  dir: string
  keyFile: string
  runId: string
  materials: Material[]
  samples: Sample[]
  checks: Map<string, SampleChecks>
  verdicts: Map<string, { verdict: Verdict | null; model: string | null }>
}) {
  const require = createRequire(join(process.cwd(), 'package.json'))
  const katexDist = dirname(require.resolve('katex/dist/katex.min.css'))
  mkdirSync(join(opts.dir, 'assets'), { recursive: true })
  cpSync(join(katexDist, 'katex.min.css'), join(opts.dir, 'assets', 'katex.min.css'))
  cpSync(join(katexDist, 'fonts'), join(opts.dir, 'assets', 'fonts'), { recursive: true })
  const key: KeyEntry[] = []
  const ratings = [['material', 'sample', ...CRITERIA.map(([id]) => id), 'notes'].join(',')]
  const links: string[] = []
  for (const material of opts.materials) {
    const mine = opts.samples.filter((s) => s.materialId === material.manifest.id)
    if (!mine.length) continue
    const order = seededShuffle(mine, `${opts.runId}/${material.manifest.id}`)
    const folder = join(opts.dir, material.manifest.id)
    mkdirSync(folder, { recursive: true })
    const items: string[] = []
    order.forEach((sample, i) => {
      const label = `Sample ${i + 1}`
      const file = `sample-${i + 1}`
      key.push({ material: material.manifest.id, label, condition: sample.condition, model: sample.model, replicate: sample.replicate, sampleKey: sample.key })
      writeFileSync(join(folder, `${file}.html`), page(`${material.manifest.title}: ${label}`, sampleHtml(sample, material, label), '../assets'))
      const v = opts.verdicts.get(sample.key)
      writeFileSync(
        join(folder, `${file}-checks.html`),
        page(`${label}: checks`, checksHtml(label, opts.checks.get(sample.key)!, v?.verdict ?? null, v?.model ?? null), '../assets'),
      )
      items.push(`<li><a href="${file}.html">${label}</a> · <a href="${file}-checks.html" class="meta">checks (after rating)</a></li>`)
      ratings.push([material.manifest.id, label, ...CRITERIA.map(() => ''), ''].map(csvCell).join(','))
    })
    writeFileSync(
      join(folder, 'index.html'),
      page(
        material.manifest.title,
        `<p class="meta"><a href="../index.html">← all materials</a></p><h1>${esc(material.manifest.title)}</h1><p class="meta">${esc(material.manifest.course)}. The lecture PDF is in your private materials folder.</p>${
          material.manifest.reviewNotes.length
            ? `<h2>Before you rate: about the lecture itself</h2><p class="meta">Where the slides simplify or disagree with themselves. A lesson that corrects one of these, and says so, is right, not unfaithful.</p><ul>${material.manifest.reviewNotes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`
            : ''
        }<ol>${items.join('')}</ol>`,
        '../assets',
      ),
    )
    links.push(`<li><a href="${material.manifest.id}/index.html">${esc(material.manifest.title)}</a> (${mine.length} samples)</li>`)
  }
  const rubric = CRITERIA.map(([, name, what]) => `<tr><th>${name}</th><td>${what}</td></tr>`).join('')
  writeFileSync(
    join(opts.dir, 'index.html'),
    page(
      'Blind review',
      `<h1>Blind review</h1>
<p>Each material was taught several ways; the samples are shuffled and labeled so you can’t tell which is which. For each sample, read the lesson and the explanations as a student would, then score each criterion from 1 (poor) to 5 (excellent) in <code>ratings.csv</code>. The question is how much a student would genuinely understand, not how much was written: a longer sample is not better unless the extra length teaches.</p>
<table>${rubric}</table>
<p class="meta">Open each sample’s automatic checks only after you have rated it. The key is kept outside this folder.</p>
<ul>${links.join('')}</ul>`,
      'assets',
    ),
  )
  writeFileSync(join(opts.dir, 'ratings.csv'), `${ratings.join('\n')}\n`)
  mkdirSync(dirname(opts.keyFile), { recursive: true })
  writeFileSync(opts.keyFile, JSON.stringify(key, null, 2))
  return key
}

// ---------- scoring the ratings ----------

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim()))
}

export type ScoreRow = {
  group: string
  samples: number
  mean: Record<Criterion, number | null>
  headline: number | null
  words: number
  /** Repetitions: the average gap between the best and worst headline of the same configuration on the same material. */
  spread: number | null
  /** Mean counted cost of a sample's own calls (its check apart), and of one explanation after a wrong answer. */
  usd: number | null
  explanationUsd: number | null
  /** Median seconds for one section, and for one explanation (a short, interactive answer, like Ask Lyceo's). */
  sectionSeconds: number | null
  explanationSeconds: number | null
}

/** The four criteria the headline averages: the primary educational ones. */
export const HEADLINE: Criterion[] = ['correct', 'understanding', 'misconceptions', 'transfer']
export type ScoreBy = 'condition' | 'model' | 'config'

/**
 * Joins the filled ratings with the key and averages them per condition, per model, or per configuration (a condition
 * on a model). The headline is the mean of the four primary criteria: Correct, Builds understanding, Error correction
 * and Transfer. Words are reported beside it so a longer sample that isn't better can be seen as such; cost and time
 * so a cheaper or faster one that is as good can be; and the spread between repetitions of the same configuration on
 * the same material shows how much of a gap is luck.
 */
export function scoreRatings(
  ratingsCsv: string,
  key: KeyEntry[],
  checks: Map<string, SampleChecks>,
  by: ScoreBy,
  usage: Map<string, SampleUsage | null> = new Map(),
) {
  const [header, ...rows] = parseCsv(ratingsCsv)
  const col = (name: string) => header.indexOf(name)
  if (col('material') < 0 || col('sample') < 0) throw new Error('ratings.csv needs the material and sample columns')
  const groupOf = (k: KeyEntry) => (by === 'config' ? `${k.condition} · ${k.model}` : k[by])
  type Group = { scores: Record<string, number[]>; words: number[]; samples: number; headlines: Map<string, number[]>; usage: SampleUsage[] }
  const groups = new Map<string, Group>()
  const problems: string[] = []
  for (const r of rows) {
    const entry = key.find((k) => k.material === r[col('material')] && k.label === r[col('sample')])
    if (!entry) {
      problems.push(`no key for ${r[col('material')]} / ${r[col('sample')]}`)
      continue
    }
    const g: Group = groups.get(groupOf(entry)) ?? { scores: {}, words: [], samples: 0, headlines: new Map(), usage: [] }
    g.samples++
    const parts: number[] = []
    for (const [id] of CRITERIA) {
      const raw = r[col(id)]?.trim()
      if (!raw) continue
      const v = Number(raw)
      if (!Number.isFinite(v) || v < 1 || v > 5) {
        problems.push(`${entry.material} / ${entry.label}: ${id} = "${raw}" is not 1 to 5`)
        continue
      }
      ;(g.scores[id] ??= []).push(v)
      if (HEADLINE.includes(id)) parts.push(v)
    }
    if (parts.length === HEADLINE.length) {
      const cell = `${entry.material}|${entry.condition}|${entry.model}`
      g.headlines.set(cell, [...(g.headlines.get(cell) ?? []), parts.reduce((a, b) => a + b, 0) / parts.length])
    }
    const c = checks.get(entry.sampleKey)
    if (c) g.words.push(c.words.lesson + c.words.explanations)
    const u = usage.get(entry.sampleKey)
    if (u) g.usage.push(u)
    groups.set(groupOf(entry), g)
  }
  const mean = (xs: number[] | undefined) => (xs?.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
  const table: ScoreRow[] = [...groups.entries()].map(([group, g]) => {
    const m = Object.fromEntries(CRITERIA.map(([id]) => [id, mean(g.scores[id])])) as Record<Criterion, number | null>
    const parts = HEADLINE.map((id) => m[id]).filter((x): x is number => x !== null)
    const explained = g.usage.filter((u) => u.explanations > 0)
    return {
      group,
      samples: g.samples,
      mean: m,
      headline: parts.length === HEADLINE.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null,
      words: Math.round(mean(g.words) ?? 0),
      spread: mean([...g.headlines.values()].filter((h) => h.length > 1).map((h) => Math.max(...h) - Math.min(...h))),
      usd: mean(g.usage.map((u) => u.usd)),
      explanationUsd: explained.length ? explained.reduce((s, u) => s + u.explanationsUsd, 0) / explained.reduce((s, u) => s + u.explanations, 0) : null,
      sectionSeconds: median(g.usage.flatMap((u) => u.sectionSeconds)),
      explanationSeconds: median(g.usage.flatMap((u) => u.explanationSeconds)),
    }
  })
  table.sort((a, b) => (b.headline ?? -1) - (a.headline ?? -1))
  return { table, problems }
}

export function readKey(file: string) {
  return JSON.parse(readFileSync(file, 'utf8')) as KeyEntry[]
}
