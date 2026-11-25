import { createIsomorphicCanvasFactory, getDocumentProxy, getResolvedPDFJS, renderPageAsImage } from 'unpdf'
import { readPdfPages } from '../../app/lib/server/material-map'
import { splitPages, type PageText } from '../../app/lib/skill-map'

// Reading a lecture PDF for the benchmark. Conditions A to C read it exactly as Lyceo does today (the app's own
// readPdfPages: the text layer, page by page). Condition D also finds the pages whose meaning the text layer loses
// (equations, tables, figures, scans) and renders them as images for a model to transcribe.

/** The pages as Lyceo stores them: the app's reader, then the app's page split. */
export async function lyceoPages(bytes: Uint8Array): Promise<PageText[]> {
  const read = await readPdfPages(bytes.slice())
  return splitPages(read.text, read.pages)
}

export type RiskReason = 'no-text' | 'image' | 'drawing' | 'math' | 'table'
export type PageRisk = { n: number; reasons: RiskReason[] }

// Text-layer signs that a page held math the text can't carry: stacked fractions and big operators come out as
// lines of one or two characters (the sum sign as "X", the integral as "Z"), and math symbols survive only as loose
// characters.
const MATH_SYMBOLS = /[∑∫∏√∞≤≥≠≈≡±∓∂∇∈∉⊂⊆∪∩→←⇒⇔αβγδεθλμνπρσφχψωΣΠΔΩ]/u
const isShortLine = (line: string) => /^\S{1,2}$/u.test(line.trim())

function textSigns(text: string) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const short = lines.filter(isShortLine).length
  const math = short >= 2 || MATH_SYMBOLS.test(text)
  const tableRows = lines.filter((l) => {
    const cells = l.split(/\s{1,}/)
    return cells.length >= 3 && cells.filter((c) => /^[-+−]?\(?\d[\d.,/]*%?\)?$/u.test(c)).length >= 2
  }).length
  return { math, table: tableRows >= 3 }
}

const canvasImport = () => import('@napi-rs/canvas')

async function openPdf(bytes: Uint8Array) {
  const CanvasFactory = await createIsomorphicCanvasFactory(canvasImport)
  return getDocumentProxy(bytes.slice(), { CanvasFactory } as never)
}

/**
 * Which pages lose meaning in the text layer. Images and drawings are counted from the page's drawing operations
 * and compared with what most pages of the deck have (a logo or a theme's decorations on every slide isn't a
 * figure).
 */
export async function pageRisks(bytes: Uint8Array, pages: PageText[]): Promise<PageRisk[]> {
  const { OPS } = await getResolvedPDFJS()
  const pdf = await openPdf(bytes)
  const imageOps = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat])
  const stats: { n: number; images: string[]; drawing: number }[] = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n)
    const view = page.getViewport({ scale: 1 })
    const ops = await page.getOperatorList()
    const images: string[] = []
    let drawing = 0
    ops.fnArray.forEach((fn, i) => {
      const args = ops.argsArray[i] as unknown[]
      if (imageOps.has(fn)) {
        const [id, w, h] = args as [unknown, number, number]
        const big = typeof w !== 'number' || typeof h !== 'number' || w * h >= 64 * 64
        if (big) images.push(typeof id === 'string' ? id : `inline-${n}-${i}`)
      } else if (fn === OPS.constructPath) {
        // [paint op, [path data], bounding box]: a path's size is its data length; a page-sized rectangle is a
        // background, not a drawing.
        const data = (args[1] as ArrayLike<number>[] | undefined)?.[0]
        const box = args[2] as ArrayLike<number> | undefined
        const area = box ? Math.abs((box[2] - box[0]) * (box[3] - box[1])) : 0
        if (area < 0.8 * view.width * view.height) drawing += data?.length ?? 0
      }
    })
    stats.push({ n, images, drawing })
  }
  // An image that appears on most pages is a logo or a background.
  const seen = new Map<string, number>()
  for (const s of stats) for (const id of new Set(s.images)) seen.set(id, (seen.get(id) ?? 0) + 1)
  const sortedDrawing = stats.map((s) => s.drawing).sort((a, b) => a - b)
  const baseline = sortedDrawing[Math.floor(sortedDrawing.length / 2)] ?? 0
  return stats.map((s) => {
    const text = pages.find((p) => p.n === s.n)?.text ?? ''
    const reasons: RiskReason[] = []
    if (!text.replace(/\s/g, '').length) reasons.push('no-text')
    if (s.images.some((id) => id.startsWith('inline-') || (seen.get(id) ?? 0) <= Math.max(1, stats.length / 2)))
      reasons.push('image')
    if (s.drawing - baseline >= 120) reasons.push('drawing')
    const signs = textSigns(text)
    if (signs.math) reasons.push('math')
    if (signs.table) reasons.push('table')
    return { n: s.n, reasons }
  })
}

/** Renders one page as a PNG, `longEdge` pixels on its longer side. */
/**
 * unpdf's serverless pdf.js puts an empty stand-in for DOMMatrix on globalThis when there is none. Pages with
 * gradients (shading patterns) need a real one, or @napi-rs/canvas throws "Missing field `a`" while rendering. The
 * canvas package ships one, so it replaces the stand-in.
 */
async function installRealDomMatrix() {
  const { DOMMatrix } = await import('@napi-rs/canvas')
  const g = globalThis as { DOMMatrix?: new (init?: number[]) => { a?: unknown } }
  let real = false
  try {
    real = typeof g.DOMMatrix === 'function' && typeof new g.DOMMatrix([1, 0, 0, 1, 0, 0]).a === 'number'
  } catch {
    real = false
  }
  if (!real) g.DOMMatrix = DOMMatrix as never
}

export async function renderPage(bytes: Uint8Array, n: number, longEdge = 1400): Promise<Uint8Array> {
  await installRealDomMatrix()
  const pdf = await openPdf(bytes)
  const view = (await pdf.getPage(n)).getViewport({ scale: 1 })
  const scale = longEdge / Math.max(view.width, view.height)
  const png = await renderPageAsImage(pdf, n, { canvasImport, scale })
  return new Uint8Array(png)
}

// ---------- a tiny PDF writer, for tests and the dry run (no real course material) ----------

export type SyntheticPage = {
  /** Lines of text, top to bottom. */
  lines: string[]
  /** Draws a zigzag "plot" of this many segments. */
  drawingSegments?: number
  /** Paints a grey 80x80 inline image. */
  image?: boolean
}

const pdfString = (s: string) =>
  `(${s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '?')})`

/** A valid PDF with Helvetica text, optional line drawings and optional inline images. */
export function syntheticPdf(pages: SyntheticPage[]): Uint8Array {
  const objects: string[] = []
  const add = (body: string) => objects.push(body) // object number = index + 1
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add('') // the page tree, filled in below
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  const kids: number[] = []
  for (const page of pages) {
    let content = 'BT /F1 14 Tf 18 TL 50 540 Td\n'
    for (const line of page.lines) content += `${pdfString(line)} Tj T*\n`
    content += 'ET\n'
    if (page.drawingSegments) {
      content += '0.2 0.2 0.8 RG 1 w 420 120 m\n'
      for (let i = 1; i <= page.drawingSegments; i++) content += `${420 + i * (300 / page.drawingSegments)} ${120 + (i % 2 ? 140 : 20)} l\n`
      content += 'S\n'
    }
    if (page.image) {
      const pixels = Array.from({ length: 80 * 80 }, (_, i) => ((i % 80) * 3).toString(16).padStart(2, '0')).join('')
      content += `q 160 0 0 160 560 300 cm BI /W 80 /H 80 /CS /G /BPC 8 /F /AHx ID ${pixels}> EI Q\n`
    }
    add(`<< /Length ${content.length} >>\nstream\n${content}endstream`)
    const contentRef = objects.length
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentRef} 0 R >>`)
    kids.push(objects.length)
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(out)
}
