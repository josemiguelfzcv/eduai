'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { modes, problemText, studyCall, type Mode, type RoomSummary } from '../../group-study/data'

export function StudyLobby() {
  const router = useRouter()
  const [rooms, setRooms] = useState<RoomSummary[]>([])
  const [mode, setMode] = useState<Mode | null>(null)
  const [topic, setTopic] = useState('')
  const [alias, setAlias] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [load, setLoad] = useState(0)
  const request = useRef<{ id: string; mode: Mode; topic: string; alias: string } | null>(null)
  useEffect(() => {
    let active = true
    studyCall<RoomSummary[]>('my_study_rooms').then(rows => { if (active) setRooms(rows) })
      .catch(e => { if (active) setError(problemText(e)) })
    return () => { active = false }
  }, [load])
  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !mode) return
    const prompt = topic.trim()
    const name = alias.trim()
    if (!prompt || !name) return
    if (!request.current || request.current.mode !== mode || request.current.topic !== prompt || request.current.alias !== name) {
      request.current = { id: crypto.randomUUID(), mode, topic: prompt, alias: name }
    }
    setBusy(true); setError('')
    try {
      const id = await studyCall<string>('open_study_room', { room: request.current.id, study_mode: mode, topic: prompt, alias: name })
      router.push('/group-study/rooms/' + id)
    } catch (e) { setError(problemText(e)); setBusy(false) }
  }
  return <section>
    <h1 className="font-display text-4xl">Group Study</h1>
    {mode ? <form className="panel mt-6 grid max-w-xl gap-4 p-6" onSubmit={create}>
      <h2 className="font-display text-2xl">{modes[mode].name}</h2>
      <label>Your name at the table<input className="field mt-1 block w-full" required maxLength={60} value={alias} onChange={e => setAlias(e.target.value)} /></label>
      <label>{mode === 'relay' ? 'Problem for the group' : 'What are you studying?'}<textarea className="field mt-1 block w-full" required maxLength={800} value={topic} onChange={e => setTopic(e.target.value)} /></label>
      <div className="flex gap-3"><button className="btn btn-primary" disabled={busy || !topic.trim() || !alias.trim()}>Create session</button>
      <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => { setMode(null); request.current = null }}>Back</button></div>
    </form> : <div className="mt-6 grid gap-4 sm:grid-cols-2">
      {(Object.keys(modes) as Mode[]).map(key => <button type="button" key={key} className="panel p-6 text-left hover:border-gold" onClick={() => setMode(key)}>
        <span className="block font-display text-2xl">{modes[key].name}</span><span className="mt-2 block text-ink-soft">{modes[key].description}</span>
      </button>)}
    </div>}
    {error && <p role="alert" className="mt-4">{error} <button className="underline" onClick={() => {setError('');setLoad(n => n + 1)}}>Reload sessions</button></p>}
    {rooms.length > 0 && <section className="mt-8"><h2 className="font-display text-2xl">Your sessions</h2>
      <ul className="mt-3 divide-y divide-line">{rooms.map(r => <li key={r.id}><Link className="block py-3" href={'/group-study/rooms/' + r.id}>
        <strong>{r.prompt}</strong><span className="block text-sm text-ink-soft">{modes[r.mode].name}{r.closed ? ' · Ended' : ''}</span>
      </Link></li>)}</ul></section>}
    <Link className="mt-6 inline-block underline" href="/group-study/practice">Try a practice round with simulated partners</Link>
  </section>
}
