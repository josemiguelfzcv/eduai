// Fake Anthropic and OpenAI endpoints for the dry run and the tests. They answer at the HTTP level, so the real
// provider clients parse their usage blocks and finish reasons exactly as they would the real APIs': the dry run
// tests the accounting path, not a shortcut around it. Every answer is canned text written for this harness, and
// every token count is simulated. A few failure modes are built in, so the dry run exercises them: one overloaded
// response (retried), and one section that runs past its output limit (cut off, not kept).

type Json = Record<string, unknown>

const CHARS_PER_TOKEN = 3.6

function textOf(content: unknown): { chars: number; images: number } {
  if (typeof content === 'string') return { chars: content.length, images: 0 }
  let chars = 0
  let images = 0
  for (const part of (content as Json[]) ?? []) {
    if (part.type === 'text' || part.type === 'input_text') chars += String(part.text ?? '').length
    else if (part.type === 'image' || part.type === 'input_image') images++
  }
  return { chars, images }
}

function promptSize(system: string, messages: Json[]) {
  let chars = system.length
  let images = 0
  for (const m of messages) {
    const t = textOf(m.content)
    chars += t.chars
    images += t.images
  }
  return Math.ceil(chars / CHARS_PER_TOKEN) + images * 1600
}

const allText = (system: string, messages: Json[]) =>
  `${system}\n${messages.map((m) => (typeof m.content === 'string' ? m.content : ((m.content as Json[]) ?? []).map((p) => String(p.text ?? '')).join('\n'))).join('\n')}`

function skillIds(text: string) {
  return [...text.matchAll(/^- id (\d+): /gm)].map((m) => Number(m[1]))
}
function pageNumbers(text: string) {
  return [...new Set([...text.matchAll(/--- Page (\d+) ---/g)].map((m) => Number(m[1])))]
}

const SECTION_BODY = (words: number, deep: boolean) => {
  const para =
    'The moment generating function packs every moment of a random variable into one function, and each derivative at zero unpacks one of them.'
  const parts = [
    deep ? 'Why it matters: knowing one function gives every moment at once (p. 1).' : 'We start from the definition (p. 1).',
    ':::definition Moment generating function',
    'For a random variable $X$, $M_X(t) = E[e^{tX}]$ wherever the expectation is finite near $t = 0$ (p. 2).',
    ':::',
    '$$',
    "M_X'(0) = E[X], \\qquad M_X''(0) = E[X^2]",
    '$$',
    ':::example Exponential with rate 2',
    "Here $M(t) = \\frac{2}{2-t}$ for $t < 2$, so $M'(t) = \\frac{2}{(2-t)^2}$ and $E[X] = M'(0) = \\frac{1}{2}$.",
    ':::takeaways',
    '- Differentiate first, then set $t = 0$.',
    ':::',
    ':::',
    ':::note A common mistake',
    'Setting $t = 0$ before differentiating gives $M(0) = 1$, which is never the mean.',
    ':::',
  ]
  let body = parts.join('\n')
  while (body.split(/\s+/).length < words) body += `\n\n${para}`
  return body
}

/** Picks the canned answer for a request from what its instructions ask for. */
function answerFor(system: string, prompt: string, structured: boolean, provider: string): { text: string; object?: Json } {
  const ids = skillIds(prompt)
  const pages = pageNumbers(prompt)
  if (system.includes('You transcribe one page')) {
    return { text: 'Definition\n\n$$M_X(t) = E\\left[e^{tX}\\right] = \\sum_x e^{tx} p(x)$$\n\n[Figure] A curve rising from 0.5 at $t = -1$ to 4 at $t = 1.5$.' }
  }
  if (system.includes('You check the mathematics')) {
    const object = {
      errors: provider === 'openai' && prompt.includes('no padding')
        ? [{ where: 'Section 1', quote: 'M(0) = 1', problem: 'Fine as stated; flagged only to exercise the report.', correction: 'None.', severity: 'minor' }]
        : [],
      claimsChecked: 12,
    }
    return { text: JSON.stringify(object), object }
  }
  if (system.includes('Plan the written lesson') || system.includes('Plan a written lesson')) {
    const deep = system.includes('Plan a written lesson')
    const sections = ['What an MGF is', 'Moments from derivatives', 'Sums of independent variables'].map((title, i) => ({
      title,
      goal: `Use the idea of ${title.toLowerCase()}.`,
      kind: i === 1 ? 'derivation' : 'concept',
      skillIds: ids.length ? [ids[Math.min(i, ids.length - 1)]] : [],
      pages: pages.length ? [pages[Math.min(i + 1, pages.length - 1)]] : [],
      minutes: 6,
      ...(deep ? { concepts: [title] } : {}),
    }))
    const object = deep
      ? {
          concepts: sections.map((s) => ({ name: s.title, dependsOn: [], keyResult: '$M_X(t) = E[e^{tX}]$', mistakes: ['Setting t = 0 too early.'] })),
          notation: [{ symbol: '$M_X(t)$', meaning: 'the moment generating function of X' }],
          sections,
        }
      : { sections }
    return { text: JSON.stringify(object), object }
  }
  if (system.includes('You are writing one section')) {
    const third = /^3\. .*<- write this one/m.test(prompt)
    const a = system.includes('usually 600 to 1600 words')
    const deep = system.includes('The goal is understanding')
    // Condition A's third section runs past its 5,000-token limit, to exercise a cut-off section.
    const words = a && third ? 20_000 : a ? 700 : deep ? 1300 : 1100
    return { text: SECTION_BODY(words, deep) }
  }
  if (system.includes('Quick Check')) {
    const excerpt = /\[page (\d+)\](?: key sentence: "([^"]+)")?\n {2}(.+)/.exec(prompt)
    const page = excerpt ? Number(excerpt[1]) : null
    const quote = excerpt ? (excerpt[2] ?? excerpt[3].split(/\s+/).slice(0, 8).join(' ')) : ''
    const markdown = system.includes('Markdown')
    const explanation = markdown
      ? 'Your answer evaluates $M$ at zero, which always gives $1$.\n\n1. Differentiate: $M\'(t) = \\frac{2}{(2-t)^2}$.\n2. Then set $t = 0$: $E[X] = \\frac{1}{2}$.\n\nTo check yourself: a mean found as $M(0)$ is always $1$, so it is never the answer.'
      : "Your answer is M(0), which is always 1. The mean is the derivative at zero: $M'(0) = 1/2$."
    const object = { explanation, page, quote, inMaterial: true }
    return { text: JSON.stringify(object), object }
  }
  if (system.includes('Answer in the requested format')) {
    const object = { answer: true }
    return { text: JSON.stringify(object), object }
  }
  return { text: 'OK' }
}

/** A fetch that answers like the Anthropic Messages API and the OpenAI Responses API, for dry runs. */
/** A canned answer for a request the teaching fakes don't know (the Ask Lyceo harness supplies its own). */
export type FakeAnswer = (system: string, prompt: string, structured: boolean, provider: string) => { text: string; object?: Json } | null

export function fakeProviders(custom?: FakeAnswer) {
  let overloadedOnce = false
  const calls = { anthropic: 0, openai: 0, models: 0 }
  const fetcher = async (input: unknown, init?: RequestInit): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input)
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if ((init?.method ?? 'GET') === 'GET' && /\/v1\/models\//.test(url)) {
      calls.models++
      const id = decodeURIComponent(url.split('/').pop()!)
      return json(200, url.includes('anthropic') ? { id, type: 'model', display_name: id } : { id, object: 'model', owned_by: 'openai' })
    }
    const body = JSON.parse(String(init?.body ?? '{}')) as Json
    if (url.includes('api.anthropic.com/v1/messages')) {
      calls.anthropic++
      const system = Array.isArray(body.system) ? (body.system as Json[]).map((s) => String(s.text ?? '')).join('\n') : String(body.system ?? '')
      const messages = (body.messages as Json[]) ?? []
      const prompt = allText('', messages)
      // The first section request ever is answered "overloaded", to exercise a retry.
      if (!overloadedOnce && system.includes('You are writing one section')) {
        overloadedOnce = true
        return json(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded (simulated)' } })
      }
      // Like the real 5.5 models: they think by default (adaptive), their thinking counts toward max_tokens, and they
      // reject sampling parameters. Sonnet and Opus 5.5 also reject forced tool use and disabled thinking; Haiku 5.5
      // accepts both.
      const thinks = /claude-(?:sonnet|opus|haiku)-5-5/.test(String(body.model))
      const strict = /claude-(?:sonnet|opus)-5-5/.test(String(body.model))
      const choice = (body.tool_choice as Json | undefined)?.type
      if (thinks && ['temperature', 'top_p', 'top_k'].some((k) => body[k] !== undefined))
        return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'temperature, top_p and top_k are not supported for this model.' } })
      if (strict && (choice === 'tool' || choice === 'any'))
        return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'tool_choice: type "tool" and "any" are not supported for this model.' } })
      if (strict && (body.thinking as Json | undefined)?.type === 'disabled')
        return json(400, { type: 'error', error: { type: 'invalid_request_error', message: '"thinking.type.disabled" is not supported for this model.' } })
      const tool = ((body.tools as Json[]) ?? []).find((t) => t.name === 'json')
      const structured = Boolean(tool) || Boolean((body.output_config as Json | undefined)?.format)
      const answer = custom?.(system, prompt, structured, 'anthropic') ?? answerFor(system, prompt, structured, 'anthropic')
      const max = Number(body.max_tokens)
      let text = answer.text
      const visible = Math.ceil(text.length / CHARS_PER_TOKEN)
      const thinking = thinks ? Math.min(max, Math.ceil(visible * 0.4) + 40) : 0
      let out = visible + thinking
      let stop = tool ? 'tool_use' : 'end_turn'
      if (out > max) {
        text = text.slice(0, Math.floor((max - thinking) * CHARS_PER_TOKEN))
        out = max
        stop = 'max_tokens'
      }
      const content = [
        ...(thinks ? [{ type: 'thinking', thinking: '', signature: 'fake-signature' }] : []),
        ...(tool && stop !== 'max_tokens' ? [{ type: 'tool_use', id: 'toolu_fake', name: 'json', input: answer.object ?? {} }] : [{ type: 'text', text }]),
      ]
      return json(200, {
        id: `msg_fake_${calls.anthropic}`,
        type: 'message',
        role: 'assistant',
        model: String(body.model),
        content,
        stop_reason: stop,
        stop_sequence: null,
        usage: {
          input_tokens: promptSize(system, messages),
          output_tokens: out,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
          service_tier: 'standard',
        },
      })
    }
    if (url.includes('api.openai.com/v1/responses')) {
      calls.openai++
      const items = (body.input as Json[]) ?? []
      const system = items.filter((m) => m.role === 'system' || m.role === 'developer').map((m) => allText('', [m])).join('\n')
      const messages = items.filter((m) => m.role === 'user')
      const prompt = allText('', messages)
      const structured = Boolean((body.text as Json | undefined)?.format)
      const answer = custom?.(system, prompt, structured, 'openai') ?? answerFor(system, prompt, structured, 'openai')
      const max = Number(body.max_output_tokens)
      const visible = Math.ceil(answer.text.length / CHARS_PER_TOKEN)
      // It reasons before it answers, about 30% on top of the answer, and the reasoning counts toward the limit.
      let reasoning = Math.ceil(visible * 0.3)
      let text = answer.text
      let out = visible + reasoning
      let incomplete: Json | null = null
      if (out > max) {
        reasoning = Math.min(reasoning, max)
        text = text.slice(0, Math.floor((max - reasoning) * CHARS_PER_TOKEN))
        out = max
        incomplete = { reason: 'max_output_tokens' }
      }
      const input = promptSize(system, messages)
      return json(200, {
        id: `resp_fake_${calls.openai}`,
        object: 'response',
        created_at: 1_764_000_000,
        status: incomplete ? 'incomplete' : 'completed',
        incomplete_details: incomplete,
        model: String(body.model),
        output: [
          { type: 'reasoning', id: `rs_fake_${calls.openai}`, summary: [] },
          {
            type: 'message',
            id: `msg_fake_${calls.openai}`,
            status: incomplete ? 'incomplete' : 'completed',
            role: 'assistant',
            content: [{ type: 'output_text', text, annotations: [] }],
          },
        ],
        usage: {
          input_tokens: input,
          input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
          output_tokens: out,
          output_tokens_details: { reasoning_tokens: reasoning },
          total_tokens: input + out,
        },
        service_tier: 'default',
      })
    }
    return json(404, { error: { message: `The fake providers don't serve ${url}` } })
  }
  return { fetch: fetcher as typeof fetch, calls }
}
