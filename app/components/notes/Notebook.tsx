'use client'

import { useMemo, useState } from 'react'
import { INKS, LAST_PAGE, visibleInk, type Ink } from '../../lib/notes'
import { Paper } from './Paper'
import { useInk } from './useInk'

/**
 * A note's pages: read or written, with a pen in three inks and an eraser, page by page. It opens ready to write on
 * a device with a touch screen (an iPad with its Pencil) and ready to read on any other.
 */
export function Notebook({ user, noteId, title }: { user: string; noteId: string; title: string }) {
  const [page, setPage] = useState(1)
  const [writing, setWriting] = useState(() => typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
  const [ink, setInk] = useState<Ink>('forest')
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen')
  const { entries, lastPage, ready, status, add } = useInk(user, noteId, page)
  const strokes = useMemo(() => visibleInk(entries, page), [entries, page])
  return (
    <section className="nb-book" aria-label={`${title} notebook`}>
      <div className="nb-controls">
        <div className="nb-modes" aria-label="Notebook mode">
          <button type="button" aria-pressed={!writing} onClick={() => setWriting(false)}>
            Read
          </button>
          <button type="button" aria-pressed={writing} onClick={() => setWriting(true)}>
            Write
          </button>
        </div>
        {writing && (
          <div className="nb-tools" aria-label="Writing tools">
            <button type="button" onClick={() => setTool('pen')} aria-pressed={tool === 'pen'}>
              Pen
            </button>
            {(Object.keys(INKS) as Ink[]).map((name) => (
              <button
                type="button"
                className="nb-color"
                aria-label={`${name} ink`}
                aria-pressed={tool === 'pen' && ink === name}
                style={{ color: INKS[name] }}
                onClick={() => {
                  setTool('pen')
                  setInk(name)
                }}
                key={name}
              >
                <span />
              </button>
            ))}
            <button type="button" aria-pressed={tool === 'eraser'} onClick={() => setTool('eraser')}>
              Eraser
            </button>
            <button
              type="button"
              disabled={!strokes.length}
              onClick={() => {
                const last = strokes.at(-1)
                if (last) add({ kind: 'erase', target: last.id }, page)
              }}
            >
              Undo stroke
            </button>
          </div>
        )}
      </div>
      <div className="nb-paging">
        <div>
          <button type="button" aria-label="Previous note page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            ‹
          </button>
          <span>
            Page {page} of {Math.max(page, lastPage)}
          </span>
          <button type="button" aria-label="Next note page" disabled={page >= lastPage} onClick={() => setPage((p) => p + 1)}>
            ›
          </button>
          {writing && (
            <button
              type="button"
              disabled={!ready || lastPage >= LAST_PAGE}
              onClick={() => {
                const next = lastPage + 1
                add({ kind: 'page' }, next)
                setPage(next)
              }}
            >
              + Page
            </button>
          )}
        </div>
        <span role="status">{status}</span>
      </div>
      <div className="nb-writing-area">
        <Paper key={page} strokes={strokes} write={writing && ready} tool={tool} ink={ink} label={`${title} · page ${page}`} commit={(mark) => add(mark, page)} />
      </div>
      {writing && <p className="nb-help">Write with your Pencil or mouse. Switch to Read to scroll the page with a finger.</p>}
    </section>
  )
}
