'use client'

import { useId } from 'react'
import { DEPTH_DESCRIPTION, DEPTH_LABEL, DEPTHS, type TechnicalDepth } from '../../lib/depth'

// The technical depth a lecture is taught at: a choice before Lyceo writes the lesson, and a quiet control beside the
// lesson's progress afterwards. A radio group, so it reads and works as one choice from the keyboard (arrow keys move
// and choose, as for any radio group).

type Props = {
  value: TechnicalDepth
  onChange: (depth: TechnicalDepth) => void
  disabled?: boolean
}

function move(value: TechnicalDepth, step: number): TechnicalDepth {
  const i = DEPTHS.indexOf(value)
  return DEPTHS[(i + step + DEPTHS.length) % DEPTHS.length]
}

/** Low, Medium and High as three options with what each does, for choosing before the lesson is written. */
export function DepthChoice({ value, onChange, disabled }: Props) {
  const name = useId()
  return (
    <fieldset disabled={disabled} className="mt-5">
      <legend className="text-[0.92rem] font-semibold text-[#1d1c19]">Technical depth</legend>
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
        {DEPTHS.map((d) => (
          <label
            key={d}
            className={`cursor-pointer rounded-[14px] border px-4 py-3 transition-colors focus-within:ring-2 focus-within:ring-gold/60 ${
              value === d ? 'border-grove bg-[#f3f1e4]' : 'border-[#e6d9c4] bg-[#fffdf8] hover:border-[#cbb68f]'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={d}
              checked={value === d}
              onChange={() => onChange(d)}
              className="sr-only"
            />
            <span className="flex items-center gap-2 font-display text-[1.05rem] font-semibold text-[#1d1c19]">
              <span
                aria-hidden="true"
                className={`size-2.5 rounded-full ${value === d ? 'bg-grove' : 'border border-[#bfae8c]'}`}
              />
              {DEPTH_LABEL[d]}
            </span>
            <span className="mt-1 block text-[0.86rem] leading-snug text-ink-soft">{DEPTH_DESCRIPTION[d]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Low | Medium | High, compact, beside the lesson's progress. */
export function DepthSwitch({ value, onChange, disabled }: Props) {
  const label = useId()
  return (
    <div className="flex items-center gap-2.5">
      <span id={label} className="text-[0.82rem] text-ink-soft">
        Technical depth
      </span>
      <div
        role="radiogroup"
        aria-labelledby={label}
        className="flex rounded-full border border-[#e4d6bf] bg-[#fffaf3] p-0.5"
        onKeyDown={(e) => {
          if (disabled) return
          const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
          if (!step) return
          e.preventDefault()
          const next = move(value, step)
          onChange(next)
          e.currentTarget.querySelector<HTMLButtonElement>(`[data-depth="${next}"]`)?.focus()
        }}
      >
        {DEPTHS.map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={value === d}
            data-depth={d}
            tabIndex={value === d ? 0 : -1}
            disabled={disabled}
            title={DEPTH_DESCRIPTION[d]}
            onClick={() => value !== d && onChange(d)}
            className={`rounded-full px-3 py-1 text-[0.8rem] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold disabled:opacity-60 ${
              value === d ? 'bg-grove text-ivory' : 'text-[#4a473f] hover:text-grove'
            }`}
          >
            {DEPTH_LABEL[d]}
          </button>
        ))}
      </div>
    </div>
  )
}
