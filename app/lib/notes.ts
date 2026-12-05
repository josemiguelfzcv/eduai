// Note taking: what a note is, and what a page of handwriting is made of. Nothing here touches the page, a browser's
// storage or the database, so the device that writes, the server that keeps and the tests all read a note the same
// way.
//
// A note is a file: a topic, the date of the class, and where it belongs (a course, and inside it either a lecture
// it goes with, or the list of lectures itself, where it stands as "a lecture from my notes"). Its handwriting is
// kept apart from the file, as a list of entries that only ever grows: a stroke of ink, the erasing of one stroke,
// or a new page. Moving a note changes its file and never its entries, so its strokes and its pages go with it.

/** A note's file. Ids are chosen by the device (a UUID), so a note can be started before the server answers. */
export type Note = {
  id: string
  /** Counts the saves of the file: a device that saves over a newer version is told so. */
  version: number
  topic: string
  /** The day of the class, YYYY-MM-DD. */
  class_date: string
  course_id: number | null
  /** The uploaded lecture it goes with, if any. */
  material_id: number | null
  /** The earlier kind of lesson it goes with, if any. Never both. */
  lesson_id: number | null
  /** It stands in the course's list of lectures as a lecture of its own. */
  as_lecture: boolean
}

/** What a device sends to file a note: everything but the version the server gives it. */
export type NoteDetails = Omit<Note, 'version'> & { version?: number }

/** The page a note is written on, in its own units: every stroke is kept in these, whatever the screen. */
export const PAGE = { width: 1000, height: 1250 }

export const INKS = { forest: '#174d37', graphite: '#32383b', blue: '#365b9c' }
export type Ink = keyof typeof INKS

/** A point of a stroke: across and down in the page's units, and how hard the pen pressed (0 to 100). */
export type InkPoint = [x: number, y: number, pressure: number]

/** The longest stroke kept in one entry: a longer one goes on in the next. */
export const MAX_POINTS = 4096
export const LAST_PAGE = 9999

export type InkMark =
  | { kind: 'ink'; ink: Ink; points: InkPoint[] }
  /** The stroke of that id is no longer shown. */
  | { kind: 'erase'; target: string }
  /** The note has this page, even with nothing written on it yet. */
  | { kind: 'page' }

/** One entry of a note's handwriting. Its id is chosen by the device, so sending it twice keeps it once. */
export type InkEntry = { id: string; page: number; /** When it was written, in milliseconds. */ time: number; mark: InkMark }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const wholeIn = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
const idOrNone = (value: unknown) => value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0)

export const isNoteId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)
export const isPage = (value: unknown): value is number => wholeIn(value, 1, LAST_PAGE)

/** A real calendar day, written YYYY-MM-DD. */
export function isClassDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(value)) return false
  const time = Date.parse(value)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
}

/**
 * Whether what arrived is a note's file as it may be kept. The rules of where a note can belong are here: a note
 * goes with at most one lecture; one that stands as a lecture of its own goes with none; and a note with no course
 * is unfiled, so it goes with no lecture and stands in no list.
 */
export function isNoteDetails(value: unknown): value is NoteDetails {
  if (!value || typeof value !== 'object') return false
  const n = value as Record<string, unknown>
  const linked = !!n.material_id || !!n.lesson_id
  return (
    typeof n.topic === 'string' &&
    n.topic.length <= 160 &&
    isClassDate(n.class_date) &&
    typeof n.as_lecture === 'boolean' &&
    [n.course_id, n.material_id, n.lesson_id].every(idOrNone) &&
    !(n.material_id && n.lesson_id) &&
    !(n.as_lecture && linked) &&
    (!!n.course_id || (!n.as_lecture && !linked))
  )
}

/** Whether what arrived is an entry of handwriting as it may be kept: nothing in it is trusted before this says so. */
export function isInkEntry(value: unknown): value is InkEntry {
  if (!value || typeof value !== 'object') return false
  const e = value as Record<string, unknown>
  if (!isNoteId(e.id) || !isPage(e.page) || !wholeIn(e.time, 0, 864e13) || !e.mark || typeof e.mark !== 'object') return false
  const mark = e.mark as Record<string, unknown>
  switch (mark.kind) {
    case 'page':
      return true
    case 'erase':
      return isNoteId(mark.target)
    case 'ink':
      return (
        typeof mark.ink === 'string' &&
        Object.prototype.hasOwnProperty.call(INKS, mark.ink) &&
        Array.isArray(mark.points) &&
        mark.points.length > 0 &&
        mark.points.length <= MAX_POINTS &&
        mark.points.every((p) => Array.isArray(p) && p.length === 3 && wholeIn(p[0], 0, PAGE.width) && wholeIn(p[1], 0, PAGE.height) && wholeIn(p[2], 0, 100))
      )
    default:
      return false
  }
}

/** An entry with only what an entry has: what is kept is never what arrived, field for field. */
export function cleanInkEntry(e: InkEntry): InkEntry {
  const mark: InkMark =
    e.mark.kind === 'ink' ? { kind: 'ink', ink: e.mark.ink, points: e.mark.points.map(([x, y, p]) => [x, y, p]) } : e.mark.kind === 'erase' ? { kind: 'erase', target: e.mark.target } : { kind: 'page' }
  return { id: e.id.toLowerCase(), page: e.page, time: e.time, mark }
}

export type InkStroke = InkEntry & { mark: Extract<InkMark, { kind: 'ink' }> }

/** The strokes a page shows: its ink, less what was erased, in the order it was written. */
export function visibleInk(entries: InkEntry[], page: number): InkStroke[] {
  const onPage = entries.filter((e) => e.page === page)
  const erased = new Set(onPage.flatMap((e) => (e.mark.kind === 'erase' ? [e.mark.target] : [])))
  return onPage.filter((e): e is InkStroke => e.mark.kind === 'ink' && !erased.has(e.id)).sort((a, b) => a.time - b.time || a.id.localeCompare(b.id))
}

/** The last page a note has: the furthest one anything was ever put on. */
export const lastPageOf = (entries: { page: number }[]) => entries.reduce((last, e) => Math.max(last, e.page), 1)

export const noteTitle = (note: { topic: string }) => note.topic.trim() || 'Untitled note'

/** The lecture a note goes with, as the page's address names it: "m-12" for an uploaded lecture, "l-7" for a lesson. */
export const noteLink = (note: { material_id: number | null; lesson_id: number | null }) => (note.material_id ? `m-${note.material_id}` : note.lesson_id ? `l-${note.lesson_id}` : '')

/** A new id for a note or an entry. */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

/** Today where the student is, YYYY-MM-DD. */
export function todayLocal(now = new Date()): string {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
}
