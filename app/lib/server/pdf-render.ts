import 'server-only'
import { createIsomorphicCanvasFactory, getDocumentProxy } from 'unpdf'

export const canvasImport = () => import('@napi-rs/canvas')

/**
 * unpdf's serverless pdf.js puts an empty stand-in for DOMMatrix on globalThis when there is none. Pages with
 * gradients (shading patterns) need a real one, or @napi-rs/canvas throws "Missing field `a`" while rendering. The
 * canvas package ships one, so it replaces the stand-in.
 */
async function installRealDomMatrix() {
  const { DOMMatrix } = await import('@napi-rs/canvas')
  const g = globalThis as { DOMMatrix?: new (init?: number[]) => { a?: unknown } }
  let real = false
  try {
    real = typeof g.DOMMatrix === 'function' && typeof new g.DOMMatrix([1, 0, 0, 1, 0, 0]).a === 'number'
  } catch {
    real = false
  }
  if (!real) g.DOMMatrix = DOMMatrix as never
}

export async function openRenderablePdf(bytes: Uint8Array) {
  await installRealDomMatrix()
  const CanvasFactory = await createIsomorphicCanvasFactory(canvasImport)
  return getDocumentProxy(bytes, { CanvasFactory })
}
