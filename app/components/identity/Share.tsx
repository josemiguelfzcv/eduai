'use client'

import { useEffect, useRef, useState } from 'react'
import { ARCHETYPES, type ArchetypeId } from '../../lib/learning-identity/catalog'
import { ARCHETYPE_GLYPH, FAMILY_EMBLEM, FAMILY_TINT } from '../../lib/learning-identity/emblems'
import { SHARE_SIZE, shareCard, type ShareCard } from '../../lib/learning-identity/share'
import { IDENTITY_ART } from './art'
import { CopyIcon, DownloadIcon } from './glyphs'
import { Dialog } from './parts'

// Sharing an identity: a card drawn in the browser, which the student saves or copies themselves. Nothing is sent
// anywhere, there is no public page, and the card is made from the catalogue only (lib/learning-identity/share.ts).

const SERIF = '"Newsreader Variable", "Iowan Old Style", Georgia, serif'
const SANS = '"Inter Variable", Inter, system-ui, sans-serif'

/** Text with space between its letters, centred on x. Canvas letter-spacing is not everywhere yet. */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number) {
  const widths = [...text].map((ch) => ctx.measureText(ch).width)
  let at = x - (widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1)) / 2
  ctx.textAlign = 'left'
  ;[...text].forEach((ch, i) => {
    ctx.fillText(ch, at, y)
    at += widths[i] + gap
  })
  ctx.textAlign = 'center'
}

/** Breaks a sentence into lines no wider than `max`. */
function lines(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > max) {
      out.push(line)
      line = word
    } else line = next
  }
  if (line) out.push(line)
  return out
}

/** A line drawing from the catalogue (24-unit grid), centred at a point. */
function drawing(ctx: CanvasRenderingContext2D, paths: string[], cx: number, cy: number, size: number, color: string, weight = 1.5) {
  ctx.save()
  ctx.translate(cx - size / 2, cy - size / 2)
  ctx.scale(size / 24, size / 24)
  ctx.strokeStyle = color
  ctx.lineWidth = weight
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const d of paths) ctx.stroke(new Path2D(d))
  ctx.restore()
}

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    // A card without its picture is still a card: the emblem stands in.
    img.onerror = () => resolve(null)
    img.src = src
  })

async function draw(canvas: HTMLCanvasElement, archetype: ArchetypeId, card: ShareCard) {
  const { width: W, height: H } = SHARE_SIZE
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const family = ARCHETYPES[archetype].family
  const tint = FAMILY_TINT[family]
  await Promise.all([document.fonts?.load(`600 120px ${SERIF}`), document.fonts?.load(`italic 400 48px ${SERIF}`), document.fonts?.load(`500 26px ${SANS}`)]).catch(() => {})
  const statue = archetype === 'architect' ? await load(IDENTITY_ART.architect) : null

  const ground = ctx.createLinearGradient(0, 0, W * 0.4, H)
  ground.addColorStop(0, '#215231')
  ground.addColorStop(0.55, '#163d22')
  ground.addColorStop(1, '#0d2915')
  ctx.fillStyle = ground
  ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.66, 40, W * 0.5, H * 0.66, W * 0.72)
  glow.addColorStop(0, 'rgba(236,214,150,0.30)')
  glow.addColorStop(1, 'rgba(236,214,150,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)

  if (statue) {
    // The figure from the head to the lap, standing on the card's bottom edge.
    const w = 1040
    const h = (w * statue.naturalHeight) / statue.naturalWidth
    ctx.drawImage(statue, (W - w) / 2 + 8, 548, w, h)
  } else {
    ctx.beginPath()
    ctx.arc(W / 2, 900, 210, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = `${tint.onDeep}88`
    ctx.stroke()
    drawing(ctx, ARCHETYPE_GLYPH[archetype], W / 2, 900, 210, tint.onDeep, 1.3)
  }
  // The foot of the card darkens, so what is written there reads over the picture.
  const foot = ctx.createLinearGradient(0, H - 300, 0, H)
  foot.addColorStop(0, 'rgba(10,32,17,0)')
  foot.addColorStop(1, 'rgba(10,32,17,0.92)')
  ctx.fillStyle = foot
  ctx.fillRect(0, H - 300, W, 300)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#e3c675'
  ctx.font = `500 25px ${SANS}`
  spaced(ctx, card.kicker, W / 2, 132, 7)
  ctx.fillStyle = '#f6f1e7'
  ctx.font = `600 124px ${SERIF}`
  ctx.fillText(card.title, W / 2, 268)
  drawing(ctx, FAMILY_EMBLEM[family], W / 2, 338, 62, tint.onDeep)
  ctx.fillStyle = tint.onDeep
  ctx.font = `500 34px ${SERIF}`
  spaced(ctx, card.family, W / 2, 424, 9)
  ctx.fillStyle = '#f1ead9'
  ctx.font = `italic 400 44px ${SERIF}`
  lines(ctx, card.quote, W - 260).forEach((line, i) => ctx.fillText(line, W / 2, 494 + i * 54))

  ctx.strokeStyle = 'rgba(227,198,117,0.5)'
  ctx.lineWidth = 2
  ctx.strokeRect(34, 34, W - 68, H - 68)
  if (card.notice) {
    ctx.fillStyle = '#f6f1e7'
    ctx.font = `500 26px ${SANS}`
    ctx.fillText(card.notice, W / 2, H - 76)
  }
}

const canCopy = () => typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))

/** The card, and the two ways to take it: save the file, or copy the picture. */
export function ShareDialog({ archetype, demo, onClose }: { archetype: ArchetypeId; demo: boolean; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const card = shareCard(archetype, { demo })
  const [drawn, setDrawn] = useState(false)
  const [status, setStatus] = useState('')
  // Drawn only once someone has asked for it, so this is always the browser's own answer.
  const [copies] = useState(canCopy)
  useEffect(() => {
    let live = true
    if (canvasRef.current) draw(canvasRef.current, archetype, shareCard(archetype, { demo })).then(() => live && setDrawn(true))
    return () => {
      live = false
    }
  }, [archetype, demo])

  const save = async () => {
    const blob = canvasRef.current && (await toBlob(canvasRef.current))
    if (!blob) return setStatus('The card could not be made into a file here.')
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = card.fileName
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    setStatus('Saved to your device. Nothing was published.')
  }
  const copy = async () => {
    try {
      const blob = canvasRef.current && (await toBlob(canvasRef.current))
      if (!blob) throw new Error('no picture')
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      setStatus('Copied. Paste it wherever you like.')
    } catch {
      setStatus('Copying is not available here. Download the image instead.')
    }
  }

  return (
    <Dialog label="Share your identity" onClose={onClose} width={720}>
      <div className="grid grid-cols-[minmax(0,260px)_minmax(0,1fr)] items-center gap-7 max-[620px]:grid-cols-1">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={card.description}
          data-drawn={drawn ? '' : undefined}
          className="block aspect-[4/5] w-full rounded-[14px] bg-[#163d22] shadow-[0_14px_30px_-16px_rgba(20,45,20,0.8)]"
        />
        <div>
          <h2 className="pr-8 font-display text-[1.7rem] font-semibold leading-[1.15] text-[#1d1c19]">Share your identity</h2>
          <p className="mt-2 text-[0.98rem] leading-[1.5] text-[#4b4a43]">
            A card with your archetype, your family and its motto. You save it or copy it yourself: Lyceo publishes nothing and makes no public page.
          </p>
          <p className="mt-2 text-[0.98rem] leading-[1.5] text-[#4b4a43]">
            It carries nothing else. No course, no date, no answer and no figure of yours is on it.
          </p>
          {demo && (
            <p className="mt-2 rounded-[10px] bg-[#f6e8c6] px-3 py-2 text-[0.9rem] leading-[1.45] text-[#5b3f0a]">
              This is a demonstration: the card says “Illustrative profile” on it.
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={save}
              disabled={!drawn}
              className="inline-flex items-center gap-2 rounded-[12px] bg-[#1f5a34] px-4 py-2.5 text-[0.98rem] font-medium text-ivory transition-colors hover:bg-[#174527] disabled:opacity-50"
            >
              <DownloadIcon size={18} /> Download image
            </button>
            {copies && (
              <button
                type="button"
                onClick={copy}
                disabled={!drawn}
                className="inline-flex items-center gap-2 rounded-[12px] border border-[#cfc2a8] bg-[#fffdf8] px-4 py-2.5 text-[0.98rem] font-medium text-[#1d1c19] transition-colors hover:bg-[#f6efe1] disabled:opacity-50"
              >
                <CopyIcon size={18} /> Copy image
              </button>
            )}
          </div>
          <p role="status" className="mt-3 min-h-[1.4em] text-[0.9rem] text-[#1f4a2c]">
            {status}
          </p>
        </div>
      </div>
    </Dialog>
  )
}

/** What the share controls open before there is anything to share. */
export function NothingToShare({ onClose }: { onClose: () => void }) {
  return (
    <Dialog label="Share your identity" onClose={onClose} width={460}>
      <h2 className="pr-8 font-display text-[1.6rem] font-semibold leading-[1.15] text-[#1d1c19]">Nothing to share yet</h2>
      <p className="mt-2 text-[0.98rem] leading-[1.5] text-[#4b4a43]">
        An identity card shows your archetype and your family. Yours has not been revealed, so there is no card to make.
      </p>
    </Dialog>
  )
}
