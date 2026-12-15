import { createElement } from 'react'
import { ImageResponse } from 'next/og'
import { LyceoMark } from '../../components/LyceoMark'

const sizes = ['180', '192', '512', 'maskable'] as const
export const dynamic = 'force-static'
export const dynamicParams = false

export function generateStaticParams() {
  return sizes.map((size) => ({ size }))
}

export async function GET(_request: Request, context: { params: Promise<{ size: string }> }) {
  const { size: variant } = await context.params
  if (!sizes.some((size) => size === variant)) return new Response('Not found', { status: 404 })
  const size = variant === 'maskable' ? 512 : Number(variant)
  const markWidth = size * (variant === 'maskable' ? 0.60 : 0.72)
  return new ImageResponse(
    createElement('div', {
      style: {
        width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        backgroundColor: '#1f3b2d', color: '#f6f1e7',
      },
    }, createElement('div', {
      style: {
        width: size * 0.88, height: size * 0.88, display: 'flex', alignItems: 'center', justifyContent: 'center',
        border: `${Math.max(2, size * 0.025)}px solid #c2a15a`, borderRadius: '50%',
      },
    }, createElement(LyceoMark, { height: markWidth * 353 / 480, style: { color: '#f6f1e7' } }))),
    { width: size, height: size },
  )
}
