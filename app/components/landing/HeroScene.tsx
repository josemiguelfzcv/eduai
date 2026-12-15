'use client'

import { useEffect, useRef } from 'react'

// The cover's picture, alive: a breeze moves its leaves, its clouds cross the sky and the low sun's rays rise and
// fall. The picture itself is drawn first, as an ordinary image; once the page is running, a canvas over it redraws
// the same picture with its leaves carried by the wind, its clouds moved along and the rays laid over the sky.
// Nothing moves for people who prefer reduced motion or where WebGL isn't available: they keep the still picture.
//
// Two small pictures, made from the cover's own by scripts/art/cover_scene.py, say what moves:
//   motion  red: how far a place may be carried by the wind. It is above zero on leaves only (and on the sky just
//           round them, so a leaf's outline can move): never on wood, stone, the hills or the temple, and no leaf is
//           carried farther than a part of its distance from the nearest of those, so nothing still is pulled along.
//           green: where the open sky is, exact to the outline of whatever stands in front of it.
//           blue: how much of the sun's rays shows there (the sky, and less over the far hills in their haze).
//   clouds  the clouds on their own, as a belt as wide as the picture that goes round: what each cloud adds to the
//           sky under it, colour by colour, for the rows of the picture the clouds cross. Besides the picture's own
//           clouds it holds them once more where the pergola hides the belt, waiting their turn.

/** Both the image and the canvas show the picture this much larger, so its very edge is never in view. */
const OVERSCAN = 1.02
const FRAME_MS = 1000 / 30
/** How fast the clouds cross, in the maps' pixels a second (the picture is 2000 of them wide). */
const CLOUD_SPEED = 9
/** Seconds the clouds take to get under way. */
const CLOUD_START = 1.5
/**
 * The wind's strength, in the maps' pixels where the map's red is 1: how far a gust leans the foliage (across,
 * down), how wide it swings to and fro, and how far its leaves flutter (two turns). Together they must stay within
 * what the map was made for (CARRY in scripts/art/cover_scene.py): the map holds every leaf to a part of its distance
 * from anything still, on the understanding that the wind never carries a leaf farther than that.
 */
export const WIND = { lean: [13, 1.4], swing: 8.6, flutter: [120, 48] } as const

/** The farthest the wind can carry a leaf, in the maps' pixels (see the shader for where each figure comes from). */
export function farthestCarry() {
  // The to-and-fro reaches 1.38 across and 0.4 down; each flutter is its strength over the spacing of its turns.
  const across = WIND.lean[0] + WIND.swing * 1.38 + WIND.flutter[0] / 33 + WIND.flutter[1] * (1 / 28 + 1 / 47)
  const down = WIND.lean[1] + WIND.swing * 0.4 + WIND.flutter[0] / 37 + WIND.flutter[1] * (1 / 26 + 1 / 55)
  return Math.hypot(across, down)
}
const n = (value: number) => value.toFixed(1)

const VERTEX = `
attribute vec2 corner;
varying vec2 uv;
void main() {
  uv = vec2(corner.x * 0.5 + 0.5, 0.5 - corner.y * 0.5);
  gl_Position = vec4(corner, 0.0, 1.0);
}`

const FRAGMENT = `
precision highp float;
uniform sampler2D picture;
uniform sampler2D motion;
uniform sampler2D clouds;
uniform vec2 from;
uniform vec2 cover;
uniform float time;
uniform float ease;
uniform float drift;
varying vec2 uv;
const float TURN = 6.2831853;
// Distances below are in the pixels the maps were made in.
const vec2 SIZE = vec2(2000.0, 1297.0);
// The rows of the picture the belt of clouds holds.
const vec2 ROWS = vec2(268.0, 652.0) / 1297.0;
// Where the sun stands.
const vec2 SUN = vec2(100.0, 765.0);

// What the clouds add at a place, with the belt moved on by a part of its length.
vec3 cloud(vec2 at, float moved) {
  float row = (at.y - ROWS.x) / (ROWS.y - ROWS.x);
  if (row <= 0.0 || row >= 1.0) return vec3(0.0);
  return texture2D(clouds, vec2(fract(at.x + moved), row)).rgb - 0.6;
}

void main() {
  vec2 at = from + uv * cover;
  float sways = texture2D(motion, at).r;
  vec2 spot = at * SIZE;

  // The wind, from the right. The lean and the to-and-fro change slowly from place to place, over thousands of
  // pixels: a plant then moves almost as one piece and bends where the map holds it. (Motion that differs from one
  // leaf to the next squeezes and spreads the picture between them, and the leaves seem to swell and shrink.) Every
  // few seconds a gust comes through, leans the foliage downwind and sets it swaying wider.
  float gust = clamp(
    0.5 + 0.34 * sin(TURN * (spot.x / 5200.0 + time / 6.5)) +
      0.24 * sin(TURN * (spot.x / 7600.0 - spot.y / 2800.0 + time / 10.3) + 1.7),
    0.0, 1.0);
  float live = 0.5 + 0.5 * gust;
  float slow = 2.2 * time + TURN * (spot.x / 4800.0 + spot.y / 1700.0);   // to and fro, every three seconds or so
  float quick = 3.9 * time + TURN * (spot.y / 1300.0 - spot.x / 5600.0) + 1.3;
  vec2 sway = vec2(
    sin(slow) + 0.38 * sin(quick),
    0.24 * sin(1.7 * time + TURN * (spot.x / 2600.0 - spot.y / 3200.0) + 2.0) + 0.16 * sin(quick + 0.9)
  );
  // Leaves fluttering where they are: small turns about fixed spots a leaf or two apart (a turn has no swelling in
  // it), so that a plant isn't one stiff piece.
  float a = spot.x / 37.0 + 0.5;
  float b = spot.y / 33.0 + 1.2;
  float c = spot.x / 26.0 - spot.y / 47.0 + 2.0;
  float d = spot.x / 55.0 + spot.y / 28.0;
  vec2 flutter =
    sin(2.9 * time + TURN * (spot.x / 900.0 - spot.y / 700.0)) * ${n(WIND.flutter[0])} *
      vec2(sin(a) * cos(b) / 33.0, -cos(a) * sin(b) / 37.0) +
    sin(4.3 * time + 1.0 + TURN * (spot.x / 1100.0 + spot.y / 800.0)) * ${n(WIND.flutter[1])} *
      vec2(sin(c) * cos(d) / 28.0 - cos(c) * sin(d) / 47.0, -cos(c) * sin(d) / 26.0 - sin(c) * cos(d) / 55.0);
  // In all never more than the map's red was made for (farthestCarry, above, adds it up).
  vec2 shift = vec2(-${n(WIND.lean[0])}, ${n(WIND.lean[1])}) * gust * gust + live * (${n(WIND.swing)} * sway + flutter);
  vec2 leaf = at - sways * ease * shift / SIZE;

  vec3 color = texture2D(picture, leaf).rgb;
  // What stands at the place this was taken from: sky or not, and how much of the rays it shows.
  vec2 there = texture2D(motion, leaf).gb;

  // The clouds. Where the sky is open, what the picture's own cloud adds is taken out and what the belt's cloud
  // adds, wherever it has got to, is put in. With the belt where it started the two are the same, so the picture is
  // unchanged; and since only open sky is touched, a cloud passes behind the leaves and the pergola.
  if (there.x > 0.002) color += there.x * (cloud(at, drift) - cloud(leaf, 0.0));

  // The sun's rays: a few shafts fanning out from the sun, the whole fan slowly rising and falling and each shaft
  // brightening and fading in its own time.
  if (there.y > 0.002) {
    vec2 ray = spot - SUN;
    float away = length(ray);
    float angle = atan(-ray.y, ray.x) - (0.11 * sin(0.33 * time) + 0.05 * sin(0.19 * time + 1.3));
    float shafts =
      pow(max(0.0, sin(7.0 * angle + 0.6)), 3.0) * (0.75 + 0.25 * sin(0.41 * time + 0.5)) +
      0.7 * pow(max(0.0, sin(11.0 * angle - 1.9 + 0.35 * sin(0.23 * time))), 4.0) * (0.7 + 0.3 * sin(0.37 * time + 2.1)) +
      0.5 * pow(max(0.0, sin(17.0 * angle + 2.7)), 5.0) * (0.6 + 0.4 * sin(0.53 * time + 4.0));
    float reach = smoothstep(40.0, 240.0, away) * exp(-away / 900.0);
    color += there.y * ease * reach * shafts * vec3(0.150, 0.112, 0.066);
  }

  gl_FragColor = vec4(color, 1.0);
}`

function texture(gl: WebGLRenderingContext, unit: number, source: HTMLImageElement) {
  const made = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, made)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source)
  return made
}

function program(gl: WebGLRenderingContext) {
  const made = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null
    gl.attachShader(made, shader)
  }
  gl.linkProgram(made)
  return gl.getProgramParameter(made, gl.LINK_STATUS) ? made : null
}

type Sources = { motion: string; clouds: string }

function load(src: string) {
  const made = new Image()
  made.src = src
  return made
}

/** The part of a picture an `object-fit: cover` image shows in a frame, as where it starts and how much it spans. */
export function partShown(frame: number, picture: number, [alongX, alongY]: readonly [number, number]) {
  const spanX = frame > picture ? 1 : frame / picture
  const spanY = frame > picture ? picture / frame : 1
  // The image is also drawn larger about its centre (the overscan), which hides a little more on every side.
  const inner = (span: number, along: number) => along * (1 - span) + (0.5 - 0.5 / OVERSCAN) * span
  return { from: [inner(spanX, alongX), inner(spanY, alongY)] as const, cover: [spanX / OVERSCAN, spanY / OVERSCAN] as const }
}

/** Starts the motion on the canvas; resolves to the function that stops it (or null if it couldn't start). */
async function animate(
  image: HTMLImageElement,
  canvas: HTMLCanvasElement,
  sources: Sources,
  shape: { picture: number; position: readonly [number, number] },
  cancelled: () => boolean,
) {
  if (!image.complete) await new Promise((done) => image.addEventListener('load', done, { once: true }))
  const map = load(sources.motion)
  const belt = load(sources.clouds)
  try {
    await Promise.all([image, map, belt].map((each) => each.decode()))
  } catch {
    return null
  }
  if (cancelled()) return null
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' })
  const shader = gl && program(gl)
  if (!gl || !shader) return null

  gl.useProgram(shader)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(shader, 'corner')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  for (const [unit, [name, source]] of Object.entries({ picture: image, motion: map, clouds: belt }).entries()) {
    texture(gl, unit, source)
    gl.uniform1i(gl.getUniformLocation(shader, name), unit)
  }
  const from = gl.getUniformLocation(shader, 'from')
  const cover = gl.getUniformLocation(shader, 'cover')
  const time = gl.getUniformLocation(shader, 'time')
  const ease = gl.getUniformLocation(shader, 'ease')
  const drift = gl.getUniformLocation(shader, 'drift')

  const fit = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    // No sharper than a dense screen shows: more pixels would only cost battery.
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    gl.viewport(0, 0, canvas.width, canvas.height)
    const part = partShown(w / h, shape.picture, shape.position)
    gl.uniform2f(from, part.from[0], part.from[1])
    gl.uniform2f(cover, part.cover[0], part.cover[1])
  }
  fit()

  let request = 0
  let running = false
  let inView = true
  let clock = 0
  let last = 0
  let visible = false
  const draw = (now: number) => {
    request = requestAnimationFrame(draw)
    if (now - last < FRAME_MS - 2) return
    clock += Math.min(now - last, 100) / 1000
    last = now
    const t = Math.min(clock / 2.5, 1)
    gl.uniform1f(time, clock)
    gl.uniform1f(ease, t * t * (3 - 2 * t))
    // How far round the belt has gone, as a part of its length. The clouds go with the wind, to the left.
    const travelled = CLOUD_SPEED * (clock - CLOUD_START * (1 - Math.exp(-clock / CLOUD_START)))
    gl.uniform1f(drift, (travelled / 2000) % 1)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    if (!visible) {
      visible = true
      canvas.style.opacity = '1'
    }
  }
  const sync = () => {
    const should = inView && !document.hidden
    if (should === running) return
    running = should
    if (running) {
      last = performance.now()
      request = requestAnimationFrame(draw)
    } else cancelAnimationFrame(request)
  }
  const resized = new ResizeObserver(fit)
  resized.observe(canvas)
  const seen = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting
    sync()
  })
  seen.observe(canvas)
  const lost = () => {
    canvas.style.opacity = '0'
    inView = false
    sync()
  }
  canvas.addEventListener('webglcontextlost', lost)
  document.addEventListener('visibilitychange', sync)
  sync()

  return () => {
    cancelAnimationFrame(request)
    resized.disconnect()
    seen.disconnect()
    canvas.removeEventListener('webglcontextlost', lost)
    document.removeEventListener('visibilitychange', sync)
    canvas.style.opacity = '0'
  }
}

export function HeroScene({
  src,
  large,
  motion,
  clouds,
  width,
  height,
  position = [0.5, 0.5],
}: Sources & {
  src: string
  /** The same picture at twice the size, for dense screens. */
  large?: string
  width: number
  height: number
  /** Which part of the picture to keep when the frame is of another shape: 0 to 1 across, 0 to 1 down. */
  position?: readonly [number, number]
}) {
  const imageRef = useRef<HTMLImageElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [alongX, alongY] = position

  useEffect(() => {
    const image = imageRef.current
    const canvas = canvasRef.current
    if (!image || !canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (window.matchMedia('(max-width: 1023px)').matches) return
    let stop: (() => void) | null = null
    let gone = false
    animate(image, canvas, { motion, clouds }, { picture: width / height, position: [alongX, alongY] }, () => gone).then(
      (made) => {
        if (gone) made?.()
        else stop = made
      },
    )
    return () => {
      gone = true
      stop?.()
    }
  }, [motion, clouds, width, height, alongX, alongY])

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imageRef}
        src={src}
        srcSet={large ? `${src} ${width}w, ${large} ${width * 2}w` : undefined}
        sizes={large ? '100vw' : undefined}
        alt=""
        width={width}
        height={height}
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover"
        style={{ transform: `scale(${OVERSCAN})`, objectPosition: `${alongX * 100}% ${alongY * 100}%` }}
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-1000"
      />
    </>
  )
}
