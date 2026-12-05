'use client'

import { useEffect, useRef, useState } from 'react'
import { Label, Line, list, pointsAttr, projector, Slider, Sphere, Stage, Tabs } from './kit'

// One drop, three worlds: three identical balls released together from the same height on Earth, Mars and the Moon.
// Near each surface g is taken as constant and air is ignored, so each height is h0 - g t^2 / 2, computed here.

const WORLDS = [
  { name: 'Earth', g: 9.8, shade: '#267655', tile: '#bedbcc' },
  { name: 'Mars', g: 3.7, shade: '#a65635', tile: '#e4c0a8' },
  { name: 'Moon', g: 1.62, shade: '#596f81', tile: '#cfd9e2' },
]
/** How long a ball takes to fall from a height, in seconds. */
const fallTime = (height: number, g: number) => Math.sqrt((height * 2) / g)
/** How high a ball released from `height` is after `time` seconds; on the ground once it has landed. */
const heightAt = (height: number, time: number, g: number) => Math.max(0, height - (g * time * time) / 2)

type Moment = { height: number; time: number }

function DropScene({ height, time }: Moment) {
  return (
    <Stage title="Simultaneous near-surface drops on three worlds" initial={[4, 15]}>
      {(n, r) => {
        const a = projector(n, r, 72, [260, 235])
        const i = 1.88 / height
        const s = WORLDS.map((l, c) => ({
          ...l,
          x: (c - 1) * 2.05,
        })).sort((l, c) => a([c.x, 0, 0])[2] - a([l.x, 0, 0])[2])
        return (
          <>
            {s.map((l) => {
              const c = (h: number, g: number, b: number) => a([l.x + h, g, b * i])
              const u = heightAt(height, time, l.g)
              const m = c(0, 0, u)
              const f = u <= 0
              return (
                <g key={l.name}>
                  <polygon
                    points={pointsAttr(
                      [
                        [-0.64, -0.44],
                        [0.64, -0.44],
                        [0.64, 0.44],
                        [-0.64, 0.44],
                      ].map(([h, g]) => c(h, g, 0)),
                    )}
                    fill={l.tile}
                    stroke={l.shade}
                  />
                  <Line a={c(-0.4, 0.16, 0)} b={c(-0.4, 0.16, height)} stroke={l.shade} strokeWidth="2" />
                  {list(11, (h) => (
                    <Line a={c(-0.4, 0.16, (height * h) / 10)} b={c(h % 5 ? -0.32 : -0.22, 0.16, (height * h) / 10)} stroke={l.shade} key={h} />
                  ))}
                  <Line a={c(-0.4, 0.16, height)} b={c(0, 0, height)} stroke={l.shade} />
                  <Line a={c(0, 0, height)} b={m} stroke={l.shade} strokeDasharray="3 3" />
                  {list(5, (h) => {
                    const g = time - (h + 1) * 0.12
                    if (g < 0 || g >= fallTime(height, l.g)) {
                      return null
                    }
                    const b = c(0, 0, heightAt(height, g, l.g))
                    return <circle cx={b[0]} cy={b[1] - 6} r={Math.max(1, 3 - h * 0.4)} fill={l.shade} opacity=".48" key={h} />
                  })}
                  <Sphere at={[m[0], m[1] - 6]} r={7} colors={['#f9df9c', '#dc9c53', '#995c2e']} />
                  <Label at={c(0, -0.6, -height * 0.12)} fontWeight="650">
                    {l.name}
                  </Label>
                  <Label at={c(0, -0.6, -height * 0.26)} fontSize="12">
                    {f ? 'Landed' : u.toFixed(2) + ' m'}
                  </Label>
                </g>
              )
            })}
          </>
        )
      }}
    </Stage>
  )
}

function DropGraph({ height, time }: Moment) {
  const longest = fallTime(height, WORLDS[2].g)
  const x = (i: number) => 47 + (i * 428) / longest
  const y = (i: number) => 250 - (i * 193) / height
  return (
    <svg viewBox="0 0 520 310" role="img" aria-label="Height against time for all three balls">
      <Label at={[47, 27]} anchor="start">
        Height above ground (m)
      </Label>
      {[0, 0.25, 0.5, 0.75, 1].map((i) => (
        <g key={i}>
          <Line a={[47, y(i * height)]} b={[475, y(i * height)]} stroke="#dce3db" />
          <Label at={[40, y(i * height) + 4]} anchor="end">
            {+(i * height).toFixed(2)}
          </Label>
        </g>
      ))}
      {WORLDS.map((i) => {
        const s = fallTime(height, i.g)
        return (
          <g key={i.name}>
            <polyline
              points={pointsAttr(
                list(64, (l) => {
                  const c = (s * l) / 63
                  return [x(c), y(heightAt(height, c, i.g))]
                }),
              )}
              fill="none"
              stroke={i.shade}
              strokeWidth="2.5"
            />
            <circle cx={x(Math.min(time, s))} cy={y(heightAt(height, time, i.g))} r="4" fill={i.shade} />
          </g>
        )
      })}
      <Line a={[x(time), 52]} b={[x(time), 250]} stroke="#a4753c" strokeDasharray="3 3" />
      {[0, 0.25, 0.5, 0.75, 1].map((i) => (
        <Label at={[x(i * longest), 272]} key={i}>
          {(i * longest).toFixed(2)}
        </Label>
      ))}
      <Label at={[260, 298]}>Time after release (s)</Label>
    </svg>
  )
}

export default function ThreeWorldDrop() {
  const [height, setHeight] = useState(5)
  const [time, setTime] = useState(0.7)
  const [playing, setPlaying] = useState(false)
  const [tab, setTab] = useState(0)
  const duration = fallTime(height, WORLDS[2].g)
  // Where the clock stands, for the moment Play is pressed: the drop goes on from there.
  const clock = useRef(time)
  useEffect(() => {
    clock.current = time
  }, [time])
  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last: number | undefined
    let at = clock.current
    const tick = (now: number) => {
      // A tab that was away comes back with one long frame: it counts for 80 ms at most.
      if (last !== undefined) at = Math.min(duration, at + Math.min(now - last, 80) / 1000)
      last = now
      setTime(at)
      if (at < duration) frame = requestAnimationFrame(tick)
      else setPlaying(false)
    }
    const pauseWhenHidden = () => {
      if (document.hidden) setPlaying(false)
    }
    document.addEventListener('visibilitychange', pauseWhenHidden)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', pauseWhenHidden)
    }
  }, [playing, duration])
  return (
    <>
      <p>Release three identical balls at the same time and height on Earth, Mars and the Moon. The measuring sticks share one scale.</p>
      <p className="ml-predict">Predict first. When the ball on Earth lands, how high will the Moon’s ball still be?</p>
      <Tabs items={['3D drop', 'Height graph']} current={tab} set={setTab} />
      <div className="ml-grid">
        <div>
          {tab ? <DropGraph height={height} time={time} /> : <DropScene height={height} time={time} />}
          <p className="ml-hint">Earth · green   Mars · terracotta   Moon · blue-grey. Each trace ends at first contact.</p>
        </div>
        <div>
          <div className="ml-formula">h(t) = h₀ − ½gt²</div>
          <dl className="ml-values">
            {WORLDS.map((u) => (
              <div key={u.name}>
                <dt>{u.name} · time to land</dt>
                <dd>{fallTime(height, u.g).toFixed(2)} s</dd>
              </div>
            ))}
          </dl>
          <Slider
            label="Drop height"
            value={height}
            change={(u) => {
              setHeight(u)
              setTime(0)
              setPlaying(false)
            }}
            min={2}
            max={12}
            step={0.5}
            display={height.toFixed(1) + ' m'}
          />
          <Slider
            label="Time after release"
            value={time}
            change={(u) => {
              setPlaying(false)
              setTime(u)
            }}
            min={0}
            max={duration}
            step={0.001}
            display={time.toFixed(2) + ' s'}
          />
          <div className="ml-actions">
            <button
              className="ml-primary"
              onClick={() => {
                if (!playing && time >= duration) {
                  setTime(0)
                }
                setPlaying(!playing)
              }}
            >
              {playing ? 'Pause' : 'Play drop'}
            </button>
            <button
              onClick={() => {
                setPlaying(false)
                setTime(fallTime(height, WORLDS[0].g))
              }}
            >
              At Earth landing
            </button>
          </div>
        </div>
      </div>
      <details>
        <summary>In words</summary>
        <p>
          At this instant the ball is {heightAt(height, time, 9.8).toFixed(2)} m above the ground on Earth, {heightAt(height, time, 3.7).toFixed(2)} m
          on Mars and {heightAt(height, time, 1.62).toFixed(2)} m on the Moon. All three start from rest. Near the surface we take g as constant at
          9.80, 3.70 and 1.62 m/s² respectively, and ignore air resistance.{' '}
          <a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/" target="_blank" rel="noreferrer">
            Planetary fact sheet · NASA
          </a>
        </p>
      </details>
    </>
  )
}
