import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

// The spending ledger. Before a call is sent its worst-case cost is reserved; if spent plus reserved plus that worst
// case would pass the cap, the call is refused. After the call the reservation is settled with the real cost read
// from the provider's usage. When the real cost can't be measured, the worst case is charged instead. Every entry
// is appended to a file, so a paid ledger counts all spending across runs and a crash loses nothing.

export type LedgerEntry = {
  at: string
  run: string
  callId: string
  model: string
  step: string
  attempt: number
  /** ok, truncated, invalid-output, failed, error-response, no-response, unmeasured, refused */
  status: string
  worstUsd: number
  /** The real cost, or null when it couldn't be measured. */
  costUsd: number | null
  /** What counts against the cap: the real cost, or the worst case when the real cost is unknown. */
  chargedUsd: number
  note?: string
}

export class BudgetExceededError extends Error {}

export type Reservation = { callId: string; attempt: number; model: string; step: string; worstUsd: number; open: boolean }

export class Ledger {
  private entries: LedgerEntry[] = []
  private reserved = 0

  constructor(
    readonly file: string,
    readonly capUsd: number,
    readonly run: string,
  ) {
    if (!(capUsd > 0)) throw new Error('The budget cap must be a positive number of US dollars')
    if (existsSync(file))
      this.entries = readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as LedgerEntry)
    else mkdirSync(dirname(file), { recursive: true })
  }

  /** Everything charged in this ledger so far, across runs. */
  get spentUsd() {
    return this.entries.reduce((s, e) => s + e.chargedUsd, 0)
  }
  get reservedUsd() {
    return this.reserved
  }
  get remainingUsd() {
    return this.capUsd - this.spentUsd - this.reserved
  }
  /** Entries of this run only. */
  get runEntries() {
    return this.entries.filter((e) => e.run === this.run)
  }

  reserve(r: Omit<Reservation, 'open'>): Reservation {
    if (!(r.worstUsd >= 0)) throw new Error(`Bad worst-case cost for ${r.callId}`)
    if (this.spentUsd + this.reserved + r.worstUsd > this.capUsd + 1e-9) {
      this.append({ ...r, status: 'refused', costUsd: 0, chargedUsd: 0, note: 'over the budget cap' })
      throw new BudgetExceededError(
        `Stopping before ${r.callId}: its worst case (USD ${r.worstUsd.toFixed(4)}) would pass the cap of USD ${this.capUsd.toFixed(2)} (spent USD ${this.spentUsd.toFixed(4)}).`,
      )
    }
    this.reserved += r.worstUsd
    return { ...r, open: true }
  }

  /** Closes a reservation. A null cost (unmeasured) is charged at the reserved worst case. */
  settle(r: Reservation, outcome: { status: string; costUsd: number | null; note?: string }) {
    if (!r.open) throw new Error(`Reservation ${r.callId} #${r.attempt} was already settled`)
    r.open = false
    this.reserved -= r.worstUsd
    const chargedUsd = outcome.costUsd === null ? r.worstUsd : outcome.costUsd
    return this.append({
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
  }

  private append(e: Omit<LedgerEntry, 'at' | 'run'>) {
    const entry: LedgerEntry = { at: new Date().toISOString(), run: this.run, ...e }
    this.entries.push(entry)
    appendFileSync(this.file, `${JSON.stringify(entry)}\n`)
    return entry
  }
}
