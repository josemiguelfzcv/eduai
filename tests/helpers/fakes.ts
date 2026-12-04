import assert from 'node:assert/strict'

// Deterministic stand-ins for the student's Supabase client and for the model providers' streaming endpoints, so the
// real lesson code (lessons.ts, the AI SDK providers, the accounting) runs in the tests with no network and no cost.

type Row = Record<string, unknown>
type Result = { data: unknown; error: { code: string; message: string } | null }

const KEYS: Record<string, string[]> = { lesson_sections: ['lesson_id', 'section_id'], material_lessons: ['material_id'] }
/** Columns added by 0009_lesson_reliability.sql and 0010_technical_depth.sql. */
const MIGRATION_0009 = ['status', 'attempts', 'problems', 'checked_at', 'plan']
const MIGRATION_0010 = ['depth', 'technical_depth']

/**
 * An in-memory stand-in for the student's Supabase client. `unmigrated` answers as Postgres would before 0009 and
 * 0010; `before0010` as it would with 0009 applied and 0010 not yet (where staging is until 0010 is applied).
 */
export function memoryDb(
  seed: Record<string, Row[]>,
  opts: {
    unmigrated?: boolean
    before0010?: boolean
    /** A server response cap independent of a caller's requested limit. */
    maxRows?: number
    /** Row-level security on deletes: a row this refuses is left in place, with no error (as Postgres does). */
    deletable?: (table: string, row: Row, tables: Record<string, Row[]>) => boolean
  } = {},
) {
  const missing = [...(opts.unmigrated ? MIGRATION_0009 : []), ...(opts.unmigrated || opts.before0010 ? MIGRATION_0010 : [])]
  const tables: Record<string, Row[]> = structuredClone(seed)
  const log: { op: 'insert' | 'update'; table: string; row: Row; count?: number }[] = []
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = []
    let mode: 'select' | 'update' | 'insert' | 'delete' = 'select'
    let columns = '*'
    let patch: Row | null = null
    let added: Row | null = null
    const ordering: { column: string; ascending: boolean; nullsFirst: boolean }[] = []
    let rowLimit: number | undefined
    const named = (list: string, c: string) => list.split(',').some((x) => x.trim() === c)
    const uses = (c: string) => named(columns, c) || (patch !== null && c in patch) || (added !== null && c in added)
    const q: Record<string, unknown> = {}
    q.select = (cols = '*') => {
      if (mode === 'select') columns = cols
      return q
    }
    q.eq = (k: string, v: unknown) => (filters.push((r) => r[k] === v), q)
    q.neq = (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q)
    q.is = (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q)
    q.in = (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), q)
    q.gt = (k: string, v: number) => (filters.push((r) => typeof r[k] === 'number' && (r[k] as number) > v), q)
    q.order = (column: string, options: { ascending?: boolean; nullsFirst?: boolean } = {}) => {
      const ascending = options.ascending !== false
      ordering.push({ column, ascending, nullsFirst: options.nullsFirst ?? !ascending })
      return q
    }
    q.limit = (n: number) => ((rowLimit = n), q)
    q.or = (expr: string) => {
      const alts = expr.split(',').map((part) => {
        const [k, op, v] = part.split('.')
        return (r: Row) => (op === 'is' ? (r[k] ?? null) === null : op === 'neq' ? r[k] !== v : r[k] === v)
      })
      filters.push((r) => alts.some((f) => f(r)))
      return q
    }
    for (const m of ['not', 'gte', 'lte']) q[m] = () => q
    q.update = (p: Row) => ((mode = 'update'), (patch = p), q)
    q.insert = (r: Row) => ((mode = 'insert'), (added = r), q)
    q.delete = () => ((mode = 'delete'), q)
    const run = (): Result => {
      if (['lesson_sections', 'material_lessons', 'users'].includes(table) && missing.some(uses))
        return { data: null, error: { code: mode === 'select' ? '42703' : 'PGRST204', message: 'column does not exist' } }
      const list = (tables[table] ??= [])
      if (mode === 'insert') {
        const key = KEYS[table]
        if (key && list.some((r) => key.every((c) => r[c] === added![c])))
          return { data: null, error: { code: '23505', message: 'duplicate key value' } }
        const row: Row = {
          ...(table === 'material_lessons' ? { id: 100 + list.length, current_section: null, completed_sections: [], position: null } : {}),
          ...(table === 'lesson_sections' && !opts.unmigrated ? { status: null, attempts: 1, problems: [] } : {}),
          ...(table === 'lesson_sections' && !missing.includes('depth') ? { depth: null } : {}),
          ...added,
        }
        list.push(row)
        log.push({ op: 'insert', table, row })
        return { data: row, error: null }
      }
      const hit = list.filter((r) => filters.every((f) => f(r)))
      if (mode === 'update') {
        hit.forEach((r) => Object.assign(r, patch))
        log.push({ op: 'update', table, row: patch!, count: hit.length })
        return { data: hit, error: null }
      }
      if (mode === 'delete') {
        const gone = hit.filter((r) => opts.deletable?.(table, r, tables) ?? true)
        tables[table] = list.filter((r) => !gone.includes(r))
        return { data: gone, error: null }
      }
      const selected = [...hit].sort((a, b) => {
        for (const o of ordering) {
          const x = a[o.column]
          const y = b[o.column]
          if (x === y) continue
          if (x == null) return o.nullsFirst ? -1 : 1
          if (y == null) return o.nullsFirst ? 1 : -1
          const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
          if (cmp) return o.ascending ? cmp : -cmp
        }
        return 0
      }).slice(0, opts.maxRows === undefined ? rowLimit : Math.min(rowLimit ?? opts.maxRows, opts.maxRows))
      if (table === 'lesson_sections' && columns.includes('material_lessons!inner'))
        return {
          data: selected.map((r) => ({
            ...r,
            material_lessons: { material_id: tables.material_lessons?.find((l) => l.id === r.lesson_id)?.material_id },
          })),
          error: null,
        }
      return { data: selected, error: null }
    }
    q.maybeSingle = async () => {
      const r = run()
      return r.error ? r : { data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: null }
    }
    q.single = q.maybeSingle
    q.then = (resolve: (v: Result) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject)
    return q
  }
  return { db: { from } as never, tables, log }
}

// ---------- providers ----------

export type Reply =
  | { text: string; stop?: string; outputTokens?: number }
  | { status: number; error: string }

export type SeenRequest = { provider: 'anthropic' | 'openai'; body: Record<string, unknown>; text: string }

const sse = (events: unknown[], named?: string[]) =>
  events.map((data, i) => `${named ? `event: ${named[i]}\n` : ''}data: ${JSON.stringify(data)}\n\n`).join('')

function anthropicStream(r: { text: string; stop?: string; outputTokens?: number }, model: string) {
  const pieces = r.text.match(/[\s\S]{1,60}/g) ?? []
  const events: [string, unknown][] = [
    [
      'message_start',
      {
        type: 'message_start',
        message: {
          id: 'msg_test',
          type: 'message',
          role: 'assistant',
          model,
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 1200, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
        },
      },
    ],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ...pieces.map((piece): [string, unknown] => [
      'content_block_delta',
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: piece } },
    ]),
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    [
      'message_delta',
      { type: 'message_delta', delta: { stop_reason: r.stop ?? 'end_turn', stop_sequence: null }, usage: { output_tokens: r.outputTokens ?? 900 } },
    ],
    ['message_stop', { type: 'message_stop' }],
  ]
  return sse(
    events.map((e) => e[1]),
    events.map((e) => e[0]),
  )
}

function openaiStream(r: { text: string; stop?: string; outputTokens?: number }, model: string) {
  const pieces = r.text.match(/[\s\S]{1,60}/g) ?? []
  const incomplete = r.stop === 'max_output_tokens'
  const out = r.outputTokens ?? 1500
  return sse([
    { type: 'response.created', response: { id: 'resp_test', created_at: 1_764_000_000, model, service_tier: 'default' } },
    { type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: 'msg_test' } },
    ...pieces.map((delta) => ({ type: 'response.output_text.delta', item_id: 'msg_test', delta })),
    {
      type: incomplete ? 'response.incomplete' : 'response.completed',
      response: {
        incomplete_details: incomplete ? { reason: 'max_output_tokens' } : null,
        service_tier: 'default',
        usage: {
          input_tokens: 2000,
          input_tokens_details: { cached_tokens: 0 },
          output_tokens: out,
          output_tokens_details: { reasoning_tokens: Math.round(out * 0.4) },
        },
      },
    },
  ])
}

/**
 * Replaces fetch with fake Anthropic Messages and OpenAI Responses endpoints. Each call takes the next reply queued
 * for its provider (the last one repeats); every request body is kept for the test to inspect.
 */
export function fakeModels(replies: { anthropic?: Reply[]; openai?: Reply[] }) {
  const seen: SeenRequest[] = []
  const queues = { anthropic: [...(replies.anthropic ?? [])], openai: [...(replies.openai ?? [])] }
  const next = (p: 'anthropic' | 'openai') => (queues[p].length > 1 ? queues[p].shift()! : queues[p][0])
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    const provider = url.includes('api.anthropic.com') ? 'anthropic' : url.includes('api.openai.com') ? 'openai' : null
    assert.ok(provider, `unexpected request to ${url}`)
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    seen.push({ provider, body, text: JSON.stringify(body) })
    const reply = next(provider)
    assert.ok(reply, `no reply queued for ${provider}`)
    if ('status' in reply)
      return new Response(JSON.stringify(provider === 'anthropic' ? { type: 'error', error: { type: 'api_error', message: reply.error } } : { error: { message: reply.error, type: 'invalid_request_error', code: reply.status === 404 ? 'model_not_found' : null } }), {
        status: reply.status,
        headers: { 'content-type': 'application/json' },
      })
    const model = String(body.model)
    // A call that isn't streamed (a structured answer: a plan, an explanation) gets the whole response at once.
    if (provider === 'openai' && !body.stream)
      return new Response(
        JSON.stringify({
          id: 'resp_test',
          object: 'response',
          created_at: 1_764_000_000,
          status: 'completed',
          incomplete_details: null,
          model,
          output: [
            { type: 'message', id: 'msg_test', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text: reply.text, annotations: [] }] },
          ],
          usage: {
            input_tokens: 2000,
            input_tokens_details: { cached_tokens: 0 },
            output_tokens: reply.outputTokens ?? 800,
            output_tokens_details: { reasoning_tokens: 300 },
            total_tokens: 2800,
          },
          service_tier: 'default',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    return new Response(provider === 'anthropic' ? anthropicStream(reply, model) : openaiStream(reply, model), {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })
  }) as typeof fetch
  return seen
}

/** Reads a whole response body as text. */
export async function readAll(res: Response) {
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return text + decoder.decode()
    text += decoder.decode(value, { stream: true })
  }
}

/** The events of an event-stream response. */
export async function events(res: Response) {
  const { readEvents } = await import('../../app/lib/stream-events')
  return readEvents(`${await readAll(res)}\n`).events
}
