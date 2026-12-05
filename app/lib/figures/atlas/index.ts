import { ART } from './art'
import { CHEMISTRY } from './chemistry'
import { COMPUTER_SCIENCE } from './computer-science'
import { HISTORY } from './history'
import { MATHEMATICS } from './mathematics'
import { PHYSICS } from './physics'
import type { AtlasModel } from './scene'
import { STATISTICS } from './statistics'

// The 3D catalog: models a lesson can show by name, twenty for each of seven subjects. Every model is a fixed,
// illustrative case with three steps; a lesson chooses one and the student turns it and steps through it. Nothing a
// lesson says changes what a model draws: a specification names a model from this list or it is not a figure.

export const ATLAS = {
  History: HISTORY,
  Mathematics: MATHEMATICS,
  Physics: PHYSICS,
  'Computer Science': COMPUTER_SCIENCE,
  Chemistry: CHEMISTRY,
  Art: ART,
  Statistics: STATISTICS,
} satisfies Record<string, AtlasModel[]>

export type AtlasSubject = keyof typeof ATLAS
export const ATLAS_SUBJECTS = Object.keys(ATLAS) as AtlasSubject[]

const BY_ID = new Map(
  Object.values(ATLAS)
    .flat()
    .map((entry) => [entry.id, entry]),
)

/** The model of that name, or undefined. */
export const atlasModel = (id: string): AtlasModel | undefined => BY_ID.get(id)

export type { AtlasModel, Mark, Vec3 } from './scene'
export { Scene } from './scene'
