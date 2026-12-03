'use client'

// The inspector beside the tree: what the records say about the branch or skill selected, in the student's words,
// and what they can do next. It shows the policy's own state and sentence, the evidence there is, and nothing the
// records don't hold: no percentage, no prerequisite, no relation between skills.

import { useState } from 'react'
import { lectureRead, type AcademicCourse, type AcademicSkill } from '../../lib/knowledge-tree/academic'
import type { TreeAction } from '../../lib/knowledge-tree/interaction'
import { inGrowthOrder, leavesUnder, OTHER_GROUP, type TreeStructure } from '../../lib/knowledge-tree/structure'
import { branchFinish, confirmedLine, LEAF_FINISH, tallyUnder, type Tally } from '../../lib/knowledge-tree/summary'
import { shortDay, STATE_LABEL, type Facet } from '../../lib/mastery'
import { MIN_QUESTIONS } from '../../lib/study'
import { StateChip } from '../study/Closure'
import { BookGlyph, CheckGlyph, ChevronLeft, GroupGlyph, PlayIcon, SprigGlyph } from './glyphs'

export type TreeActions = {
  /** Opens a lecture in the Learning Workspace (where it was left). */
  openLecture: (lectureId: number) => void
  /** Starts a Quick Check (or a Guided Review). Null where none can be started (the gallery). */
  quickCheck: ((o: { skillIds?: number[]; materialId?: number; mode?: 'quick_check' | 'guided_review' }) => Promise<void>) | null
  /** Where a lecture is added to the course. */
  addMaterialHref: string | null
}

const FACET: Record<Facet, string> = {
  conceptual: 'Explain the idea',
  procedural: 'Carry out its steps',
  application: 'Use it in a new situation',
}

/** What a branch's parts are called, by what they stand for in the records (or in an outline). */
const PARTS: Record<string, string> = { skill: 'Skills', concept: 'Concepts', topic: 'Areas', lecture: 'Lectures' }

const PRIMARY =
  'inline-flex w-full items-center justify-center gap-2.5 rounded-[14px] bg-[#1c4430] px-4 py-3 text-[0.9rem] font-semibold text-[#f5f0e5] shadow-[0_8px_18px_-10px_rgba(20,45,20,0.8)] transition-colors hover:bg-[#245238] disabled:opacity-60'
const SECONDARY =
  'inline-flex w-full items-center justify-center gap-2 rounded-[14px] border border-[#dcc9a3] bg-[#fffbf4] px-4 py-2.5 text-[0.88rem] font-semibold text-[#1c4430] transition-colors hover:border-[#c3a364] disabled:opacity-60'

export function TreeInspector({
  course,
  structure,
  tallies,
  selected,
  act,
  actions,
}: {
  course: AcademicCourse
  structure: TreeStructure
  tallies: Record<string, Tally>
  selected: string
  act: (a: TreeAction) => void
  actions: TreeActions
}) {
  const node = structure.nodes[selected]
  if (!node || node.kind === 'root') return null
  return (
    <aside className="tok-panel" data-tok-panel="" data-tok-scroll="" aria-label={node.kind === 'leaf' ? `Skill: ${node.label}` : node.label}>
      {node.kind === 'leaf' ? (
        <SkillPanel course={course} structure={structure} id={selected} act={act} actions={actions} />
      ) : (
        <BranchPanel course={course} structure={structure} tally={tallies[selected]} id={selected} act={act} actions={actions} />
      )}
    </aside>
  )
}

function Back({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="-ml-1 inline-flex max-w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-[0.8rem] font-medium text-[#3b4a3f] hover:text-[#193d2b]">
      <ChevronLeft />
      <span className="truncate">{label}</span>
    </button>
  )
}

function useStart(actions: TreeActions) {
  const [starting, setStarting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const start = async (o: { skillIds?: number[]; materialId?: number }) => {
    if (!actions.quickCheck) return
    setStarting(true)
    setProblem(null)
    try {
      await actions.quickCheck(o)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not start the Quick Check.')
      setStarting(false)
    }
  }
  return { starting, problem, start }
}

function lectureOf(course: AcademicCourse, id: string | null) {
  if (!id?.startsWith('lecture:')) return null
  return course.lectures.find((l) => l.id === Number(id.slice('lecture:'.length))) ?? null
}

function BranchPanel({
  course,
  structure,
  tally,
  id,
  act,
  actions,
}: {
  course: AcademicCourse
  structure: TreeStructure
  tally: Tally
  id: string
  act: (a: TreeAction) => void
  actions: TreeActions
}) {
  const node = structure.nodes[id]
  const lecture = lectureOf(course, id)
  const { starting, problem, start } = useStart(actions)
  const finish = branchFinish(tally)
  const kids = inGrowthOrder(structure, node.children)
  const read = lecture ? lectureRead(lecture) : false
  // A branch on another branch (a concept in an area) goes back to it; a main branch, to the whole tree.
  const above = node.parent && structure.nodes[node.parent]?.kind === 'branch' ? structure.nodes[node.parent] : null
  const partsTitle = PARTS[structure.nodes[kids[0]]?.ref.kind ?? 'skill'] ?? 'Parts'
  return (
    <>
      {above ? <Back label={above.label} onClick={() => act({ type: 'back' })} /> : <Back label="Tree of Knowledge" onClick={() => act({ type: 'reset' })} />}
      <div className="mt-3 flex items-start gap-3.5">
        <span className="tok-panel-tile" data-finish={finish}>
          {lecture ? <BookGlyph size={24} /> : <GroupGlyph size={22} />}
        </span>
        <div className="min-w-0">
          {node.caption && <p className="tok-section-title">{node.caption}</p>}
          <h2 className="mt-1 font-display text-[1.5rem] font-semibold leading-[1.15] text-[#193d2b]">{node.label}</h2>
        </div>
      </div>
      {id === OTHER_GROUP && (
        <p className="mt-3 text-[0.86rem] leading-relaxed text-[#45524a]">
          {structure.strategy === 'lectures'
            ? 'Skills from assignments, readings and other materials that no lecture of this course teaches yet.'
            : 'Skills that aren’t placed in an area of the course yet.'}
        </p>
      )}

      <dl className="mt-4 space-y-2.5 rounded-[16px] border border-[#ebe1cf] bg-white/70 px-4 py-3 text-[0.86rem]">
        {lecture && (
          <div className="flex justify-between gap-3">
            <dt className="text-[#5b665e]">Reading</dt>
            <dd className="text-right font-medium text-[#203027]">
              {lecture.sections === 0 ? 'Not opened yet' : read ? 'Read' : `${lecture.completed} of ${lecture.sections} sections read`}
            </dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt className="text-[#5b665e]">Skills</dt>
          <dd className="text-right font-medium text-[#203027]">{tally.skills ? confirmedLine(tally) : 'None mapped yet'}</dd>
        </div>
        {tally.parts.filter((p) => p.state !== 'confirmed').length > 0 && (
          <div className="flex justify-between gap-3">
            <dt className="text-[#5b665e]">The rest</dt>
            <dd className="text-right text-[#203027]">
              {tally.parts
                .filter((p) => p.state !== 'confirmed')
                .map((p) => `${p.count} ${p.label}`)
                .join(' · ')}
            </dd>
          </div>
        )}
      </dl>

      <div className="mt-4 space-y-2.5">
        {lecture && (
          <button type="button" className={PRIMARY} onClick={() => actions.openLecture(lecture.id)}>
            <PlayIcon />
            {read ? 'Review Lesson' : 'Continue Learning'}
          </button>
        )}
        {tally.skills > 0 && actions.quickCheck && (
          <>
            <button
              type="button"
              className={SECONDARY}
              disabled={starting}
              onClick={() =>
                start(lecture ? { materialId: lecture.id } : { skillIds: leavesUnder(structure, id).map((k) => Number(k.slice('skill:'.length))) })
              }
            >
              {starting ? 'Writing questions' : lecture ? 'Quick Check on this lecture' : 'Quick Check on these skills'}
            </button>
            <p className="px-1 text-[0.76rem] leading-snug text-[#66705f]">
              Asks about {lecture ? 'this lecture’s skills' : 'these skills'} first. With fewer than {MIN_QUESTIONS} of them, it adds
              other skills of the course that aren’t confirmed yet.
            </p>
          </>
        )}
        {problem && (
          <p role="alert" className="text-[0.82rem] text-[#8a3b1c]">
            {problem}
          </p>
        )}
      </div>

      {kids.length > 0 && (
        <section className="mt-5">
          <h3 className="tok-section-title">{partsTitle}</h3>
          <ul className="mt-2 space-y-1">
            {kids.map((k) =>
              structure.nodes[k].kind === 'leaf' ? (
                <SkillRow key={k} structure={structure} id={k} onOpen={() => act({ type: 'open', id: k })} />
              ) : (
                <PartRow key={k} structure={structure} id={k} onOpen={() => act({ type: 'open', id: k })} />
              ),
            )}
          </ul>
        </section>
      )}
    </>
  )
}

/** A branch inside the branch shown (a concept in an area): its name and its share of skills confirmed, in words. */
function PartRow({ structure, id, onOpen }: { structure: TreeStructure; id: string; onOpen: () => void }) {
  const n = structure.nodes[id]
  const t = tallyUnder(structure, id)
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left text-[0.86rem] text-[#203027] hover:bg-[#f1eadb]">
        <span className="tok-panel-tile !h-[22px] !w-[22px] !rounded-full" data-finish={branchFinish(t)} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{n.label}</span>
        <span className="flex-none text-[0.74rem] text-[#6b7268]">{t.skills ? `${t.counts.confirmed} of ${t.skills} confirmed` : 'No skills yet'}</span>
      </button>
    </li>
  )
}

function SkillRow({ structure, id, onOpen }: { structure: TreeStructure; id: string; onOpen: () => void }) {
  const n = structure.nodes[id]
  const state = n.state ?? 'new'
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left text-[0.86rem] text-[#203027] hover:bg-[#f1eadb]">
        <span className="tok-panel-tile !h-[22px] !w-[22px] !rounded-full" data-finish={LEAF_FINISH[state]} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{n.label}</span>
        <span className="flex-none text-[0.74rem] text-[#6b7268]">{STATE_LABEL[state]}</span>
      </button>
    </li>
  )
}

function SkillPanel({
  course,
  structure,
  id,
  act,
  actions,
}: {
  course: AcademicCourse
  structure: TreeStructure
  id: string
  act: (a: TreeAction) => void
  actions: TreeActions
}) {
  const node = structure.nodes[id]
  const skill: AcademicSkill | undefined = course.skills.find((s) => `skill:${s.id}` === id)
  const parent = node.parent ? structure.nodes[node.parent] : null
  // On a lecture's branch, that lecture. In another hierarchy (areas and concepts), the first lecture that teaches it.
  const ownLecture = lectureOf(course, node.parent)
  const lecture = ownLecture ?? lectureOf(course, node.alsoIn.find((h) => h.startsWith('lecture:')) ?? null)
  const under = ownLecture ? ownLecture.title : parent && parent.id !== OTHER_GROUP && parent.kind === 'branch' ? parent.label : null
  const { starting, problem, start } = useStart(actions)
  if (!skill) return null
  const state = skill.state
  const ev = skill.evidence
  const siblings = parent ? inGrowthOrder(structure, parent.children).filter((c) => c !== id) : []
  const elsewhere = node.alsoIn
    .map((h) => {
      const num = Number(h.split(':')[1])
      return course.materials.find((m) => m.id === num)?.title ?? null
    })
    .filter((t): t is string => !!t)
  const read = lecture ? lectureRead(lecture) : false
  // Marks only where there is evidence to read them from; with none, the facets are only named.
  const marks = skill.shownFacets !== null && !!ev && ev.answers > 0
  return (
    <>
      <Back label={parent?.label ?? 'Tree of Knowledge'} onClick={() => act({ type: 'back' })} />
      <div className="mt-3 flex items-start gap-3.5">
        <span className="tok-panel-tile" data-finish={LEAF_FINISH[state]}>
          <SprigGlyph size={24} />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-[1.36rem] font-semibold leading-[1.15] text-[#193d2b]">{skill.name}</h2>
          {under && <p className="tok-section-title mt-1.5 truncate">{under}</p>}
        </div>
      </div>
      {skill.description && <p className="mt-2.5 text-[0.88rem] leading-relaxed text-[#36443a]">{skill.description}</p>}

      <div className="mt-4 rounded-[16px] border border-[#ebe1cf] bg-white/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <StateChip state={state} label={skill.stateLabel} />
          {skill.confirmedOn && state === 'confirmed' && <span className="text-[0.78rem] text-[#5b665e]">since {shortDay(skill.confirmedOn)}</span>}
          {skill.reviewDueOn && (state === 'confirmed' || state === 'review') && (
            <span className="text-[0.78rem] text-[#5b665e]">
              review {state === 'review' ? 'due' : 'on'} {shortDay(skill.reviewDueOn)}
            </span>
          )}
        </div>
        <p className="mt-2 text-[0.86rem] leading-relaxed text-[#203027]">{skill.reason}</p>
        {skill.next && <p className="mt-1 text-[0.84rem] leading-relaxed text-[#4d5a51]">{skill.next}</p>}
      </div>

      {skill.facets.length > 0 && (
        <section className="mt-4">
          <h3 className="tok-section-title">What it involves</h3>
          <ul className="mt-2 space-y-1.5 text-[0.86rem] text-[#203027]">
            {skill.facets.map((f) => {
              const shown = marks && skill.shownFacets!.includes(f)
              return (
                <li key={f} className="flex items-center gap-2.5">
                  {marks ? (
                    <span
                      className={`grid h-[18px] w-[18px] flex-none place-items-center rounded-full ${shown ? 'bg-[#1f6d38] text-white' : 'border-[1.5px] border-[#c9bfa9]'}`}
                      aria-hidden="true"
                    >
                      {shown && <CheckGlyph size={10} />}
                    </span>
                  ) : (
                    <span className="h-[6px] w-[6px] flex-none rounded-full bg-[#b3a688]" aria-hidden="true" />
                  )}
                  <span>
                    {FACET[f]}
                    {marks && <span className="tok-sr">{shown ? ': shown in an answer on your own' : ': not shown on your own yet'}</span>}
                  </span>
                </li>
              )
            })}
          </ul>
          {marks && <p className="mt-1.5 text-[0.74rem] text-[#6b7268]">A check: at least one right answer of that kind, on your own.</p>}
        </section>
      )}

      <div className="mt-5 space-y-2.5">
        {lecture && (
          <button type="button" className={PRIMARY} onClick={() => actions.openLecture(lecture.id)}>
            <PlayIcon />
            {read ? 'Review Lesson' : 'Continue Learning'}
          </button>
        )}
        {actions.quickCheck && (
          <>
            <button type="button" className={SECONDARY} disabled={starting} onClick={() => start({ skillIds: [skill.id] })}>
              {starting ? 'Writing questions' : 'Quick Check, starting here'}
            </button>
            <p className="px-1 text-[0.76rem] leading-snug text-[#66705f]">
              Starts with this skill and may add up to {MIN_QUESTIONS - 1} other skills of the course that aren’t confirmed yet.
            </p>
          </>
        )}
        {problem && (
          <p role="alert" className="text-[0.82rem] text-[#8a3b1c]">
            {problem}
          </p>
        )}
      </div>

      <section className="mt-5">
        <h3 className="tok-section-title">Evidence</h3>
        {ev && ev.answers > 0 ? (
          <ul className="mt-2 space-y-1 text-[0.86rem] text-[#203027]">
            <li>
              {ev.answers} {ev.answers === 1 ? 'answer' : 'answers'} graded, {ev.onOwn} on your own
              {ev.days > 1 ? `, on ${ev.days} different days` : ''}
            </li>
            {skill.lastAnswerDay && <li className="text-[#4d5a51]">Last answer {shortDay(skill.lastAnswerDay)}</li>}
            {ev.uncertain > 0 && (
              <li className="text-[#4d5a51]">
                {ev.uncertain} more {ev.uncertain === 1 ? 'answer isn’t' : 'answers aren’t'} counted: the grading was uncertain.
              </li>
            )}
          </ul>
        ) : (
          <p className="mt-2 text-[0.86rem] text-[#4d5a51]">No answers yet. A Quick Check is how this skill starts to count.</p>
        )}
      </section>

      {elsewhere.length > 0 && (
        <section className="mt-5">
          <h3 className="tok-section-title">{ownLecture || !under ? 'Also taught in' : 'Taught in'}</h3>
          <ul className="mt-2 space-y-1 text-[0.86rem] text-[#203027]">
            {elsewhere.map((t) => (
              <li key={t} className="truncate">
                {t}
              </li>
            ))}
          </ul>
        </section>
      )}

      {siblings.length > 0 && (
        <section className="mt-5">
          <h3 className="tok-section-title">{ownLecture ? 'In this lecture' : parent?.ref.kind === 'concept' ? 'In this concept' : 'Alongside it'}</h3>
          <ul className="mt-2 space-y-1">
            {siblings.map((k) => (
              <SkillRow key={k} structure={structure} id={k} onOpen={() => act({ type: 'open', id: k })} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
