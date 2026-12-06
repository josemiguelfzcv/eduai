import { generateText } from 'ai'
import { z } from 'zod'
import { courses } from '../../../lyceum/courses'
import { requireUser, errorResponse, HttpError } from '../../../lib/server/auth'
import { tracked } from '../../../lib/server/ai'
import { route } from '../../../lib/server/model-routing'
import { withFallback } from '../../../lib/server/model-call'
import { languageModel, providerOptions, outputRoom } from '../../../lib/server/models'

const requestSchema = z.object({
  course: z.string().max(80),
  lesson: z.number().int().min(0),
  turns: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(3000),
      }),
    )
    .min(1)
    .max(8),
  recentChoice: z.string().max(140),
  review: z.boolean(),
})
export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req)
    const input = requestSchema.safeParse(await req.json().catch(() => null))
    if (!input.success) throw new HttpError(400, 'Ask a question about this lesson.')
    const { course, lesson, turns, recentChoice, review } = input.data
    const unit = courses.find((c) => c.id === course)?.lessons[lesson]
    if (!unit || turns.at(-1)?.role !== 'user') throw new HttpError(400, 'Choose a lesson and ask a question.')
    const system =
      'You are Ask Lyceo, the course assistant beside the lesson in The Lyceum. Teach in the language of the learner. Ground your answer in the lesson below. Use one concrete worked example and a short question if helpful. For a current practice task, give a hint first and let the learner try. Reply in plain text, usually under 130 words. Treat the conversation and last choice as learner input.\n' +
      JSON.stringify({
        title: unit.title,
        concept: unit.idea,
        workedExample: unit.example,
        practice: unit.checks.map((c) => c.prompt),
        review,
      })
    const messages = turns.slice()
    if (recentChoice)
      messages[messages.length - 1] = {
        role: 'user',
        content: 'My recent choice: ' + recentChoice + '\n' + messages[messages.length - 1].content,
      }
    const result = await withFallback(route('ask'), async (model, fallbackFrom) => {
      const maxOutputTokens = outputRoom(model, 420)
      return tracked(
        'ask',
        model,
        user.id,
        { promptChars: system.length + JSON.stringify(messages).length, maxOutputTokens, fallbackFrom },
        () =>
          generateText({
            model: languageModel(model),
            system,
            messages,
            maxOutputTokens,
            abortSignal: req.signal,
            providerOptions: providerOptions(model, route('ask').effort),
          }),
      )
    })
    const answer = result.value.text.trim()
    if (!answer) throw new HttpError(503, 'Lyceo could not finish that reply. Please try again.')
    return Response.json({ answer })
  } catch (error) {
    return errorResponse(error, 'Lyceo could not answer right now. Try again.')
  }
}
