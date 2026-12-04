'use client'

import { decimalsOf, label as write } from '../../lib/figures/scale'
import { Rich } from './text'

// The controls figures share. Plain, labelled form controls: they work with a keyboard and a screen reader as they
// are, and they look the same in every figure.

/** Sliders set one under another, their names, tracks and values in line. */
export function Sliders({ children }: { children: React.ReactNode }) {
  return <div className="grid max-w-[36rem] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">{children}</div>
}

/** A parameter the student moves along its range. Goes inside Sliders. */
export function Slider({
  name,
  symbol,
  value,
  min,
  max,
  step,
  label,
  onChange,
}: {
  /** In words: "Mean". Left empty, the symbol alone names the slider on the page, and `label` names it for a screen reader. */
  name: string
  /** As the lesson writes it: "$\\mu$". */
  symbol?: string
  /** What it sets, in words, when the page shows only a symbol. */
  label?: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}) {
  const decimals = Math.max(decimalsOf(step), decimalsOf(min))
  return (
    <label className="contents font-sans text-[0.82rem] text-[#24231f]">
      <span className="whitespace-nowrap" aria-hidden={label ? true : undefined}>
        {name}
        {symbol && <Rich text={name ? ` ${symbol}` : symbol} />}
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        aria-valuetext={write(value, decimals)}
        className="h-7 w-full min-w-0 cursor-pointer accent-[#14704c]"
      />
      <output className="min-w-[2.6rem] text-right font-semibold tabular-nums">{write(value, decimals)}</output>
    </label>
  )
}

/** A small button in the lesson's own style. */
export function Pill({
  children,
  onClick,
  disabled,
  pressed,
  label,
  title,
  buttonRef,
}: {
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
  /** For a button that stays on or off. */
  pressed?: boolean
  /** What it does, when its content doesn't say so in words. */
  label?: string
  title?: string
  buttonRef?: React.Ref<HTMLButtonElement>
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={label}
      title={title}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 font-sans text-[0.78rem] font-medium text-grove transition-colors hover:border-gold disabled:cursor-default disabled:opacity-40 disabled:hover:border-[#dcc9a3] ${
        pressed ? 'border-grove/50 bg-grove/[0.08]' : 'border-[#dcc9a3] bg-[#fffbf4]'
      }`}
    >
      {children}
    </button>
  )
}

/**
 * A point the student drags along the plot's horizontal axis, set over the plot at its own pixel. It is a slider to
 * a keyboard and a screen reader too: arrows move it a step, Page Up and Page Down ten, Home and End to its limits.
 */
export function AxisHandle({
  label,
  value,
  min,
  max,
  step,
  text,
  left,
  top,
  color,
  toValue,
  onChange,
}: {
  label: string
  value: number
  /** How far it may go now (the other end of an interval stops it). */
  min: number
  max: number
  step: number
  /** The value in words, for a screen reader. */
  text: string
  /** Where its centre sits, in the plot's pixels. */
  left: number
  top: number
  color: string
  /** The value at a horizontal position of the pointer on the screen (clientX). */
  toValue: (clientX: number) => number
  onChange: (value: number) => void
}) {
  const move = (next: number) => onChange(Math.min(max, Math.max(min, next)))
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="horizontal"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={text}
      onKeyDown={(e) => {
        const by =
          e.key === 'ArrowLeft' || e.key === 'ArrowDown'
            ? -step
            : e.key === 'ArrowRight' || e.key === 'ArrowUp'
              ? step
              : e.key === 'PageDown'
                ? -10 * step
                : e.key === 'PageUp'
                  ? 10 * step
                  : null
        if (by !== null) move(value + by)
        else if (e.key === 'Home') move(min)
        else if (e.key === 'End') move(max)
        else return
        e.preventDefault()
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) move(toValue(e.clientX))
      }}
      onPointerUp={(e) => e.currentTarget.releasePointerCapture(e.pointerId)}
      style={{ left: left - 16, top: top - 16, touchAction: 'none' }}
      className="group/handle absolute flex size-8 cursor-ew-resize items-center justify-center rounded-full outline-none"
    >
      <span
        className="size-[15px] rounded-full border-[2.5px] shadow-[0_1px_3px_rgba(36,35,31,0.28)] transition-transform group-hover/handle:scale-110 group-focus-visible/handle:scale-125 group-focus-visible/handle:ring-2 group-focus-visible/handle:ring-[#24231f] group-focus-visible/handle:ring-offset-2 group-focus-visible/handle:ring-offset-[#fffaf3] motion-reduce:transition-none"
        style={{ borderColor: color, background: '#fffaf3' }}
      />
    </div>
  )
}
