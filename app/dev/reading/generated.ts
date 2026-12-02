import type { GalleryLesson } from './lessons'

// A lesson written by a run of the figures evaluation (bench/figures), opened in the preview from the file the run
// wrote. The file is read in the browser and goes nowhere; nothing of it is kept, so a reload shows the hand-written
// lessons again. What it holds is a model's text: it is drawn like any lesson's, which means escaped, with its
// figures read and checked by lib/figures before anything of them is drawn.

export const GENERATED_ID = 'generated'
const MAX_FILE_CHARS = 2_000_000
const MAX_SECTIONS = 20
const MAX_SECTION_CHARS = 60_000

const line = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** The lesson a file holds, or why it isn't one. Never throws, whatever the file is. */
export function readGeneratedLesson(text: string): { ok: true; lesson: GalleryLesson } | { ok: false; message: string } {
  if (text.length > MAX_FILE_CHARS) return { ok: false, message: 'That file is too large to be a lesson.' }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, message: 'That file isn’t JSON. Choose a lessons/<lecture>.json file written by the figures evaluation.' }
  }
  const file = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null
  if (!file || file.lyceoGeneratedLesson !== 1 || !Array.isArray(file.sections))
    return { ok: false, message: 'That file isn’t a lesson written by the figures evaluation (lessons/<lecture>.json).' }
  const sections = file.sections
    .slice(0, MAX_SECTIONS)
    .map((raw, i) => {
      const s = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
      return { id: `g${i + 1}`, title: line(s.title, 160) || `Section ${i + 1}`, text: typeof s.text === 'string' ? s.text.slice(0, MAX_SECTION_CHARS) : '' }
    })
    .filter((s) => s.text.trim())
  if (!sections.length) return { ok: false, message: 'That lesson has no written sections.' }
  const title = line(file.title, 200) || 'A generated lesson'
  return {
    ok: true,
    lesson: {
      id: GENERATED_ID,
      // The tab's name; the lesson's own title is at the top of the page.
      subject: 'Generated',
      course: line(file.course, 80) || 'Figures evaluation',
      number: 1,
      total: 1,
      title,
      sections,
      asked: [],
    },
  }
}
