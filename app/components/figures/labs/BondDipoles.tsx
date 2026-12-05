'use client'

import { useState } from 'react'
import { Arrow, BLUE, Label, Line, list, ORANGE, pointsAttr, projector, radians, Slider, Sphere, Stage, Tabs, Values, type Spot } from './kit'

// When do bond dipoles cancel? Two equally strong bond dipoles at an angle, added as vectors: water (bent, so they
// add), carbon dioxide (linear, so they cancel), and an angle to choose. The resultant is given beside one bond's
// dipole: it shows the geometry and predicts no measured value.

const MOLECULES = ['Water · H₂O', 'Carbon dioxide · CO₂', 'Custom angle']
const ATOM_COLORS: Record<string, string[]> = {
  O: ['#f9c9b4', '#c77858', '#86412f'],
  C: ['#d3dedb', '#667f75', '#354c44'],
  H: ['#e2f1fb', '#7da5b7', '#4f7588'],
  X: ['#def0e2', '#7aa78c', '#466c56'],
}

/** The two bonds' directions for an angle between them; turned around where the dipoles point toward the centre. */
function bondDirections(angle: number, inward: boolean) {
  const half = radians(angle / 2)
  const left = [-Math.sin(half), 0, Math.cos(half)]
  const right = [Math.sin(half), 0, Math.cos(half)]
  return [left, right].map((i) => i.map((s) => (inward ? -s : s)))
}

function MoleculeScene({ angle, kind, arrows }: { angle: number; kind: number; arrows: boolean }) {
  const water = kind === 0
  const bonds = bondDirections(angle, false)
  const symbols = kind === 0 ? ['O', 'H'] : kind === 1 ? ['C', 'O'] : ['X', 'X']
  return (
    <Stage title="Molecular geometry and bond dipoles" initial={[-20, 15]}>
      {(s, l) => {
        const c = projector(s, l, 90, [260, 198])
        const u = c([0, 0, 0])
        const m = [
          {
            at: u,
            symbol: symbols[0],
            r: 27,
          },
          ...bonds.map((p) => ({
            at: c(p.map((h) => h * 1.65)),
            symbol: symbols[1],
            r: kind === 0 ? 17 : 23,
          })),
        ]
        const f = list(45, (p) => {
          const h = radians(-angle / 2 + (angle * p) / 44)
          return c([Math.sin(h) * 0.6, 0, Math.cos(h) * 0.6])
        })
        return (
          <>
            {bonds.map((p, h) => (
              <g key={h}>
                <Line a={u} b={m[1 + h].at} stroke="#88a89b" strokeWidth="11" strokeLinecap="round" />
                <Line a={u} b={m[1 + h].at} stroke="#c5dace" strokeWidth="4" />
              </g>
            ))}
            <polyline points={pointsAttr(f)} fill="none" stroke="#7e977f" strokeWidth="1.3" strokeDasharray="3 3" />
            {[...m]
              .sort((p, h) => h.at[2] - p.at[2])
              .map((p, h) => (
                <Sphere at={p.at} r={p.r} colors={ATOM_COLORS[p.symbol]} label={p.symbol} key={h} />
              ))}
            {arrows &&
              bonds.map((p, h) => {
                const g = (b: number) => c([p[0] * b, -0.26, p[2] * b + 0.1])
                return <Arrow a={g(water ? 1.23 : 0.42)} b={g(water ? 0.42 : 1.23)} color={BLUE} width={2.8} key={h} />
              })}
            <Label at={[260, 274]}>{angle}° bond angle</Label>
          </>
        )
      }}
    </Stage>
  )
}

function DipoleVectors({ angle, inward }: { angle: number; inward: boolean }) {
  const bonds = bondDirections(angle, inward)
  const origin = [248, 155]
  const place = (l: number[]): Spot => [origin[0] + l[0] * 74, origin[1] - l[2] * 74]
  const sum = [0, 0, bonds[0][2] + bonds[1][2]]
  const tip = place(sum)
  return (
    <svg viewBox="0 0 520 310" role="img" aria-label="Two equal bond vectors and their sum">
      {bonds.map((l, c) => (
        <g key={c}>
          <Line a={place(l)} b={tip} stroke="#9fb9bc" strokeDasharray="4 4" />
          <Arrow a={origin} b={place(l)} color={BLUE} />
        </g>
      ))}
      {Math.abs(sum[2]) > 0.000001 ? (
        <Arrow a={origin} b={tip} color={ORANGE} width={3.3} />
      ) : (
        <circle cx={origin[0]} cy={origin[1]} r="7" fill="white" stroke={ORANGE} strokeWidth="3" />
      )}
      <Label at={[260, 295]}>{angle === 180 ? 'Equal and opposite: the vector sum is zero.' : 'The orange arrow is the vector sum.'}</Label>
    </svg>
  )
}

export default function BondDipoles() {
  const [molecule, setMolecule] = useState(0)
  const [custom, setCustom] = useState(120)
  const [tab, setTab] = useState(0)
  const [arrows, setArrows] = useState(true)
  const angle = [104.5, 180, custom][molecule]
  const net = Math.cos(radians(angle / 2)) * 2
  return (
    <>
      <p>Compare two equally strong bond dipoles. Follow their directions toward the more electronegative atoms, then add them as vectors.</p>
      <p className="ml-predict">Predict first. Can a molecule have polar bonds and a zero net dipole?</p>
      <Tabs items={['3D molecule', 'Vector diagram']} current={tab} set={setTab} />
      <div className="ml-grid">
        <div>
          {tab ? <DipoleVectors angle={angle} inward={molecule === 0} /> : <MoleculeScene angle={angle} kind={molecule} arrows={arrows} />}
          <p className="ml-hint">
            {tab ? 'Each blue arrow has length 1 in bond units.' : 'Blue arrows show bond polarity. Rods mark bond directions.'}
          </p>
        </div>
        <div>
          <div className="ml-formula">|μ₁ + μ₂| = 2μ cos(θ/2)</div>
          <Values
            rows={[
              ['Bond angle', angle + '°'],
              ['Resultant / one bond dipole', net.toFixed(2) + '×'],
              ['Cancellation', angle === 180 ? 'Complete' : angle === 0 ? 'None' : 'Partial'],
            ]}
          />
          <label className="ml-select">
            Molecular geometry
            <select value={molecule} onChange={(m) => setMolecule(+m.target.value)}>
              {MOLECULES.map((m, f) => (
                <option value={f} key={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          {molecule === 2 && <Slider label="Hypothetical bond angle" value={custom} change={setCustom} min={60} max={180} display={angle + '°'} />}
          {!tab && (
            <label className="ml-check">
              <input type="checkbox" checked={arrows} onChange={(m) => setArrows(m.target.checked)} /> Show bond dipoles
            </label>
          )}
        </div>
      </div>
      <details>
        <summary>In words</summary>
        <p>
          {molecule === 0
            ? 'Water is bent. The components along its symmetry axis add, so the molecule is polar.'
            : molecule === 1
              ? 'Carbon dioxide is linear. Its two polar C–O bonds point in opposite directions and cancel.'
              : 'This hypothetical molecule isolates the effect of angle. As its equal bond dipoles approach opposite directions, their vector sum approaches zero.'}{' '}
          The magnitude is relative to one bond dipole. It illustrates geometry rather than predicting a measured value in debyes.{' '}
          <a href="https://openstax.org/books/chemistry/pages/7-6-molecular-structure-and-polarity" target="_blank" rel="noreferrer">
            Molecular structure and polarity · OpenStax
          </a>
        </p>
      </details>
    </>
  )
}
