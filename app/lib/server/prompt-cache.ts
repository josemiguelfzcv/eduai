import 'server-only'

// How the calls that plan and write a lesson use the provider's prompt cache (OpenAI, GPT-5.6 and later).
//
// Left to itself the provider caches every request up to its end: the whole input is written to the cache, billed
// at 1.25 times the input price, and a later request reads it only if it begins with that same input. A lesson's
// requests never do (each section's request differs from its first lines), so every call pays for a write that
// nothing can read. Measured on a lesson of eight sections: 36,670 tokens written, none read.
//
//   LYCEO_LESSON_CACHE unset, or "none"       nothing is cached: the same requests, with their input billed at the
//                                              plain rate
//   LYCEO_LESSON_CACHE=implicit                historical behavior: the provider caches each request on its own
//   LYCEO_LESSON_CACHE=instructions            experimental: the instructions every section shares are sent as one
//                                              unchanging message, written once and read by the calls that follow
//                                              (prompts-v2.ts: the "stable" layout); nothing else is cached
//
// It applies to the plan and the sections of a lesson, and to nothing else: Ask Lyceo, feedback and skill maps are
// called as they always were. Whatever the setting, what a request asks of the model is the same; only "instructions"
// moves text between its two messages.

export type LessonCache = 'implicit' | 'none' | 'instructions'

export function lessonCache(env: Record<string, string | undefined> = process.env): LessonCache {
  const raw = (env.LYCEO_LESSON_CACHE ?? '').trim().toLowerCase()
  return raw === 'implicit' || raw === 'instructions' ? raw : 'none'
}

type Options = Record<string, Record<string, string | boolean | { mode: 'explicit' }>>

/**
 * A call's provider options with the cache setting applied. Anything but "implicit" turns the provider's own
 * caching off (explicit mode: only a message marked with a breakpoint is cached, and without one nothing is).
 * Options for another provider, or none, come back as they are.
 */
export function withLessonCache(options: Options | undefined, cache: LessonCache): Options | undefined {
  if (cache === 'implicit' || !options?.openai) return options
  return { ...options, openai: { ...options.openai, promptCacheOptions: { mode: 'explicit' } } }
}

/** The mark that ends what is cached, on the message that carries the shared instructions. */
export const CACHE_BREAKPOINT = { openai: { promptCacheBreakpoint: { mode: 'explicit' } } } as const
