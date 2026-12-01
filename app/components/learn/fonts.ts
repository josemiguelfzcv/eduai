// The faces a lesson is set in that the rest of the app doesn't use: the ones KaTeX draws formulas with, and the
// italic of the text face. A browser fetches a face when it first lays out text that needs it, so a lesson used to
// be laid out once without them and again when they arrived: a formula changed width, two formulas side by side went
// to two lines, and the page under them moved. Asked for while the lecture itself is being fetched, they are there
// when the lesson is first drawn.

/** [the face, as a CSS font shorthand; a character it must cover (a face is fetched only for text it covers)]. */
const FACES: [font: string, sample: string][] = [
  ['1em KaTeX_Main', 'a'],
  ['italic 1em KaTeX_Main', 'a'],
  ['bold 1em KaTeX_Main', 'a'],
  ['italic 1em KaTeX_Math', 'a'],
  ['1em KaTeX_Size1', '('],
  ['1em KaTeX_Size2', '('],
  ['1em KaTeX_Size3', '('],
  ['1em KaTeX_Size4', '('],
  ['1em KaTeX_AMS', 'R'],
  ['italic 1em "Inter Variable"', 'a'],
]

let asked = false

/** Asks the browser for a lesson's faces. Once is enough; a face that can't be fetched is drawn as it always was. */
export function warmLessonFonts() {
  if (asked || typeof document === 'undefined' || !document.fonts?.load) return
  asked = true
  for (const [font, sample] of FACES) document.fonts.load(font, sample).catch(() => {})
}
