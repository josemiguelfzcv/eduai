import { z } from 'zod'
import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError, RetryError } from 'ai'
import { ModelConfigError } from '../../../lib/server/models'
import { errorResponse, HttpError, requireUser } from '../../../lib/server/auth'
import { accessExam, deleteExam } from '../../../lib/server/exam-store'
import { syncSoon } from '../../../lib/server/calendar-sync'
import {
  askExam,
  guideExam,
  buildExam,
  evaluateExam,
  retryExam,
  revealExamSolution,
  sourceInput,
  studentView,
  transcribeWork,
} from '../../../lib/server/exam-practice'
import { followingRound, initialPractice, examTree, practiceTarget } from '../../../lib/exam-practice'

import { editable, gradeNext, runningMock, saveDraft, startMock } from '../../../lib/server/exam-mock'

export const maxDuration = 180
type Context = { params: Promise<{ id: string }> }
const indices = z.array(z.number().int().nonnegative()).min(1).max(500)
const changes = z.array(z.object({ id: z.string().uuid(), answer: z.string().max(6000), marked: z.boolean() })).max(30)
const actions = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('build'),
    begin: z.boolean().optional(),
    settings: z
      .object({
        duration: z.number().int().positive().max(720).nullable(),
        examType: z.enum(['Final exam', 'Midterm', 'Exam', 'Quiz']),
        sequence: z.enum(['adaptive', 'lecture']),
        instructions: z.string().max(2000),
      })
      .optional(),
    sources: z.array(sourceInput).min(1).max(48),
    replace: z.boolean().optional(),
    hours: z.number().positive().max(10000).nullable().optional(),
  }),
  z.object({ action: z.literal('approve'), skills: z.array(z.number().int().nonnegative()).min(1) }),
  z.object({ action: z.literal('next') }),
  z.object({ action: z.literal('practice'), skills: indices, mode: z.enum(['topic', 'reinforcement', 'cumulative']) }),
  z.object({ action: z.literal('mark'), question: z.string().uuid() }),
  z.object({ action: z.literal('bookmark'), index: z.number().int().nonnegative() }),
  z.object({ action: z.literal('guide'), question: z.string().uuid(), message: z.string().trim().min(1).max(500) }),
  z.object({
    action: z.literal('mock-start'),
    minutes: z.number().int().positive().max(720).nullable(),
    length: z.enum(['short', 'aligned', 'extended']),
    original: z.number().int().nonnegative().optional(),
    skills: indices.optional(),
    upload: z
      .object({ title: z.string().trim().min(1).max(180), text: z.string().trim().min(1).max(100000) })
      .optional(),
  }),
  z.object({ action: z.literal('mock-save'), id: z.string().uuid(), changes }),
  z.object({ action: z.literal('mock-submit'), id: z.string().uuid(), changes }),
  z.object({ action: z.literal('mock-grade'), id: z.string().uuid() }),
  z.object({ action: z.literal('mock-photo'), id: z.string().uuid(), image: z.string().max(3900000) }),
  z.object({ action: z.literal('round') }),
  z.object({ action: z.literal('retry') }),
  z.object({ action: z.literal('skip'), question: z.string().uuid() }),
  z.object({ action: z.literal('hint'), question: z.string().uuid() }),
  z.object({
    action: z.literal('answer'),
    outsideHelp: z.boolean().optional(),
    question: z.string().uuid(),
    answer: z.string().trim().min(1).max(6000),
  }),
  z.object({ action: z.literal('transcribe'), question: z.string().uuid(), image: z.string().max(3900000) }),
])

export async function GET(req: Request, ctx: Context) {
  try {
    const { step, scope } = await accessExam(await requireUser(req), (await ctx.params).id)
    const data = await step('read')
    if (new URL(req.url).searchParams.get('view') === 'tree') {
      const state = data?.state
      return Response.json(
        { skills: !state?.mock && state?.approved && state.scope === scope ? examTree(state) : [] },
        { headers: { 'Cache-Control': 'private, no-store' } },
      )
    }
    return Response.json(
      {
        version: data?.version ?? 0,
        state: studentView(data?.state ?? null),
        ...(data?.state?.mock ? { serverTime: Date.now() } : {}),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (e) {
    return errorResponse(e, 'Could not load exam practice.')
  }
}

export async function DELETE(req: Request, ctx: Context) {
  try {
    const auth = await requireUser(req)
    await deleteExam(auth, (await ctx.params).id)
    syncSoon(auth.db, auth.user.id)
    return Response.json({ ok: true })
  } catch (e) {
    return errorResponse(e, 'Could not delete this exam. Please try again.')
  }
}

export async function POST(req: Request, ctx: Context) {
  try {
    const { db, user, course, scope, step } = await accessExam(await requireUser(req), (await ctx.params).id)
    if (Number(req.headers.get('content-length')) > 4300000)
      throw new HttpError(413, 'Choose fewer source files or a smaller photo.')
    const raw = await req.json()
    const action = actions.safeParse(raw)
    const revision = z.number().int().nonnegative().safeParse(raw?.version)
    if (!action.success || !revision.success)
      throw new HttpError(400, 'Check the selected materials or answer and try again.')
    const cmd = action.data,
      version = revision.data,
      ticket = crypto.randomUUID()
    const claimed = await step('claim', version, ticket)
    if (!claimed) throw new HttpError(409, 'Exam practice changed or is busy in another tab. Refresh and try again.')
    try {
      let state = claimed.state
      if (state?.mock) {
        if (cmd.action === 'mock-save' || cmd.action === 'mock-submit')
          saveDraft(state, cmd.id, cmd.changes, cmd.action === 'mock-submit')
        else if (cmd.action === 'mock-grade') await gradeNext(state, cmd.id, user.id)
        else if (cmd.action === 'mock-photo' && editable(runningMock(state, cmd.id)))
          return Response.json({ text: await transcribeWork(user.id, cmd.image) })
        else throw new HttpError(409, 'Finish the mock exam first.')
      } else if (cmd.action === 'build') {
        if (state?.approved && !cmd.replace) throw new HttpError(409, 'Confirm replacing your existing practice plan.')
        state = await buildExam(db, user.id, course, scope, cmd.sources, cmd.hours ?? null, cmd.settings)
        if (cmd.begin) state.approved = true
      } else {
        if (!state || state.scope !== scope)
          throw new HttpError(409, 'Review the materials and rebuild the plan for the current exam scope.')
        if (cmd.action === 'approve') {
          if (state.approved) throw new HttpError(409, 'The exam scope has already been confirmed.')
          const ids = new Set(cmd.skills)
          const blueprint = state.blueprint
          if ([...ids].some((i) => i >= blueprint.skills.length)) throw new HttpError(400, 'Unknown skill.')
          const skills = state.blueprint.skills.filter((_, i) => ids.has(i))
          state = { ...initialPractice(scope, { ...state.blueprint, skills }), approved: true, key: null }
        } else {
          if (!state.approved) throw new HttpError(409, 'Confirm the exam scope before practicing.')
          if ('question' in cmd && state.current?.id !== cmd.question)
            throw new HttpError(409, 'This question has changed. Refresh your practice.')
          switch (cmd.action) {
            case 'mock-start':
              if (cmd.upload) {
                // A one-off upload can be used with a legacy plan without ever rebuilding its history.
                const session = await startMock({ ...state, papers: [cmd.upload] }, user.id, { ...cmd, original: 0 })
                state.mock = session.mock
                state.mockKeys = session.mockKeys
                state.stagedGrades = []
              } else await startMock(state, user.id, cmd)
              break
            case 'mark':
              if (state.current) state.current.marked = !state.current.marked
              break
            case 'bookmark': {
              const e = state.history[cmd.index]
              if (!e) throw new HttpError(404, 'Attempt not found.')
              e.marked = !e.marked
              break
            }
            case 'guide':
              await guideExam(state, user.id, cmd.message)
              break
            case 'practice': {
              const round = practiceTarget(state, cmd.skills, cmd.mode)
              if (!round) throw new HttpError(409, 'Finish the current question or choose a valid topic.')
              state.round = round
              state.key = null
              await askExam(state, user.id)
              break
            }
            case 'next':
              await askExam(state, user.id)
              break
            case 'retry':
              await retryExam(state, user.id)
              break
            case 'round': {
              const next = followingRound(state)
              if (!next) throw new HttpError(409, 'There is no new round yet.')
              state.key = null
              state.round = next
              break
            }
            case 'skip':
              revealExamSolution(state)
              break
            case 'hint':
              if (!state.current || !state.key?.hints?.length) throw new HttpError(409, 'No hint is available.')
              state.current.hint = state.key.hints[0]
              break
            case 'answer':
              await evaluateExam(state, user.id, cmd.answer, cmd.outsideHelp)
              break
            case 'transcribe':
              return Response.json({ text: await transcribeWork(user.id, cmd.image) })
          }
        }
      }
      const saved = await step('save', version, ticket, state)
      if (!saved) throw new HttpError(409, 'The practice session changed. Refresh to continue.')
      return Response.json({
        version: saved.version,
        state: studentView(saved.state),
        ...(saved.state?.mock ? { serverTime: Date.now() } : {}),
      })
    } finally {
      // After a successful save the lease is already cleared. A failed provider call is immediately retryable.
      await step('release', version, ticket).catch(() => undefined)
    }
  } catch (e) {
    // Return the stage of a provider failure without sending or logging its request, prompt or answer key.
    if (e instanceof ModelConfigError) {
      const key = e.message.match(/needs (OPENAI_API_KEY|ANTHROPIC_API_KEY),/)?.[1]
      const message = key
        ? `Exam Readiness needs ${key} on the Lyceo server for its selected model.`
        : 'Check the Exam Readiness model configuration on the Lyceo server.'
      return Response.json({ error: message }, { status: 503 })
    }
    const cause = RetryError.isInstance(e) ? e.lastError : e
    if (APICallError.isInstance(cause)) {
      const status = cause.statusCode
      const message =
        status === 401 || status === 403 || status === 404
          ? 'The provider denied access to the selected exam model. Check model access on the Lyceo server.'
          : status === 429
            ? 'The exam model is at its usage limit. Try again later.'
            : `The exam model could not complete this request${status ? ` (HTTP ${status})` : ''}. Try this step again.`
      return Response.json({ error: message }, { status: status === 429 ? 429 : 502 })
    }
    if (NoObjectGeneratedError.isInstance(e) || NoOutputGeneratedError.isInstance(e))
      return Response.json(
        { error: 'The exam model returned an incomplete response. Try this step again.' },
        { status: 502 },
      )
    return errorResponse(e, 'Could not complete this practice step. You can try again.')
  }
}
