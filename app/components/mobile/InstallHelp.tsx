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
      <h2 className="text-2xl">Lyceo is open as a web app.</h2>
      <p className="mt-3 text-base text-ink-soft">Open it from the Lyceo icon on your Home Screen to return to your academy.</p>
      <Link href="/dashboard" className="btn btn-primary mt-5 min-h-12">Go to My Academy</Link>
    </section>
  )

  return (
    <section className="mt-8" aria-labelledby="install-steps">
      <h2 id="install-steps" className="text-2xl">Add Lyceo on iPhone or iPad</h2>
      <p className="mt-3 text-base leading-relaxed text-ink-soft">You’re viewing the website. Opening a link does not install it; complete these steps once on this device.</p>
      {state && (state.local || !state.secure) ? (
        <p className="mt-4 rounded-xl border border-stone bg-panel p-4 text-base text-ink-soft">
          {state.local ? 'This is a local preview on this device.' : 'This preview is not using a secure web address.'}{' '}
          Open Lyceo’s shared HTTPS link on your iPhone or iPad to install a version you can use away from your computer.
        </p>
      ) : state ? (
        <p className="mt-4 text-base text-ink-soft">
          Open <a className="break-all font-semibold text-forest underline underline-offset-4" href="/dashboard">{state.origin}/dashboard</a> in Safari on the device you want to use.
        </p>
      ) : null}
      <ol className="mt-5 space-y-3">
        {[
          ['Open your academy in Safari', 'Use the Open Lyceo button above. If you see the sign-in screen, you can add Lyceo before signing in.'],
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
      <p className="mt-4 text-sm leading-relaxed text-ink-soft">After adding it, leave Safari and tap the Lyceo icon on your Home Screen. Sign in there if asked; your saved progress follows your account. Add Lyceo separately on each device.</p>
    </section>
  )
}
