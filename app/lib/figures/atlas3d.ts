import * as z from 'zod/mini'
import { ATLAS, atlasModel } from './atlas'
import { common, fields, wholeOr, words } from './common'
import type { FigureCommon, FigureDef } from './types'

// A model from the 3D catalog, shown in a lesson. The specification only names the model: what it draws, its three
// steps and the sentence each step shows are the catalog's (atlas/), fixed and written by hand. The student turns
// it, zooms and steps through it; nothing the specification or the student sends changes what a model holds.

export type AtlasSpec = FigureCommon & {
  type: 'atlas_3d'
  /** The model's name in the catalog. */
  model: string
}

/** Where the student stands: which of the three steps, and the camera (degrees around, degrees up, zoom in %). */
export type AtlasState = { step: number; yaw: number; pitch: number; zoom: number }

const schema = z.strictObject({ ...common, type: z.literal('atlas_3d'), model: words(48) })

const INITIAL: AtlasState = { step: 0, yaw: -24, pitch: 21, zoom: 100 }

/** A whole number from `min` to `max`: the nearest one to what arrived, or the fallback for anything not a number. */
const bounded = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(min, Math.min(max, value))) : fallback

/** Every model's name, a line for each subject: what a section may choose from. */
const MODEL_IDS = Object.entries(ATLAS)
  .map(([subject, models]) => `${subject}: ${models.map((m) => m.id).join(', ')}`)
  .join('\n')

export const atlas3d: FigureDef<AtlasSpec, AtlasState> = {
  type: 'atlas_3d',
  schema,
  check(spec) {
    return atlasModel(spec.model) ? null : 'Choose a listed 3D model.'
  },
  initial: () => INITIAL,
  clamp(_spec, state) {
    const s = fields(state)
    return {
      step: wholeOr(s.step, 0, 2, 0),
      // A turn is kept between -180 and 180 degrees, however far the student has dragged.
      yaw: typeof s.yaw === 'number' && Number.isFinite(s.yaw) ? Math.round((((s.yaw % 360) + 540) % 360) - 180) : INITIAL.yaw,
      pitch: bounded(s.pitch, -80, 85, INITIAL.pitch),
      zoom: bounded(s.zoom, 70, 150, 100),
    }
  },
  describe(spec, state) {
    const m = atlasModel(spec.model)!
    return `${m.title}. Step ${state.step + 1} of 3. ${m.notes[state.step]} View rotation ${state.yaw}°, elevation ${state.pitch}°, zoom ${state.zoom}%.`
  },
  // A model is a fixed illustrative case: it states no number the lesson's text has to agree with.
  facts: () => [],
  when: 'a spatial model or step-by-step comparison in history, mathematics, physics, computer science, chemistry, art, or statistics; the student moves the viewpoint and steps through a catalog model',
  guide: `atlas_3d: choose an existing model whose geometry teaches the concept. Use its fixed illustrative case; never write invented parameters or computed values into the specification. If it does not fit, omit it.
{"type":"atlas_3d","v":1,"title":"...","goal":"...","look":"...","model":"energy-track"}
Allowed model IDs by subject:
${MODEL_IDS}`,
}

/** The specification that shows a model with its own title and question: what a gallery or a hand-written lesson uses. */
export function atlasSpec(id: string): AtlasSpec {
  const m = atlasModel(id)
  if (!m) throw new Error(`Unknown 3D model: ${id}`)
  return { type: 'atlas_3d', v: 1, title: m.title, goal: m.question, model: id }
}
