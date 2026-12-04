import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// What a run's plans and sections weigh, field by field, read from the files the run wrote (results.json and
// calls.jsonl). No model is called. It prints numbers and the names of fields, never what a plan or a section says,
// so its output can be passed on while the run's own files stay private.
//
// The provider counts tokens; these files hold text. A plan's size in characters against the tokens of its answer
// that were not reasoning says whether the two tell the same story: about three to four characters to a token is
// text; far fewer means the answer held more than the plan that was kept (cut by Lyceo's limits when it is read).

type Json = Record<string, unknown>
const size = (v: unknown) => (v === undefined ? 0 : JSON.stringify(v).length)
/** The characters of a value that are its content (text and numbers), without the keys, quotes and brackets around it. */
function content(v: unknown): number {
  if (typeof v === 'string') return v.length
  if (typeof v === 'number' || typeof v === 'boolean') return String(v).length
  if (Array.isArray(v)) return v.reduce((n: number, x) => n + content(x), 0)
  if (v && typeof v === 'object') return Object.values(v).reduce((n: number, x) => n + content(x), 0)
  return 0
}
const fields = (rows: Json[], keys: string[]) => keys.map((k) => `${k} ${rows.reduce((n, r) => n + size(r[k]), 0)}`).join(' · ')
const count = (text: string, needle: string) => (needle ? text.split(needle).length - 1 : 0)

export function runSizes(dir: string): string[] {
  const resultsFile = join(dir, 'results.json')
  const callsFile = join(dir, 'calls.jsonl')
  if (!existsSync(resultsFile) || !existsSync(callsFile)) throw new Error(`No results.json and calls.jsonl in ${dir}: give the folder of a run (bench/private/figures/runs/<run>).`)
  const results = JSON.parse(readFileSync(resultsFile, 'utf8')) as { runId: string; model: string; cache?: string; lessons: Record<string, { outline: Json[]; plan: Json; sections: Record<string, string> }> }
  const calls = readFileSync(callsFile, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as { callId: string; tokens?: Record<string, number>; costUsd?: number; latencyMs?: number })
  const used = (prefix: string) => {
    const mine = calls.filter((c) => c.callId.startsWith(prefix))
    const sum = (k: string) => mine.reduce((n, c) => n + (c.tokens?.[k] ?? 0), 0)
    return { calls: mine.length, plain: sum('input'), written: sum('cacheWrite'), read: sum('cacheRead'), output: sum('output'), reasoning: sum('reasoning'), usd: mine.reduce((n, c) => n + (c.costUsd ?? 0), 0) }
  }
  const out: string[] = [`Run ${results.runId} · model ${results.model} · prompt cache ${results.cache ?? 'implicit'}`]
  for (const [id, lesson] of Object.entries(results.lessons)) {
    const plan = lesson.plan
    const concepts = (plan.concepts as Json[]) ?? []
    const notation = (plan.notation as Json[]) ?? []
    const orientation = (plan.orientation as Json) ?? {}
    // The sections as the plan gave them: the outline's own fields.
    const sections = lesson.outline
    const kept = { orientation, concepts, notation, sections }
    const u = used(`${results.runId}:${id}:plan:on`)
    const visible = u.output - u.reasoning
    const chars = size(kept)
    out.push('', `== ${id}: the plan`)
    out.push(`call: input ${u.plain + u.written + u.read} tokens (plain ${u.plain}, written to cache ${u.written}, read ${u.read}) · output ${u.output}, of which reasoning ${u.reasoning} · not reasoning ${visible} · USD ${u.usd.toFixed(6)}`)
    out.push(`kept plan: ${chars} characters of JSON${visible ? ` · ${(chars / visible).toFixed(2)} characters to each token that was not reasoning` : ''} · content ${content(kept)} characters, keys and punctuation ${chars - content(kept)}`)
    out.push(`orientation ${size(orientation)}: ${fields([orientation], ['problem', 'whyItMatters', 'prerequisites', 'roadmap', 'outcomes', 'hook', 'pages'])}`)
    out.push(`concepts ${size(concepts)} in ${concepts.length} (${concepts.length ? Math.round(size(concepts) / concepts.length) : 0} each): ${fields(concepts, ['name', 'dependsOn', 'keyResult', 'mistakes', 'approach', 'lectureExample', 'figure'])}`)
    out.push(`  mistakes listed: ${concepts.reduce((n, c) => n + ((c.mistakes as unknown[]) ?? []).length, 0)} · concepts with the lecture's own example: ${concepts.filter((c) => c.lectureExample).length} · with a figure: ${concepts.filter((c) => c.figure).length}`)
    out.push(`notation ${size(notation)} in ${notation.length} symbols`)
    out.push(`sections ${size(sections)} in ${sections.length}: ${fields(sections, ['title', 'goal', 'concepts', 'pages', 'skillIds'])}`)
    // What the plan says more than once: each concept's name where it is defined, and again wherever it is referred to.
    const names = concepts.map((c) => String(c.name ?? ''))
    const again = (text: string) => names.reduce((n, name) => n + count(text, name) * name.length, 0)
    out.push(
      `concept names written again: in the sections' lists ${again(JSON.stringify(sections.map((s) => s.concepts)))} characters · in "builds on" ${again(JSON.stringify(concepts.map((c) => c.dependsOn)))} · in the roadmap ${again(String(orientation.roadmap ?? ''))} (the names themselves: ${names.reduce((n, x) => n + x.length, 0)})`,
    )
    out.push(`not in the kept plan but in the answer: an empty example for ${concepts.filter((c) => !c.lectureExample).length} concepts and "none" for ${concepts.filter((c) => !c.figure).length} figures (about 20 and 12 tokens each)`)
    out.push('', `== ${id}: the sections (figures on)`, 'section · kind · calls · input tokens (plain / written / read) · output (reasoning) · characters written · characters per token')
    for (const s of sections) {
      const c = used(`${results.runId}:${id}:${String(s.id)}:on:`)
      const text = lesson.sections[String(s.id)] ?? ''
      const shown = c.output - c.reasoning
      out.push(`${String(s.id)} · ${String(s.kind)} · ${c.calls} · ${c.plain + c.written + c.read} (${c.plain} / ${c.written} / ${c.read}) · ${c.output} (${c.reasoning}) · ${text.length} · ${shown && text ? (text.length / shown).toFixed(2) : 'n/a'}`)
    }
  }
  return out
}
