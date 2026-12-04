'use client'

import { Component } from 'react'
import { FigureUnavailable } from './Placeholder'
import { FigureSettled } from './Slot'

type State = { failed: boolean; download: boolean }

/** Whether an error is the browser failing to fetch a piece of the app's code (the connection dropped, say). */
export function isDownloadFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return error.name === 'ChunkLoadError' || /failed to load chunk|loading chunk [^ ]+ failed|failed to fetch dynamically imported module/i.test(error.message)
}

/**
 * Keeps a figure that fails while drawing from taking the lesson with it: the figure is replaced by a quiet line and
 * the text around it stays. A figure half drawn could show wrong numbers, so nothing of it is kept. When the failure
 * was the figure's code not downloading (the app has already tried twice by then), the line offers to load the page
 * again, which is the only way to ask for that code once more.
 */
export class FigureBoundary extends Component<{ type: string; children: React.ReactNode }, State> {
  static contextType = FigureSettled
  declare context: React.ContextType<typeof FigureSettled>
  state: State = { failed: false, download: false }

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, download: isDownloadFailure(error) }
  }

  componentDidCatch(error: unknown) {
    console.warn('figure_failed', { type: this.props.type, message: error instanceof Error ? error.message : String(error) })
    // The place held for the figure can be let go: the line that stands for the figure is all there will be.
    this.context(false)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <FigureUnavailable onReload={this.state.download ? () => window.location.reload() : undefined} />
  }
}
