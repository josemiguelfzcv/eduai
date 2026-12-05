import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import Atlas3d from '../../app/components/figures/Atlas3d'
import Figure from '../../app/components/figures/Figure'
import { FigureLibrary } from '../../app/components/figures/FigureLibrary'
import BondDipoles from '../../app/components/figures/labs/BondDipoles'
import CommuterTable from '../../app/components/figures/labs/CommuterTable'
import PlanetOrbit from '../../app/components/figures/labs/PlanetOrbit'
import ThreeWorldDrop from '../../app/components/figures/labs/ThreeWorldDrop'
import { atlasModel } from '../../app/lib/figures/atlas'
import { atlas3d, atlasSpec } from '../../app/lib/figures/atlas3d'
import { labSpec } from '../../app/lib/figures/labs'

// The catalog model and the labs drawn to strings, without a browser: what a student and a screen reader are given
// before anything is moved.

const root = join(import.meta.dirname, '../..')
const readSource = (path: string) => readFileSync(join(root, path), 'utf8')
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('a catalog model, drawn', () => {
  const spec = atlasSpec('energy-track')
  const model = atlasModel('energy-track')!
  const html = renderToStaticMarkup(<Atlas3d spec={spec} state={atlas3d.initial(spec)} onChange={() => {}} expanded={false} />)

  test('is a drawing with a name, to turn with the pointer or the arrow keys', () => {
    assert.match(html, /<div class="atlas-model" data-model="energy-track">/)
    assert.match(html, /<canvas role="img" tabindex="0" aria-label="Energy on a track in 3D\. Drag or use arrow keys to rotate\." aria-describedby="[^"]+"/)
    for (const label of ['Rotate left', 'Rotate right', 'Tilt up', 'Tilt down', 'Zoom out', 'Zoom in']) assert.ok(html.includes(`aria-label="${label}"`), label)
    assert.doesNotMatch(html, /disabled/, 'at 100% it can be zoomed both ways')
  })

  test('has three steps, the first one open, and says that step’s sentence under the drawing', () => {
    assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 1)
    assert.match(html, /<button type="button" aria-pressed="true">Step 1<\/button><button type="button" aria-pressed="false">Step 2<\/button><button type="button" aria-pressed="false">Step 3<\/button>/)
    assert.ok(html.includes(`aria-live="polite">${model.notes[0]}</p>`))
    const last = renderToStaticMarkup(<Atlas3d spec={spec} state={{ step: 2, yaw: 0, pitch: 20, zoom: 150 }} onChange={() => {}} expanded={false} />)
    assert.ok(last.includes(`aria-live="polite">${model.notes[2]}</p>`))
    assert.match(last, /aria-label="Zoom in" disabled=""/)
  })
})

describe('the labs, drawn', () => {
  test('one drop, three worlds: the three times to land are computed from the height', () => {
    const text = words(renderToStaticMarkup(<ThreeWorldDrop />))
    // From 5 m: the square root of 2h/g on Earth (9.8), Mars (3.7) and the Moon (1.62).
    assert.match(text, /Earth · time to land 1\.01 s/)
    assert.match(text, /Mars · time to land 1\.64 s/)
    assert.match(text, /Moon · time to land 2\.48 s/)
    assert.match(text, /Predict first\. When the ball on Earth lands, how high will the Moon’s ball still be\?/)
    // At 0.70 s: 5 - g t²/2.
    assert.match(text, /2\.60 m above the ground on Earth, 4\.09 m on Mars and 4\.60 m on the Moon/)
  })

  test('gravity along an orbit: distance, speed and gravity at the instant shown', () => {
    const text = words(renderToStaticMarkup(<PlanetOrbit />))
    assert.match(text, /Distance from star 0\.82 AU/)
    assert.match(text, /Speed \/ circular speed at 1 AU 1\.20×/)
    assert.match(text, /Gravity \/ gravity at 1 AU 1\.47×/)
    // The readings agree with each other: gravity is 1/r², speed² is 2/r - 1.
    assert.equal((1 / 0.8246 ** 2).toFixed(2), '1.47')
    assert.equal(Math.sqrt(2 / 0.8246 - 1).toFixed(2), '1.19')
  })

  test('bond dipoles: water’s two bonds add to 2 cos(104.5°/2) of one', () => {
    const text = words(renderToStaticMarkup(<BondDipoles />))
    assert.equal((2 * Math.cos((104.5 / 2) * (Math.PI / 180))).toFixed(2), '1.22')
    assert.match(text, /Bond angle 104\.5°/)
    assert.match(text, /Resultant \/ one bond dipole 1\.22×/)
    assert.match(text, /Cancellation Partial/)
    assert.match(text, /illustrates geometry rather than predicting a measured value in debyes/)
  })

  test('the same ten commuters: ten of the twenty who arrive early is 50%', () => {
    const html = renderToStaticMarkup(<CommuterTable />)
    const text = words(html)
    assert.match(text, /P\(C \| E\) = 10\/20/)
    assert.match(text, /Cyclists who arrive early 10/)
    assert.match(text, /People in selected group 20/)
    assert.match(text, /Cycle given early 50%/)
    assert.match(text, /There are 10 early cyclists\. Counting among early arrivals gives 10 out of 20, or 50%\./)
  })
})

describe('a figure block in a lesson', () => {
  test('that names a lab is drawn as that lab, with its name and a way to ask about it', () => {
    const html = renderToStaticMarkup(<Figure sectionId="s1" blockId="b1" raw={JSON.stringify(labSpec('planet-orbit', 'PHYS 141'))} onAsk={() => {}} />)
    assert.match(html, /<section class="maya-lab" data-lab="planet-orbit" aria-label="Figure: Gravity along a planetary orbit">/)
    assert.match(html, /<h3 aria-label="Interactive figure: Gravity along a planetary orbit">Gravity along a planetary orbit<\/h3><small>Lyceo figure · PHYS 141<\/small>/)
    assert.match(html, /<button type="button">Ask about this<\/button>/)
    assert.match(html, /<button type="button" class="ml-reset">Reset figure<\/button>/)
  })

  test('the track lab is a frame on its own page, and nothing else', () => {
    const html = renderToStaticMarkup(<Figure sectionId="s1" blockId="b1" raw={JSON.stringify(labSpec('smooth-track'))} />)
    assert.match(html, /<iframe title="Interactive cart on a frictionless track" src="\/figures\/labs\/energy-track\.html"/)
    assert.doesNotMatch(html, /srcdoc/i)
    assert.match(html, /<small>Lyceo figure · Physics<\/small>/)
    assert.doesNotMatch(html, /Ask about this/, 'no way to ask where the page gives none')
  })

  test('that names nothing known is the quiet line, never the block’s own text', () => {
    const html = renderToStaticMarkup(<Figure sectionId="s1" blockId="b1" raw={'{"type":"lab","v":1,"model":"<script>alert(1)</script>"}'} />)
    assert.doesNotMatch(html, /script|alert|maya-lab/)
  })
})

describe('the gallery of figures', () => {
  test('offers each lab and the catalog, the orbit lab open first', () => {
    const html = renderToStaticMarkup(<FigureLibrary />)
    assert.match(html, /<h1>3D figure gallery<\/h1>/)
    for (const lab of ['smooth-track', 'three-world-drop', 'planet-orbit', 'commuter-table', 'bond-dipoles', 'atlas']) assert.ok(html.includes(`href="/figure-gallery?lab=${lab}"`), lab)
    assert.match(html, /aria-current="page" href="\/figure-gallery\?lab=planet-orbit"/)
    assert.match(html, /data-lab="planet-orbit"/)
    // Where a lab belongs is whoever looks' to say: by default it is its subject, and it leads nowhere.
    assert.doesNotMatch(html, /ml-return/)
    const maya = renderToStaticMarkup(<FigureLibrary links={{ 'planet-orbit': { course: 'PHYS 141', href: '/courses/2/lectures/202' } }} />)
    assert.match(maya, /<small>Lyceo figure · PHYS 141<\/small>/)
    assert.match(maya, /<a class="ml-return" href="\/courses\/2\/lectures\/202">Open the PHYS 141 lecture →<\/a>/)
  })

  test('opens where the development galleries do, and nowhere else', () => {
    const page = readSource('app/figure-gallery/page.tsx')
    assert.match(page, /await connection\(\)\s+if \(!devGalleryOpen\(\)\) notFound\(\)/)
    assert.match(page, /robots: \{ index: false, follow: false \}/)
    assert.match(readSource('app/components/shell/Frame.tsx'), /const INSIDE = \[[^\]]*'\/figure-gallery'/)
  })
})
