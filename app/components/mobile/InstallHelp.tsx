'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

type InstallState = { standalone: boolean; origin: string; secure: boolean; local: boolean }

export function InstallHelp() {
  const [state, setState] = useState<InstallState | null>(null)
  useEffect(() => {
    const display = window.matchMedia('(display-mode: standalone)')
    const read = () => setState({
      standalone: display.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
      origin: window.location.origin,
      secure: window.location.protocol === 'https:',
      local: ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname),
    })
    read()
    display.addEventListener('change', read)
    return () => display.removeEventListener('change', read)
  }, [])

  if (state?.standalone) return (
    <section className="mt-8 rounded-2xl border border-line bg-panel p-6" aria-label="Lyceo installed">
      <h2 className="text-2xl">You’re already in the app.</h2>
      <p className="mt-3 text-base text-ink-soft">Your Home Screen opens straight into Lyceo.</p>
      <Link href="/dashboard" className="btn btn-primary mt-5 min-h-12">Go to My Academy</Link>
    </section>
  )

  return (
    <section className="mt-8" aria-labelledby="install-steps">
      <h2 id="install-steps" className="text-2xl">On iPhone or iPad</h2>
      {state && (state.local || !state.secure) ? (
        <p className="mt-4 rounded-xl border border-stone bg-panel p-4 text-base text-ink-soft">
          {state.local ? 'This is a local preview on this device.' : 'This preview is not using a secure web address.'}{' '}
          Open Lyceo’s shared HTTPS link on your iPhone or iPad to install a version you can use away from your computer.
        </p>
      ) : state ? (
        <p className="mt-4 text-base text-ink-soft">
          Open <span className="break-all font-semibold text-forest">{state.origin}</span> in Safari on the device you want to use.
        </p>
      ) : null}
      <ol className="mt-5 space-y-3">
        {[
          ['Open Lyceo in Safari', 'Use the same web address as your laptop and sign in with your Lyceo account.'],
          ['Tap Share', 'Depending on your Safari layout, you may need to open the page menu first.'],
          ['Choose Add to Home Screen', 'On iPad, tap View More if you don’t see the option.'],
          ['Keep Open as Web App on, then tap Add', 'If this switch is not shown, simply tap Add. The Lyceo icon appears on this device.'],
        ].map(([title, description], index) => (
          <li className="flex gap-4 rounded-2xl border border-line bg-panel p-5" key={title}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest text-sm font-semibold text-ivory" aria-hidden="true">{index + 1}</span>
            <div className="min-w-0">
              <h3 className="font-sans text-base font-semibold leading-snug">{title}</h3>
              <p className="mt-2 text-base leading-relaxed text-ink-soft">{description}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-ink-soft">Add Lyceo separately on each device. Saved progress follows your account after you sign in.</p>
    </section>
  )
}
