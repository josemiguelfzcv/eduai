'use client'

import { useEffect, useState } from 'react'
import { signInWithGoogle, supabase } from '../../lib/supabase'
import { GoogleMark } from '../SignInButton'

/** A student entrance on a fresh device; the existing OAuth flow returns to My Academy. */
export function StudentSignIn() {
  const [checking, setChecking] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let entered = false
    const enter = () => {
      if (!active || entered) return
      entered = true
      window.location.replace('/dashboard')
    }
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) enter()
    })
    const checkSession = () => {
      supabase.auth.getSession().then(({ data, error: sessionError }) => {
        if (!active || entered) return
        if (data.session) enter()
        else {
          setChecking(false)
          if (sessionError) setError('We could not restore your session. Sign in to continue.')
        }
      }).catch(() => {
        if (!active || entered) return
        setChecking(false)
        setError('We could not check your session. Check your connection, then try signing in.')
      })
    }
    // Safari can restore this exact page after the student backs out of Google.
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      entered = false
      setBusy(false)
      setChecking(true)
      setError(null)
      checkSession()
    }
    window.addEventListener('pageshow', restored)
    checkSession()
    return () => {
      active = false
      window.removeEventListener('pageshow', restored)
      listener.subscription.unsubscribe()
    }
  }, [])

  const signIn = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await signInWithGoogle()
      if (result.error) throw result.error
    } catch {
      setBusy(false)
      setError('Sign-in could not start. Check your connection and try again.')
    }
  }

  return (
    <div className="mt-8">
      <button type="button" disabled={checking || busy} onClick={signIn} className="btn flex min-h-14 w-full justify-center gap-3 rounded-xl border border-line bg-panel px-5 py-3 text-base font-semibold text-ink shadow-sm">
        {checking || busy ? <span className="spinner" aria-hidden="true" /> : <GoogleMark />}
        {checking ? 'Opening your academy…' : busy ? 'Opening Google…' : 'Continue with Google'}
      </button>
      {error && <p role="alert" className="mt-4 text-base leading-relaxed text-terracotta">{error}</p>}
    </div>
  )
}
