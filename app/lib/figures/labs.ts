// The labs: a few hand-built interactive figures, each a small experiment with its own controls, readings and a
// sentence in words. A lesson shows one by name, in a figure block:
//
//   :::figure
//   {"type":"lab","v":1,"model":"planet-orbit"}
//   :::
//
// A lab is not one of the kinds a lesson's writer chooses from (registry.ts): it has no parameters to set, and
// nothing a block says changes what a lab does. The block names a lab of this list or it is not a lab.

export const LABS = {
  'smooth-track': { title: 'Energy on a track', subject: 'Physics' },
  'three-world-drop': { title: 'One drop, three worlds', subject: 'Physics' },
  'planet-orbit': { title: 'Gravity along a planetary orbit', subject: 'Physics' },
  'commuter-table': { title: 'The same ten commuters, two probabilities', subject: 'Mathematics' },
  'bond-dipoles': { title: 'When do bond dipoles cancel?', subject: 'Chemistry' },
} satisfies Record<string, { title: string; subject: string }>

export type LabId = keyof typeof LABS
export const LAB_IDS = Object.keys(LABS) as LabId[]

export const isLab = (id: unknown): id is LabId => typeof id === 'string' && Object.prototype.hasOwnProperty.call(LABS, id)

// "maya_lab" is what the demonstration this came from called the block; lessons written for it still read.
const TYPES = ['lab', 'maya_lab']

/**
 * The lab a figure block names, or null: for any other block, and for anything that does not read as one. `course`
 * is the one thing a block may add, a short line under the lab's name saying where it belongs ("PHYS 141"); it is
 * shown as text. Never throws.
 */
export function readLab(raw: string): { id: LabId; course?: string } | null {
  if (!TYPES.some((type) => raw.includes(`"${type}"`))) return null
  try {
    const block: unknown = JSON.parse(raw)
    if (!block || typeof block !== 'object' || Array.isArray(block)) return null
    const { type, v, model, course } = block as Record<string, unknown>
    if (typeof type !== 'string' || !TYPES.includes(type) || v !== 1 || !isLab(model)) return null
    const line = typeof course === 'string' ? course.trim() : ''
    return line && line.length <= 40 ? { id: model, course: line } : { id: model }
  } catch {
    return null
  }
}

/** The lab a figure block names, or null. */
export const labOf = (raw: string): LabId | null => readLab(raw)?.id ?? null

/** The block that shows a lab: what a gallery or a hand-written lesson puts in a figure block. */
export const labSpec = (id: LabId, course?: string) => ({ type: 'lab', v: 1, model: id, title: LABS[id].title, ...(course ? { course } : {}) })
