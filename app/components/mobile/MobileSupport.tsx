'use client'

import { useEffect } from 'react'

/** Keep the visible study area above a mobile keyboard, without disabling pinch zoom. */
export function MobileSupport() {
  useEffect(() => {
    const root = document.documentElement
    const viewport = window.visualViewport
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // A zoomed viewport is the student's chosen magnification, not a keyboard resize.
        if (viewport && Math.abs(viewport.scale - 1) > 0.05) return
        root.style.setProperty('--lyceo-viewport-height', `${viewport?.height ?? window.innerHeight}px`)
        root.style.setProperty('--lyceo-viewport-offset-top', `${viewport?.offsetTop ?? 0}px`)
      })
    }
    update()
    window.addEventListener('resize', update)
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', update)
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      root.style.removeProperty('--lyceo-viewport-height')
      root.style.removeProperty('--lyceo-viewport-offset-top')
    }
  }, [])

  useEffect(() => {
    // Development keeps normal reload/HMR behavior. Installation itself does not require this worker.
    if (process.env.NODE_ENV !== 'production' || !window.isSecureContext || !('serviceWorker' in navigator)) return
    void navigator.serviceWorker.register('/lyceo-sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      // An unavailable offline fallback must never prevent normal online study or sign-in.
    })
  }, [])

  return null
}
