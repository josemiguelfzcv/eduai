// The answers a Quick Check has sent and that are not kept yet, in this tab. The learning loop (lib/lesson-loop.ts)
// asks for a lesson's next unit only once they are: a student who leaves a Quick Check while an answer is still being
// graded, and goes on at once, gets a unit written with that answer already in their record.
//
// It only knows this tab. An answer sent from another tab or another device is not waited for.

const sent = new Set<Promise<unknown>>()

/** Notes an answer on its way, until it has been kept or has failed. Gives the same promise back. */
export function trackAnswer<T>(answer: Promise<T>): Promise<T> {
  sent.add(answer)
  const done = () => void sent.delete(answer)
  answer.then(done, done)
  return answer
}

/** How many answers are on their way now. */
export function answersInFlight(): number {
  return sent.size
}

/** Resolves once every answer that was on its way has been kept or has failed. At once when none is. */
export async function answersSettled(): Promise<void> {
  if (sent.size) await Promise.allSettled([...sent])
}
