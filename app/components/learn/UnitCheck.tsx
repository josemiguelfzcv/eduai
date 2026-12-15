'use client'

import { useEffect, useRef, type FormEvent } from 'react'
import { STUDY_ANSWER_MAX_CHARS } from '../../lib/answer-limits'
import { plainText } from '../../lib/text'
import { tallyLine, type CheckScreen, type CheckState, type CheckStep } from '../../lib/unit-check'
import { MathInline, MathText } from '../MathText'
import { LESSON_PRIMARY, LESSON_SECONDARY } from './LessonParts'

// A unit's Quick Check, drawn inside the lesson: a box of the lesson's own kind at the end of the unit, one question
// at a time. What it shows is decided in lib/unit-check.ts; this file only draws it.
//
// After an answer: the verdict, and the worked solution the question was written with. A longer explanation, with a
// new problem to try, is one press away and is written only then.

const LETTERS = 'ABCDEFGH'

/** What the graders say when a rule matched or didn't: the verdict already says it. */
const SAYS_NOTHING = new Set(['That matches.', 'That isn’t it.'])

const VERDICT: Record<string, string> = { correct: 'Right.', incorrect: 'Not quite.', partial: 'Partly right.', unclear: 'Lyceo couldn’t tell.' }

type Handlers = {
  onDraft: (itemId: string, text: string) => void
  onSubmit: (dontKnow?: boolean) => void
  onNext: () => void
  onExplain: () => void
}

export function UnitCheckCard({ state, screen, ...on }: { state: CheckState; screen: NonNullable<CheckScreen> } & Handlers) {
  const box = useRef<HTMLElement>(null)
  // What is on screen changed (the first question, a verdict, the next question): whoever is working by keyboard or
  // with a screen reader is put at the top of it, unless they have gone to work somewhere else. The page does not
  // move. The card is only ever there after the student started or reopened the check, never when the page loads.
  const showing = screen.kind === 'done' ? 'done' : `${screen.kind}:${screen.step.item.id}`
  useEffect(() => {
    const active = document.activeElement
    if (!active || active === document.body || box.current?.contains(active)) box.current?.focus({ preventScroll: true })
  }, [showing])

  if (screen.kind === 'done')
    return (
      <section ref={box} tabIndex={-1} className="lw-box lw-check" data-box="check" aria-label="Quick Check">
        <p className="lw-check-done">{tallyLine(screen.tally)}</p>
      </section>
    )

  const item = screen.step.item
  return (
    <section ref={box} tabIndex={-1} className="lw-box lw-check" data-box="check" aria-label="Quick Check">
      <header className="lw-box-head">
        <h3 className="lw-box-title">
          <span className="lw-box-kind">Quick Check</span>
          <span className="lw-box-name">{screen.label}</span>
        </h3>
      </header>
      <div className="lw-box-body" aria-live="polite">
        {screen.kind === 'question' && screen.explanation && <Explanation step={screen.explanation} titles={state.view?.materialTitles ?? {}} />}
        <MathText text={item.prompt} className="lw-check-prompt" />
        {screen.kind === 'question' ? (
          <Question state={state} step={screen.step} clarify={screen.clarify} {...on} />
        ) : (
          <Feedback state={state} screen={screen} {...on} />
        )}
      </div>
    </section>
  )
}

/** The explanation the student asked for, above the new problem that goes with it. */
function Explanation({ step, titles }: { step: CheckStep; titles: Record<string, string> }) {
  const source = step.item.sources?.[0]
  const title = source?.materialId ? titles[String(source.materialId)] : null
  const page = source?.pages?.[0]
  return (
    <div className="lw-check-explain">
      <p className="lw-check-explain-title">{step.item.round === 2 ? 'Another way to see it' : 'Here’s the idea'}</p>
      <MathText text={plainText(step.item.prompt)} className="lw-check-prompt" />
      {source && (title || page || source.quote) && (
        <p className="lw-check-source">
          {source.quote && <span>“{source.quote}” </span>}
          From {title ?? 'your material'}
          {page ? `, page ${page}` : ''}.
        </p>
      )}
    </div>
  )
}

function Question({ state, step, clarify, onDraft, onSubmit }: { state: CheckState; step: CheckStep; clarify: string | null } & Handlers) {
  const item = step.item
  const draft = state.drafts[item.id] ?? ''
  const sending = state.busy === 'answer'
  const format = item.format ?? 'short_text'
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit(false)
  }
  return (
    <form onSubmit={submit} className="mt-4">
      {clarify && (
        <p className="lw-check-ask" role="status">
          {clarify}
        </p>
      )}
      {format === 'choice' ? (
        <div role="radiogroup" aria-label="Your answer" className="lw-choices">
          {(item.choices ?? []).map((choice, i) => (
            <label key={i} className="lw-choice">
              <input type="radio" name={`check-${item.id}`} value={LETTERS[i]} checked={draft === LETTERS[i]} onChange={() => onDraft(item.id, LETTERS[i])} disabled={sending} />
              <span className="lw-choice-letter" aria-hidden="true">
                {LETTERS[i]}
              </span>
              <span className="lw-choice-text">
                <MathInline text={choice} />
              </span>
            </label>
          ))}
        </div>
      ) : format === 'short_text' ? (
        <textarea
          value={draft}
          onChange={(e) => onDraft(item.id, e.target.value)}
          rows={3}
          maxLength={STUDY_ANSWER_MAX_CHARS}
          aria-label="Your answer"
          placeholder="Your answer, in a sentence or two"
          className="lw-check-input"
          disabled={sending}
        />
      ) : (
        <input
          type="text"
          inputMode={format === 'number' ? 'decimal' : 'text'}
          autoComplete="off"
          value={draft}
          onChange={(e) => onDraft(item.id, e.target.value)}
          maxLength={STUDY_ANSWER_MAX_CHARS}
          aria-label="Your answer"
          placeholder={format === 'number' ? 'Your answer, as a number' : 'Your answer'}
          className="lw-check-input lw-check-input-short"
          disabled={sending}
        />
      )}
      {state.error && (
        <p role="alert" className="mt-3 text-[14.5px] text-terracotta">
          {state.error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="submit" disabled={sending || !draft.trim()} className={LESSON_PRIMARY}>
          {sending ? (
            <>
              <span className="spinner" aria-hidden="true" /> Checking
            </>
          ) : (
            'Check my answer'
          )}
        </button>
        <button type="button" onClick={() => onSubmit(true)} disabled={sending} className="lw-check-quiet">
          I don’t know yet
        </button>
      </div>
    </form>
  )
}

function Feedback({ state, screen, onNext, onExplain }: { state: CheckState; screen: Extract<NonNullable<CheckScreen>, { kind: 'feedback' }> } & Handlers) {
  const { result, answer, step } = screen
  const item = step.item
  const verdict = result.uncertain ? 'unclear' : result.verdict
  const missed = verdict === 'incorrect' || verdict === 'partial'
  const said = result.dontKnow ? 'Here’s how it works.' : (VERDICT[verdict] ?? 'Answered.')
  const more = result.uncertain
    ? 'The grading of this answer was uncertain, so it counts neither way.'
    : result.feedback && !result.dontKnow && !SAYS_NOTHING.has(result.feedback)
      ? result.feedback
      : null
  const given = answer?.answer?.trim() ?? ''
  const explaining = state.busy === 'explain'
  return (
    <div className="mt-4">
      {item.format === 'choice' && item.choices ? (
        <ul className="lw-choices" aria-label="The choices">
          {item.choices.map((choice, i) => {
            const picked = given.toUpperCase() === LETTERS[i]
            return (
              <li key={i} className="lw-choice" data-picked={picked ? (verdict === 'correct' ? 'right' : 'wrong') : undefined}>
                <span className="lw-choice-letter" aria-hidden="true">
                  {LETTERS[i]}
                </span>
                <span className="lw-choice-text">
                  <MathInline text={choice} />
                </span>
                {/* Said in words: which one was theirs is never left to the tint alone. */}
                {picked && <span className="lw-choice-yours">Your answer</span>}
              </li>
            )
          })}
        </ul>
      ) : (
        given && (
          <p className="lw-check-given">
            <span>Your answer</span> <MathInline text={given} />
          </p>
        )
      )}
      <p className="lw-verdict" data-verdict={verdict}>
        <strong>{said}</strong>
        {more && <> {more}</>}
      </p>
      {answer?.solution && (
        <details className="lw-check-solution" open={missed || result.dontKnow}>
          <summary>How to solve it</summary>
          <MathText text={answer.solution} className="lw-check-prompt" />
        </details>
      )}
      {screen.last && <p className="lw-check-last">That was the last question. {tallyLine(screen.tally)}</p>}
      {state.explainError && (
        <p role="alert" className="mt-3 text-[14.5px] text-terracotta">
          {state.explainError}
        </p>
      )}
      {explaining ? (
        <p className="lw-check-wait" role="status">
          <span className="spinner" aria-hidden="true" /> Writing an explanation and a new problem. This takes about half a minute.
        </p>
      ) : (
        (!screen.last || screen.canExplain) && (
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            {!screen.last && (
              <button type="button" onClick={onNext} className={LESSON_PRIMARY}>
                Next question
              </button>
            )}
            {screen.canExplain && (
              <button type="button" onClick={onExplain} className={screen.last ? LESSON_SECONDARY : 'lw-check-quiet'}>
                {item.round ? 'Explain it another way' : 'Explain it, with a new problem'}
              </button>
            )}
          </div>
        )
      )}
    </div>
  )
}
