import 'server-only'

/**
 * LYCEO_FIGURES: whether Lyceo may plan interactive figures into new lessons and write them (Visual Intelligence).
 * Off unless it says "on" (or "1" or "true"), and it only has an effect under LYCEO_AI_ROUTING=v2: lesson v1 has no
 * plan to hold a figure. Off, a lesson is planned and written with exactly the requests it had before figures
 * reached the prompts. It decides what a model is asked for, never what the page shows: a figure already written
 * into a lesson is drawn either way, and a lesson planned without figures stays without them when it is turned on.
 */
export function figuresEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return ['on', '1', 'true'].includes((env.LYCEO_FIGURES ?? '').trim().toLowerCase())
}
