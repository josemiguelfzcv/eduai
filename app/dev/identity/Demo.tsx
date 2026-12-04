'use client'

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { IdentityProvider } from '../../components/identity/IdentityProvider'
import { IdentityShellArt } from '../../components/identity/IdentityShell'
import { LaurelMark } from '../../components/learn/LaurelMark'
import { StaticAcademy } from '../../components/shell/academy'
import { AcademyShell, SIDEBAR_OPEN, SIDEBAR_RAIL } from '../../components/shell/Shell'
import { SidebarPlaces, type Place } from '../../components/shell/Sidebar'
import { usePreference } from '../../components/shell/store'
import type { AcademyCourse } from '../../lib/academy'
import { DEMO_ACTIVITY, DEMO_FORMING, DEMO_IDENTITY } from '../../lib/learning-identity/demo/fixture'

// The demonstration's own wiring: the app's shell around a made-up academy, the made-up student, and which state of
// the section is being looked at. Everything the student "has" comes from lib/learning-identity/demo/fixture.ts.
//
// What it keeps: only whether the made-up student has seen their reveal, so that a reload does not undo it. It is
// kept for the tab, under a name of its own (DEMO_KEY), and Reset clears it. No account, no request, no database.

export type DemoState = 'forming' | 'ready' | 'revealed'
const STATES: { id: DemoState; label: string }[] = [
  { id: 'forming', label: 'Forming: no result yet' },
  { id: 'ready', label: 'Ready: waiting for the reveal' },
  { id: 'revealed', label: 'Revealed: the profile' },
]
const isState = (v: unknown): v is DemoState => STATES.some((s) => s.id === v)

/** Where the demonstration remembers its state: this tab only, and nothing but this. */
export const DEMO_KEY = 'lyceo:demo:learning-identity:v1'

type Store = { state: DemoState; /** Goes up when the state is set by hand, so the section starts again from it. */ epoch: number; calm: boolean; strip: boolean }
let store: Store | null = null
const listeners = new Set<() => void>()

function remembered(): DemoState | null {
  try {
    const v = window.sessionStorage.getItem(DEMO_KEY)
    return isState(v) ? v : null
  } catch {
    return null
  }
}
function remember(state: DemoState | null) {
  try {
    if (state) window.sessionStorage.setItem(DEMO_KEY, state)
    else window.sessionStorage.removeItem(DEMO_KEY)
  } catch {
    // Storage can be refused; the demonstration then lasts as long as the page does.
  }
}

/** Read once, when the demonstration is first drawn: the address can ask for a state, for calm motion, for no strip. */
function current(): Store {
  if (store) return store
  const asked = new URLSearchParams(window.location.search)
  const state = asked.get('state')
  if (isState(state)) remember(state)
  store = { state: isState(state) ? state : (remembered() ?? 'ready'), epoch: 0, calm: asked.has('calm'), strip: !asked.has('clean') }
  return store
}
function change(next: Partial<Store>) {
  store = { ...current(), ...next }
  listeners.forEach((notify) => notify())
}
const subscribe = (notify: () => void) => {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}

const COURSES: AcademyCourse[] = DEMO_ACTIVITY.courses.map((c, i) => ({ id: 990001 + i, name: c.name, code: c.code, term: 'Fall 2026', createdAt: '2026-09-08T12:00:00Z' }))
const NO_DETAILS = {}

export function IdentityDemo({ base, children }: { base: string; children: React.ReactNode }) {
  // Nothing of the section is drawn until the browser has said which state it is in: the server can't know.
  const demo = useSyncExternalStore(subscribe, current, () => null)
  const [sidebar] = usePreference('lyceo.nav.sidebar', 'open', ['open', 'rail'] as const)
  const places = useMemo<Place[]>(() => [{ href: base, label: 'Learning Identity', icon: LaurelMark, match: (path) => path === base || path.startsWith(`${base}/`) }], [base])
  const onRevealed = useCallback(() => {
    remember('revealed')
    change({ state: 'revealed' })
  }, [])
  const set = (state: DemoState) => {
    remember(state)
    change({ state, epoch: current().epoch + 1 })
  }
  return (
    <StaticAcademy courses={COURSES} details={NO_DETAILS}>
      <SidebarPlaces value={places}>
        <IdentityShellArt>
          <AcademyShell>
            {demo && (
              <IdentityProvider key={demo.epoch} data={demo.state === 'forming' ? DEMO_FORMING : DEMO_IDENTITY} base={base} revealed={demo.state === 'revealed'} onRevealed={onRevealed} calm={demo.calm}>
                {/* The strip floats over the foot of the page: leave room to scroll the last line clear of it. */}
                <div className="contents" style={demo.strip ? ({ '--li-foot-room': '58px' } as React.CSSProperties) : undefined}>
                  {children}
                </div>
              </IdentityProvider>
            )}
          </AcademyShell>
        </IdentityShellArt>
        {demo?.strip && (
          <div
            data-dev-strip
            className="fixed bottom-3 z-40 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-full border border-[#d8cbb2] bg-[#fffcf6]/95 py-1.5 pl-1.5 pr-3 text-[0.8rem] text-[#33382f] shadow-[0_8px_24px_-12px_rgba(40,30,10,0.5)] backdrop-blur-sm"
            style={{ left: (sidebar === 'open' ? SIDEBAR_OPEN : SIDEBAR_RAIL) + 16 }}
          >
            <span className="rounded-full bg-[#7a2e16] px-2.5 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[#fff3e6]">Demonstration · synthetic student</span>
            <label className="flex items-center gap-1.5">
              State
              <select value={demo.state} onChange={(e) => isState(e.target.value) && set(e.target.value)} className="rounded-md border border-[#d8cbb2] bg-white px-1.5 py-0.5 text-[0.8rem]">
                {STATES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={demo.calm} onChange={(e) => change({ calm: e.target.checked })} />
              Reduced motion
            </label>
            <button
              type="button"
              className="underline underline-offset-2"
              onClick={() => {
                remember(null)
                change({ state: 'ready', epoch: current().epoch + 1, calm: false })
              }}
            >
              Reset
            </button>
            <button type="button" className="underline underline-offset-2" onClick={() => change({ strip: false })}>
              Hide
            </button>
          </div>
        )}
      </SidebarPlaces>
    </StaticAcademy>
  )
}
