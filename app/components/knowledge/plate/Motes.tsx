'use client'

// Dust in the light: a few dozen warm motes drifting under the canopy, drawn on one small canvas over the scene.
// And, when a skill has really been confirmed, the bloom of golden sparks at its medallion. Nothing here runs with
// reduced motion: the scene doesn't mount it then.

import { useEffect, useRef } from 'react'
import type { PlateLive } from './LivingPlate'

export type Bloom = { key: number; x: number; y: number }

type Mote = { x: number; y: number; z: number; r: number; phase: number; vx: number; vy: number }
type Spark = { x: number; y: number; vx: number; vy: number; born: number; life: number; r: number }

function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function Motes({ live, bloom, count = 54 }: { live: React.RefObject<PlateLive>; bloom: Bloom | null; count?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sparks = useRef<Spark[]>([])
  const bloomed = useRef(0)
  const wake = useRef<() => void>(() => {})

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const rand = seeded(20261203)
    // More of them where the light is: the upper left of the scene, under the sun.
    const motes: Mote[] = Array.from({ length: count }, () => {
      const lit = rand() < 0.6
      return {
        x: lit ? 0.05 + rand() * 0.5 : rand(),
        y: lit ? 0.18 + rand() * 0.55 : rand() * 0.9,
        z: 0.35 + rand() * 0.65,
        r: 0.7 + rand() * 1.5,
        phase: rand() * Math.PI * 2,
        vx: 0.004 + rand() * 0.008,
        vy: -0.002 - rand() * 0.004,
      }
    })
    // One soft dot, drawn once and stamped everywhere.
    const dot = document.createElement('canvas')
    dot.width = dot.height = 32
    const d = dot.getContext('2d')
    if (d) {
      const g = d.createRadialGradient(16, 16, 0, 16, 16, 16)
      g.addColorStop(0, 'rgba(255,246,214,1)')
      g.addColorStop(0.35, 'rgba(250,222,150,0.55)')
      g.addColorStop(1, 'rgba(240,200,110,0)')
      d.fillStyle = g
      d.fillRect(0, 0, 32, 32)
    }
    let frame = 0
    let last = performance.now()
    let width = 0
    let height = 0
    let leanX = 0
    let leanY = 0
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (w !== width || h !== height) {
        width = w
        height = h
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
    }
    const draw = (now: number) => {
      frame = 0
      fit()
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const t = now / 1000
      const s = live.current
      leanX += (s.leanX - leanX) * 0.05
      leanY += (s.leanY - leanY) * 0.05
      ctx.clearRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'lighter'
      for (const m of motes) {
        m.x += (m.vx + 0.006 * Math.sin(t * 0.3 + m.phase)) * dt
        m.y += (m.vy + 0.004 * Math.cos(t * 0.23 + m.phase * 1.7)) * dt
        if (m.x > 1.05) m.x = -0.05
        if (m.y < -0.05) m.y = 1.02
        const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (0.6 + m.z) + m.phase))
        // Nearer motes are larger, softer, and move more when the viewer leans.
        const x = m.x * width + leanX * m.z * 14
        const y = m.y * height + leanY * m.z * 9
        const size = m.r * (1.5 + m.z * 3.2)
        ctx.globalAlpha = twinkle * (0.2 + 0.4 * (1 - m.z * 0.5))
        ctx.drawImage(dot, x - size, y - size, size * 2, size * 2)
      }
      const live_ = sparks.current
      for (let i = live_.length - 1; i >= 0; i--) {
        const p = live_[i]
        const age = (now - p.born) / p.life
        if (age >= 1) {
          live_.splice(i, 1)
          continue
        }
        p.vx *= 1 - 1.6 * dt
        p.vy = p.vy * (1 - 1.6 * dt) - 26 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        const fade = age < 0.15 ? age / 0.15 : 1 - (age - 0.15) / 0.85
        const size = p.r * (1 + age * 0.6) * 3
        ctx.globalAlpha = Math.max(0, fade) * 0.95
        ctx.drawImage(dot, p.x - size, p.y - size, size * 2, size * 2)
      }
      ctx.globalAlpha = 1
      if (!document.hidden) frame = requestAnimationFrame(draw)
    }
    const start = () => {
      if (!frame && !document.hidden) {
        last = performance.now()
        frame = requestAnimationFrame(draw)
      }
    }
    wake.current = start
    document.addEventListener('visibilitychange', start)
    start()
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', start)
    }
  }, [live, count])

  // A bloom: once per real change, where its medallion is.
  useEffect(() => {
    if (!bloom || bloomed.current === bloom.key) return
    bloomed.current = bloom.key
    const rand = seeded(bloom.key)
    const now = performance.now()
    for (let i = 0; i < 46; i++) {
      const angle = rand() * Math.PI * 2
      const speed = 40 + rand() * 150
      sparks.current.push({
        x: bloom.x + Math.cos(angle) * 14,
        y: bloom.y + Math.sin(angle) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        born: now + rand() * 120,
        life: 900 + rand() * 900,
        r: 0.8 + rand() * 1.8,
      })
    }
    wake.current()
  }, [bloom])

  return <canvas ref={canvasRef} className="tok-plate-motes" aria-hidden="true" />
}
