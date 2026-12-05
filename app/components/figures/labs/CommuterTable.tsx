'use client'

import { useState } from 'react'
import { Label, Line, pointsAttr, projector, Slider, Stage, Tabs, Values } from './kit'

// The same ten commuters, two probabilities: 100 commuters, 40 who cycle and 20 who arrive early. The student chooses
// how many do both and which group to count among, and reads the conditional probability off four columns or a
// two-way table. Both group totals stay fixed, so every count shown is computed from the overlap.

const POOLS = ['Everyone', 'Early arrivals', 'Cyclists']
const GROUPS = ['Cycle · early', 'Cycle · later', 'Other · early', 'Other · later']

type Counted = { counts: number[]; keep: number[] }

/** The four groups for a number of early cyclists: cycle and early, cycle and later, other and early, other and later. */
function commuterCounts(e: number) {
  return [e, 40 - e, 20 - e, 40 + e]
}

function CommuterColumns({ counts, keep }: Counted) {
  return (
    <Stage title="Four groups of commuters" initial={[-23, 21]}>
      {(n, r) => {
        const a = projector(n, r, 75, [260, 223])
        const i = counts.map((s, l) => ({
          count: s,
          i: l,
          x: ((l % 2) - 0.5) * 2.35,
          y: (0.5 - Math.floor(l / 2)) * 2.05,
        }))
        return (
          <>
            {[-2, -1, 0, 1, 2].map((s) => (
              <g key={s}>
                <Line a={a([s, -1.95, 0])} b={a([s, 1.95, 0])} stroke="#e0e6e0" />
                <Line a={a([-2.05, s, 0])} b={a([2.05, s, 0])} stroke="#e0e6e0" />
              </g>
            ))}
            {i
              .sort((s, l) => a([l.x, l.y, 0])[2] - a([s.x, s.y, 0])[2])
              .map(({ count, i: l, x: c, y: u }) => {
                const f = count / 29
                const p = keep.includes(l)
                const h = l === 0 ? ['#db8e60', '#b86333', '#f4c6a0'] : ['#68a68c', '#46816c', '#b8d9c8']
                const g = (w: number, S: number, C: number) => [c + w * 0.53, u + S * 0.53, C]
                const b = [g(-1, -1, 0), g(1, -1, 0), g(1, 1, 0), g(-1, 1, 0)]
                const k = b
                  .map((w, S) => {
                    const C = b[(S + 1) % 4]
                    return {
                      depth: (a(w)[2] + a(C)[2]) / 2,
                      pts: [w, C, [C[0], C[1], f], [w[0], w[1], f]],
                      color: h[S % 2],
                    }
                  })
                  .sort((w, S) => S.depth - w.depth)
                const y = a([c, u, f])
                const x = a([c, u, 0])
                return (
                  <g key={l}>
                    <g opacity={p ? 1 : 0.19}>
                      {k.map((w, S) => (
                        <polygon points={pointsAttr(w.pts.map(a))} fill={w.color} stroke="#f3f6ef" strokeWidth=".7" key={S} />
                      ))}
                      <polygon points={pointsAttr(b.map(([w, S]) => a([w, S, f])))} fill={h[2]} stroke="#69917c" />
                    </g>
                    <Label at={[y[0], y[1] - 8]} fontWeight="700">
                      {count}
                    </Label>
                    <Label at={[x[0], x[1] + 20]} fontSize="11.5">
                      {GROUPS[l]}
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

function CommuterTableView({ counts: [e, t, n, r], keep }: Counted) {
  const i = [e, t, n, r].map((s, l) => (
    <td className={keep.includes(l) ? (l === 0 ? 'ml-hit' : 'ml-kept') : 'ml-muted'} key={l}>
      {s}
    </td>
  ))
  return (
    <table className="ml-table">
      <caption>Commuters in each group</caption>
      <thead>
        <tr>
          <th scope="col">Travel</th>
          <th scope="col">Early</th>
          <th scope="col">Later</th>
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Cycle</th>
          {i.slice(0, 2)}
          <td>40</td>
        </tr>
        <tr>
          <th scope="row">Other</th>
          {i.slice(2)}
          <td>60</td>
        </tr>
        <tr>
          <th scope="row">Total</th>
          <td>20</td>
          <td>80</td>
          <td>100</td>
        </tr>
      </tbody>
    </table>
  )
}

export default function CommuterTable() {
  const [both, setBoth] = useState(10)
  const [pool, setPool] = useState(1)
  const [tab, setTab] = useState(0)
  const counts = commuterCounts(both)
  const denominator = [100, 20, 40][pool]
  const keep = [
    [0, 1, 2, 3],
    [0, 2],
    [0, 1],
  ][pool]
  const percent = ((both * 100) / denominator).toFixed(1).replace(/\.0$/, '')
  const reading = ['Cycle and early', 'Cycle given early', 'Early given cycle'][pool]
  return (
    <>
      <p>Of 100 commuters, 40 cycle and 20 arrive early. The orange column counts people who do both.</p>
      <p className="ml-predict">Predict first. If the same ten people qualify, why can the answer be 50% or 25%?</p>
      <Tabs items={['3D columns', 'Two-way table']} current={tab} set={setTab} />
      <div className="ml-grid">
        <div>
          {tab ? <CommuterTableView counts={counts} keep={keep} /> : <CommuterColumns counts={counts} keep={keep} />}
          <p className="ml-hint">Height gives the number of people. Faded groups are outside the selected denominator.</p>
        </div>
        <div>
          <div className="ml-formula">
            {['P(C ∩ E)', 'P(C | E)', 'P(E | C)'][pool]} = {both}/{denominator}
          </div>
          <Values
            rows={[
              ['Cyclists who arrive early', String(both)],
              ['People in selected group', String(denominator)],
              [reading, percent + '%'],
            ]}
          />
          <label className="ml-select">
            Count among
            <select value={pool} onChange={(f) => setPool(+f.target.value)}>
              {POOLS.map((f, p) => (
                <option value={p} key={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <Slider label="Cyclists arriving early" min={0} max={20} value={both} change={setBoth} display={both + ' people'} />
        </div>
      </div>
      <details>
        <summary>In words</summary>
        <p>
          There are {both} early cyclists. Counting among {POOLS[pool].toLowerCase()} gives {both} out of {denominator}, or {percent}%. Changing the
          overlap moves people between the four columns while keeping both group totals fixed.
        </p>
      </details>
    </>
  )
}
