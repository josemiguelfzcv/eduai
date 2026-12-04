'use client'

// A feasibility prototype, not the product: the Tree of Knowledge on the approved pictures (the whole tree, and the
// close view of the limb a branch opens in), inside Lyceo's real shell (its sidebar and top bar, around a made-up
// academy), on SYNTHETIC courses. Nothing here is a student's data, no request is made, and no model is called.
// What is simulated is said on the page: the data, the outline by area and its pictograms, and the confirmation
// that sets off the golden light.

import { createContext, useContext, useMemo, useState, useSyncExternalStore } from 'react'
import { PlateBackdrop, PlateScene } from '../../../components/knowledge/plate/PlateScene'
import { TreeOfKnowledge, type TreeActions, type TreeSceneProps } from '../../../components/knowledge/TreeOfKnowledge'
import { StaticAcademy } from '../../../components/shell/academy'
import { AcademyShell, SIDEBAR_OPEN, SIDEBAR_RAIL } from '../../../components/shell/Shell'
import { usePreference } from '../../../components/shell/store'
import type { AcademyCourse } from '../../../lib/academy'
import type { AcademicCourse } from '../../../lib/knowledge-tree/academic'
import { plateFixtures } from '../../../lib/knowledge-tree/plate-fixtures'
import type { SnapshotStore } from '../../../lib/knowledge-tree/snapshot'
import { thematicStructure } from '../../../lib/knowledge-tree/thematic'
import { FrameMeter } from '../../FrameMeter'

const memoryStore = (): SnapshotStore => {
  const kept = new Map<string, string>()
  return { read: (k) => kept.get(k) ?? null, write: (k, v) => void kept.set(k, v) }
}

const subscribeToNothing = () => () => {}

// One temporary experiment, in this gallery only (see PlateScene): whether the pictures' foliage moves by itself.
// It reaches the scene from here, not as another scene, so changing it doesn't start the scene again. (The other
// experiment that stood here, a looser framing of the whole tree with a stand-in above the picture, ended with the
// overview approved on 2026-12-04: that picture has the wider field itself, and is shown whole.)
type Experiment = { wind: boolean }
const Experiments = createContext<Experiment>({ wind: true })

function Plate(p: React.ComponentProps<typeof PlateScene>) {
  const e = useContext(Experiments)
  return <PlateScene {...p} wind={e.wind} />
}

// The scene with its pictures alive, and with them still: the same medallions, light and inscription either way.
// "Forced" keeps them alive however slowly the machine draws them (?force), to look at them without a graphics card.
// Each also without the hanging foliage in front (the two pictures alone), to judge what the foliage adds.
const SCENES: Record<string, React.ComponentType<TreeSceneProps>> = {
  'living|foliage': (p) => <Plate {...p} living />,
  'living|bare': (p) => <Plate {...p} living foliage={false} />,
  'forced|foliage': (p) => <Plate {...p} living minFps={0} />,
  'forced|bare': (p) => <Plate {...p} living minFps={0} foliage={false} />,
  'still|foliage': (p) => <Plate {...p} living={false} />,
  'still|bare': (p) => <Plate {...p} living={false} foliage={false} />,
}

export function CinematicGallery() {
  const fixtures = useMemo(() => plateFixtures(), [])
  const asked = useSyncExternalStore(subscribeToNothing, () => new URLSearchParams(window.location.search).get('fixture'), () => null)
  const bare = useSyncExternalStore(subscribeToNothing, () => new URLSearchParams(window.location.search).has('bare'), () => false)
  const [picked, setPicked] = useState<string | null>(null)
  const [after, setAfter] = useState(false)
  const [reduced, setReduced] = useState(false)
  // ?still starts with the picture still (the living picture off), for a machine without a graphics card.
  const still = useSyncExternalStore(subscribeToNothing, () => new URLSearchParams(window.location.search).has('still'), () => false)
  const force = useSyncExternalStore(subscribeToNothing, () => new URLSearchParams(window.location.search).has('force'), () => false)
  const [livingChoice, setLiving] = useState<boolean | null>(null)
  const living = livingChoice ?? !still
  const [foliage, setFoliage] = useState(true)
  // The experiment. ?calm starts with the wind off, to come back to the same view.
  const askedCalm = useSyncExternalStore(subscribeToNothing, () => new URLSearchParams(window.location.search).has('calm'), () => false)
  const [windChoice, setWind] = useState<boolean | null>(null)
  const wind = windChoice ?? !askedCalm
  const experiments = useMemo<Experiment>(() => ({ wind }), [wind])
  const [name, setName] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [hidden, setHidden] = useState(false)
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false)

  const fixture = fixtures.find((f) => f.id === (picked ?? asked)) ?? fixtures[0]
  const stage = fixture.before && !after ? fixture.before : fixture
  // The course's name can be typed over, to see any name on the pedestal.
  const detail = useMemo(() => (name === null ? stage.detail : { ...stage.detail, course: { ...stage.detail.course, name } }), [stage.detail, name])
  const outline = stage.outline
  const structureOf = useMemo(() => (outline ? (course: AcademicCourse) => thematicStructure(course, outline) : undefined), [outline])
  const memory = useMemo(() => ({ store: memoryStore(), key: `dev:plate:${fixture.id}` }), [fixture.id])
  const actions = useMemo<TreeActions>(
    () => ({
      openLecture: (lecture) => setNote(`Would open lecture ${lecture} in the Learning Workspace (not in the gallery).`),
      quickCheck: async (o) => setNote(`Would start a Quick Check ${JSON.stringify(o)} (not in the gallery: it writes questions with a model).`),
      addMaterialHref: null,
    }),
    [],
  )
  // The made-up academy the shell is drawn around: this one course, and nobody signed in.
  const courses = useMemo<AcademyCourse[]>(
    () => [{ id: detail.course.id, name: detail.course.name, code: detail.course.code, term: detail.course.term, createdAt: detail.course.createdAt }],
    [detail.course],
  )
  const details = useMemo(() => ({ [detail.course.id]: detail }), [detail])

  const choose = (next: string) => {
    setPicked(next)
    setAfter(false)
    setNote(null)
    const url = new URL(window.location.href)
    url.searchParams.set('fixture', next)
    window.history.replaceState(null, '', url)
  }

  const plain = mounted && (
    <TreeOfKnowledge
      key={fixture.id}
      detail={detail}
      actions={actions}
      memory={memory}
      demo="Synthetic"
      fill={bare}
      reducedMotion={reduced ? true : undefined}
      structureOf={structureOf}
      Scene={SCENES[`${living ? (force ? 'forced' : 'living') : 'still'}|${foliage ? 'foliage' : 'bare'}`]}
      backdrop={<PlateBackdrop fill={bare} />}
      lede={outline ? 'Every area of the course is a limb. Open one to see its concepts and skills from close.' : 'Every lecture takes a limb. Open one to see its skills from close.'}
    />
  )

  const tree = <Experiments.Provider value={experiments}>{plain}</Experiments.Provider>

  // One line in the top bar's empty band, so the scene under it is seen whole; the rest opens under it. The
  // experiment has a strip of its own, beside it while both fit short of the top bar's buttons, under it when not.
  const [sidebar] = usePreference('lyceo.nav.sidebar', 'open', ['open', 'rail'] as const)
  const [more, setMore] = useState(false)
  const stripLeft = bare ? 16 : (sidebar === 'open' ? SIDEBAR_OPEN : SIDEBAR_RAIL) + 18
  const controls = (
    <div
      className="pointer-events-auto fixed top-[13px] z-[60] flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-[12.5px] text-[#202d24]"
      style={{ left: stripLeft, maxWidth: `calc(100vw - ${stripLeft + 196}px)` }}
      data-dev-controls=""
    >
      <div className="flex items-center gap-2.5 rounded-full border border-[#d9cdb9] bg-[#fbf8f1]/95 py-1 pl-1.5 pr-3 shadow-[0_12px_30px_-20px_rgba(20,30,20,0.7)] backdrop-blur">
        <span className="rounded-full bg-[#7a2f14] px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#fff7ec]">Prototype · synthetic data</span>
        <select value={fixture.id} onChange={(e) => choose(e.target.value)} aria-label="Course" className="max-w-[236px] rounded-md border border-[#d9cdb9] bg-white px-2 py-1">
          {fixtures.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
        {fixture.before && (
          <button type="button" onClick={() => setAfter((a) => !a)} className="whitespace-nowrap rounded-full bg-[#1c4430] px-3 py-1 font-semibold text-[#f5f0e5]" data-dev-change="">
            {after ? 'Undo the change' : (fixture.change ?? 'Apply the change')}
          </button>
        )}
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="whitespace-nowrap text-[#3b4a3f] underline underline-offset-2">
          {more ? 'Less' : 'More'}
        </button>
        <button type="button" onClick={() => setHidden(true)} className="whitespace-nowrap text-[#5b665e] underline underline-offset-2">
          Hide
        </button>
      </div>
      {/* The experiment stays in sight, so the whole scene can be watched while it is switched. */}
      <div
        className="flex w-fit items-center gap-1 rounded-full border border-[#d9cdb9] bg-[#fbf8f1]/95 py-1 pl-1.5 pr-3 shadow-[0_12px_30px_-20px_rgba(20,30,20,0.7)] backdrop-blur"
        role="group"
        aria-label="Experiment: wind in the pictures"
        data-dev-experiments=""
      >
        <span className="rounded-full bg-[#e9dfc9] px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#5a4a22]">Experiment</span>
        <label className="ml-1 flex items-center gap-1 whitespace-nowrap">
          <input type="checkbox" checked={wind} onChange={(e) => setWind(e.target.checked)} aria-label="Wind in the pictures" /> Wind
        </label>
      </div>
      <span className="basis-full" />
      {more && (
        <div className="flex max-w-[640px] flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[#d9cdb9] bg-[#fbf8f1]/97 px-4 py-3 shadow-[0_16px_40px_-22px_rgba(20,30,20,0.7)] backdrop-blur">
          <label className="flex items-center gap-1.5">
            Name on the pedestal
            <input value={name ?? stage.detail.course.name} onChange={(e) => setName(e.target.value)} className="w-[220px] rounded-md border border-[#d9cdb9] bg-white px-2 py-1" />
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={living} onChange={(e) => setLiving(e.target.checked)} /> Living pictures
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={foliage} onChange={(e) => setFoliage(e.target.checked)} /> Hanging foliage
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={reduced} onChange={(e) => setReduced(e.target.checked)} /> Reduced motion
          </label>
          <FrameMeter className="text-[#5b665e]" />
          <div className="flex basis-full flex-col gap-1.5 border-t border-[#e4dccb] pt-2.5">
            <p className="text-[12px] leading-snug text-[#4d5a51]" data-dev-framing="">
              <b className="font-semibold text-[#5a4a22]">Framing.</b> The whole tree is the approved overview, shown whole: as small as it can be drawn and still cover the scene, framed
              against the window so the menu at the left opens and closes over it without moving it.
            </p>
            <p className="text-[12px] leading-snug text-[#4d5a51]">
              <b className="font-semibold text-[#5a4a22]">Wind.</b> Off, the pictures’ foliage holds still and they stop drifting by themselves. They still answer the pointer and the
              camera, their light still breathes, and the golden thread, the dust and the hanging foliage carry on.
            </p>
          </div>
          <p className="basis-full text-[12px] leading-snug text-[#4d5a51]">
            {fixture.note} Nothing here is a student’s data; no request is made and no model is called.
          </p>
        </div>
      )}
      {note && <p className="max-w-[640px] basis-full rounded-xl bg-[#7a2f14] px-3 py-1.5 text-[12px] text-[#fff7ec]">{note}</p>}
    </div>
  )

  return (
    <>
      {bare ? (
        <div className="relative h-dvh bg-[#33402b] text-[#202d24]">{tree}</div>
      ) : (
        <StaticAcademy courses={courses} details={details}>
          <AcademyShell>{tree}</AcademyShell>
        </StaticAcademy>
      )}
      {hidden ? (
        <button
          type="button"
          onClick={() => setHidden(false)}
          className="fixed top-[13px] z-[60] rounded-full border border-[#d9cdb9] bg-[#fbf8f1]/90 px-3 py-1.5 text-[12px] text-[#202d24]"
          style={{ left: stripLeft }}
        >
          Prototype · synthetic data
        </button>
      ) : (
        controls
      )}
    </>
  )
}
