'use client'

// The frame a catalog figure is shown in is the lesson's own, so the lesson's stylesheet comes with it.
import '../learn/workspace.css'
import './library.css'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ATLAS, ATLAS_SUBJECTS, type AtlasSubject } from '../../lib/figures/atlas'
import { atlasSpec } from '../../lib/figures/atlas3d'
import { isLab, LAB_IDS, LABS, type LabId } from '../../lib/figures/labs'
import { showcaseOn } from '../../lib/showcase/mode'
import Figure from './Figure'
import Lab from './labs/Lab'

// The gallery of figures: each lab on a door of its own, and the 3D catalog to browse by subject. Everything here
// is drawn by the same components a lesson uses, from the same lists a lesson's block is checked against.

/** Where a lab belongs for whoever is looking: a course's code under its name, and the lecture that uses it. */
export type LabLink = { course: string; href: string }

/** In the showcase (lib/showcase), the simulated student's lectures that open with each lab. */
const SHOWCASE_LINKS: Partial<Record<LabId, LabLink>> = {
  'smooth-track': { course: 'PHYS 141', href: '/courses/2/lectures/203' },
  'three-world-drop': { course: 'PHYS 141', href: '/courses/2/lectures/201' },
  'planet-orbit': { course: 'PHYS 141', href: '/courses/2/lectures/202' },
  'commuter-table': { course: 'MATH 241', href: '/courses/3/lectures/301' },
}

function AtlasPicker() {
  const [subject, setSubject] = useState<AtlasSubject>('Physics')
  const [model, setModel] = useState('energy-track')
  return (
    <section className="atlas-picker" aria-label="3D figure gallery">
      <h2>3D figure gallery</h2>
      <div className="atlas-fields">
        <label>
          Subject
          <select
            aria-label="Subject"
            value={subject}
            onChange={(e) => {
              const next = e.target.value as AtlasSubject
              setSubject(next)
              setModel(ATLAS[next][0].id)
            }}
          >
            {ATLAS_SUBJECTS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Model
          <select aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}>
            {ATLAS[subject].map((entry) => (
              <option value={entry.id} key={entry.id}>
                {entry.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Figure key={model} sectionId="atlas-gallery" blockId={model} raw={JSON.stringify(atlasSpec(model))} />
    </section>
  )
}

export function FigureLibrary({ links: given }: { links?: Partial<Record<LabId, LabLink>> }) {
  // Known only in the browser, so it is read once the page is there.
  const [simulated, setSimulated] = useState(false)
  useEffect(() => {
    if (showcaseOn()) queueMicrotask(() => setSimulated(true))
  }, [])
  const links = given ?? (simulated ? SHOWCASE_LINKS : {})
  const asked = useSearchParams()?.get('lab') || 'planet-orbit'
  const atlas = asked === 'atlas'
  const lab: LabId = isLab(asked) ? asked : 'planet-orbit'
  const link = links[lab]
  return (
    <div className="atlas-demo-page">
      <section className="ml-gallery">
        <h1>3D figure gallery</h1>
        <nav className="ml-library-nav" aria-label="Featured interactive figures">
          {LAB_IDS.map((id) => (
            <Link href={`/figure-gallery?lab=${id}`} aria-current={!atlas && lab === id ? 'page' : undefined} key={id}>
              <small>{LABS[id].subject}</small>
              {LABS[id].title}
            </Link>
          ))}
          <Link href="/figure-gallery?lab=atlas" aria-current={atlas ? 'page' : undefined}>
            <small>All subjects</small>
            Browse the atlas
          </Link>
        </nav>
        {atlas ? (
          <AtlasPicker />
        ) : (
          <>
            <Lab key={lab} id={lab} sectionId="figure-gallery" note={link?.course} />
            {link && (
              <Link className="ml-return" href={link.href}>
                Open the {link.course} lecture →
              </Link>
            )}
          </>
        )}
      </section>
    </div>
  )
}
