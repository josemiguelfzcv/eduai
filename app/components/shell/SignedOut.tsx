'use client'

import { useState } from 'react'
import { signInWithGoogle, supabase } from '../../lib/supabase'

/**
 * Signing in again from a device whose session the server no longer accepts. The session it holds is dropped first,
 * on this device only, so signing in starts clean: while it is here the landing page offers My Academy on the
 * strength of it, and My Academy is refused again. Signing in comes back to My Academy, as it does from anywhere.
 */
export function useSignInAgain() {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const signIn = async () => {
    setBusy(true)
    setFailed(null)
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    const { error } = await signInWithGoogle()
    if (error) {
      setFailed(error.message)
      setBusy(false)
    }
  }
  return { busy, failed, signIn }
}

/**
 * The page a student gets anywhere inside Lyceo when the server refuses the session their device holds: nothing in
 * there can be loaded, so it says what happened once, in place of every page saying it in its own way, and offers the
 * one thing that helps. It stands outside the shell, whose own navigation would be refused too.
 */
export function SignedOut() {
  const { busy, failed, signIn } = useSignInAgain()
  return (
    <main className="grid min-h-screen place-items-center px-6 py-16">
      <div className="w-full max-w-[27rem] text-center">
        <p className="m-0 font-display text-[1.6rem] font-medium leading-none tracking-[-0.015em] text-forest">Lyceo</p>
        <div role="alert" className="mt-9">
          <h1 className="text-[2.1rem]">You’re signed out</h1>
          <p className="mx-auto mt-3 max-w-[23rem] text-ink-soft">
            Your session ended. Sign in again to go on: your courses and your place in them are kept.
          </p>
          <button type="button" onClick={signIn} disabled={busy} className="btn btn-primary mt-7">
            {busy && <span className="spinner" aria-hidden="true" />} Sign in again
          </button>
          {failed && <p className="mt-4 text-[0.92rem] text-terracotta">{failed}</p>}
        </div>
      </div>
    </main>
  )
}
