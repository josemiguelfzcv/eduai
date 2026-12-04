'use client'

// An approved picture, alive: the same pixels drawn through a small WebGL program that lets its foliage sway, its
// light shafts shimmer, and its near and far parts part slightly as the viewer leans or the camera pushes in. Every
// pixel on screen is a pixel of the picture, moved by a few pixels at most.
//
// One thing is added to them: the golden thread. A thin vein of light in the bark's own grooves along each limb
// that carries a part of the course, with slow pulses travelling outward from the roots. It is read from the
// picture's thread map (where the vein is, which limb it belongs to, how far along the way), so it stays on the
// wood as the picture moves, never crosses a leaf that hangs in front of the limb, and passes under the medallions.
// It is the tree's ambient light, the same whatever the student has confirmed: what is confirmed is said by the
// steady light of the grooves and by the medallions, which the scene lays over this picture.
//
// It is an extra over the still picture underneath, never a requirement: without WebGL, when the context is lost,
// with reduced motion or while the tab is hidden, the still picture is what shows, and everything else in the scene
// (medallions, shadows, the golden light, the inscription) is HTML and SVG that doesn't depend on it.

import { useEffect, useRef, useState } from 'react'
import { plateUrl, type PlateBase } from '../../../lib/knowledge-tree/plate'

/** What the scene tells the picture every frame. Written by the scene, read here. */
export type PlateLive = {
  /** Where the viewer leans, -1 … 1 each way (the pointer, eased). */
  leanX: number
  leanY: number
  /** How far the camera has pushed in toward a limb, 0 … 1, and the point of the picture it pushes toward. */
  push: number
  focusX: number
  focusY: number
  /** How near that point is (the depth that stays still during the push). */
  focusDepth: number
  /** Nothing of this picture is in sight (another scene covers it): it draws nothing until it is again. */
  asleep?: boolean
  /** The scene is changing pictures: both are drawn for a moment, which says nothing about this machine's speed. */
  busy?: boolean
  /** The golden thread of each limb, by the limb's number in the thread map: 0 none, 1 its ambient flow. */
  threads?: number[]
  /**
   * An experiment of the development gallery: the picture's pixels hold still unless the viewer or the camera moves
   * them. No wind in its foliage and no slow drift of its own; its light still breathes and its thread still flows.
   */
  calm?: boolean
}

const VERTEX = `
attribute vec2 p;
varying vec2 v;
void main() {
  v = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`

/**
 * The golden thread, to tune by eye. Its pulses: how far apart along the wood (picture pixels) and how many pass a
 * point each second. Its light: the warm glow on the bark around the vein, and the vein's own core, each as
 * [at rest, added where a pulse passes].
 */
export const THREAD = { apart: 430, perSecond: 0.13, halo: [0.3, 0.8], core: [0.52, 0.48] }

// Maps: r = nearness, g = sway (foliage), b = light shafts. Thread: r = how bright, g = which limb, b = how far along.
const FRAGMENT = `
precision highp float;
varying vec2 v;
uniform sampler2D uPlate;
uniform sampler2D uMaps;
uniform sampler2D uThread;
uniform vec2 uThreadSize;
uniform float uThreadSpan;
uniform float uLevel[8];
uniform vec2 uLean;
uniform float uTime;
uniform float uWind;
uniform float uPush;
uniform vec2 uFocus;
uniform float uFocusDepth;
uniform float uTreeDepth;
uniform vec2 uSun;
uniform float uAspect;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  float depth = texture2D(uMaps, v).r;
  // Leaning: what is nearer than the tree moves with the viewer, what is farther against; the tree stays.
  vec2 lean = uLean * (depth - uTreeDepth) * vec2(0.013, 0.009);
  // Pushing in: the near foliage opens outward faster than the limb the camera is going to.
  vec2 push = (v - uFocus) * uPush * (depth - uFocusDepth) * 0.085;
  vec2 src = v - lean - push;
  vec3 maps = texture2D(uMaps, src).rgb;

  // Wind: slow gusts that cross the canopy; each frond answers a little differently.
  float gust = noise(vec2(src.x * 2.4 - uTime * 0.10, src.y * 1.6 + uTime * 0.035));
  float breeze = 0.30 + 0.70 * gust;
  float a = uTime * 0.95 + src.x * 21.0 + gust * 5.0;
  float b = uTime * 0.60 + src.y * 15.0 + gust * 3.0;
  vec2 sway = vec2(sin(a) + 0.35 * sin(a * 2.3 + 1.7), 0.5 * cos(b)) * maps.g * breeze * uWind;
  vec3 col = texture2D(uPlate, src + sway * vec2(0.0013, 0.0021)).rgb;

  // The light shafts breathe as the leaves above them move.
  vec2 fromSun = (src - uSun) * vec2(uAspect, 1.0);
  float angle = atan(fromSun.y, fromSun.x);
  float shimmer = sin(angle * 31.0 + uTime * 0.32) * sin(angle * 11.0 - uTime * 0.21);
  col += col * maps.b * (0.11 * shimmer + 0.045 * sin(uTime * 0.47));

  // The golden thread: read where the picture's own pixel was read, so it stays on the wood.
  vec3 thread = texture2D(uThread, src).rgb;
  if (thread.r > 0.004) {
    // Which limb: read at the middle of the nearest texel, so two limbs' numbers are never blended into a third.
    vec2 texel = (floor(src * uThreadSize) + 0.5) / uThreadSize;
    float limb = floor(texture2D(uThread, texel).g * 255.0 / 32.0 + 0.5);
    float level = 0.0;
    for (int i = 1; i < 8; i++) if (float(i) == limb) level = uLevel[i];
    float along = thread.b * uThreadSpan;
    // Slow pulses travelling outward from the roots, soft at both ends; and a fine glint inside the vein.
    float pulse = pow(0.5 + 0.5 * cos(6.2832 * (along / ${THREAD.apart.toFixed(1)} - uTime * ${THREAD.perSecond.toFixed(3)})), 4.0);
    float glint = 0.5 + 0.5 * sin(along * 0.11 - uTime * 1.3);
    // A faint warm trace at rest; where a pulse passes, the vein brightens and warms the bark around it.
    float core = smoothstep(0.40, 0.92, thread.r);
    vec3 light = vec3(1.0, 0.72, 0.30) * thread.r * (${THREAD.halo[0].toFixed(2)} + ${THREAD.halo[1].toFixed(2)} * pulse) + vec3(1.0, 0.87, 0.54) * core * (${THREAD.core[0].toFixed(2)} + ${THREAD.core[1].toFixed(2)} * pulse) * (0.84 + 0.16 * glint);
    col = 1.0 - (1.0 - col) * (1.0 - clamp(light * level, 0.0, 1.0));
  }

  gl_FragColor = vec4(col, 1.0);
}`

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Could not load ${src}`))
    img.src = src
  })
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('No shader')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'The shader did not compile')
  return shader
}

function texture(gl: WebGLRenderingContext, unit: number, img: HTMLImageElement) {
  const tex = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0)
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return tex
}

/** The widest the picture is drawn at: past this the source has no more detail to give. */
const MAX_WIDTH = 2400

/** Frames measured before deciding whether this machine draws the living picture fast enough. */
const TRIAL = 45

export function LivingPlate({
  plate,
  live,
  onState,
  minFps = 24,
}: {
  plate: PlateBase
  live: React.RefObject<PlateLive>
  onState?: (state: 'live' | 'still') => void
  /**
   * Below this many frames a second (measured over its first frames), it gives way to the still picture: a slow
   * living picture is worse than a still one. 0: never give way (to look at it on a machine without a graphics card).
   */
  minFps?: number
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [on, setOn] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let gone = false
    let frame = 0
    let gl: WebGLRenderingContext | null = null
    const cleanups: (() => void)[] = []
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
    }
    const fail = () => {
      stop()
      if (!gone) {
        setOn(false)
        onState?.('still')
      }
    }
    const lost = (e: Event) => {
      e.preventDefault()
      fail()
    }
    canvas.addEventListener('webglcontextlost', lost)

    const start = async () => {
      try {
        gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false })
        if (!gl) return fail()
        const [picture, maps, thread] = await Promise.all([loadImage(plateUrl(plate, plate.plate)), loadImage(plateUrl(plate, plate.maps)), loadImage(plateUrl(plate, plate.thread))])
        if (gone || gl.isContextLost()) return
        const program = gl.createProgram()
        if (!program) return fail()
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX))
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT))
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return fail()
        gl.useProgram(program)
        const quad = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, quad)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
        const at = gl.getAttribLocation(program, 'p')
        gl.enableVertexAttribArray(at)
        gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
        texture(gl, 0, picture)
        texture(gl, 1, maps)
        texture(gl, 2, thread)
        const u = (name: string) => gl!.getUniformLocation(program, name)
        gl.uniform1i(u('uPlate'), 0)
        gl.uniform1i(u('uMaps'), 1)
        gl.uniform1i(u('uThread'), 2)
        gl.uniform2f(u('uThreadSize'), thread.naturalWidth, thread.naturalHeight)
        gl.uniform1f(u('uThreadSpan'), plate.threadSpan)
        const uLevel = u('uLevel[0]')
        const levels = new Float32Array(8)
        gl.uniform2f(u('uSun'), plate.sun.x / plate.size.width, plate.sun.y / plate.size.height)
        gl.uniform1f(u('uAspect'), plate.size.width / plate.size.height)
        gl.uniform1f(u('uTreeDepth'), plate.depth.tree)
        const uLean = u('uLean')
        const uTime = u('uTime')
        const uWind = u('uWind')
        const uPush = u('uPush')
        const uFocus = u('uFocus')
        const uFocusDepth = u('uFocusDepth')

        const size = () => {
          const dpr = Math.min(2, window.devicePixelRatio || 1)
          const width = Math.min(MAX_WIDTH, Math.max(640, Math.round(canvas.clientWidth * dpr)))
          const height = Math.round((width * plate.size.height) / plate.size.width)
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width
            canvas.height = height
            gl!.viewport(0, 0, width, height)
          }
        }
        const began = performance.now()
        let shown = false
        let drawn = 0
        let trialFrom = 0
        // The eased lean: the picture follows the pointer a little behind it, as a head does.
        let leanX = 0
        let leanY = 0
        // How much the picture moves by itself, 0 … 1: it settles and picks up over a moment, not at once.
        let wind = live.current.calm ? 0 : 1
        let tried = false
        const draw = (now: number) => {
          frame = 0
          if (gone || !gl || gl.isContextLost()) return
          const s = live.current
          if (s.asleep) {
            // Out of sight: keep its last frame, draw nothing, and don't count the pause as a slow machine.
            if (!tried) drawn = 0
            if (!document.hidden) frame = requestAnimationFrame(draw)
            return
          }
          // Too slow on this machine (measured once, after the first frames): the still picture takes over.
          if (!tried && s.busy) drawn = 0
          drawn++
          if (drawn === 5) trialFrom = now
          if (!tried && drawn === 5 + TRIAL) {
            tried = true
            if (minFps > 0 && (TRIAL * 1000) / (now - trialFrom) < minFps) return fail()
          }
          size()
          const t = (now - began) / 1000
          leanX += (s.leanX - leanX) * 0.06
          leanY += (s.leanY - leanY) * 0.06
          wind += ((s.calm ? 0 : 1) - wind) * 0.08
          if (Math.abs((s.calm ? 0 : 1) - wind) < 0.002) wind = s.calm ? 0 : 1
          // A slow drift of its own, so the picture is never quite still even when nobody moves.
          gl.uniform2f(uLean, leanX + 0.22 * wind * Math.sin(t * 0.13), leanY + 0.18 * wind * Math.cos(t * 0.11))
          gl.uniform1f(uTime, t)
          gl.uniform1f(uWind, wind)
          gl.uniform1f(uPush, s.push)
          gl.uniform2f(uFocus, s.focusX / plate.size.width, s.focusY / plate.size.height)
          gl.uniform1f(uFocusDepth, s.focusDepth)
          // A limb's thread comes up and goes down gently when a part takes or leaves it (a page turned).
          for (let i = 1; i < 8; i++) levels[i] += ((s.threads?.[i] ?? 0) - levels[i]) * (shown ? 0.035 : 1)
          gl.uniform1fv(uLevel, levels)
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
          if (!shown) {
            shown = true
            setOn(true)
            onState?.('live')
          }
          if (!document.hidden) frame = requestAnimationFrame(draw)
        }
        const wake = () => {
          // A hidden tab draws nothing: its pause is not a slow machine.
          if (!tried) drawn = 0
          if (!document.hidden && !frame && !gone) frame = requestAnimationFrame(draw)
        }
        document.addEventListener('visibilitychange', wake)
        cleanups.push(() => document.removeEventListener('visibilitychange', wake))
        frame = requestAnimationFrame(draw)
      } catch {
        fail()
      }
    }
    start()
    return () => {
      gone = true
      stop()
      canvas.removeEventListener('webglcontextlost', lost)
      for (const c of cleanups) c()
      // Give the context back once the canvas has really left the page (not when React only rehearses an unmount).
      const context = gl
      window.setTimeout(() => {
        if (!canvas.isConnected) context?.getExtension('WEBGL_lose_context')?.loseContext()
      }, 0)
    }
  }, [plate, live, onState, minFps])

  return <canvas ref={canvasRef} className="tok-plate-live" data-on={on || undefined} aria-hidden="true" />
}
