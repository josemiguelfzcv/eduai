'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { AppShell, useRequiredUser } from '../../../components/AppShell'
import { modes, problemText, studyCall, type Room } from '../../data'

export default function StudyRoomPage() {
  const user = useRequiredUser()
  const { room } = useParams<{ room: string }>()
  return user ? <StudyRoom key={room + user.id} id={room} /> : null
}

function StudyRoom({ id }: { id: string }) {
  const [room, setRoom] = useState<Room | null>(null)
  const [draft, setDraft] = useState('')
  const [issue, setIssue] = useState('')
  const [loadIssue, setLoadIssue] = useState('')
  const [busy, setBusy] = useState(false)
  const [showInvite, setShowInvite] = useState(false)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [revision, setRevision] = useState(0)
  const pending = useRef<{ key: string; text: string; pass: boolean; last: number } | null>(null)

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function read() {
      try {
        const data = await studyCall<Room | null>('read_study_room', { room: id })
        if (!active) return
        setRoom(data)
        setLoadIssue(data ? '' : 'This room is unavailable. Open your invitation to join.')
        if (!data || data.closed) return
      } catch (error) { if (active) setLoadIssue(problemText(error)) }
      if (active) timer = setTimeout(read, document.hidden ? 15000 : 3500)
    }
    void read()
    return () => { active = false; clearTimeout(timer) }
  }, [id, revision])

  async function submit(pass: boolean) {
    if (!room || busy || (!pass && !draft.trim())) return
    setBusy(true); setIssue('')
    const text = pass ? '' : draft.trim()
    const last = room.moves.at(-1)?.id ?? 0
    if (!pending.current || pending.current.text !== text || pending.current.pass !== pass) {
      pending.current = { key: crypto.randomUUID(), text, pass, last }
    }
    const attempt = pending.current
    try {
      await studyCall('write_study_move', { room: id, request_key: attempt.key, expected_last: attempt.last, writing: text, pass_turn: pass })
      if (!pass) setDraft('')
      pending.current = null
    } catch (error) {
      const message = problemText(error)
      if (message.includes('turn changed')) pending.current = null
      setIssue(message)
    } finally { setBusy(false); setRevision(n => n + 1) }
  }
  async function end() {
    setBusy(true); setIssue('')
    try { await studyCall('close_study_room', { room: id }); setRevision(n => n + 1); setConfirmEnd(false) }
    catch (error) { setIssue(problemText(error)) }
    finally { setBusy(false) }
  }
  const relay = room?.mode === 'relay'
  const myTurn = !!room && (!relay || room.nextSeat === room.mySeat)
  const nextName = room?.members.find(m => m.seat === room.nextSeat)?.name
  return <AppShell>
    <Link href="/group-study" className="text-sm underline">Group Study</Link>
    {loadIssue && <p role="alert" className="mt-3">{loadIssue} <button className="underline" onClick={() => setRevision(n => n + 1)}>Retry</button></p>}
    {!room ? !loadIssue && <p role="status" className="mt-4">Opening session…</p> : <>
      <p className="mt-5 text-sm text-ink-soft">{modes[room.mode].name}{room.closed ? ' · Ended' : ''}</p>
      <h1 className="mt-1 break-words font-display text-3xl">{room.prompt}</h1>
      <p className="mt-3 text-sm text-ink-soft">{room.members.map(m => m.name + (m.seat === room.mySeat ? ' (you)' : '')).join(' · ')}</p>
      {room.invitation && <div className="mt-3">
        <button className="btn btn-quiet" onClick={() => setShowInvite(v => !v)} aria-expanded={showInvite}>Invite classmates</button>
        {showInvite && <label className="mt-2 block">Share this invitation
          <input className="field mt-1 block w-full" readOnly onFocus={e => e.target.select()} value={window.location.origin + '/join-study/' + room.invitation} />
        </label>}
      </div>}
      {room.moves.length > 0 && <ol className="mt-6 divide-y divide-line" aria-label="Group contributions">
        {room.moves.map(move => <li key={move.id} className="py-3">
          <strong className="text-sm">{move.name}</strong>
          <p className="whitespace-pre-wrap break-words">{move.passed ? 'Passed the turn.' : move.body}</p>
        </li>)}
      </ol>}
      {!room.closed && <div className="mt-6">
        <p role="status" className="font-medium">{relay ? myTurn ? 'Your turn' : nextName + ' is writing the next step' : 'Add to the table'}</p>
        <form onSubmit={e => { e.preventDefault(); void submit(false) }}>
          <label className="mt-2 block">{relay ? 'Your next step' : 'Your contribution'}
            <textarea className="field mt-1 block w-full" rows={3} maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} disabled={busy} />
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" disabled={!myTurn || !draft.trim() || busy}>{relay ? 'Submit step' : 'Share'}</button>
            {relay && (myTurn || room.host) && <button type="button" className="btn btn-quiet" onClick={() => void submit(true)} disabled={busy}>Pass turn</button>}
          </div>
        </form>
        {room.host && <div className="mt-6">
          {confirmEnd ? <><span>End writing for everyone? </span><button className="btn btn-quiet" onClick={end} disabled={busy}>End session</button>
              <button className="ml-3 underline" onClick={() => setConfirmEnd(false)}>Cancel</button></> :
            <button className="text-sm underline" onClick={() => setConfirmEnd(true)}>End session</button>}
        </div>}
      </div>}
      {issue && <p role="alert" className="mt-3">{issue}</p>}
    </>}
  </AppShell>
}
