'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { GlobalSidebar } from './Sidebar'

/** The regular course tree in a native modal: the browser contains focus and returns it to the menu button. */
export function MobileNavigation({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const pathname = usePathname()
  const openedAt = useRef(pathname)

  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])

  // Browser Back/Forward can change the page without a click in the drawer.
  useEffect(() => {
    if (pathname !== openedAt.current) onClose()
  }, [pathname, onClose])

  return (
    <dialog
      id="mobile-navigation"
      ref={ref}
      aria-label="Lyceo navigation"
      className="lyceo-mobile-navigation"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <nav
        aria-label="Lyceo"
        onClickCapture={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          const link = (event.target as Element).closest('a[href]')
          if (link && link.getAttribute('target') !== '_blank') onClose()
        }}
      >
        <GlobalSidebar onCollapse={onClose} compact />
      </nav>
    </dialog>
  )
}
