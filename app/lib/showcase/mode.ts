// The showcase: Lyceo's own pages, shown with a simulated student (Maya Rivera) in place of an account. This file is
// the switch, and all of it that every visitor's browser loads: the student herself and everything she has is in
// server.ts, fetched only once the showcase is on.
//
// The switch is the tab's own: it is set by opening /demo/maya, lasts until the tab is closed or the demo is left,
// and touches nothing of a real session, which is neither read nor signed out. While it is on, no request of the
// application's reaches Lyceo's API: each is answered in the browser.

/**
 * Whether this build offers the showcase at all: on a developer's machine, and never in a production build, where
 * /demo/maya answers 404 and the switch is ignored. Offering it on the public site is a decision of its own: it
 * would take a setting the browser can read, and Lyceo exposes only two of those (tests/security.test.ts).
 */
export const SHOWCASE_OFFERED = process.env.NODE_ENV !== 'production'

const SWITCH = 'lyceo.showcase'

/** Every key the showcase itself keeps in a browser starts with this. */
export const SHOWCASE_PREFIX = 'lyceo.student-showcase.'

/** The simulated student. Her address is under .invalid, a name no mail is ever delivered to. */
export const SHOWCASE_USER = { id: 'synthetic-maya-rivera', email: 'maya.rivera@example.invalid', user_metadata: { full_name: 'Maya Rivera' } }

/** Whether this tab is showing the showcase. Never on a server, and never where the build does not offer it. */
export function showcaseOn(): boolean {
  if (!SHOWCASE_OFFERED || typeof window === 'undefined') return false
  try {
    return window.sessionStorage.getItem(SWITCH) === 'maya'
  } catch {
    return false
  }
}

/** Turns the showcase on for this tab. The page has to be loaded again for it to take hold. */
export function enterShowcase(): boolean {
  if (!SHOWCASE_OFFERED) return false
  try {
    window.sessionStorage.setItem(SWITCH, 'maya')
    return true
  } catch {
    return false
  }
}

/** Turns it off. What the visitor did in the demo stays until they reset it or close the tab. */
export function leaveShowcase() {
  try {
    window.sessionStorage.removeItem(SWITCH)
  } catch {}
}
