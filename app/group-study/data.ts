import { postJSON } from '../lib/supabase'

export type Mode = 'table' | 'relay'
export const modes = {
  table: { name: 'Open Table', description: 'Choose a topic. Everyone can add a question, an idea or a worked example.' },
  relay: { name: 'Problem Relay', description: 'Solve one problem together. Each person writes the next step and passes it on.' },
} as const
export type RoomSummary = { id: string; prompt: string; mode: Mode; closed: boolean }
export type Room = RoomSummary & {
  host: boolean; invitation: string | null; mySeat: number; nextSeat: number
  members: { seat: number; name: string }[]
  moves: { id: number; name: string; body: string; passed: boolean }[]
}
export async function studyCall<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  return postJSON<T>('/api/group-study', { ...args, operation: name })
}
export function problemText(error: unknown) {
  return error instanceof Error ? error.message : 'The session could not be updated. Please try again.'
}
