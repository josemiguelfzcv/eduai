/** Which parts of Lyceo this deployment runs for the signed-in student. */
export type Features = {
  learningLoop: boolean
  accountDeletion?: boolean
  /** LYCEO_KNOWLEDGE_TREE: a course's Knowledge Tree opens as the tree. Off, it's the list. */
  knowledgeTree?: boolean
  /** LYCEO_TREE_CINEMATIC (with the one above): that tree is shown on the approved pictures. Off, it's the painted tree. */
  knowledgeTreeCinematic?: boolean
  /** LYCEO_GROUP_STUDY: Group Study is in the navigation. A preview: practice rounds with simulated partners. */
  groupStudy?: boolean
}

/**
 * What the app knows once it has asked. `signedOut`: the server refuses the session this device holds, so nothing
 * inside Lyceo can be loaded until the student signs in again. It is not "the learning environment is off here",
 * which is how a refusal used to be read: the pages then opened in the look they have without it, each with an error
 * of its own.
 */
export type FeaturesAnswer = Features & { signedOut?: true }

/** How long before the one further try, when the server refuses a session this device holds. */
export const FEATURES_RETRY_MS = 700

const refused = (e: unknown) => typeof e === 'object' && e !== null && (e as { status?: unknown }).status === 401

/**
 * Asks which parts of Lyceo run here, and tells apart the ways of not being told.
 *
 * - Anything but a refusal (the network, the server): the pages open as they do where the learning environment is
 *   off, and the next visit asks again. As it always was.
 * - Refused, and this device holds no session: a visitor. The page they opened sends them to the student sign-in
 *   screen, including when the installed web app is opened on a fresh device.
 * - Refused, with a session: asked once more after a moment, because the server checks every session with the
 *   sign-in service and a check that fails for a moment reads as a refusal. Refused again: `signedOut`.
 *
 * `settled`: an answer the server gave, good for the rest of the visit. The others are asked for again.
 */
export async function askFeatures(d: {
  /** Rejects with the response's `status` when the server answers with an error. */
  ask: () => Promise<Features>
  holdsSession: () => Promise<boolean>
  wait: (ms: number) => Promise<void>
}): Promise<{ answer: FeaturesAnswer; settled: boolean }> {
  const off = { answer: { learningLoop: false }, settled: false }
  // A session that can't be read is no session: the page opens, and deals with it as it does with a visitor.
  const held = () => d.holdsSession().catch(() => false)
  try {
    return { answer: await d.ask(), settled: true }
  } catch (e) {
    if (!refused(e) || !(await held())) return off
  }
  await d.wait(FEATURES_RETRY_MS)
  try {
    return { answer: await d.ask(), settled: true }
  } catch (e) {
    return refused(e) && (await held()) ? { answer: { learningLoop: false, signedOut: true }, settled: false } : off
  }
}
