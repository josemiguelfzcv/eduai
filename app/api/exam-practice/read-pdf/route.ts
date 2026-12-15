import { createHash } from 'node:crypto'
import { readWithCheckpoints, PdfReadInProgress } from '../../../lib/server/exam-pdf-checkpoints'
import { errorResponse, HttpError, requireUser } from '../../../lib/server/auth'
import { extractText } from 'unpdf'
import { accessExam } from '../../../lib/server/exam-store'
import { rows } from '../../../lib/server/academy'
import { readExamMaterial, readExamPdf, type ExamMaterial } from '../../../lib/server/exam-pdf'
import { isMaterialRole } from '../../../lib/material-types'
import { sampleText } from '../../../lib/exam-practice'

export const maxDuration = 180

export async function POST(req: Request) {
  let title = 'PDF'
  let startPage = 1
  try {
    const auth = await requireUser(req)
    const { user, db } = auth
    if (Number(req.headers.get('content-length')) > 4300000)
      throw new HttpError(413, 'This PDF is too large. Add it through Course Materials.')
    const form = await req.formData()
    const batch = form.has('startPage')
    startPage = batch ? Number(form.get('startPage')) : 1
    if (!Number.isSafeInteger(startPage) || startPage < 1) throw new HttpError(400, 'Invalid starting page.')

    const file = form.get('file')
    if (file instanceof File && (!file.size || file.size > 4200000))
      throw new HttpError(413, 'Choose a PDF under 4.2 MB or add it through Course Materials.')
    const examId = form.get('examId')
    if (examId === null && !batch && file instanceof File) {
      // Older clients only requested the embedded text. Paid image reading requires an owned exam.
      const { text } = await extractText(new Uint8Array(await file.arrayBuffer()), { mergePages: true })
      if (text.trim().length < 25) throw new HttpError(422, 'Open Exam Readiness and build a blueprint to read this scan.')
      return Response.json({ text: sampleText(text, 100000) })
    }
    if (typeof examId !== 'string') throw new HttpError(400, 'Choose an exam for this material.')
    const { course } = await accessExam(auth, examId)
    const role = form.get('role') ?? 'other'
    if (!isMaterialRole(role)) throw new HttpError(400, 'Choose a valid source type.')

    let result
    if (file instanceof File) {
      title = file.name.slice(0, 180)
      const bytes = new Uint8Array(await file.arrayBuffer())
      const digest = createHash('sha256').update(bytes).digest('hex')
      result = await readWithCheckpoints(user.id, course, { examId: Number(examId), digest }, role, startPage, batch,
        page => readExamPdf(bytes.slice(), title, user.id, page, true, undefined, role))
    } else {
      const id = Number(form.get('materialId'))
      if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'Choose a course PDF.')
      const material = rows<ExamMaterial | null>(await db.from('materials').select('id,title,text,kind,status,storage_key')
        .eq('user_id', user.id).eq('academy_course_id', course).eq('id', id).maybeSingle())
      if (!material) throw new HttpError(404, 'This material is no longer in the selected course.')
      title = material.title
      result = await readExamMaterial(user.id, material, startPage, batch, role, course)
    }
    return Response.json({ ...result, text: sampleText(result.text, 100000) }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof PdfReadInProgress)
      return Response.json({ pending: true }, { status: 202, headers: { 'Retry-After': '2', 'Cache-Control': 'private, no-store' } })
    return errorResponse(error, `Could not finish reading “${title}” from page ${startPage}. Try again to resume.`)
  }
}
