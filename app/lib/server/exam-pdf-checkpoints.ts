import 'server-only'
import { randomUUID } from 'node:crypto'
import type { MaterialRole } from '../material-types'
import { sampleText } from '../exam-practice'
import { HttpError } from './auth'
import { pgCode, trustedDb } from './trusted-db'

type Source = { materialId: number } | { examId: number; digest: string }
export type PdfBatch = { text: string; nextPage: number | null; totalPages: number; nativeOnlyPages?: number[] }
type Checkpoint = { outcome: string; page_number: number; batch: PdfBatch | null }

// Increment only when stored transcript content or page boundaries become incompatible.
const readerVersion = 1
export class PdfReadInProgress extends HttpError {
  constructor() { super(409, 'This page is already being read. Waiting for the saved result.') }
}

export async function readWithCheckpoints(
  user: string, course: number, source: Source, role: MaterialRole, startPage: number, batch: boolean,
  read: (page: number) => Promise<PdfBatch>,
): Promise<PdfBatch> {
  const sql = trustedDb()
  if (!sql) throw new HttpError(503, 'Exam practice needs the Lyceo server database connection.')
  const ticket = randomUUID()
  const allowPartial = role === 'lecture' || role === 'reading'
  const material = 'materialId' in source ? source.materialId : null
  const exam = 'examId' in source ? source.examId : null
  const digest = 'digest' in source ? source.digest : null
  const step = async (op: string, page: number, result?: PdfBatch) => {
    try {
      return await sql<Checkpoint[]>`select * from private.exam_pdf_checkpoint(
        ${op}, ${user}::uuid, ${course}::bigint, ${material}::bigint, ${exam}::bigint, ${digest},
        ${readerVersion}::int, ${page}::int, ${allowPartial}, ${ticket}::uuid, ${result ? sql.json(result) : null}::jsonb)`
    } catch (e) {
      if (pgCode(e) === '42883')
        throw new HttpError(503, 'Apply 0020_exam_pdf_checkpoints.sql to enable saved PDF reading.')
      throw e
    }
  }

  let next: number | null = startPage
  let totalPages = 0
  const chunks: string[] = []
  const nativeOnlyPages: number[] = []
  function append(result: PdfBatch) {
    if (result.text) chunks.push(result.text)
    if (result.nativeOnlyPages) nativeOnlyPages.push(...result.nativeOnlyPages)
    next = result.nextPage
    totalPages = result.totalPages
  }

  while (next !== null) {
    const page: number = next
    const rows = await step('claim', page)
    const first = rows[0]
    if (!first) throw new HttpError(404, 'This PDF is no longer available in this course.')
    if (first.outcome === 'busy') throw new PdfReadInProgress()
    if (first.outcome === 'cached') {
      // A later batch may exist beyond an unfinished page. Only advance over a
      // contiguous run. Preserve the same text as individual interactive responses.
      let chars = 0
      for (const row of rows) {
        if (row.page_number !== next || !row.batch) break
        const added = row.batch.text.length + (chars && row.batch.text ? 2 : 0)
        if (batch && chars && chars + added > 100000) break
        append(row.batch)
        chars += added
      }
    } else if (first.outcome === 'claimed') {
      try {
        const result = await read(page)
        result.text = sampleText(result.text, 100000)
        const saved = await step('save', page, result)
        if (!saved.length) throw new HttpError(409, 'PDF reading changed in another tab. Try again to resume.')
        append(result)
      } catch (e) {
        await step('release', page).catch(() => undefined)
        throw e
      }
    } else throw new HttpError(503, 'Could not load saved PDF reading.')
    if (batch) break
  }

  const text = chunks.join('\n\n')
  if (!text && !batch && startPage === 1)
    throw new HttpError(422, 'This PDF contains no readable text or formulas.')
  return { text, nextPage: next, totalPages, ...(nativeOnlyPages.length ? { nativeOnlyPages } : {}) }
}
