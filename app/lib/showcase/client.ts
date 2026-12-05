// The showcase in the browser: what stands in for Supabase and for Lyceo's API while it is on. Small on purpose:
// the student and her courses (server.ts) are fetched the first time something asks for them.
import type { SupabaseClient } from '@supabase/supabase-js'
import { todayLocal } from '../notes'
import { leaveShowcase, SHOWCASE_USER } from './mode'
import type { Showcase, Store } from './server'

let showcase: Promise<Showcase> | null = null

const store = (of: () => Storage): Store => ({
  getItem: (key) => of().getItem(key),
  setItem: (key, value) => of().setItem(key, value),
  removeItem: (key) => of().removeItem(key),
  keys: () => Object.keys(of()),
})

/** The showcase of this tab, built once: for today, with what the visitor already did in it. */
export function openShowcase(): Promise<Showcase> {
  showcase ??= import('./server').then(({ createShowcase }) =>
    createShowcase(
      todayLocal(),
      store(() => window.sessionStorage),
      store(() => window.localStorage),
    ),
  )
  return showcase
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** What Lyceo's API would answer, answered here. A refusal is an answer too: the same JSON and status a route gives. */
export async function showcaseFetch(url: string, init?: { method?: string; body?: unknown }): Promise<Response> {
  try {
    const body = typeof init?.body === 'string' && init.body ? (JSON.parse(init.body) as unknown) : undefined
    return json((await openShowcase()).answer(init?.method ?? 'GET', url, body))
  } catch (err) {
    const status = typeof (err as { status?: unknown }).status === 'number' ? (err as { status: number }).status : 400
    return json({ error: err instanceof Error ? err.message : 'This is outside the demonstration.' }, status)
  }
}

const session = { user: SHOWCASE_USER, access_token: '' }

/**
 * The part of Supabase's client the application's pages use, for the simulated student: a session that is always
 * hers, and her profile's two answers. Nothing here speaks to Supabase.
 */
export const showcaseClient = {
  auth: {
    getSession: async () => ({ data: { session }, error: null }),
    getUser: async () => ({ data: { user: SHOWCASE_USER }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    // Signing out of the demo is leaving it. A real session in this browser is not touched.
    signOut: async () => {
      leaveShowcase()
      return { error: null }
    },
    signInWithOAuth: async () => ({ data: { provider: 'google', url: null }, error: null }),
  },
  from: () => ({
    upsert: async (row: { career?: string | null; learning_style?: string | null }) => {
      ;(await openShowcase()).saveProfile(row)
      return { error: null }
    },
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: (await openShowcase()).profile(), error: null }) }) }),
  }),
} as unknown as SupabaseClient
