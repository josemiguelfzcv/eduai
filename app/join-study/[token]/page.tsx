'use client'

import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { problemText, studyCall } from '../../group-study/data'

export default function JoinStudyPage() {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const [account, setAccount] = useState<string | null | undefined>(undefined)
  const [alias, setAlias] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setAccount(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  async function join(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      if (!account) {
        const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + '/join-study/' + encodeURIComponent(token) } })
        if (error) throw error
      } else {
        const room = await studyCall<string>('join_study_room', { token, alias })
        router.replace('/group-study/rooms/' + room)
      }
    } catch (e) { setError(problemText(e)); setBusy(false) }
  }
  return <main className="mx-auto max-w-lg px-6 py-20">
    <h1 className="font-display text-4xl">Join a study session</h1>
    <form className="mt-6 grid gap-4" onSubmit={join}>
      {account && <label>Name visible to the group<input required maxLength={60} value={alias} onChange={e => setAlias(e.target.value)} className="field mt-1 block w-full" /></label>}
      {account === undefined ? <p role="status">Opening invitation…</p> :
       <button disabled={busy || (!!account && !alias.trim())} className="btn btn-primary">{account ? 'Join session' : 'Sign in with Google'}</button>}
      {error && <p role="alert">{error}</p>}
    </form>
  </main>
}
