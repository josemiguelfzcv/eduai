import 'server-only'
import { generateText, Output, type ModelMessage } from 'ai'
import { tracked } from './ai'
import { withFallback } from './model-call'
import { route, type Task } from './model-routing'
import { languageModel, outputRoom, providerOptions } from './models'
import type { z } from 'zod'

export async function modelObject<T>(
  task: Task,
  name: string,
  userId: string,
  schema: z.ZodType<T>,
  system: string,
  prompt: string,
  visible: number,
  photo?: { data: Uint8Array; mime: string },
) {
  const choice = route(task)
  const { value } = await withFallback(choice, async (id, fallbackFrom) => {
    const maxOutputTokens = outputRoom(id, visible)
    const messages: ModelMessage[] = [
      {
        role: 'user',
        content: photo
          ? [
              { type: 'text', text: prompt },
              { type: 'image', image: photo.data, mediaType: photo.mime },
            ]
          : prompt,
      },
    ]
    const result = await tracked(
      name,
      id,
      userId,
      {
        promptChars: system.length + prompt.length + (photo ? 12000 : 0),
        maxOutputTokens,
        fallbackFrom,
      },
      () =>
        generateText({
          model: languageModel(id),
          system,
          messages,
          output: Output.object({ schema }),
          maxOutputTokens,
          providerOptions: providerOptions(id, choice.effort),
        }),
    )
    return result.output
  })
  return value
}
