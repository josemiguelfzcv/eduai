import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { MODELS, type Provider } from './pricing'

// The spending ledger. Before a call is sent its worst-case cost is reserved, and the reservation is written to the
// file first; a call that could pass the limits is refused. After the call the reservation is settled with the real
// cost read from the provider's usage; a cost that couldn't be measured is charged at the worst case. A reservation
// that was never settled (the run crashed or was stopped mid-call, and the provider may still have billed it) is
// charged at its worst case for good. A paid ledger therefore counts all spending across runs, and a crash can only
// make it count more, never less. A lock keeps two paid runs from spending against it at once, and a ledger that
// can't be read in full stops everything (fail closed) instead of being counted as less.
//
// Three kinds of limit apply: the cap of the whole experiment (all runs in this ledger), optionally a cap per provider
// (its own spend limit less a reserve, so a provider never cuts a sample off midway), and optionally the cap of one
// run. A safety margin under the experiment's cap is never reserved, so a single call whose cost exceeded its
// estimate can't take the total past the cap.
//
// The ledger records what was spent, never what is left, and the limits are given when it is opened: raising or
// lowering the cap changes what may still be spent, never what was. Nor can the count be reset by deleting the file or
// putting an older copy in its place: every paid run also records each call in its own folder, and a paid run refuses
// to start while the ledger counts less than those records (see uncountedRuns).

export type LedgerEntry = {
  at: string
  run: string
  /** The reservation this entry opens or closes. */
  rid: string
  callId: string
  model: string
  step: string
  attempt: number
  /** reserved (a call about to be sent), then its outcome: ok, truncated, invalid-output, error-response,
   * no-response, unmeasured, over-reserve; or refused (never sent). */
  status: string
  worstUsd: number
  /** The real cost, or null when it couldn't be measured. */
  costUsd: number | null
  /** What counts against the cap: the real cost, or the worst case when the real cost is unknown. 0 for a
   * reservation, which is counted at its worst case only while it stays unsettled. */
  chargedUsd: number
  note?: string
}

export class BudgetExceededError extends Error {}
export class LedgerError extends Error {}

export type Reservation = { rid: string; callId: string; attempt: number; model: string; step: string; worstUsd: number; open: boolean }

export type LedgerLimits = {
  /** The most the experiment may spend in this ledger, across all runs. */
  capUsd: number
  /** Kept free under the cap; never reserved. */
  marginUsd?: number
  /** The most this run may spend. */
  runCapUsd?: number
  /**
   * The most each provider may be charged in this ledger, across runs: its spend limit for the benchmark's keys, less
   * a reserve. A call to a model without a price row counts only against the other limits.
   */
  providerCapsUsd?: Partial<Record<Provider, number>>
}

/** The provider a ledger entry's model belongs to, from its price row. */
export const providerOf = (model: string): Provider | undefined => MODELS[model]?.provider
const PROVIDER_NAMES: Record<Provider, string> = { anthropic: 'Anthropic', openai: 'OpenAI' }

function parseEntries(file: string): LedgerEntry[] {
  const lines = readFileSync(file, 'utf8').split('\n')
  return lines.flatMap((line, i) => {
    if (!line.trim()) return []
    let e: LedgerEntry
    try {
      e = JSON.parse(line) as LedgerEntry
    } catch {
      throw new LedgerError(
        `Line ${i + 1} of ${file} is not readable, so the spending so far is unknown. Nothing was run. Inspect the file (a crash can leave a half-written last line) and fix or remove that line by hand.`,
      )
    }
    const money = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0
    if (!money(e.chargedUsd) || !money(e.worstUsd) || typeof e.run !== 'string' || typeof e.rid !== 'string' || typeof e.status !== 'string')
      throw new LedgerError(`Line ${i + 1} of ${file} is not a complete ledger entry. Nothing was run.`)
    return [e]
  })
}

/**
 * What each entry counts against the cap: settlements their charge, and reservations never settled their worst case
 * (an interrupted call, or, seen from outside, one in progress).
 */
export function effectiveCharges(entries: readonly LedgerEntry[]) {
  const closed = new Set(entries.filter((e) => e.status !== 'reserved').map((e) => e.rid))
  return entries.flatMap((e) =>
    e.status !== 'reserved' ? [{ entry: e, usd: e.chargedUsd, unsettled: false }] : closed.has(e.rid) ? [] : [{ entry: e, usd: e.worstUsd, unsettled: true }],
  )
}

export class Ledger {
  private entries: LedgerEntry[] = []
  private lockFile: string | null = null
  private seq = 0
  private open = new Map<string, Reservation>()
  readonly capUsd: number
  readonly marginUsd: number
  readonly runCapUsd: number
  readonly providerCapsUsd: Partial<Record<Provider, number>>

  constructor(
    readonly file: string,
    limits: LedgerLimits,
    readonly run: string,
    opts: { lock?: boolean } = {},
  ) {
    if (!(limits.capUsd > 0)) throw new Error('The budget cap must be a positive number of US dollars')
    this.capUsd = limits.capUsd
    this.marginUsd = limits.marginUsd ?? 0
    this.runCapUsd = limits.runCapUsd ?? Infinity
    this.providerCapsUsd = { ...limits.providerCapsUsd }
    if (!(this.marginUsd >= 0 && this.marginUsd < this.capUsd)) throw new Error('The safety margin must be under the cap')
    if (!(this.runCapUsd > 0)) throw new Error('A run budget must be a positive number of US dollars')
    for (const [p, cap] of Object.entries(this.providerCapsUsd))
      if (!(cap! > 0)) throw new Error(`The ${p} limit must be a positive number of US dollars`)
    mkdirSync(dirname(file), { recursive: true })
    if (opts.lock) this.acquireLock()
    try {
      if (existsSync(file)) this.entries = parseEntries(file)
    } catch (err) {
      this.release()
      throw err
    }
  }

  /** One paid run at a time: a second process would not see the first one's reservations. */
  private acquireLock() {
    const lock = `${this.file}.lock`
    if (existsSync(lock)) {
      let held: { pid?: number; run?: string; at?: string } = {}
      try {
        held = JSON.parse(readFileSync(lock, 'utf8') || '{}')
      } catch {
        // unreadable: treated as held by a live process below
      }
      let alive = typeof held.pid !== 'number'
      if (typeof held.pid === 'number')
        try {
          process.kill(held.pid, 0)
          alive = true
        } catch (e) {
          // EPERM: the process exists but belongs to someone else.
          alive = (e as NodeJS.ErrnoException).code === 'EPERM'
        }
      if (alive)
        throw new LedgerError(
          `Another run (${held.run ?? 'unknown'}, process ${held.pid ?? 'unknown'}, started ${held.at ?? 'at an unknown time'}) is using the ledger. Wait for it to finish; if no run is going on, delete ${lock}.`,
        )
      rmSync(lock) // left by a run that crashed
    }
    try {
      writeFileSync(lock, JSON.stringify({ pid: process.pid, run: this.run, at: new Date().toISOString() }), { flag: 'wx' })
    } catch {
      throw new LedgerError(`Another run took the ledger at the same moment (${lock}). Nothing was run.`)
    }
    this.lockFile = lock
  }

  release() {
    if (this.lockFile && existsSync(this.lockFile)) rmSync(this.lockFile)
    this.lockFile = null
  }

  private charges(entries: readonly LedgerEntry[]) {
    // Reservations this process holds open are counted as reserved, not spent.
    return effectiveCharges(entries).filter((c) => !(c.unsettled && this.open.has(c.entry.rid)))
  }
  /** Everything charged in this ledger so far, across runs (unsettled reservations of other runs at their worst case). */
  get spentUsd() {
    return this.charges(this.entries).reduce((s, c) => s + c.usd, 0)
  }
  /** What this run's calls in flight could still cost. */
  get reservedUsd() {
    return [...this.open.values()].reduce((s, r) => s + r.worstUsd, 0)
  }
  /** Charged by this run so far. */
  get runSpentUsd() {
    return this.charges(this.runEntries).reduce((s, c) => s + c.usd, 0)
  }
  /** Entries of this run only. */
  get runEntries() {
    return this.entries.filter((e) => e.run === this.run)
  }
  /** All entries, for reports. */
  get allEntries(): readonly LedgerEntry[] {
    return this.entries
  }
  /** What can still be reserved, under the experiment's cap and the run's. */
  get availableUsd() {
    return Math.min(this.capUsd - this.marginUsd - this.spentUsd - this.reservedUsd, this.runCapUsd - this.runSpentUsd - this.reservedUsd)
  }

  /** Charged to one provider in this ledger so far, across runs (unsettled reservations of other runs at their worst case). */
  providerSpentUsd(provider: Provider) {
    return this.charges(this.entries)
      .filter((c) => providerOf(c.entry.model) === provider)
      .reduce((s, c) => s + c.usd, 0)
  }

  /** What can still be reserved for calls to this provider, under every limit. */
  availableFor(provider: Provider | undefined) {
    const cap = provider === undefined ? undefined : this.providerCapsUsd[provider]
    if (cap === undefined) return this.availableUsd
    const reserved = [...this.open.values()].filter((r) => providerOf(r.model) === provider).reduce((s, r) => s + r.worstUsd, 0)
    return Math.min(this.availableUsd, cap - this.providerSpentUsd(provider!) - reserved)
  }

  /** Whether `usd` more could be reserved now (to decide, before starting a sample, that it can be finished). */
  canAfford(usd: number) {
    return usd <= this.availableUsd + 1e-9
  }

  /** Whether these amounts, by provider, could all be reserved now: in total, and each under its provider's limit. */
  canAffordSplit(parts: Partial<Record<Provider, number>>) {
    return this.shortfall(parts) === null
  }

  /** Why these amounts couldn't all be reserved now, or null if they could. */
  shortfall(parts: Partial<Record<Provider, number>>) {
    const total = Object.values(parts).reduce((s, v) => s + (v ?? 0), 0)
    if (!this.canAfford(total)) return `USD ${total.toFixed(2)} didn't fit in the USD ${Math.max(0, this.availableUsd).toFixed(2)} left`
    for (const [p, usd] of Object.entries(parts) as [Provider, number][]) {
      const left = this.availableFor(p)
      if (usd > left + 1e-9)
        return `its USD ${usd.toFixed(2)} for ${PROVIDER_NAMES[p] ?? p} didn't fit in the USD ${Math.max(0, left).toFixed(2)} left under that provider's limit`
    }
    return null
  }

  reserve(r: Omit<Reservation, 'open' | 'rid'>): Reservation {
    if (!(r.worstUsd >= 0) || !Number.isFinite(r.worstUsd)) throw new Error(`Bad worst-case cost for ${r.callId}`)
    const rid = `${this.run}#${++this.seq}`
    const provider = providerOf(r.model)
    if (!(r.worstUsd <= this.availableFor(provider) + 1e-9)) {
      this.append({ ...r, rid, status: 'refused', costUsd: 0, chargedUsd: 0, note: 'over the budget' })
      const capped = provider !== undefined && this.providerCapsUsd[provider] !== undefined && this.availableFor(provider) < this.availableUsd
      throw new BudgetExceededError(
        capped
          ? `Stopping before ${r.callId}: its worst case (USD ${r.worstUsd.toFixed(4)}) doesn't fit in what remains for ${PROVIDER_NAMES[provider!]} (USD ${Math.max(0, this.availableFor(provider)).toFixed(4)} of its USD ${this.providerCapsUsd[provider!]!.toFixed(2)} share).`
          : `Stopping before ${r.callId}: its worst case (USD ${r.worstUsd.toFixed(4)}) doesn't fit in what remains (USD ${Math.max(0, this.availableUsd).toFixed(4)} of the USD ${this.capUsd.toFixed(2)} cap, keeping USD ${this.marginUsd.toFixed(2)} in reserve).`,
      )
    }
    // Written before the call is sent, so a crash mid-call leaves it charged at its worst case.
    this.append({ ...r, rid, status: 'reserved', costUsd: null, chargedUsd: 0 })
    const reservation = { ...r, rid, open: true }
    this.open.set(rid, reservation)
    return reservation
  }

  /** Closes a reservation. A null cost (unmeasured) is charged at the reserved worst case. */
  settle(r: Reservation, outcome: { status: string; costUsd: number | null; note?: string }) {
    if (!r.open || !this.open.has(r.rid)) throw new Error(`Reservation ${r.callId} #${r.attempt} was already settled`)
    if (outcome.status === 'reserved' || outcome.status === 'refused') throw new Error(`"${outcome.status}" is not an outcome`)
    if (outcome.costUsd !== null && !(outcome.costUsd >= 0 && Number.isFinite(outcome.costUsd))) throw new Error(`Bad cost for ${r.callId}`)
    const chargedUsd = outcome.costUsd === null ? r.worstUsd : outcome.costUsd
    const entry = this.append({
      rid: r.rid,
      callId: r.callId,
      attempt: r.attempt,
      model: r.model,
      step: r.step,
      worstUsd: r.worstUsd,
      status: outcome.status,
      costUsd: outcome.costUsd,
      chargedUsd,
      note: outcome.note,
    })
    r.open = false
    this.open.delete(r.rid)
    return entry
  }

  private append(e: Omit<LedgerEntry, 'at' | 'run'>) {
    const entry: LedgerEntry = { at: new Date().toISOString(), run: this.run, ...e }
    appendFileSync(this.file, `${JSON.stringify(entry)}\n`)
    this.entries.push(entry)
    return entry
  }
}

/**
 * Paid runs whose own records of their calls (calls.jsonl in each run's folder, written as the calls finish) add up to
 * more than the ledger counts for them: the ledger was deleted, replaced by an older copy or cut short. Only folders of
 * paid runs count (their names hold "-paid-"; the run's id is its folder's name).
 */
export function uncountedRuns(entries: readonly LedgerEntry[], runsDir: string): string[] {
  if (!existsSync(runsDir)) return []
  const counted = new Map<string, number>()
  for (const c of effectiveCharges(entries)) counted.set(c.entry.run, (counted.get(c.entry.run) ?? 0) + c.usd)
  const short: string[] = []
  for (const dir of readdirSync(runsDir, { withFileTypes: true })) {
    const file = join(runsDir, dir.name, 'calls.jsonl')
    if (!dir.isDirectory() || !dir.name.includes('-paid-') || !existsSync(file)) continue
    let recorded = 0
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue
      try {
        const cost = (JSON.parse(line) as { costUsd?: unknown }).costUsd
        if (typeof cost === 'number' && Number.isFinite(cost) && cost > 0) recorded += cost
      } catch {
        // A line a crash cut short: the ledger, written before each call is sent, covers that call.
      }
    }
    const inLedger = counted.get(dir.name) ?? 0
    if (recorded > inLedger + 1e-6) short.push(`${dir.name} (its calls cost USD ${recorded.toFixed(4)}; the ledger counts USD ${inLedger.toFixed(4)})`)
  }
  return short
}

/** Stops a paid run, before anything is sent, if the ledger counts less than earlier paid runs recorded. */
export function assertLedgerCoversRuns(ledger: Pick<Ledger, 'allEntries' | 'file'>, runsDir: string) {
  const short = uncountedRuns(ledger.allEntries, runsDir)
  if (short.length)
    throw new LedgerError(
      `${ledger.allEntries.length ? `The ledger ${ledger.file} counts less than` : `The ledger ${ledger.file} is missing or empty, yet`} earlier paid runs recorded: ${short.join('; ')}. It was deleted, replaced by an older copy or cut short, and spending can't be reset that way: put the full ledger back (from a backup) before any paid run. Nothing was run.`,
    )
}

/** Spending so far, for the "ledger" command: totals by run, model and step. */
export function ledgerSummary(entries: readonly LedgerEntry[]) {
  const charges = effectiveCharges(entries).filter((c) => c.entry.status !== 'refused')
  const group = (key: (e: LedgerEntry) => string) => {
    const out = new Map<string, { calls: number; usd: number }>()
    for (const c of charges) {
      const k = key(c.entry)
      const g = out.get(k) ?? { calls: 0, usd: 0 }
      g.calls++
      g.usd += c.usd
      out.set(k, g)
    }
    return [...out.entries()].sort((a, b) => b[1].usd - a[1].usd)
  }
  return {
    totalUsd: charges.reduce((s, c) => s + c.usd, 0),
    byRun: group((e) => e.run),
    byModel: group((e) => e.model),
    byStep: group((e) => e.step),
    /** Calls charged at their worst case because their real cost couldn't be read. */
    unmeasured: charges.filter((c) => !c.unsettled && c.entry.costUsd === null).length,
    /** Reservations never settled: calls interrupted mid-flight (or still in flight), charged at their worst case. */
    unsettled: charges.filter((c) => c.unsettled).length,
  }
}
