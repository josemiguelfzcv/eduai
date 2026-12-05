'use client'

import { useEffect, useState } from 'react'
import { Arrow, BLUE, GREEN, Label, Line, list, ORANGE, pointsAttr, projector, Slider, Sphere, Stage, Tabs, Values } from './kit'

// Gravity along a planetary orbit: one planet around a one-solar-mass star, its semimajor axis fixed at 1 AU. Where
// the planet is at a share of its year comes from Kepler's equation, solved here; distances are in AU, and speed
// and gravity are given beside their values on a circular orbit at 1 AU.

const TAU = Math.PI * 2

type Body = { p: number[]; r: number; v: number; g: number }
type Orbit = { e: number; phase: number; body: Body }

/** The planet a share `phase` of its period after its closest approach: where it is, how far, how fast, how strongly pulled. */
function orbitAt(eccentricity: number, phase: number): Body {
  const mean = TAU * phase
  let anomaly = mean
  for (let i = 0; i < 8; i++) {
    anomaly -= (anomaly - eccentricity * Math.sin(anomaly) - mean) / (1 - eccentricity * Math.cos(anomaly))
  }
  const distance = 1 - eccentricity * Math.cos(anomaly)
  return {
    p: [Math.cos(anomaly) - eccentricity, Math.sqrt(1 - eccentricity * eccentricity) * Math.sin(anomaly), 0],
    r: distance,
    v: Math.sqrt(2 / distance - 1),
    g: 1 / (distance * distance),
  }
}

function OrbitScene({ e, phase, body }: Orbit) {
  return (
    <Stage title="Planet around a star" initial={[8, 38]}>
      {(r, a) => {
        const i = projector(r, a, 163)
        const s = (p: number[]) => i([p[0] + e, p[1], 0])
        const l = s(body.p)
        const c = s([0, 0, 0])
        const u = list(161, (p) => s(orbitAt(e, p / 160).p))
        const m = [c, ...list(28, (p) => s(orbitAt(e, phase - 0.075 + (p / 27) * 0.075).p))]
        const f = s(body.p.map((p) => p * (1 - 0.3 / body.r)))
        return (
          <>
            <polygon points={pointsAttr(m)} fill="#cfe2d9" />
            <polyline points={pointsAttr(u)} fill="none" stroke={GREEN} strokeWidth="2.1" />
            {list(16, (p) => {
              const h = s(orbitAt(e, p / 16).p)
              return <circle cx={h[0]} cy={h[1]} r="2.6" fill={GREEN} key={p} />
            })}
            <Line a={c} b={l} stroke={BLUE} strokeDasharray="4 4" />
            <Sphere at={c} r={15} colors={['#ffe9a5', '#e9ac44', '#b97520']} />
            <Arrow a={l} b={f} color={ORANGE} width={3} />
            <Sphere at={l} r={8.6} colors={['#d3f3ee', '#4a9a9a', '#326876']} />
            <Label at={[c[0], c[1] + 34]}>Star</Label>
            <Label at={[l[0], l[1] - 18]}>Planet</Label>
          </>
        )
      }}
    </Stage>
  )
}

function OrbitGraph({ e, phase, body }: Orbit) {
  const x = (i: number) => 50 + i * 425
  const y = (i: number) => 238 - i * 100
  return (
    <svg viewBox="0 0 520 310" role="img" aria-label="Distance over one orbit">
      <Label at={[50, 27]} anchor="start">
        Distance from star (AU)
      </Label>
      {[0, 0.5, 1, 1.5, 2].map((i) => (
        <g key={i}>
          <Line a={[50, y(i)]} b={[475, y(i)]} stroke="#d6e3da" />
          <Label at={[42, y(i) + 4]} anchor="end">
            {i}
          </Label>
        </g>
      ))}
      <polyline fill="none" stroke={GREEN} strokeWidth="3" points={pointsAttr(list(161, (i) => [x(i / 160), y(orbitAt(e, i / 160).r)]))} />
      <Line a={[x(phase), y(body.r)]} b={[x(phase), 238]} stroke={BLUE} strokeDasharray="4 4" />
      <circle cx={x(phase)} cy={y(body.r)} r="6" fill={ORANGE} stroke="white" strokeWidth="2" />
      {[0, 0.25, 0.5, 0.75, 1].map((i) => (
        <Label at={[x(i), 259]} key={i}>
          {i * 100}%
        </Label>
      ))}
      <Label at={[263, 289]}>Elapsed fraction of the orbital period</Label>
    </svg>
  )
}

export default function PlanetOrbit() {
  const [eccentricity, setEccentricity] = useState(0.45)
  const [phase, setPhase] = useState(0.12)
  const [playing, setPlaying] = useState(false)
  const [tab, setTab] = useState(0)
  const body = orbitAt(eccentricity, phase)
  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last: number | undefined
    const tick = (now: number) => {
      // One orbit takes 14 seconds. A tab that was away comes back with one long frame: it counts for 100 ms at most.
      if (last !== undefined) {
        const passed = Math.min(now - last, 100)
        setPhase((phase) => (phase + passed / 14000) % 1)
      }
      last = now
      frame = requestAnimationFrame(tick)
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
  }, [playing])
  const jumpTo = (m: number) => {
    setPlaying(false)
    setPhase(m)
  }
  return (
    <>
      <p>Follow a planet around a one-solar-mass star. Each dot on its orbit marks the same amount of elapsed time.</p>
      <p className="ml-predict">Predict first. Where will the dots sit farthest apart?</p>
      <Tabs items={['3D orbit', 'Distance graph']} current={tab} set={setTab} />
      <div className="ml-grid">
        <div>
          {tab ? <OrbitGraph e={eccentricity} phase={phase} body={body} /> : <OrbitScene e={eccentricity} phase={phase} body={body} />}
          <p className="ml-hint">
            {tab
              ? 'The orange dot marks the same instant as the planet.'
              : 'Shaded wedge: last 7.5% of the year. Orange arrow: direction of gravity. Body sizes enlarged.'}
          </p>
        </div>
        <div>
          <div className="ml-formula">g ∝ 1/r²</div>
          <Values
            rows={[
              ['Distance from star', body.r.toFixed(2) + ' AU'],
              ['Speed / circular speed at 1 AU', body.v.toFixed(2) + '×'],
              ['Gravity / gravity at 1 AU', body.g.toFixed(2) + '×'],
            ]}
          />
          <Slider
            label="Orbital eccentricity"
            value={eccentricity}
            change={setEccentricity}
            min={0}
            max={0.65}
            step={0.01}
            display={eccentricity.toFixed(2)}
          />
          <Slider
            label="Time through orbit"
            value={phase * 100}
            change={(m) => jumpTo(m / 100)}
            min={0}
            max={100}
            step={0.1}
            display={Math.round(phase * 100) + '%'}
          />
          <div className="ml-actions">
            <button className="ml-primary" onClick={() => setPlaying(!playing)}>
              {playing ? 'Pause' : 'Play orbit'}
            </button>
            <button onClick={() => jumpTo(0)}>Closest</button>
            <button onClick={() => jumpTo(0.5)}>Farthest</button>
          </div>
        </div>
      </div>
      <details>
        <summary>In words</summary>
        <p>
          The planet covers more distance in the same time near the star. At eccentricity zero, every point is equally far from the star and speed
          stays constant. This model fixes the semimajor axis at 1 AU and ignores other bodies.{' '}
          <a href="https://science.nasa.gov/solar-system/orbits-and-keplers-laws/" target="_blank" rel="noreferrer">
            Orbits and Kepler’s laws · NASA
          </a>
        </p>
      </details>
    </>
  )
}
